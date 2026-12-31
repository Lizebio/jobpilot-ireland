// Fila de envio automático: só regras, sem chrome.* (testada em test/queue.test.js).
// O service worker guarda o estado em chrome.storage e chama estas funções a cada evento.
// Regras de segurança:
//  - "submittedAt" é gravado ANTES do clique em Enviar; um item com submittedAt nunca volta para a fila.
//  - O "livro" (ledger) guarda para sempre cada vaga já enviada: a mesma vaga nunca é enviada duas vezes.
//  - "Enviada" só com prova (página de confirmação); sem prova vira "não confirmada" e a pessoa confere.
//  - No máximo 2 candidaturas por empresa a cada 30 dias (enviadas + na fila), para não parecer disparo em massa.
//  - Cada plataforma começa com as 3 primeiras conferidas pela pessoa. SmartRecruiters: sempre a pessoa clica em Enviar.
//  - O limite diário conta pelo dia do relógio da pessoa (não o dia UTC).
//  - Ordem: encaixe × frescor (vaga nova e com bom encaixe primeiro); empate = ordem de chegada.
//  - Falha técnica antes de qualquer clique em Enviar (não abriu, não carregou): 1 nova tentativa sozinha, 1 h depois.
//  - Ashby e SmartRecruiters (1.8): enviam como Greenhouse e Workable. As 3 primeiras de cada plataforma a pessoa confere;
//    o que só ela sabe para a vaga e chama a pessoa. Item marcado assist (app com extensão antiga) só preenche.
(() => {
  const Q = {};
  Q.CAP_DEFAULT = 15;
  Q.CAP_MAX = 30;
  Q.REVIEW_FIRST = 3; // as 3 primeiras: a pessoa confere e clica em Enviar no próprio formulário
  Q.GAP_MIN = 25e3; Q.GAP_MAX = 60e3; // intervalo entre envios (educação com o site, não disfarce)
  Q.OPEN_MS = 120e3; Q.REVIEW_MS = 30 * 60e3; Q.VERIFY_MS = 45e3; Q.CODE_MS = 20 * 60e3;
  Q.OPEN_MAX = 6 * 60e3; // formulário longo: o "ainda estou preenchendo" estende o prazo até 6 min no total
  Q.CO_MAX = 2; Q.CO_DAYS = 30;
  Q.REVIEW_OPEN_MAX = 3; // formulários abertos esperando a pessoa ao mesmo tempo (os outros seguem a fila)
  Q.RETRY_MS = 60 * 60e3; // falha técnica: tenta de novo 1 vez, 1 h depois
  Q.TECH = ["open", "timeout", "no_form", "script"]; // falhas do caminho (nada a ver com respostas da pessoa)
  Q.ASSIST = []; // plataformas em que a extensão só preenche (desde a 1.8, nenhuma: SmartRecruiters e Ashby também enviam)
  const DONE = ["sent", "skipped", "removed"];
  const WAIT_USER = ["needs_you", "needs_code", "unconfirmed"];
  Q.DONE = DONE; Q.WAIT_USER = WAIT_USER;
  // Dia local: tzo = minutos de diferença do UTC (Date#getTimezoneOffset). Sem tzo, o fuso do navegador.
  const day = (now, tzo) => new Date(now - (tzo ?? new Date(now).getTimezoneOffset()) * 60e3).toISOString().slice(0, 10);
  Q.day = day;
  const coOf = (c) => String(c || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)|\b(inc|ltd|limited|plc|llc|gmbh|group|careers?)\b|[^a-z0-9]+/g, " ").trim();
  const atsOf = (u) => /(^|\.)greenhouse\.io\//.test(String(u).replace(/^https?:\/\//, "")) ? "greenhouse" : /apply\.workable\.com\//.test(u) ? "workable" : /jobs\.ashbyhq\.com\//.test(u) ? "ashby" : /smartrecruiters\.com\//.test(u) ? "smartrecruiters" : "other";
  Q.coOf = coOf; Q.atsOf = atsOf;
  // Prioridade: encaixe (0–100, sem nota = 50) × frescor (1 até 2 dias, cai até 0,5 com 30 dias; sem data = 0,8).
  Q.prio = (x, now = Date.now()) => {
    const sc = Number.isFinite(x.score) ? Math.max(0, Math.min(100, x.score)) : 50;
    const p = Date.parse(x.posted || ""), age = Number.isFinite(p) ? Math.max(0, (now - p) / 864e5) : null;
    const fresh = age == null ? 0.8 : age <= 2 ? 1 : Math.max(0.5, 1 - (age - 2) / 56);
    return sc * fresh;
  };
  // Quantas já foram conferidas pela pessoa nesta plataforma (Greenhouse usa o contador antigo "reviewed").
  const revOf = (s, ats) => (!ats || ats === "greenhouse" ? s.reviewed : (s.rev || {})[ats] || 0);
  Q.revOf = revOf;

  Q.init = (s = {}) => ({ items: [], ledger: {}, paused: false, cur: null, nextAt: 0, day: "", sentToday: 0, cap: Q.CAP_DEFAULT, reviewed: 0, rev: {}, auto: false, ...s });
  const item = (s, id) => s.items.find((x) => x.id === id);
  // gapMs só nos testes de ponta a ponta (sem esperar 25–60 s entre envios).
  const finish = (s, it, now) => { if (s.cur === it.id) { s.cur = null; s.nextAt = now + (s.gapMs ?? Q.GAP_MIN + Math.floor(Math.random() * (Q.GAP_MAX - Q.GAP_MIN))); } };
  const rollDay = (s, now) => { const d = day(now, s.tzo); if (s.day !== d) { s.day = d; s.sentToday = 0; } };
  // Candidaturas na mesma empresa nos últimos 30 dias: enviadas (livro) + as que estão na fila ou no meio do envio.
  Q.companyCount = (s, co, now = Date.now()) => {
    if (!co) return 0;
    const since = now - Q.CO_DAYS * 864e5, keys = new Set();
    for (const [k, v] of Object.entries(s.ledger)) if (v.at >= since && !v.pending && (v.co ?? coOf(s.items.find((x) => x.key === k)?.company)) === co) keys.add(k);
    for (const x of s.items) if (coOf(x.company) === co && !["skipped", "removed", "failed"].includes(x.st) && (x.st !== "sent" || (x.sentAt || 0) >= since)) keys.add(x.key);
    return keys.size;
  };

  // items: [{ id, key, url, title, company, fills, hasFiles }]
  Q.add = (s, items, { cap, auto, trust, tzo, now = Date.now() } = {}) => {
    if (cap) s.cap = Math.max(1, Math.min(Q.CAP_MAX, Math.round(cap)));
    if (typeof trust === "boolean") s.trust = trust; // opção explícita da pessoa: envia desde a 1ª, sem as 3 conferidas
    if (typeof auto === "boolean") s.auto = auto;
    if (Number.isFinite(tzo) && Math.abs(tzo) <= 14 * 60) s.tzo = tzo;
    const added = [], refused = [];
    for (const x of items) {
      const old = item(s, x.id);
      if (s.ledger[x.key]) { refused.push({ id: x.id, why: "already_sent" }); continue; }
      if (old && (old.submittedAt || !DONE.includes(old.st) && old.st !== "failed")) { refused.push({ id: x.id, why: "in_queue" }); continue; }
      const co = coOf(x.company);
      if (old) s.items.splice(s.items.indexOf(old), 1);
      if (co && Q.companyCount(s, co, now) >= Q.CO_MAX) { if (old) s.items.push(old); refused.push({ id: x.id, why: "company_limit" }); continue; }
      const ats = x.ats || atsOf(x.url);
      s.items.push({ id: x.id, key: x.key, url: x.url, title: x.title || "", company: x.company || "", ats, assist: Q.ASSIST.includes(ats) || !!x.assist,
        fills: x.fills || [], hasFiles: !!x.hasFiles, st: "queued", at: now, tries: 0, ...(x.kit && typeof x.kit === "object" ? { kit: x.kit } : {}),
        ...(Number.isFinite(x.score) ? { score: x.score } : {}), ...(x.posted ? { posted: String(x.posted).slice(0, 30) } : {}) });
      added.push(x.id);
    }
    s.paused = false;
    return { added, refused };
  };

  // Próximo item a abrir (ou null): respeita pausa, limite diário, intervalo e um de cada vez.
  Q.next = (s, now = Date.now()) => {
    rollDay(s, now);
    if (s.paused || s.cur || now < s.nextAt) return null;
    // Formulário esperando a pessoa (já fora das primeiras conferências) não segura a fila: os outros seguem.
    const pend = s.items.filter((x) => !DONE.includes(x.st) && !WAIT_USER.includes(x.st) && x.st !== "failed" && !(x.st === "review" && x.rel));
    if (pend.some((x) => x.st !== "queued")) return null;
    if (s.items.filter((x) => x.st === "review" && x.rel).length >= Q.REVIEW_OPEN_MAX) return null;
    if (s.sentToday + s.items.filter((x) => x.st === "submitting").length >= s.cap) return null;
    // Maior prioridade primeiro; empate fica na ordem de chegada.
    let it = null, best = -1;
    for (const x of pend) if (x.st === "queued") { const p = Q.prio(x, now); if (p > best) { best = p; it = x; } }
    if (!it) return null;
    it.st = "opening"; it.tries++; it.mode = s.auto && !it.assist && revOf(s, it.ats) >= (s.trust ? 0 : Q.REVIEW_FIRST) ? "auto" : "review";
    it.deadline = now + Q.OPEN_MS; it.openedAt = now; it.why = undefined; it.rel = undefined;
    s.cur = it.id;
    return it;
  };
  Q.capReached = (s, now = Date.now()) => { rollDay(s, now); return s.sentToday >= s.cap; };

  // O que o formulário deve fazer quando a página do item carrega.
  Q.hello = (s, id) => {
    const it = item(s, id);
    if (!it) return null;
    if (it.st === "submitting" || (it.st === "unconfirmed" && it.submittedAt)) return "verify";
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
      // "Ainda preenchendo" (formulário longo ou janela em segundo plano): mais prazo, até OPEN_MAX desde a abertura.
      case "progress":
        if (["opening", "filling", "armed"].includes(it.st) && !it.submittedAt) it.deadline = Math.max(it.deadline || 0, Math.min(now + Q.OPEN_MS, (it.openedAt || now) + Q.OPEN_MAX));
        break;
      case "filled":
        it.missing = r.missing || [];
        if (r.missing?.length && it.mode !== "review") { it.st = "needs_you"; it.why = "form_changed"; it.missing = r.missing; finish(s, it, now); break; }
        it.sig = r.sig; it.answers = r.answers;
        if (it.mode === "auto") { it.st = "armed"; it.deadline = now + Q.OPEN_MS; } else {
          it.st = "review"; it.deadline = now + Q.REVIEW_MS;
          // Fora das 3 primeiras desta plataforma (ou sempre-manual): fica aberto esperando a pessoa e a fila segue.
          if (it.assist || !s.auto || revOf(s, it.ats) >= (s.trust ? 0 : Q.REVIEW_FIRST)) { it.rel = true; finish(s, it, now); }
        }
        break;
      case "submitting":
        if (it.submittedAt && it.st !== "needs_code") return it; // nunca dois envios
        it.submittedAt = it.submittedAt || now; it.st = "submitting"; it.deadline = now + Q.VERIFY_MS;
        s.ledger[it.key] = { at: now, id: it.id, co: coOf(it.company) };
        break;
      case "sent":
        if (!it.submittedAt) { it.st = "unconfirmed"; it.why = "no_submit"; finish(s, it, now); break; }
        it.st = "sent"; it.proof = r.proof || null; it.sentAt = now; s.sentToday++;
        if (it.mode === "review" && !it.assist) { if (!it.ats || it.ats === "greenhouse") s.reviewed++; else s.rev = { ...(s.rev || {}), [it.ats]: revOf(s, it.ats) + 1 }; }
        s.ledger[it.key] = { at: now, id: it.id, ok: true, co: coOf(it.company) };
        finish(s, it, now);
        break;
      case "code": it.st = "needs_code"; it.deadline = now + Q.CODE_MS; it.why = "security_code"; finish(s, it, now); break;
      case "error":
        // Captcha depois do clique em Enviar: a pessoa resolve e a página de confirmação ainda conta como prova.
        if (it.submittedAt && r.why === "captcha") { it.st = "submitting"; it.why = "captcha"; it.deadline = now + 15 * 60e3; finish(s, it, now); break; }
        it.why = r.why || "error"; it.detail = r.detail || ""; it.failedAt = now;
        // O site recusou o formulário (erro de validação na tela): nada foi enviado. O livro fica provisório, para a
        // pessoa poder corrigir e tentar de novo e para não contar no limite por empresa. Nunca reenvia sozinho.
        if (it.submittedAt && r.why === "validation" && s.ledger[it.key]) s.ledger[it.key].pending = true;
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
      if (it.submittedAt) { it.st = "unconfirmed"; it.why = "timeout"; } else { it.why = it.st === "review" ? "review_timeout" : "timeout"; it.st = "needs_you"; it.failedAt = now; }
      finish(s, it, now); changed.push(it.id);
    }
    // Item que voltou a andar fora da vez (captcha resolvido, Enviar da pessoa) e cuja aba sumiu: não trava a fila.
    for (const x of s.items) if (x.id !== s.cur && ["opening", "filling", "armed", "submitting"].includes(x.st) && x.deadline && now > x.deadline) { x.st = x.submittedAt ? "unconfirmed" : "needs_you"; x.why = "timeout"; if (!x.submittedAt) x.failedAt = now; changed.push(x.id); }
    for (const x of s.items) if (x.st === "needs_code" && x.deadline && now > x.deadline) { x.st = "unconfirmed"; x.why = "code_timeout"; changed.push(x.id); }
    for (const x of s.items) if (x.st === "review" && x.rel && x.id !== s.cur && x.deadline && now > x.deadline && !x.submittedAt) { x.st = "needs_you"; x.why = "review_timeout"; changed.push(x.id); }
    // Falha técnica (nada foi enviado): volta para a fila 1 vez, sozinha.
    for (const x of s.items) if (Q.canRetry(s, x) && now >= x.failedAt + Q.RETRY_MS) { x.st = "queued"; x.autoRetry = true; x.why = undefined; changed.push(x.id); }
    return changed;
  };
  Q.canRetry = (s, x) => x.st === "needs_you" && Q.TECH.includes(x.why) && !x.submittedAt && !x.autoRetry && !s.ledger[x.key] && Number.isFinite(x.failedAt);
  // Quando o relógio precisa tocar para a nova tentativa (ou null).
  Q.retryAt = (s) => { let t = null; for (const x of s.items) if (Q.canRetry(s, x)) t = Math.min(t ?? Infinity, x.failedAt + Q.RETRY_MS); return t; };
  // O que pede a pessoa agora (para o número no ícone da extensão).
  Q.waiting = (s) => s.items.filter((x) => WAIT_USER.includes(x.st) && !Q.canRetry(s, x)).length;

  // Depois de reiniciar o navegador ou atualizar a extensão: o que estava no meio para de vez.
  Q.recover = (s, now = Date.now()) => {
    for (const x of s.items) {
      if (x.submittedAt && !DONE.includes(x.st) && !WAIT_USER.includes(x.st)) { x.st = "unconfirmed"; x.why = "interrupted"; }
      else if (!x.submittedAt && ["opening", "filling", "armed", "review"].includes(x.st)) { x.st = "queued"; }
    }
    s.cur = null; s.nextAt = now + 5e3;
    return s;
  };

  // Enxuga a fila (chrome.storage.local tem 10 MB): item concluído perde as respostas (fills) na hora e sai da
  // lista depois de KEEP_DAYS. O livro (ledger) fica: a mesma vaga continua sem poder ser enviada de novo.
  Q.KEEP_DAYS = 60;
  Q.prune = (s, now = Date.now()) => {
    const since = now - Q.KEEP_DAYS * 864e5;
    let n = 0;
    for (const x of s.items) if (DONE.includes(x.st) && x.fills?.length) { x.fills = []; n++; }
    const before = s.items.length;
    s.items = s.items.filter((x) => !DONE.includes(x.st) || x.id === s.cur || (x.sentAt || x.at || now) >= since);
    return n + before - s.items.length;
  };

  // A pessoa resolve um item que esperava por ela.
  Q.resolve = (s, id, how, now = Date.now()) => {
    const it = item(s, id);
    if (!it) return null;
    if (how === "sent") { it.st = "sent"; it.byUser = true; it.sentAt = now; s.ledger[it.key] = { at: now, id, ok: true, co: coOf(it.company) }; }
    else if (how === "skip") it.st = "skipped";
    else if (how === "retry" && (!it.submittedAt && !s.ledger[it.key] || it.why === "validation" && s.ledger[it.key]?.pending)) {
      if (it.submittedAt) { delete s.ledger[it.key]; it.submittedAt = undefined; }
      it.st = "queued"; it.why = undefined;
    }
    return it;
  };
  Q.remove = (s, ids) => { s.items = s.items.filter((x) => !ids.includes(x.id) || (!DONE.includes(x.st) && x.st !== "failed" && !WAIT_USER.includes(x.st) && x.st !== "queued")); };

  // O que o app recebe (sem respostas nem arquivos).
  Q.view = (s) => ({ paused: s.paused, cap: s.cap, sentToday: s.sentToday, reviewed: s.reviewed, rev: s.rev || {}, auto: s.auto, trust: !!s.trust, cur: s.cur,
    items: s.items.map(({ fills, ...x }) => x) });

  globalThis.SWQ = Q;
})();
