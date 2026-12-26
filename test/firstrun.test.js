// Primeira vez (src/firstrun.js): CV importado + feed congelado → plano com o mínimo de perguntas.
// Feed: test/fixtures/firstrun/feed.json (recorte de 190 vagas do feed real de 23/12/2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { heuristicImport, heuristicMatch } from "../src/heuristic.js";
import { firstRun, countiesOf, visaHint } from "../src/firstrun.js";
import { familyOf } from "../src/jobtext.js";
import { laneOf } from "../src/oneclick.js";

const F = new URL("./fixtures/", import.meta.url);
const feed = JSON.parse(fs.readFileSync(new URL("firstrun/feed.json", F), "utf8"));
const now = Date.parse(feed.updated_at);
const load = (f) => { const raw = fs.readFileSync(new URL(f, F), "utf8"); return { raw, profile: heuristicImport(raw) }; };
const plan = (f, ctx = {}) => { const { raw, profile } = load(f); return firstRun(profile, feed, { rawText: raw, now, ...ctx }); };
const AUTH = ["consent_privacy", "declarations", "consent_demographic", "consent_recording", "criminal"];

// Regras que valem para todo plano.
function invariants(p) {
  const kinds = p.questions.map((q) => q.kind);
  if (kinds.includes("visa")) assert.equal(p.questions[0].key, "visa", "visto é sempre a 1ª pergunta");
  const firstAuth = kinds.indexOf("consent");
  if (firstAuth >= 0) assert.ok(kinds.slice(firstAuth).every((k) => k === "consent"), "autorizações vêm no fim, em bloco");
  for (const q of p.questions.filter((x) => x.kind === "consent")) assert.equal(q.prefill, null, "autorização nunca vem marcada");
  assert.ok(p.questions.every((q) => q.key === "visa" || q.key === "roles" || q.appearsIn > 0), "só pergunta o que alguma vaga pede");
  for (const k of ["visa", "work_auth", "sponsor_now", "sponsor_future", ...AUTH]) assert.ok(!(k in p.suggestions.values), `${k} nunca é sugerido`);
  assert.equal(p.fields.visa.confirm, true, "visto sempre confirmado pela pessoa");
  const s = p.stats;
  assert.equal(s.needs, s.oneclick - s.ready);
  assert.ok(s.ready <= s.readyAfterVisa && s.readyAfterVisa <= s.readyAfterQuestions && s.readyAfterQuestions <= s.readyAfterAll && s.readyAfterAll <= s.oneclick);
  assert.deepEqual(s.byQuestion, Object.fromEntries(p.questions.map((q) => [q.key, q.unlocks])));
  for (const f of Object.values(p.fields)) assert.ok(f.conf >= 0 && f.conf <= 1 && typeof f.why === "string");
}

test("Ana (barista, Cork, estudante): pista de Stamp 2, termos certos e aviso honesto de pouca vaga", () => {
  const p = plan("cvs/ana-pt.txt");
  invariants(p);
  assert.equal(p.fields.visa.value, "stamp2");
  assert.ok(p.fields.visa.conf < 0.5, "estudante de inglês é só pista fraca");
  assert.equal(p.questions[0].prefill, "stamp2");
  assert.match(p.questions[0].evidence, /estudante de ingl/);
  assert.ok(p.terms.includes("Barista") && p.terms.includes("Sales Assistant"));
  assert.ok(p.firstBatch.every((b) => !/manager|supervisor|head chef|sous chef/i.test(b.title)), "não sobe de nível sozinho");
  assert.equal(p.fields.county.value, "Cork");
  assert.ok(p.scarcity, "Cork tem pouca vaga de balcão no feed");
  assert.equal(p.scarcity.local, 4, "a de 30h por semana não conta para Stamp 2 (QA-13)");
  assert.ok(p.scarcity.nearCounties.includes("Limerick") && p.scarcity.nearCounties.includes("Waterford"));
  assert.match(p.scarcity.message, /^Em Cork achamos 4 vagas/);
  assert.equal(p.questions[1].key, "near", "a pergunta dos vizinhos vem logo depois do visto");
  assert.deepEqual({ found: p.stats.found, oneclick: p.stats.oneclick, ready: p.stats.ready, readyAfterVisa: p.stats.readyAfterVisa, readyAfterAll: p.stats.readyAfterAll },
    { found: 18, oneclick: 3, ready: 0, readyAfterVisa: 0, readyAfterAll: 3 }); // sem a de 30h por semana (QA-13)
  assert.ok(p.suggestions.values.age_18 === true, "trabalha desde 2019: maior de idade (para confirmar)");
  // Aceitou os vizinhos: a escassez some e entram mais vagas no topo.
  const p2 = plan("cvs/ana-pt.txt", { accept: { near: true } });
  assert.equal(p2.scarcity, null);
  assert.ok(!p2.questions.some((q) => q.key === "near"));
});

test("Mariana (Customer Success, Dublin, Stamp 1G no CV): visto pré-selecionado e perguntas pelo que liberam", () => {
  const p = plan("cv-import/word.txt");
  invariants(p);
  assert.equal(p.fields.visa.value, "stamp1g");
  assert.equal(p.fields.visa.conf, 0.8);
  assert.equal(p.questions[0].prefill, "stamp1g");
  assert.equal(p.scarcity, null);
  assert.ok(p.terms.slice(0, 3).some((t) => /customer success/i.test(t)));
  assert.ok(!p.terms.some((t) => /catering|barista|bim coordinator/i.test(t)), "vizinhas só do mesmo tipo de trabalho");
  assert.deepEqual({ found: p.stats.found, oneclick: p.stats.oneclick, ready: p.stats.ready, readyAfterVisa: p.stats.readyAfterVisa, readyAfterQuestions: p.stats.readyAfterQuestions, readyAfterAll: p.stats.readyAfterAll },
    { found: 59, oneclick: 23, ready: 1, readyAfterVisa: 4, readyAfterQuestions: 9, readyAfterAll: 23 });
  const qs = p.questions.filter((q) => q.kind !== "consent" && q.key !== "visa");
  assert.equal(qs[0].key, "salary", "a pretensão é a pergunta que mais libera depois do visto");
  assert.equal(qs[0].unit, "year");
  assert.equal(p.questions.find((q) => q.key === "salary").prefill, null, "nunca inventa pretensão");
  assert.equal(p.firstBatch[0].lane, "ready");
  // Nunca um nível acima: ela não chefiou nem é sênior. "Customer Success Manager" e "Account Manager" são cargos de execução.
  const all = plan("cv-import/word.txt", { limit: 999 }).firstBatch;
  assert.ok(all.every((b) => !/^manager\b|\b(senior|sr|lead|head|director|principal)\b|operations manager/i.test(b.title)), all.map((b) => b.title).filter((t) => /manager/i.test(t)).join(" | "));
  assert.ok(!p.terms.some((t) => /^manager$/i.test(t)));
});

test("Rafael (engenheiro de software sênior): nada de vaga de estágio nem de engenharia mecânica", () => {
  const p = plan("cvs/rafael-linkedin.txt", { limit: 200 });
  invariants(p);
  assert.ok(p.firstBatch.length > 20);
  assert.ok(p.firstBatch.every((b) => !/early career|graduate|intern|mechanical|electrical|hardware|commissioning/i.test(b.title)));
  assert.ok(p.terms.includes("Software Engineer"));
  // A nota só com o resumo da vaga não passa da linha para uma vaga de outra engenharia.
  const { profile } = load("cvs/rafael-linkedin.txt");
  const mech = feed.jobs.find((j) => /early career mechanical/i.test(j.title));
  assert.ok(mech, "o feed congelado tem a vaga-armadilha");
  assert.ok(heuristicMatch(profile, { ...mech, description: mech.snippet }).match_score < 50);
});

test("João (repositor e motorista, Galway, sem visto no CV): só o visto é pergunta", () => {
  const p = plan("cv-import/portugues-rotulos.txt");
  invariants(p);
  assert.equal(p.fields.visa.value, null);
  assert.equal(p.questions[0].prefill, null);
  assert.deepEqual(p.questions.filter((q) => q.kind !== "consent" && q.key !== "near").map((q) => q.key), ["visa"]);
  assert.ok(p.terms.includes("Replenishment Assistant") && p.terms.includes("Driver"));
  assert.ok(p.scarcity && p.scarcity.county === "Galway");
});

test("números do plano batem com a regra do Turbo (OC.laneOf)", () => {
  const { raw, profile } = load("cv-import/word.txt");
  const p = firstRun(profile, feed, { rawText: raw, now, limit: 999 });
  const byId = new Map(feed.jobs.map((j) => [j.id, j]));
  // A regra do Turbo: só as respostas que a pessoa já deu (sugestão sem confirmar não conta como pronta).
  const A = { ...(profile.answers || {}) };
  const lanes = p.firstBatch.map((b) => laneOf(byId.get(b.id), { answers: A, ext: true, auto: feed.auto }));
  assert.equal(p.firstBatch.map((b) => laneOf(byId.get(b.id), { answers: { ...A, ...p.suggestions.values }, ext: true, auto: feed.auto })).filter((l) => l.ok).length >= p.stats.ready, true);
  assert.equal(p.firstBatch.length, p.stats.found);
  assert.equal(lanes.filter((l) => l.ok || l.needs?.length).length, p.stats.oneclick);
  assert.equal(lanes.filter((l) => l.ok).length, p.stats.ready);
});

test("visto: pistas com prova, nunca certeza", () => {
  assert.deepEqual(visaHint({}, "Valid Stamp 4 holder").value, "stamp4");
  assert.equal(visaHint({}, "Tenho cidadania italiana").value, "eu");
  assert.equal(visaHint({ education: [{ degree: "MSc Data Analytics", school: "University College Dublin" }] }).conf, 0.4);
  assert.equal(visaHint({}, "").value, null);
  assert.equal(visaHint({}, "Stamp 2", { visa: { value: "stamp1g", evidence: "Stamp 1G" } }).value, "stamp1g", "pista do importador vale mais");
  const p = firstRun(load("cv-import/word.txt").profile, feed, { now, answers: { visa: "stamp4", work_auth: true, sponsor_now: false, sponsor_future: false } });
  assert.equal(p.questions[0]?.key === "visa", false, "visto já respondido não é perguntado de novo");
});

test("lugar: cidade do feed → condado", () => {
  assert.deepEqual([...countiesOf("Watergrasshill, County Cork, Ireland")], ["Cork"]);
  assert.deepEqual([...countiesOf("Carrigtohill, Co Cork, Ireland")], ["Cork"]);
  assert.deepEqual([...countiesOf("Remote - Ireland")], ["*"]);
  assert.deepEqual([...countiesOf("London, United Kingdom")], []);
});

test("famílias de cargo: sem falsos positivos conhecidos", () => {
  const cases = { "Commissioning Manager - Renewable Gas": null, "Commis Chef": "kitchen", "Service Delivery Manager": null, "Delivery Driver": "logistics",
    "Sous Chef - The Bishop's Buttery": "kitchen", "Workshop Technician": null, "Afterschool Childcare Assistant": "childcare", "Care Assistant": "care",
    "Group Chief Information Security Officer": null, "Security Officer": "security", "2027 Early Career Mechanical Engineer": null, "Senior Software Engineer": "tech",
    "Site Reliability Engineer": "tech", "Software Engineer, Payments Processing": "tech", "Principal Clean Water Modeller": null, "Cleaner": "cleaning", "Desenvolvedor": "tech" };
  for (const [t, fam] of Object.entries(cases)) assert.equal(familyOf(t), fam, t);
});

test("condado: sem endereço no CV, vem do emprego mais recente, com pouca certeza", () => {
  const { profile } = load("cv-import/word.txt");
  const p = firstRun({ ...profile, personal: { ...profile.personal, location: "" }, ireland: {} }, feed, { now });
  assert.equal(p.fields.county.value, "Dublin");
  assert.equal(p.fields.county.conf, 0.5);
  assert.equal(p.fields.county.confirm, true);
  assert.match(p.fields.county.why, /emprego mais recente/);
});

test("sem feed (primeira abertura sem internet): plano mínimo, sem quebrar", () => {
  const { raw, profile } = load("cvs/ana-pt.txt");
  const p = firstRun(profile, null, { rawText: raw, now });
  assert.equal(p.stats.found, 0);
  assert.equal(p.questions[0].key, "visa");
  assert.ok(p.terms.includes("Barista"));
});

test("desempenho: índice do tamanho do real (cerca de 3.000 vagas) em menos de 500 ms", () => {
  // O recorte repetido até o tamanho do feed real, com a proporção de vagas de tecnologia parecida com a de hoje.
  // O recorte (vagas que servem para as 4 pessoas) entra 3 vezes, mais do que no feed real; o resto são vagas de outras áreas.
  const big = { ...feed, jobs: [] };
  for (let i = 0; i < 3; i++) for (const j of feed.jobs) big.jobs.push({ ...j, id: `${j.id}~${i}` });
  const OTHER = ["Accountant", "Staff Nurse", "Solicitor", "HR Business Partner", "Marketing Executive", "Payroll Administrator"];
  for (let i = 0; big.jobs.length < 3000; i++) { const j = feed.jobs[i % feed.jobs.length]; big.jobs.push({ ...j, id: `${j.id}#${i}`, title: OTHER[i % OTHER.length] }); }
  for (const f of ["cvs/rafael-linkedin.txt", "cv-import/word.txt", "cvs/ana-pt.txt"]) {
    const { raw, profile } = load(f);
    firstRun(profile, big, { rawText: raw, now }); // aquece
    const t0 = performance.now();
    firstRun(profile, big, { rawText: raw, now });
    const ms = performance.now() - t0;
    assert.ok(ms < 500, `${f}: ${Math.round(ms)} ms`);
  }
});

// Sem cargo no CV: "Que tipo de vaga você procura?" aceita várias áreas, e cada área traz um cargo de verdade do feed
// (vai para "Vagas que procuro" no perfil e volta para a mesma área).
test("sem cargo no CV: tipo de vaga com várias escolhas, cada uma com um cargo real da mesma área", () => {
  const raw = "Lucas Ferreira\nlucas.f@example.com | +353 83 123 4567 | Dublin\n\nFormação\nAnálise e Desenvolvimento de Sistemas, Faculdade X, 2019 - 2022\n";
  const p = firstRun(heuristicImport(raw), feed, { rawText: raw, now });
  const q = p.questions.find((x) => x.key === "roles");
  assert.ok(q, "pergunta o tipo de vaga");
  assert.equal(q.multi, true, "várias escolhas");
  assert.ok(q.options.length >= 2);
  for (const o of q.options) {
    assert.ok(o.role && o.role.length <= 40, `área ${o.value} com cargo (${o.role})`);
    assert.equal(familyOf(o.role), o.value, `o cargo “${o.role}” é da área ${o.value}`);
  }
});
