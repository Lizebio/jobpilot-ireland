// Fila de envio automático: só regras, sem chrome.* (testada em test/queue.test.js).
// O service worker guarda o estado em chrome.storage e chama estas funções a cada evento.
// Regras de segurança:
//  - "submittedAt" é gravado ANTES do clique em Enviar; um item com submittedAt nunca volta para a fila.
//  - O "livro" (ledger) guarda para sempre cada vaga já enviada: a mesma vaga nunca é enviada duas vezes.
//  - "Enviada" só com prova (página de confirmação); sem prova vira "não confirmada" e a pessoa confere.
(() => {
  const Q = {};
  Q.CAP_DEFAULT = 15;
  Q.CAP_MAX = 30;
  Q.REVIEW_FIRST = 3; // as 3 primeiras: a pessoa confere e clica em Enviar no próprio formulário
  Q.GAP_MIN = 25e3; Q.GAP_MAX = 60e3; // intervalo entre envios (educação com o site, não disfarce)
  Q.OPEN_MS = 120e3; Q.REVIEW_MS = 30 * 60e3; Q.VERIFY_MS = 45e3; Q.CODE_MS = 20 * 60e3;
  const DONE = ["sent", "skipped", "removed"];
  const WAIT_USER = ["needs_you", "needs_code", "unconfirmed"];
  Q.DONE = DONE; Q.WAIT_USER = WAIT_USER;
  const day = (now) => new Date(now).toISOString().slice(0, 10);

  Q.init = (s = {}) => ({ items: [], ledger: {}, paused: false, cur: null, nextAt: 0, day: "", sentToday: 0, cap: Q.CAP_DEFAULT, reviewed: 0, auto: false, ...s });
  const item = (s, id) => s.items.find((x) => x.id === id);
  // gapMs só nos testes de ponta a ponta (sem esperar 25–60 s entre envios).
  const finish = (s, it, now) => { if (s.cur === it.id) { s.cur = null; s.nextAt = now + (s.gapMs ?? Q.GAP_MIN + Math.floor(Math.random() * (Q.GAP_MAX - Q.GAP_MIN))); } };
  const rollDay = (s, now) => { if (s.day !== day(now)) { s.day = day(now); s.sentToday = 0; } };

  // items: [{ id, key, url, title, company, fills, hasFiles }]
  Q.add = (s, items, { cap, auto, now = Date.now() } = {}) => {
    if (cap) s.cap = Math.max(1, Math.min(Q.CAP_MAX, Math.round(cap)));
    if (typeof auto === "boolean") s.auto = auto;
    const added = [], refused = [];
    for (const x of items) {
      const old = item(s, x.id);
      if (s.ledger[x.key]) { refused.push({ id: x.id, why: "already_sent" }); continue; }
      if (old && (old.submittedAt || !DONE.includes(old.st) && old.st !== "failed")) { refused.push({ id: x.id, why: "in_queue" }); continue; }
      if (old) s.items.splice(s.items.indexOf(old), 1);
      s.items.push({ id: x.id, key: x.key, url: x.url, title: x.title || "", company: x.company || "", fills: x.fills || [], hasFiles: !!x.hasFiles, st: "queued", at: now, tries: 0 });
      added.push(x.id);
    }
    s.paused = false;
    return { added, refused };
  };

  // Próximo item a abrir (ou null): respeita pausa, limite diário, intervalo e um de cada vez.
  Q.next = (s, now = Date.now()) => {
    rollDay(s, now);
    if (s.paused || s.cur || now < s.nextAt) return null;
    const pend = s.items.filter((x) => !DONE.includes(x.st) && !WAIT_USER.includes(x.st) && x.st !== "failed");
    if (pend.some((x) => x.st !== "queued")) return null;
    if (s.sentToday + s.items.filter((x) => x.st === "submitting").length >= s.cap) return null;
    const it = pend.find((x) => x.st === "queued");
    if (!it) return null;
    it.st = "opening"; it.tries++; it.mode = s.auto && s.reviewed >= Q.REVIEW_FIRST ? "auto" : "review";
    it.deadline = now + Q.OPEN_MS; it.why = undefined;
    s.cur = it.id;
    return it;
  };
  Q.capReached = (s, now = Date.now()) => { rollDay(s, now); return s.sentToday >= s.cap; };

  // O que o formulário deve fazer quando a página do item carrega.
  Q.hello = (s, id) => {
    const it = item(s, id);
    if (!it) return null;
    if (it.st === "submitting") return "verify";
    if (it.st === "needs_code") return "code";
    if (["opening", "filling"].includes(it.st)) return "fill";
    if (["armed", "review"].includes(it.st)) return it.submittedAt ? "verify" : "fill";
    return null;
  };

  // Eventos vindos do formulário: filled | submitting | sent | code | error
  Q.report = (s, id, r, now = Date.now()) => {
    const it = item(s, id);
    if (!it || DONE.includes(it.st)) return it || null;
    rollDay(s, now);
    switch (r.ev) {
      case "filling": it.st = "filling"; it.deadline = now + Q.OPEN_MS; break;
      case "filled":
        it.missing = r.missing || [];
        if (r.missing?.length && it.mode !== "review") { it.st = "needs_you"; it.why = "form_changed"; it.missing = r.missing; finish(s, it, now); break; }
        it.sig = r.sig; it.answers = r.answers;
        if (it.mode === "auto") { it.st = "armed"; it.deadline = now + Q.OPEN_MS; } else { it.st = "review"; it.deadline = now + Q.REVIEW_MS; }
        break;
      case "submitting":
        if (it.submittedAt && it.st !== "needs_code") return it; // nunca dois envios
        it.submittedAt = it.submittedAt || now; it.st = "submitting"; it.deadline = now + Q.VERIFY_MS;
        s.ledger[it.key] = { at: now, id: it.id };
        break;
      case "sent":
        if (!it.submittedAt) { it.st = "unconfirmed"; it.why = "no_submit"; finish(s, it, now); break; }
        it.st = "sent"; it.proof = r.proof || null; it.sentAt = now; s.sentToday++;
        if (it.mode === "review") s.reviewed++;
        s.ledger[it.key] = { at: now, id: it.id, ok: true };
        finish(s, it, now);
        break;
      case "code": it.st = "needs_code"; it.deadline = now + Q.CODE_MS; it.why = "security_code"; finish(s, it, now); break;
      case "error":
        it.why = r.why || "error"; it.detail = r.detail || "";
        it.st = it.submittedAt ? (r.why === "validation" ? "needs_you" : "unconfirmed") : r.why === "closed" ? "queued" : "needs_you";
        if (r.why === "closed" && it.tries >= 2) it.st = "needs_you";
        finish(s, it, now);
        break;
    }
    return it;
  };

  // Relógio: prazos vencidos.
  Q.tick = (s, now = Date.now()) => {
    const it = s.cur && item(s, s.cur);
    const changed = [];
    if (it && it.deadline && now > it.deadline) {
      if (it.submittedAt) { it.st = "unconfirmed"; it.why = "timeout"; } else { it.why = it.st === "review" ? "review_timeout" : "timeout"; it.st = "needs_you"; }
      finish(s, it, now); changed.push(it.id);
    }
    for (const x of s.items) if (x.st === "needs_code" && x.deadline && now > x.deadline) { x.st = "unconfirmed"; x.why = "code_timeout"; changed.push(x.id); }
    return changed;
  };

  // Depois de reiniciar o navegador ou atualizar a extensão: o que estava no meio para de vez.
  Q.recover = (s, now = Date.now()) => {
    for (const x of s.items) {
      if (x.submittedAt && !DONE.includes(x.st) && !WAIT_USER.includes(x.st)) { x.st = "unconfirmed"; x.why = "interrupted"; }
      else if (!x.submittedAt && ["opening", "filling", "armed", "review"].includes(x.st)) { x.st = "queued"; }
    }
    s.cur = null; s.nextAt = now + 5e3;
    return s;
  };

  // A pessoa resolve um item que esperava por ela.
  Q.resolve = (s, id, how, now = Date.now()) => {
    const it = item(s, id);
    if (!it) return null;
    if (how === "sent") { it.st = "sent"; it.byUser = true; it.sentAt = now; s.ledger[it.key] = { at: now, id, ok: true }; }
    else if (how === "skip") it.st = "skipped";
    else if (how === "retry" && !it.submittedAt && !s.ledger[it.key]) { it.st = "queued"; it.why = undefined; }
    return it;
  };
  Q.remove = (s, ids) => { s.items = s.items.filter((x) => !ids.includes(x.id) || (!DONE.includes(x.st) && x.st !== "failed" && !WAIT_USER.includes(x.st) && x.st !== "queued")); };

  // O que o app recebe (sem respostas nem arquivos).
  Q.view = (s) => ({ paused: s.paused, cap: s.cap, sentToday: s.sentToday, reviewed: s.reviewed, auto: s.auto, cur: s.cur,
    items: s.items.map(({ fills, ...x }) => x) });

  globalThis.SWQ = Q;
})();
