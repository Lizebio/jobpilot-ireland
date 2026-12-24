// Confiabilidade com o tempo (rodada 6): resumo das 7h através do horário de verão, relógio errado,
// e a fila da extensão que não cresce para sempre.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import "../extension/daily.js";
import "../extension/queue.js";

const D = globalThis.SWD, Q = globalThis.SWQ;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// Fuso de Dublin em 2026: IST (UTC+1, offset -60) de 29/03 01:00Z até 25/10 01:00Z.
const dublin = (t) => (t >= Date.parse("2026-03-29T01:00:00Z") && t < Date.parse("2026-10-25T01:00:00Z") ? -60 : 0);
const iso = (t) => new Date(t).toISOString();

test("resumo das 7h: na noite da troca de horário sai às 7h do dia seguinte, não às 6h nem às 8h", () => {
  // Fim do horário de verão: 24/10 23:00 IST → próximas 7h = 25/10 07:00 GMT = 07:00Z.
  assert.equal(iso(D.nextAt(Date.parse("2026-10-24T22:00:00Z"), dublin)), "2026-10-25T07:00:00.000Z");
  // Começo do horário de verão: 28/03 23:00 GMT → 29/03 07:00 IST = 06:00Z.
  assert.equal(iso(D.nextAt(Date.parse("2026-03-28T23:00:00Z"), dublin)), "2026-03-29T06:00:00.000Z");
  // Dias comuns continuam iguais (com número fixo, como antes).
  assert.equal(iso(D.nextAt(Date.parse("2026-07-01T05:00:00Z"), -60)), "2026-07-01T06:00:00.000Z");
  assert.equal(iso(D.nextAt(Date.parse("2026-12-24T08:00:00Z"), 0)), "2026-12-25T07:00:00.000Z");
  // Uma semana inteira passando pela troca: sempre 7h no relógio local.
  let t = Date.parse("2026-10-21T12:00:00Z");
  for (let i = 0; i < 7; i++) { t = D.nextAt(t + 60e3, dublin); const localH = new Date(t - dublin(t) * 60e3).getUTCHours(); assert.equal(localH, 7, iso(t)); }
});

test("resumo das 7h com o fuso de verdade (TZ=Europe/Dublin e America/Sao_Paulo)", () => {
  const run = (tz, at) => execFileSync(process.execPath, ["--input-type=module", "-e",
    `import "./extension/daily.js"; const t = globalThis.SWD.nextAt(Date.parse(${JSON.stringify(at)})); console.log(new Date(t).toISOString(), new Date(t).getHours());`],
  { cwd: ROOT, env: { ...process.env, TZ: tz }, encoding: "utf8" }).trim();
  assert.equal(run("Europe/Dublin", "2026-10-24T22:00:00Z"), "2026-10-25T07:00:00.000Z 7");
  assert.equal(run("Europe/Dublin", "2026-03-28T23:00:00Z"), "2026-03-29T06:00:00.000Z 7");
  assert.equal(run("America/Sao_Paulo", "2026-12-24T12:00:00Z"), "2026-12-25T10:00:00.000Z 7");
});

test("relógio errado: rodada gravada no futuro não trava o resumo para sempre", () => {
  const now = Date.parse("2026-12-24T09:00:00Z");
  assert.ok(D.overdue(Date.parse("2027-06-01T07:00:00Z"), now, 0), "relógio estava adiantado e foi acertado: roda");
  assert.ok(!D.overdue(now - 30 * 60e3, now, 0), "rodou há meia hora: não roda de novo");
  assert.ok(!D.overdue(now + 10 * 60e3, now, 0), "diferença pequena de relógio entre aparelhos: não roda de novo");
});

test("fila da extensão: concluídas perdem as respostas e saem depois de 60 dias; o livro continua impedindo envio duplo", () => {
  const T0 = Date.parse("2026-10-01T10:00:00Z");
  const it = (i) => ({ id: String(i), key: `gh:acme${i}:${i}`, company: `Acme ${i}`, url: `https://job-boards.greenhouse.io/embed/job_app?for=a&token=${i}`, title: "Role", fills: [{ n: "cover_letter", ty: "text", v: "x".repeat(2000) }] });
  const s = Q.init({ gapMs: 0 });
  Q.add(s, [it(1), it(2), it(3)], { now: T0 });
  for (const id of ["1", "2"]) {
    const x = Q.next(s, T0); assert.equal(x.id, id);
    Q.report(s, id, { ev: "filled", missing: [] }, T0); Q.report(s, id, { ev: "submitting" }, T0); Q.report(s, id, { ev: "sent", proof: { url: "https://x/thanks" } }, T0);
  }
  assert.ok(Q.prune(s, T0 + 864e5) >= 2);
  assert.deepEqual(s.items.filter((x) => x.st === "sent").map((x) => x.fills.length), [0, 0], "enviadas sem as respostas guardadas");
  assert.equal(s.items.find((x) => x.id === "3").fills.length, 1, "a que espera na fila mantém as respostas");
  Q.prune(s, T0 + 61 * 864e5);
  assert.deepEqual(s.items.map((x) => x.id), ["3"], "enviadas há mais de 60 dias saem da lista");
  const r = Q.add(s, [it(1)], { now: T0 + 62 * 864e5 });
  assert.deepEqual(r.refused, [{ id: "1", why: "already_sent" }], "a mesma vaga continua sem poder ser enviada de novo");
  // 300 candidaturas: a fila guardada fica pequena.
  const big = Q.init({ gapMs: 0 });
  for (let i = 0; i < 300; i++) { Q.add(big, [it(1000 + i)], { now: T0 }); const x = Q.next(big, T0); Q.report(big, x.id, { ev: "filled", missing: [] }, T0); Q.report(big, x.id, { ev: "submitting" }, T0); Q.report(big, x.id, { ev: "sent", proof: { url: "u" } }, T0); big.sentToday = 0; }
  const before = JSON.stringify(big).length;
  Q.prune(big, T0);
  assert.ok(JSON.stringify(big).length < before / 3, `300 enviadas: ${before} → ${JSON.stringify(big).length} caracteres`);
});
