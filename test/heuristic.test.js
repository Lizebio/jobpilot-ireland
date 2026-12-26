import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicMatch, heuristicTailor, detectVisa, demoJobs, heuristicInterviewPrep, heuristicFollowup, heuristicImport } from "../src/heuristic.js";
import { verifyStripeSignature, signStripePayload } from "../src/stripe.js";
import { renderCV } from "../src/render.js";
import { sampleProfile } from "./helpers.js";

const profile = sampleProfile({ personal: { name: "Ana" }, ireland: {} });
const [support, dev, , barista] = demoJobs("Node");

test("detecta sponsorship de visto", () => {
  assert.equal(detectVisa("Visa sponsorship available via Critical Skills Employment Permit"), 1);
  assert.equal(detectVisa("Must have the right to work in Ireland"), 0);
  assert.equal(detectVisa("We do not offer visa sponsorship"), 0);
  assert.equal(detectVisa("Great team, free coffee"), null);
});

test("match maior para vagas alinhadas ao perfil", () => {
  const a = heuristicMatch(profile, dev), b = heuristicMatch(profile, barista);
  assert.ok(a.match_score > b.match_score, `${a.match_score} > ${b.match_score}`);
  assert.ok(a.keywords_matched.some((k) => k.toLowerCase() === "react"), a.keywords_matched.join(", "));
});

test("quem precisa de sponsorship tem match baixo em vaga que exige permissão", () => {
  const needs = { ...profile, ireland: { visaStatus: "needs_sponsorship" } };
  assert.ok(heuristicMatch(needs, support).match_score <= 15);
});

test("CV adaptado traz item 'fora do CV' relevante e não inventa experiência", () => {
  const cv = heuristicTailor(profile, dev);
  assert.match(cv.experience[0].bullets[0], /Node\.js/);
  assert.equal(cv.experience.length, profile.experience.length);
  assert.ok(!cv.languages.some((l) => l.includes("()")));
});

test("preparação de entrevista e follow-up", () => {
  const prep = heuristicInterviewPrep(profile, dev);
  assert.ok(prep.questions.length >= 6);
  assert.ok(prep.questions.some((q) => /right to work/i.test(q.question)));
  const f = heuristicFollowup(profile, dev);
  assert.match(f.body, /Node Developer/);
});

test("assinatura do Stripe", () => {
  const body = JSON.stringify({ type: "x" });
  assert.ok(verifyStripeSignature(body, signStripePayload(body, "whsec_a"), "whsec_a"));
  assert.ok(!verifyStripeSignature(body, signStripePayload(body, "whsec_b"), "whsec_a"));
  assert.ok(!verifyStripeSignature(body + " ", signStripePayload(body, "whsec_a"), "whsec_a"));
  const old = Math.floor(Date.now() / 1000) - 3600;
  assert.ok(!verifyStripeSignature(body, signStripePayload(body, "whsec_a", old), "whsec_a"));
  assert.ok(!verifyStripeSignature(body, "", "whsec_a"));
});

test("CV escapa HTML (sem injeção)", () => {
  const html = renderCV({ ...heuristicTailor(profile, dev), summary: "<script>alert(1)</script>" }, { ...profile, personal: { name: "<b>x</b>" } });
  assert.ok(!html.includes("<script>alert(1)"));
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
});

test("importa CV em texto: contato, seções, cargos com datas, formação e idiomas", () => {
  const cv = `Joana Pereira
Barista & Customer Service
Cork · +353 87 765 4321 · joana.p@mail.ie · linkedin.com/in/joana-p
Stamp 2 student
RESUMO
Atendente com 3 anos de experiência em cafeterias e atendimento ao cliente, acostumada a ritmo intenso e trabalho em equipe.
HABILIDADES
Barista, Latte art, HACCP, Cash handling, Customer service
EXPERIÊNCIA PROFISSIONAL
Barista — Café Central, Cork Jan 2023 – Present
• Served 200+ customers a day during peak hours
• Trained 2 new baristas
Atendente | Padaria Doce Lar | 2020 - 2022
- Handled payments and stock
  and opened the shop daily
FORMAÇÃO
English Course — ATC Language School (2023 – 2024)
IDIOMAS
Portuguese (Native), English (B2)`;
  const p = heuristicImport(cv);
  assert.equal(p.personal.name, "Joana Pereira");
  assert.equal(p.personal.email, "joana.p@mail.ie");
  assert.match(p.personal.phone, /87 765 4321/);
  assert.equal(p.personal.location, "Cork");
  assert.equal(p.ireland?.visaStatus, undefined); // "Stamp 2" no resumo é só pista, não fato
  assert.equal(p.hints.visa.value, "stamp2");
  assert.match(p.hints.visa.evidence, /Stamp 2/i);
  assert.match(p.summary, /3 anos/);
  assert.ok(p.skills.some((s) => s.name === "Latte art"));
  assert.equal(p.experience.length, 2);
  assert.deepEqual([p.experience[0].role, p.experience[0].company, p.experience[0].start, p.experience[0].end], ["Barista", "Café Central", "Jan 2023", "Present"]);
  assert.equal(p.experience[0].bullets.length, 2);
  assert.equal(p.experience[1].company, "Padaria Doce Lar");
  assert.equal(p.experience[1].bullets[0], "Handled payments and stock and opened the shop daily");
  assert.equal(p.education[0].school, "ATC Language School");
  assert.deepEqual(p.languages.map((l) => l.level), ["Native", "B2"]);
  assert.deepEqual(p.targetRoles.slice(0, 1), ["Barista"]);
});

// Anúncio sem competência reconhecível: o resumo do encaixe não diz "0 de 0 competências".
test("anúncio sem competências: resumo útil, sem 0 de 0", async () => {
  const { heuristicMatch } = await import("../src/heuristic.js");
  const m = heuristicMatch({ personal: { name: "Ana" }, targetRoles: ["Barista"], skills: ["Coffee"], experience: [{ role: "Barista", company: "Cafe", bullets: ["Made coffee"] }] },
    { title: "Sales Development Representative 2", company: "Twilio", location: "Remote - Ireland", description: "Join our team." });
  assert.doesNotMatch(m.summary, /0 de 0/);
  assert.ok(m.summary.length > 10);
});

// iPhone (26/12): o título do CV saiu “• Analysis and system development”, um item de lista (o curso) logo abaixo do nome.
test("título do CV: item de lista ou título de seção logo abaixo do nome não vira o título", () => {
  const p = heuristicImport("Lucas Ferreira\n• Análise e Desenvolvimento de Sistemas\nlucas.f@example.com | +353 83 123 4567 | Dublin\n\nExperiência\nSuporte técnico, Empresa X\n2021 - 2024\n- Atendi chamados\n");
  assert.ok(!/^[•\-*]/.test(p.personal.headline), `sem marcador: “${p.personal.headline}”`);
  assert.ok(!/Análise e Desenvolvimento/.test(p.personal.headline), "o curso não vira o título");
  assert.equal(heuristicImport("Lucas Ferreira\nIT Support Analyst\nlucas.f@example.com | Dublin\n\nExperience\nIT Support, X\n2021 - 2024\n").personal.headline, "IT Support Analyst", "título normal continua");
  const cv = heuristicTailor({ personal: { name: "Lucas", headline: "• Project Coordinator" }, summary: "Project coordinator.", skills: [{ name: "Project management" }], experience: [{ role: "Project Coordinator", company: "X", start: "2021", end: "2024", bullets: ["Managed timelines"] }] }, { title: "Project Coordinator", description: "Requirements:\n- Project management" });
  assert.ok(!/^[•\-*]/.test(cv.headline), `CV sem marcador no título: “${cv.headline}”`);
});

// "Eu tenho Excel" no CV da vaga: a competência no perfil vale para a próxima vaga que pedir, sem precisar de nada mais.
test("competência adicionada ao perfil entra no CV da próxima vaga que pede", () => {
  const job = { title: "Project Coordinator", company: "Acme", location: "Dublin", description: "Requirements:\n- Project management experience\n- Advanced Excel skills\nResponsibilities:\n- Coordinate projects" };
  const base = { personal: { name: "Lucas Ferreira", headline: "Project Coordinator" }, summary: "Project coordinator with 4 years of experience.", skills: [{ name: "Project management" }], experience: [{ role: "Project Coordinator", company: "X", start: "2021", end: "2024", bullets: ["Managed project timelines for 5 teams"] }] };
  assert.deepEqual(heuristicTailor(base, job).keywords_missing, ["Excel"]);
  const after = heuristicTailor({ ...base, skills: [...base.skills, { name: "Excel" }] }, job);
  assert.deepEqual(after.keywords_missing, []);
  assert.ok(after.skills.includes("Excel"));
});
