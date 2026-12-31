// Fila de envio automático da extensão (extension/queue.js): regras que impedem envio duplo ou sem prova.
import test from "node:test";
import assert from "node:assert/strict";
import "../extension/queue.js";

const Q = globalThis.SWQ;
const T0 = Date.parse("2026-12-23T10:00:00Z");
const items = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), key: `gh:acme:${from + i}`, url: `https://job-boards.greenhouse.io/embed/job_app?for=acme&token=${from + i}`, title: "Role", fills: [{ n: "first_name", ty: "text", v: "Ana" }] }));
const sendOne = (s, now) => { const it = Q.next(s, now); Q.report(s, it.id, { ev: "filled", missing: [] }, now); Q.report(s, it.id, { ev: "submitting" }, now); Q.report(s, it.id, { ev: "sent", proof: { url: "https://x/confirmation" } }, now); return it; };

test("um de cada vez, com intervalo entre envios", () => {
  const s = Q.init(); Q.add(s, items(3), { now: T0 });
  const a = Q.next(s, T0);
  assert.equal(a.id, "1"); assert.equal(Q.next(s, T0), null, "só um aberto por vez");
  Q.report(s, "1", { ev: "filled", missing: [] }, T0); Q.report(s, "1", { ev: "submitting" }, T0); Q.report(s, "1", { ev: "sent" }, T0 + 1000);
  assert.equal(Q.next(s, T0 + 2000), null, "espera o intervalo");
  assert.equal(Q.next(s, T0 + 61e3).id, "2");
});

test("as 3 primeiras são conferidas pela pessoa; depois, envio sozinho (se ligado)", () => {
  const s = Q.init(); Q.add(s, items(5), { auto: true, now: T0 });
  let now = T0;
  for (let i = 0; i < 3; i++) { const it = Q.next(s, now); assert.equal(it.mode, "review"); Q.report(s, it.id, { ev: "filled", missing: [] }, now); assert.equal(it.st, "review"); Q.report(s, it.id, { ev: "submitting" }, now); Q.report(s, it.id, { ev: "sent" }, now); now += 61e3; }
  const it = Q.next(s, now); assert.equal(it.mode, "auto");
  Q.report(s, it.id, { ev: "filled", missing: [] }, now); assert.equal(it.st, "armed");
  const off = Q.init({ reviewed: 9 }); Q.add(off, items(1), { auto: false, now: T0 });
  assert.equal(Q.next(off, T0).mode, "review", "sem ligar o automático, sempre revisão");
});

test("nunca envia duas vezes: livro permanente e submittedAt", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(1), { now: T0 });
  const it = sendOne(s, T0);
  assert.equal(it.st, "sent"); assert.ok(s.ledger["gh:acme:1"]);
  const r = Q.add(s, items(1), { now: T0 + 5e3 });
  assert.deepEqual(r.refused, [{ id: "1", why: "already_sent" }]);
  const s2 = Q.init({ reviewed: 3, auto: true }); Q.add(s2, items(1), { now: T0 });
  const b = Q.next(s2, T0); Q.report(s2, b.id, { ev: "filled", missing: [] }, T0); Q.report(s2, b.id, { ev: "submitting" }, T0);
  const at = b.submittedAt;
  Q.report(s2, b.id, { ev: "submitting" }, T0 + 9e3);
  assert.equal(b.submittedAt, at, "segundo envio ignorado");
  assert.equal(Q.add(s2, items(1), { now: T0 }).refused[0].why, "already_sent");
});

test("sem prova não é 'enviada': tempo esgotado vira 'não confirmada'", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(1), { now: T0 });
  const it = Q.next(s, T0); Q.report(s, it.id, { ev: "filled", missing: [] }, T0); Q.report(s, it.id, { ev: "submitting" }, T0);
  Q.tick(s, T0 + Q.VERIFY_MS + 1);
  assert.equal(it.st, "unconfirmed"); assert.equal(s.cur, null);
  const s2 = Q.init(); Q.add(s2, items(1), { now: T0 }); const b = Q.next(s2, T0);
  Q.report(s2, b.id, { ev: "sent" }, T0);
  assert.equal(b.st, "unconfirmed", "'enviada' sem clique em Enviar não vale");
});

test("navegador fechado no meio: o que foi enviado nunca volta para a fila", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(2), { now: T0 });
  const a = Q.next(s, T0); Q.report(s, a.id, { ev: "filled", missing: [] }, T0); Q.report(s, a.id, { ev: "submitting" }, T0);
  Q.recover(s, T0 + 1e3);
  assert.equal(a.st, "unconfirmed"); assert.equal(Q.hello(s, a.id), "verify", "só lê a página (confirmação = prova); nunca envia de novo");
  const s2 = Q.init(); Q.add(s2, items(1), { now: T0 }); const b = Q.next(s2, T0); Q.report(s2, b.id, { ev: "filled", missing: [] }, T0);
  Q.recover(s2, T0); assert.equal(b.st, "queued", "ainda não tinha enviado: pode tentar de novo");
});

test("formulário diferente do esperado, captcha e código por e-mail param e chamam a pessoa", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(3), { now: T0 });
  const a = Q.next(s, T0); Q.report(s, a.id, { ev: "filled", missing: ["Visa status"] }, T0);
  assert.equal(a.st, "needs_you"); assert.equal(a.why, "form_changed"); assert.equal(s.cur, null);
  const b = Q.next(s, T0 + 61e3); Q.report(s, b.id, { ev: "error", why: "captcha" }, T0 + 61e3);
  assert.equal(b.st, "needs_you"); assert.equal(b.submittedAt, undefined);
  const c = Q.next(s, T0 + 122e3); Q.report(s, c.id, { ev: "filled", missing: [] }, T0 + 122e3); Q.report(s, c.id, { ev: "submitting" }, T0 + 122e3);
  Q.report(s, c.id, { ev: "code" }, T0 + 125e3);
  assert.equal(c.st, "needs_code"); assert.equal(Q.hello(s, c.id), "code");
  Q.report(s, c.id, { ev: "submitting" }, T0 + 200e3);
  assert.equal(c.st, "submitting", "com o código, um único envio de novo é permitido");
  Q.report(s, c.id, { ev: "sent" }, T0 + 205e3); assert.equal(c.st, "sent");
});

test("limite diário (padrão 15, máximo 30) e virada do dia", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(4), { cap: 2, now: T0 });
  let now = T0;
  sendOne(s, now); now += 61e3; sendOne(s, now); now += 61e3;
  assert.equal(Q.next(s, now), null); assert.ok(Q.capReached(s, now));
  assert.equal(Q.next(s, T0 + 86400e3).id, "3", "no dia seguinte continua");
  const big = Q.init(); Q.add(big, [], { cap: 500 }); assert.equal(big.cap, 30);
  assert.equal(Q.init().cap, 15);
});

test("pausa e a vista para o app não leva as respostas", () => {
  const s = Q.init(); Q.add(s, items(1), { now: T0 }); s.paused = true;
  assert.equal(Q.next(s, T0), null);
  assert.equal(Q.view(s).items[0].fills, undefined);
});

// ---------- 1.2.0 ----------
const co = (n, company, from = 1, host = "greenhouse") => items(n, from).map((x) => ({ ...x, company, ...(host === "workable" ? { key: `wk:acme:${x.id}`, url: `https://apply.workable.com/acme/j/ABC${x.id}/apply/` } : host === "sr" ? { key: `sr:acme:${x.id}`, url: `https://jobs.smartrecruiters.com/Acme/${x.id}` } : {}) }));

test("item esperando a pessoa (fora das 3 primeiras) não segura a fila; no máximo 3 abertos esperando", () => {
  const s = Q.init({ reviewed: 3, auto: false, gapMs: 0 }); Q.add(s, items(5), { now: T0 });
  const a = Q.next(s, T0); assert.equal(a.mode, "review");
  Q.report(s, a.id, { ev: "filled", missing: [] }, T0);
  assert.equal(a.st, "review"); assert.ok(a.rel, "liberado");
  const b = Q.next(s, T0 + 1); assert.equal(b.id, "2", "a fila segue");
  Q.report(s, b.id, { ev: "filled", missing: [] }, T0 + 1);
  const c = Q.next(s, T0 + 2); Q.report(s, c.id, { ev: "filled", missing: [] }, T0 + 2);
  assert.equal(Q.next(s, T0 + 3), null, "3 formulários abertos esperando: para até a pessoa resolver");
  Q.report(s, a.id, { ev: "submitting" }, T0 + 4); Q.report(s, a.id, { ev: "sent", proof: {} }, T0 + 5);
  assert.equal(a.st, "sent");
  assert.equal(Q.next(s, T0 + 6).id, "4");
  Q.tick(s, T0 + Q.REVIEW_MS + 10);
  assert.equal(b.st, "needs_you"); assert.equal(b.why, "review_timeout");
  // Nas 3 primeiras (aprendizado), continua um de cada vez.
  const l = Q.init({ auto: true, gapMs: 0 }); Q.add(l, items(2), { now: T0 });
  const f = Q.next(l, T0); Q.report(l, f.id, { ev: "filled", missing: [] }, T0);
  assert.ok(!f.rel); assert.equal(Q.next(l, T0 + 1), null);
});

test("limite diário conta pelo dia do relógio da pessoa", () => {
  // 23:30 em Dublin no inverno (UTC+0) e 23:30 em São Paulo (UTC-3 = 02:30 UTC do dia seguinte)
  assert.equal(Q.day(Date.parse("2026-12-23T23:30:00Z"), 0), "2026-12-23");
  assert.equal(Q.day(Date.parse("2026-12-24T02:30:00Z"), 180), "2026-12-23");
  assert.equal(Q.day(Date.parse("2026-07-01T23:30:00Z"), -60), "2026-07-02", "Dublin no verão (UTC+1)");
  const s = Q.init({ reviewed: 3, auto: true, cap: 1, gapMs: 0 });
  Q.add(s, items(2), { now: T0, tzo: 180 });
  const late = Date.parse("2026-12-24T01:00:00Z"); // 22:00 do dia 23 em São Paulo
  sendOne(s, late);
  assert.equal(Q.next(s, late + 1000), null, "mesmo dia local: limite atingido");
  assert.ok(Q.next(s, Date.parse("2026-12-24T03:01:00Z")), "virou o dia local: libera");
});

test("no máximo 2 candidaturas por empresa em 30 dias (enviadas + na fila)", () => {
  const s = Q.init({ reviewed: 3, auto: true, gapMs: 0 });
  const r = Q.add(s, co(3, "Acme Ltd"), { now: T0 });
  assert.deepEqual(r.added, ["1", "2"]); assert.deepEqual(r.refused, [{ id: "3", why: "company_limit" }]);
  assert.deepEqual(Q.add(s, co(1, "ACME", 9), { now: T0 }).refused, [{ id: "9", why: "company_limit" }], "mesmo nome escrito diferente");
  assert.deepEqual(Q.add(s, co(1, "Other Co", 10), { now: T0 }).added, ["10"]);
  sendOne(s, T0); sendOne(s, T0);
  assert.equal(s.ledger["gh:acme:1"].co, "acme");
  Q.resolve(s, "10", "skip");
  assert.deepEqual(Q.add(s, co(1, "Acme", 20), { now: T0 + 10 * 864e5 }).refused[0].why, "company_limit");
  assert.deepEqual(Q.add(s, co(1, "Acme", 21), { now: T0 + 31 * 864e5 }).added, ["21"], "depois de 30 dias, pode de novo");
});

test("formulário longo: 'ainda preenchendo' estende o prazo, até 6 min", () => {
  const s = Q.init({ reviewed: 3, auto: true }); Q.add(s, items(1), { now: T0 });
  const it = Q.next(s, T0); Q.report(s, it.id, { ev: "filling" }, T0);
  Q.report(s, it.id, { ev: "progress" }, T0 + 100e3);
  assert.equal(it.deadline, T0 + 220e3);
  Q.tick(s, T0 + 150e3); assert.equal(it.st, "filling", "não venceu: o formulário avisou que segue preenchendo");
  for (let t = 200e3; t <= 500e3; t += 60e3) Q.report(s, it.id, { ev: "progress" }, T0 + t);
  assert.equal(it.deadline, T0 + Q.OPEN_MAX, "teto de 6 min");
  Q.tick(s, T0 + Q.OPEN_MAX + 1); assert.equal(it.st, "needs_you");
});

test("plataforma nova começa conferida pela pessoa; SmartRecruiters (1.8) também: 3 conferidas, depois sozinho", () => {
  const s = Q.init({ reviewed: 5, auto: true, gapMs: 0 });
  Q.add(s, [...co(1, "A", 1, "workable"), ...co(1, "B", 2), ...co(1, "C", 3, "sr")], { now: T0 });
  const w = Q.next(s, T0); assert.equal(w.ats, "workable"); assert.equal(w.mode, "review", "Workable: 0 conferidas");
  Q.report(s, w.id, { ev: "filled", missing: [] }, T0); assert.ok(!w.rel, "aprendizado do Workable: um de cada vez");
  Q.report(s, w.id, { ev: "submitting" }, T0); Q.report(s, w.id, { ev: "sent", proof: {} }, T0);
  assert.equal(s.rev.workable, 1); assert.equal(s.reviewed, 5);
  const g = Q.next(s, T0 + 1); assert.equal(g.ats, "greenhouse"); assert.equal(g.mode, "auto");
  Q.report(s, g.id, { ev: "filled", missing: [] }, T0 + 1); Q.report(s, g.id, { ev: "submitting" }, T0 + 1); Q.report(s, g.id, { ev: "sent", proof: {} }, T0 + 1);
  const sr = Q.next(s, T0 + 2); assert.equal(sr.ats, "smartrecruiters"); assert.ok(!sr.assist); assert.equal(sr.mode, "review", "SmartRecruiters: 0 conferidas");
  Q.report(s, sr.id, { ev: "filled", missing: [] }, T0 + 2); Q.report(s, sr.id, { ev: "submitting" }, T0 + 2); Q.report(s, sr.id, { ev: "sent", proof: {} }, T0 + 2);
  assert.equal(s.rev.smartrecruiters, 1);
  const s2 = Q.init({ reviewed: 0, rev: { smartrecruiters: 3 }, auto: true }); Q.add(s2, co(1, "C", 1, "sr"), { now: T0 });
  assert.equal(Q.next(s2, T0).mode, "auto", "depois de 3 conferidas, envia sozinho");
  const s3 = Q.init({ reviewed: 0, rev: { smartrecruiters: 50 }, auto: true }); Q.add(s3, co(1, "C", 1, "sr").map((x) => ({ ...x, assist: true })), { now: T0 });
  assert.equal(Q.next(s3, T0).mode, "review", "item marcado assist (extensão antiga no app) nunca vai sozinho");
});

test("reunião 31/12: captcha depois do Enviar, item fora da vez que trava, envio desde a 1ª com permissão", () => {
  const s = Q.init({ reviewed: 3, auto: true, gapMs: 0 }); Q.add(s, items(2), { now: T0 });
  const a = Q.next(s, T0); Q.report(s, a.id, { ev: "filled", missing: [] }, T0); Q.report(s, a.id, { ev: "submitting" }, T0);
  Q.report(s, a.id, { ev: "error", why: "captcha" }, T0 + 1);
  assert.equal(a.st, "submitting", "captcha depois do clique: espera a pessoa e a prova");
  assert.equal(Q.hello(s, a.id), "verify");
  Q.report(s, a.id, { ev: "sent", proof: { text: "Thank you" } }, T0 + 2); assert.equal(a.st, "sent");
  // fora da vez: aba sumiu sem avisar -> prazo vence e a fila segue
  const b = Q.next(s, T0 + 3); Q.report(s, b.id, { ev: "error", why: "captcha" }, T0 + 3); Q.report(s, b.id, { ev: "filled", missing: [] }, T0 + 4);
  assert.notEqual(s.cur, b.id);
  Q.tick(s, T0 + 4 + Q.OPEN_MS + 1); assert.equal(b.st, "needs_you");
  const t = Q.init({ auto: true }); Q.add(t, items(1, 50), { now: T0, trust: true });
  assert.equal(Q.next(t, T0).mode, "auto", "a pessoa escolheu enviar desde a primeira");
});

test("site recusou o formulário (validação): nada foi enviado, a pessoa pode tentar de novo; nunca sozinho", () => {
  const s = Q.init({ reviewed: 3, auto: true, gapMs: 0 }); Q.add(s, items(1, 70), { now: T0 });
  const a = Q.next(s, T0); Q.report(s, a.id, { ev: "filled", missing: [] }, T0); Q.report(s, a.id, { ev: "submitting" }, T0);
  Q.report(s, a.id, { ev: "error", why: "validation", detail: "Phone is invalid" }, T0 + 1);
  assert.equal(a.st, "needs_you"); assert.ok(s.ledger[a.key].pending);
  Q.tick(s, T0 + 1e9); assert.equal(a.st, "needs_you", "não volta sozinho");
  Q.resolve(s, a.id, "retry", T0 + 2); assert.equal(a.st, "queued"); assert.ok(!s.ledger[a.key]);
});
