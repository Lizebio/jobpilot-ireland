import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeJob, cleanTitle, segmentJob, requiredLanguages, normaliseBullet, fixWords, verifyClaims, lintText, indexProfile, yearsIn, estimatePages, buildMarket, enRole,
} from "../src/jobtext.js";
import { heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport } from "../src/heuristic.js";
import { isPortuguese } from "../src/lexicon.js";
import { SAMPLE_PROFILE as mariana } from "../public/sample-profile.js";

const CSM_JOB = {
  id: "t-csm", title: "Customer Success Manager - Dublin", company: "Acme", location: "Dublin, Ireland",
  description: `About us
Acme is part of Salesforce. We go the extra mile for customers. Please express your interest below.
What you'll do
- Own a portfolio of SMB customers and drive adoption and retention
- Run onboarding for new accounts and quarterly business reviews
What we're looking for
- 2+ years of experience in customer success or account management in a SaaS company
- Experience with Zendesk or a similar ticketing tool
- Excellent communication skills
Benefits
- Health insurance, pension, Salesforce certification budget`,
};
const DE_JOB = { ...CSM_JOB, id: "t-de", title: "Customer Success Manager (German-speaking)", description: CSM_JOB.description.replace("What we're looking for\n", "What we're looking for\n- Fluent German and English are required\n") };
const COUNTER_JOB = {
  id: "t-counter", title: "Counter Assistant - Avoca Monkstown", company: "Avoca", location: "Monkstown, Co. Dublin",
  description: `We are looking for a Counter Assistant to join our food hall team.
Responsibilities
- Serve customers at the counter and the till, handling cash and card payments
- Prepare coffee and food to order and keep the counter stocked
- Follow food safety (HACCP) standards
Requirements
- Previous customer service experience in hospitality or retail
- Barista experience is an advantage
Part-time, 20 hours per week.`,
};
const JOANA_CV = `Joana Pereira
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

test("leitura da vaga ignora boilerplate e falsos positivos (part of Salesforce, go the extra mile, express interest)", () => {
  const A = analyzeJob(CSM_JOB);
  const ids = A.terms.map((t) => t.id);
  for (const no of ["salesforce", "golang", "express"]) assert.ok(!ids.includes(no), `${no} não deveria aparecer: ${ids}`);
  for (const yes of ["customer_success", "zendesk", "onboarding", "saas"]) assert.ok(ids.includes(yes), `${yes} faltando: ${ids}`);
  assert.equal(A.family, "cs");
  assert.equal(A.yearsMin, 2);
  assert.ok(A.terms.find((t) => t.id === "zendesk").required);
  assert.ok(!A.terms.find((t) => t.id === "adoption").required, "responsabilidade não é requisito");
  const seg = segmentJob(CSM_JOB.description);
  assert.ok(seg.req.length && seg.resp.length && seg.boiler.length);
});

test("títulos limpos e idiomas exigidos", () => {
  assert.equal(cleanTitle("Sales Assistant - Athlone - 16h/week"), "Sales Assistant");
  assert.equal(cleanTitle("Technical Account Manager 2 - Dublin/London"), "Technical Account Manager");
  assert.equal(cleanTitle("Customer Success Manager (French-speaking)"), "Customer Success Manager");
  const langs = requiredLanguages("Customer Success Manager (German-speaking)", []);
  assert.ok(langs.some((l) => l.lang === "german" && l.req === 2));
  assert.ok(!requiredLanguages("Support Agent", ["English is our working language; German is a plus"]).some((l) => l.lang === "german" && l.req === 2));
});

test("match: vaga certa alta, idioma exigido que falta derruba a nota", () => {
  const ok = heuristicMatch(mariana, CSM_JOB);
  assert.ok(ok.match_score >= 70, String(ok.match_score));
  assert.ok(ok.keywords_matched.includes("Zendesk"));
  assert.ok(!ok.keywords_matched.includes("Salesforce"));
  const de = heuristicMatch(mariana, DE_JOB);
  assert.ok(de.match_score <= 20, String(de.match_score));
  assert.deepEqual(de.languages_missing, ["german"]);
  assert.ok(de.blockers.includes("language"));
});

test("perfil importado em português: match bom com vaga de balcão e CV sem português", () => {
  const joana = heuristicImport(JOANA_CV);
  const m = heuristicMatch(joana, COUNTER_JOB);
  assert.ok(m.match_score >= 60, String(m.match_score));
  const cv = heuristicTailor(joana, COUNTER_JOB);
  const all = [cv.headline, cv.summary, ...cv.skills, ...cv.experience.flatMap((e) => [e.role, ...e.bullets])];
  for (const s of all) assert.ok(!isPortuguese(s), `português no CV: ${s}`);
  assert.ok(cv.experience.some((e) => /assistant/i.test(e.role)), "cargo traduzido");
  assert.ok(cv.changes.some((c) => c.kind === "title_translated"));
  assert.ok(verifyClaims(cv, joana, { job: COUNTER_JOB }).ok);
  const letter = heuristicLetter(joana, COUNTER_JOB);
  assert.ok(!/atendente/i.test(letter.body));
  assert.ok(verifyClaims(letter.body, joana, { job: COUNTER_JOB }).ok, JSON.stringify(verifyClaims(letter.body, joana, { job: COUNTER_JOB }).issues));
});

test("CV adaptado: verdadeiro, até 2 páginas e item do banco nunca vai para um emprego", () => {
  const cv = heuristicTailor(mariana, CSM_JOB);
  assert.ok(verifyClaims(cv, mariana, { job: CSM_JOB }).ok);
  assert.ok(estimatePages(cv) <= 2.05);
  const bank = (mariana.knowledgeBank || []).map((b) => b.text);
  for (const e of cv.experience) for (const b of e.bullets) assert.ok(!bank.includes(b), `item do banco no emprego: ${b}`);
  assert.ok(cv.experience[0].bullets.length >= 3);
  assert.ok(Array.isArray(cv.additional));
});

test("carta: concreta, curta, em inglês, sem clichê e sem inventar", () => {
  const l = heuristicLetter(mariana, CSM_JOB);
  assert.match(l.subject, /^Application: Customer Success Manager – /);
  assert.match(l.body, /^Dear Hiring Manager,/);
  assert.match(l.body, /Kind regards,\n/);
  const n = l.body.split(/\s+/).length;
  assert.ok(n >= 80 && n <= 300, String(n));
  assert.ok(verifyClaims(l.body, mariana, { job: CSM_JOB }).ok);
  assert.ok(!lintText(l.body, { kind: "letter" }).some((f) => f.severity === "high"));
  assert.ok(!/passionate|dynamic|team player/i.test(l.body));
});

test("verificador de fatos pega número, ferramenta e cargo inventados", () => {
  const v = verifyClaims("At PayFlow, I managed 55 clients using HubSpot. I worked as a Head of Sales at PayFlow.", mariana);
  const kinds = v.issues.map((i) => i.kind);
  assert.ok(!v.ok);
  assert.ok(kinds.includes("number") && kinds.includes("skill") && kinds.includes("title"), JSON.stringify(v.issues));
  assert.ok(verifyClaims("I speak English (C1, IELTS 7.5). I hold Stamp 1G permission.", mariana).ok);
});

test("itens e inglês: verbo de ação, tempo verbal, falsos cognatos, grafia britânica", () => {
  assert.equal(normaliseBullet("Responsible for handling customer complaints", { current: false }).text, "Handled customer complaints");
  assert.equal(normaliseBullet("helping customers with their orders", { current: false }).text, "Helped customers with their orders");
  assert.equal(normaliseBullet("Attend customers in the shop", { current: true }).text, "Serve customers in the shop");
  const f = fixWords("Organized events and have experience in attending clients.");
  assert.match(f.text, /Organised/);
  assert.match(f.text, /serving clients/);
  assert.ok(lintText("I am passionate about customer service and a team player.", { kind: "letter" }).some((x) => x.id === "eng.cliche"));
  assert.ok(lintText("Atendi clientes no balcão e organizei o estoque da loja.", { kind: "cv" }).some((x) => x.id === "eng.pt"));
});

test("anos de experiência por área e tradução de cargos", () => {
  const P = indexProfile(mariana, { today: new Date("2026-12-01") });
  const all = yearsIn(P, {}), cs = yearsIn(P, { fam: "cs", strict: true });
  assert.ok(all.exact && all.years >= cs.years && cs.years > 0);
  assert.equal(enRole("Vendedora"), "Sales Assistant");
  assert.equal(enRole("Barista"), null);
});

test("mercado: palavras mais pedidas por família", () => {
  const jobs = Array.from({ length: 6 }, (_, i) => ({ ...CSM_JOB, id: `m${i}` }));
  const mk = buildMarket(jobs);
  assert.ok(mk.families.cs.n === 6);
  assert.ok(mk.families.cs.terms.some((t) => t.id === "zendesk" && t.df === 1));
});
