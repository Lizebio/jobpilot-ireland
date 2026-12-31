// Rodada diária da extensão (extension/daily.js): conta e avisa, nunca envia.
import test from "node:test";
import assert from "node:assert/strict";
import "../extension/daily.js";
import "../extension/queue.js";

const D = globalThis.SWD, Q = globalThis.SWQ;
const NOW = Date.parse("2026-12-24T07:00:00Z");
const ago = (d) => new Date(NOW - d * 864e5).toISOString();
const job = (id, title, o = {}) => ({ id, title, company: "Acme", location: "Dublin, Ireland", posted_at: ago(1), ats: "greenhouse", oc: "form", ...o });
const index = { auto: { greenhouse: true, workable: true, smartrecruiters: true, ashby: true }, jobs: [
  job("gh-1", "Customer Service Advisor"),
  job("sr-2", "Customer Service Representative", { ats: "smartrecruiters", oc: "assist" }),
  job("ab-3", "Senior Customer Service Specialist", { ats: "ashby", oc: "assist", location: "Cork" }),
  job("gh-4", "Customer Service Advisor", { posted_at: ago(9) }), // velha
  job("gh-5", "Data Analyst"), // outro cargo
  job("gh-6", "Customer Service Advisor", { mm: true }), // pede alguém de fora
  job("gh-7", "Customer Service Lead", { location: "Remote", remote: true, oc: null }),
] };

test("conta só vagas novas no cargo e no lugar, sem as de fora; separa 1 clique e preenchida", () => {
  const r = D.round(index, { roles: ["Customer Service"], places: ["Dublin"] }, [], NOW);
  assert.deepEqual(r.fresh, ["gh-1", "sr-2", "gh-7"]);
  assert.equal(r.form, 1); assert.equal(r.assist, 1);
  const all = D.round(index, { roles: ["customer service"], places: [] }, [], NOW);
  assert.deepEqual(all.fresh, ["gh-1", "sr-2", "ab-3", "gh-7"], "sem lugar = toda a Irlanda; Ashby conta como preenchida");
  assert.equal(all.assist, 2);
});

test("a mesma vaga não é contada duas vezes; sem cargo, nada", () => {
  const a = D.round(index, { roles: ["Customer Service"] }, [], NOW);
  const b = D.round(index, { roles: ["Customer Service"] }, a.seen, NOW + 864e5 / 2);
  assert.equal(b.fresh.length, 0);
  assert.equal(D.round(index, { roles: [] }, [], NOW).fresh.length, 0);
});

test("cargo: frase ou todas as palavras que importam", () => {
  assert.ok(D.roleMatch("Barista - Dublin 2", ["Barista"]));
  assert.ok(D.roleMatch("Senior Analyst, Data", ["Data Analyst"]));
  assert.ok(!D.roleMatch("Data Engineer", ["Data Analyst"]));
  assert.ok(D.roleMatch("Atendimento ao Cliente", ["atendimento ao cliente"]));
});

test("7h no relógio da pessoa; atrasada se o navegador estava fechado", () => {
  const dublin = 0, sp = 180; // getTimezoneOffset: Dublin no inverno 0, São Paulo +180
  assert.equal(new Date(D.nextAt(Date.parse("2026-12-24T06:00:00Z"), dublin)).toISOString(), "2026-12-24T07:00:00.000Z");
  assert.equal(new Date(D.nextAt(Date.parse("2026-12-24T08:00:00Z"), dublin)).toISOString(), "2026-12-25T07:00:00.000Z");
  assert.equal(new Date(D.nextAt(Date.parse("2026-12-24T08:00:00Z"), sp)).toISOString(), "2026-12-24T10:00:00.000Z");
  assert.ok(D.overdue(null, NOW, 0));
  assert.ok(!D.overdue(NOW - 3600e3, NOW, 0));
  assert.ok(D.overdue(NOW - 30 * 3600e3, NOW + 2 * 3600e3, 0));
  assert.ok(!D.overdue(NOW - 30 * 3600e3, Date.parse("2026-12-24T05:00:00Z"), 0), "antes das 7h espera o alarme");
});

test("Respondeu? aos 7 e aos 14 dias, uma vez por etapa", () => {
  const apps = [{ id: "1", title: "A", company: "X", at: ago(8) }, { id: "2", at: ago(15) }, { id: "3", at: ago(3) }, { id: "4", at: ago(40) }];
  const due = D.nudgesDue(apps, {}, NOW);
  assert.deepEqual(due.map((x) => [x.id, x.stage]), [["1", 7], ["2", 14]]);
  assert.equal(D.nudgesDue(apps, { 1: 7, 2: 14 }, NOW).length, 0);
  assert.deepEqual(D.nudgesDue(apps, { 2: 7 }, NOW).map((x) => x.id), ["1", "2"], "passou dos 14: pergunta de novo");
  assert.equal(D.followups(apps, NOW), 3, "follow-up: 7 dias ou mais (mesma regra do app)");
});

test("número no ícone e texto: só o que foi contado, e sempre 'nada é enviado sem você'", () => {
  const b = D.badge({ queue: { items: [{ st: "needs_you" }, { st: "sent" }, { status: "needs_code" }] }, apps: [{ id: "1", at: ago(8) }], fresh: 3, now: NOW });
  assert.equal(b.text, "6"); assert.equal(b.forms, 2);
  assert.equal(D.badge({}).text, "");
  const t = D.text({ fresh: 3, form: 2, assist: 1, forms: 1, nudges: 2 });
  assert.match(t.message, /^3 vagas novas no seu cargo, 2 em 1 clique, 1 preenchida para você\. 1 formulário espera você\. 2 candidaturas/);
  assert.match(t.message, /Nada é enviado sem você\.$/);
  assert.equal(D.text({}), null);
});

test("fila: encaixe × frescor decide a ordem; empate fica na ordem de chegada", () => {
  const T0 = Date.parse("2026-12-23T10:00:00Z");
  const it = (id, score, posted) => ({ id, key: `gh:a:${id}`, url: `https://job-boards.greenhouse.io/embed/job_app?for=a&token=${id}`, company: "C" + id, score, posted });
  const s = Q.init();
  Q.add(s, [it("1", 60, "2026-12-01"), it("2", 90, "2026-12-22"), it("3", 90, "2026-12-23")], { now: T0 });
  assert.equal(Q.next(s, T0).id, "2", "90% e nova antes de 60% velha; empate: chegou antes");
  assert.ok(Q.prio({ score: 80, posted: "2026-12-23" }, T0) > Q.prio({ score: 80, posted: "2026-11-01" }, T0));
  assert.equal(Q.prio({}, T0), 40);
});

test("fila: falha técnica volta sozinha 1 vez, 1 h depois; nunca se já clicou em Enviar", () => {
  const T0 = Date.parse("2026-12-23T10:00:00Z");
  const s = Q.init();
  Q.add(s, [{ id: "1", key: "gh:a:1", url: "https://job-boards.greenhouse.io/embed/job_app?for=a&token=1", company: "A" }], { now: T0 });
  Q.next(s, T0); Q.report(s, "1", { ev: "error", why: "open" }, T0);
  assert.equal(s.items[0].st, "needs_you");
  assert.equal(Q.retryAt(s), T0 + Q.RETRY_MS);
  assert.equal(Q.waiting(s), 0, "esperando a nova tentativa não conta como 'espera você'");
  Q.tick(s, T0 + 30 * 60e3); assert.equal(s.items[0].st, "needs_you");
  Q.tick(s, T0 + Q.RETRY_MS); assert.equal(s.items[0].st, "queued");
  const it = Q.next(s, T0 + Q.RETRY_MS + 1e5); assert.equal(it.id, "1");
  Q.report(s, "1", { ev: "error", why: "open" }, T0 + Q.RETRY_MS + 2e5);
  Q.tick(s, T0 + 5 * Q.RETRY_MS); assert.equal(s.items[0].st, "needs_you", "só uma vez");
  assert.equal(Q.retryAt(s), null); assert.equal(Q.waiting(s), 1);
  // Erro de validação (resposta da pessoa) ou depois do clique em Enviar: nunca volta sozinho.
  const v = Q.init();
  Q.add(v, [{ id: "2", key: "gh:a:2", url: "https://job-boards.greenhouse.io/embed/job_app?for=a&token=2", company: "B" }], { now: T0 });
  Q.next(v, T0); Q.report(v, "2", { ev: "filled", missing: [] }, T0); Q.report(v, "2", { ev: "submitting" }, T0); Q.report(v, "2", { ev: "error", why: "timeout" }, T0);
  Q.tick(v, T0 + 2 * Q.RETRY_MS); assert.notEqual(v.items[0].st, "queued");
});

test("fila: Ashby (1.8) envia sozinho depois das 3 conferidas; item assist só preenche", () => {
  const s = Q.init({ reviewed: 9, rev: { ashby: 9 } });
  const r = Q.add(s, [{ id: "a", key: "ab:wayflyer:6326ad30-84e0-43a8-860b-6b2eb720aec5", url: "https://jobs.ashbyhq.com/wayflyer/6326ad30-84e0-43a8-860b-6b2eb720aec5/application", company: "Wayflyer" }], { auto: true, now: Date.now() });
  assert.deepEqual(r.added, ["a"]);
  const it = Q.next(s); assert.equal(it.ats, "ashby"); assert.ok(!it.assist); assert.equal(it.mode, "auto");
  const s2 = Q.init({ reviewed: 9, rev: { ashby: 9 } });
  Q.add(s2, [{ id: "b", assist: true, key: "ab:wayflyer:6326ad30-84e0-43a8-860b-6b2eb720aec5", url: "https://jobs.ashbyhq.com/wayflyer/6326ad30-84e0-43a8-860b-6b2eb720aec5/application", company: "Wayflyer" }], { auto: true, now: Date.now() });
  const it2 = Q.next(s2); assert.ok(it2.assist); assert.equal(it2.mode, "review");
  Q.report(s2, "b", { ev: "filled", missing: [] }); assert.equal(it2.st, "review"); assert.ok(it2.rel, "fica aberto esperando a pessoa e a fila segue");
});
