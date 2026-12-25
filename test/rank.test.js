// Ordem das vagas (src/rank.js), preferências aprendidas e leitura compacta do feed (src/jobpack.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { rankJobs, isNew, recordSignal, prefDelta, whyLine, PREF_MAX } from "../src/rank.js";
import { packJob } from "../src/jobpack.js";
import { heuristicMatch } from "../src/heuristic.js";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const ago = (d) => new Date(NOW - d * 864e5).toISOString();
const job = (id, o = {}) => ({ id, title: "Sales Assistant", company: `Co${id}`, location: "Dublin", posted_at: ago(10), sector: "retail", match_score: 70, ...o });

test("a nota não muda; vaga nova e perto de casa sobem", () => {
  const jobs = [job(1, { match_score: 75, location: "Dublin" }), job(2, { match_score: 72, location: "Cork" }), job(3, { match_score: 72, posted_at: ago(1), location: "Galway" })];
  const r = rankJobs(jobs, { profile: { ireland: { counties: ["Cork"] } }, now: NOW });
  assert.deepEqual(r.map((j) => j.id), [2, 3, 1]);
  assert.deepEqual(r.map((j) => j.match_score), [72, 72, 75]);
  assert.equal(r[0].rank.near, "home");
  assert.ok(isNew(r[1], NOW) && !isNew(r[2], NOW));
});

test("vaga com bloqueio nunca sobe, vaga antiga desce", () => {
  const r = rankJobs([job(1, { match_score: 60, posted_at: ago(0), match_data: { blockers: ["language"] } }), job(2, { match_score: 62, posted_at: ago(200) }), job(3, { match_score: 61 })], { now: NOW });
  assert.deepEqual(r.map((j) => j.id), [3, 1, 2]);
  assert.equal(r.find((j) => j.id === 1).rank.value, 60);
});

test("no topo, no máximo 2 vagas por empresa", () => {
  const jobs = [1, 2, 3, 4].map((i) => job(i, { company: "ALO", match_score: 90 - i })).concat([job(5, { match_score: 60 })]);
  const r = rankJobs(jobs, { now: NOW, top: 10 });
  assert.deepEqual(r.map((j) => j.id), [1, 2, 5, 3, 4]);
});

test("'Não quero' com motivo aprende, com limite e explicação; um sinal só não muda nada", () => {
  let p = recordSignal(null, job(1, { location: "Galway" }), "down", "cidade");
  assert.equal(prefDelta(job(9, { location: "Galway" }), p).delta, 0);
  for (let i = 2; i < 12; i++) p = recordSignal(p, job(i, { location: "Galway", company: `X${i}` }), "down", "cidade");
  const d = prefDelta(job(20, { location: "Galway" }), p);
  assert.ok(d.delta < 0 && d.delta >= -PREF_MAX, String(d.delta));
  assert.match(d.why, /Não quero.*em Galway/);
  assert.equal(prefDelta(job(21, { location: "Cork" }), p).delta, 0);
  // "Outro motivo" só esconde: não aprende nada.
  assert.deepEqual(recordSignal(null, job(1), "down", "").f, {});
  for (let i = 0; i < 30; i++) p = recordSignal(p, job(30, { sector: "retail" }), "up");
  assert.ok(prefDelta(job(31, { sector: "retail" }), p).delta <= PREF_MAX);
});

test("linha do porquê: vantagens e o risco principal", () => {
  const w = whyLine({ match_data: { title_fit: 1, keywords_matched: ["Cash handling", "Teamwork"], blockers: ["stamp2_hours"] }, rank: { fresh: true } });
  assert.equal(w, "Mesmo tipo de cargo que você busca, 2 competências pedidas aparecem no seu perfil, publicada nos últimos 3 dias. Atenção: parece tempo integral (Stamp 2: até 20h nas aulas).");
  assert.equal(whyLine({}), "");
});

test("leitura compacta do feed dá a mesma nota que a descrição inteira", () => {
  const description = `About the role\nWe are hiring a Barista for our Cork café.\nRequirements\n- 1+ years barista experience\n- Fluent English\n- Cash handling and customer service\nNice to have\n- Latte art\nPart-time, 20 hours per week. Students on Stamp 2 welcome.`;
  const j = { id: "x", title: "Barista", company: "Café", location: "Cork", description };
  const profile = { targetRoles: ["Barista"], skills: [{ name: "Customer service" }, { name: "Cash handling" }], experience: [{ role: "Barista", company: "Café BR", start: "2022-01", end: "2024-01", bullets: ["Served 200 customers a day"] }], languages: [{ name: "English", level: "Intermediate (B1)" }], ireland: { visaStatus: "stamp2" } };
  const full = heuristicMatch(profile, j);
  const packed = heuristicMatch(profile, { ...j, description: "Barista for our Cork café.", snippet: "Barista for our Cork café.", a: packJob(j) });
  assert.equal(packed.match_score, full.match_score);
  assert.deepEqual(packed.blockers, full.blockers);
  assert.deepEqual(packed.keywords_matched, full.keywords_matched);
});

test("Stamp 2: vaga de 30h ou 35h por semana não ganha bônus e avisa (QA-13)", () => {
  const profile = { targetRoles: ["Sales Assistant"], experience: [{ role: "Sales Assistant", company: "Loja", start: "2023-01", end: "2024-06", bullets: ["Served customers"] }], ireland: { visaStatus: "stamp2" } };
  const job = (title, d) => ({ id: title, title, company: "Shop", location: "Cork", description: `${d}\nRequirements\n- Customer service\n- Cash handling` });
  const p20 = heuristicMatch(profile, job("Sales Assistant, Part Time", "Part-time, 16 hours per week."));
  const p30 = heuristicMatch(profile, job("30hr Sales Assistant, Part Time", "Part-time role."));
  const p35 = heuristicMatch(profile, job("Sales Assistant", "Part-time role, 35 hours per week."));
  for (const m of [p30, p35]) {
    assert.ok(m.blockers.includes("stamp2_hours"), JSON.stringify(m.blockers));
    assert.ok(m.match_score < p20.match_score, `${m.match_score} < ${p20.match_score}`);
    assert.match(m.summary, /limite é 20h/);
  }
  assert.ok(!p20.blockers.includes("stamp2_hours"));
  assert.match(whyLine({ match_data: p30 }), /pede 30h por semana/);
});

test("busca digitada: o cargo pedido vem antes do encaixe com o perfil (QA-24)", () => {
  const jobs = [job(1, { title: "Catering Assistant", match_score: 80 }), job(2, { title: "Chef de Partie", match_score: 55 }), job(3, { title: "Head Chef", match_score: 70 })];
  assert.deepEqual(rankJobs(jobs, { now: NOW, query: "chef de partie" }).map((j) => j.id), [2, 1, 3]);
  const pt = [job(4, { title: "Night Audit", match_score: 80 }), job(5, { title: "Receptionist", match_score: 50 })];
  assert.deepEqual(rankJobs(pt, { now: NOW, query: "recepcionista" }).map((j) => j.id), [5, 4]);
  assert.deepEqual(rankJobs(jobs, { now: NOW }).map((j) => j.id), [1, 3, 2]);
});

// Local no cartão do celular (src/places.js placeLabel) e a sigla CO do SmartRecruiters (Cork, ISO 3166-2:IE).
test("local curto no cartão e CO = Cork", async () => {
  const { placeLabel, countiesOf } = await import("../src/places.js");
  assert.equal(placeLabel("Athenry, G, Ireland"), "Athenry, Co. Galway");
  assert.equal(placeLabel("Dublin, County Dublin, Ireland"), "Dublin");
  assert.equal(placeLabel("Cork, Ireland; Dublin, Ireland"), "Cork; Dublin");
  assert.equal(placeLabel("Remote - Ireland"), "Remote - Ireland");
  assert.equal(placeLabel("Berlin, Germany"), "Berlin, Germany");
  assert.deepEqual([...countiesOf("Skibbereen, CO, Ireland")], ["Cork"]);
});
