import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewCV, applyFixes, qualityGate, CATEGORIES, countyOf } from "../src/review.js";
import { heuristicTailor, heuristicLetter, heuristicImport } from "../src/heuristic.js";
import { SAMPLE_PROFILE as mariana } from "../public/sample-profile.js";

const JOB = {
  id: "r-csm", title: "Customer Success Manager", company: "Acme", location: "Dublin, Ireland",
  description: `What you'll do
- Own a portfolio of SMB customers and drive adoption and retention
- Run onboarding for new accounts
What we're looking for
- 2+ years of experience in customer success or account management
- Experience with Zendesk or a similar ticketing tool`,
};
const TODAY = { today: new Date("2026-12-01") };

test("avaliação do perfil: nota, nota por categoria, mercado e formato do resultado", () => {
  const r = reviewCV({ profile: mariana }, TODAY);
  assert.equal(r.mode, "master");
  assert.ok(r.score >= 80 && r.score <= 100, String(r.score));
  assert.equal(r.grade, r.score >= 85 ? "excelente" : "bom");
  assert.deepEqual(r.categories.map((c) => c.id), CATEGORIES.map((c) => c[0]));
  const sum = r.categories.reduce((n, c) => n + c.score, 0);
  assert.ok(Math.abs(sum - r.score) <= 1, `${sum} vs ${r.score}`);
  assert.equal(r.categories.reduce((n, c) => n + c.max, 0), 100);
  assert.ok(r.market && r.market.family === "cs" && r.market.have.length > 0);
  assert.ok(Array.isArray(r.strengths) && r.strengths.length > 0);
  for (const f of r.findings) for (const k of ["id", "category", "severity", "title_pt", "fix_pt"]) assert.ok(k in f, `${k} em ${f.id}`);
  assert.equal(typeof r.generated_score, "number");
});

test("resumo em português bloqueia (nota ≤ 49) e correções seguras são aplicadas", () => {
  const p = structuredClone(mariana);
  p.summary = "Atendente com experiência em atendimento ao cliente e vendas, acostumada a trabalho em equipe e ritmo intenso.";
  p.personal.phone = "087 123 4567";
  p.experience[0].bullets[0] = "Responsible for handling customer complaints";
  const r = reviewCV({ profile: p }, TODAY);
  assert.ok(r.score <= 49);
  assert.equal(r.grade, "nao_envie");
  assert.ok(r.findings.some((f) => f.id === "eng.pt" && f.severity === "blocker"));
  const phone = r.autofixes.find((f) => f.kind === "phone");
  assert.equal(phone.to, "+353 87 123 4567");
  const fixed = applyFixes(p, r.autofixes);
  assert.equal(fixed.personal.phone, "+353 87 123 4567");
  assert.match(fixed.experience[0].bullets[0], /^Handle customer complaints/);
  assert.equal(p.personal.phone, "087 123 4567", "applyFixes não altera o original");
  // Correção velha (o texto mudou desde a avaliação) é ignorada.
  const stale = applyFixes({ ...fixed, personal: { ...fixed.personal, phone: "+353 1 111 1111" } }, [phone]);
  assert.equal(stale.personal.phone, "+353 1 111 1111");
});

test("CV enviado (texto): dados pessoais, PDF escaneado e cargo em português", () => {
  const text = `Joana Pereira
Cork · +353 87 765 4321 · joana.p@mail.ie
Date of Birth: 12/03/1995
Marital status: Single
EXPERIENCE
Atendente | Padaria Doce Lar | 2020 - 2022
- Handled payments and stock and opened the shop daily
- Served customers at the counter`;
  const r = reviewCV({ text, pages: 1 }, TODAY);
  assert.equal(r.mode, "document");
  const ids = r.findings.map((f) => f.id);
  assert.ok(r.findings.filter((f) => f.id === "ess.personal").length >= 2);
  assert.ok(ids.includes("ats.titles_en"));
  assert.ok(r.findings.find((f) => f.id === "ats.titles_en").choices.includes("Sales Assistant"));
  assert.deepEqual(r.autofixes, [], "documento não tem correção automática");
  const scanned = reviewCV({ text: "Joana", pages: 2 }, TODAY);
  assert.ok(scanned.findings.some((f) => f.id === "ats.text" && f.severity === "blocker"));
});

test("CV adaptado para a vaga: modo tailored e cobertura da vaga", () => {
  const cv = heuristicTailor(mariana, JOB);
  const r = reviewCV({ profile: mariana, cv, job: JOB }, TODAY);
  assert.equal(r.mode, "tailored");
  assert.ok(r.score >= 70, String(r.score));
  assert.ok(!r.findings.some((f) => f.severity === "blocker"));
});

test("portão do envio automático: passa na vaga certa, bloqueia idioma, Stamp 2 em tempo integral e cidade", () => {
  const cv = heuristicTailor(mariana, JOB), letter = heuristicLetter(mariana, JOB);
  const ok = qualityGate({ profile: mariana, job: JOB, cv, letter, answers: [] });
  assert.ok(ok.ok, JSON.stringify(ok.blockers));
  assert.ok(ok.score >= 70);

  const de = { ...JOB, id: "r-de", title: "Customer Success Manager (German-speaking)" };
  assert.ok(qualityGate({ profile: mariana, job: de, cv: heuristicTailor(mariana, de), letter: heuristicLetter(mariana, de) }).blockers.some((b) => b.code === "language"));

  const ft = { ...JOB, id: "r-ft", description: JOB.description + "\nThis is a full-time, permanent role (39 hours per week)." };
  const s2 = { ...mariana, ireland: { ...mariana.ireland, visaStatus: "stamp2" } };
  assert.ok(qualityGate({ profile: s2, job: ft, cv: heuristicTailor(s2, ft), letter: heuristicLetter(s2, ft) }).blockers.some((b) => b.code === "stamp2_hours"));

  const cork = { ...JOB, id: "r-cork", location: "Cork, Ireland" };
  const g = qualityGate({ profile: { ...mariana, ireland: { ...mariana.ireland, counties: ["Dublin"] } }, job: cork, cv: heuristicTailor(mariana, cork), letter: heuristicLetter(mariana, cork) });
  assert.ok(g.blockers.some((b) => b.code === "location"));

  const noCv = qualityGate({ profile: mariana, job: JOB, cv: null, letter });
  assert.ok(!noCv.ok);
  const unanswered = qualityGate({ profile: mariana, job: JOB, cv, letter, answers: [{ label: "Why us?", required: true, answer: null }] });
  assert.ok(unanswered.blockers.some((b) => b.code === "unanswered"));
  const pt = qualityGate({ profile: mariana, job: JOB, cv, letter: { ...letter, body: letter.body.replace("Kind regards,", "Atenciosamente, fico à disposição para uma conversa sobre a vaga e agradeço a atenção.\nKind regards,") } });
  assert.ok(pt.blockers.some((b) => b.code === "pt_text"));
});

test("condados e cidades da Irlanda", () => {
  assert.equal(countyOf("Monkstown, Co. Dublin"), "dublin");
  assert.equal(countyOf("Athlone"), "westmeath");
  assert.equal(countyOf("Remote"), null);
});

test("perfil importado de CV em português recebe orientação e a avaliação do CV gerado é melhor", () => {
  const joana = heuristicImport(`Joana Pereira
Cork · +353 87 765 4321 · joana.p@mail.ie
RESUMO
Atendente com 3 anos de experiência em cafeterias e atendimento ao cliente.
EXPERIÊNCIA PROFISSIONAL
Barista — Café Central, Cork Jan 2023 – Present
• Served 200+ customers a day during peak hours
• Trained 2 new baristas`);
  const r = reviewCV({ profile: joana }, TODAY);
  assert.ok(r.score <= 49);
  assert.ok(r.generated_score > r.score, `${r.generated_score} > ${r.score}`);
});
