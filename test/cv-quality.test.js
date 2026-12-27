// Qualidade do CV e da carta em 11 vagas reais (hotelaria, cozinha, limpeza, logística, varejo, segurança, CS, dados, TI, escritório, vendas):
// sem travessão, sem palavras de “texto de IA”, carta de 150 a 220 palavras, título e resumo coerentes, PDF sem marca de gerador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heuristicTailor, heuristicLetter, heuristicMatch } from "../src/heuristic.js";
import { qualityGate, reviewCV, applyFixes } from "../src/review.js";
import { aiStyle, humanise, normaliseText, verifyClaims, lintText, estimatePages } from "../src/jobtext.js";
import { isPortuguese } from "../src/lexicon.js";
import { answerQuestion } from "../src/answers.js";
import { cvPdfBytes, letterPdfBytes } from "../public/cv-pdf.js";
import { cvPdf } from "../src/pdf.js";
import { renderCV, renderLetter } from "../src/render.js";
import { SAMPLE_PROFILE as mariana } from "../public/sample-profile.js";

const JOBS = JSON.parse(readFileSync(new URL("./fixtures/cv-import/jobs-11.json", import.meta.url), "utf8"));
const OUT = JOBS.map((job) => ({ job, cv: heuristicTailor(mariana, job), letter: heuristicLetter(mariana, job) }));
const cvText = (cv) => [cv.headline, cv.summary, ...cv.skills, ...cv.experience.flatMap((e) => [e.role, e.company, ...e.bullets]),
  ...cv.additional.map((a) => a.text), ...cv.projects.map((p) => `${p.name} ${p.description}`), ...cv.education.map((e) => `${e.degree} ${e.school}`), ...cv.certifications, ...cv.languages].join("\n");
const wc = (s) => s.split(/\s+/).filter(Boolean).length;

test("11 vagas: nenhum travessão longo no CV nem na carta", () => {
  for (const { job, cv, letter } of OUT) {
    assert.ok(!/\u2014/.test(cvText(cv)), `CV com travessão: ${job.title}`);
    assert.ok(!/\u2014/.test(letter.body + letter.subject), `carta com travessão: ${job.title}`);
  }
});

test("11 vagas: nenhuma expressão de texto de IA (clichê, verbo pomposo, final “…, ensuring”)", () => {
  for (const { job, cv, letter } of OUT) {
    const hits = [...aiStyle(cvText(cv)), ...aiStyle(letter.body)].map((h) => h.excerpt);
    assert.deepEqual(hits, [], `${job.title}: ${hits.join(", ")}`);
    const lint = lintText(letter.body, { kind: "letter", job }).filter((f) => ["high", "medium"].includes(f.severity) && f.id !== "letter.copy");
    assert.deepEqual(lint.map((f) => f.id), [], `${job.title}: ${lint.map((f) => f.title_pt).join("; ")}`);
  }
});

test("11 vagas: carta entre 150 e 220 palavras, com fatos verificáveis e ligação com o anúncio", () => {
  for (const { job, letter } of OUT) {
    const n = wc(letter.body);
    assert.ok(n >= 150 && n <= 220, `${job.title}: ${n} palavras`);
    assert.match(letter.body, /^Dear Hiring Manager,\n\n/);
    assert.match(letter.body, /\n\nKind regards,\nMariana Costa$/);
    assert.ok(verifyClaims(letter.body, mariana, { job }).ok, `${job.title}: ${JSON.stringify(verifyClaims(letter.body, mariana, { job }).issues)}`);
    assert.ok(!/my last job|At my last/i.test(letter.body));
    assert.equal(letter.meta.words, n);
  }
  // A carta de vagas da área liga a vaga a uma prova real.
  for (const id of ["gh-intercom-8289272", "gh-okta-8300397", "sr-Aramark-3743990017508326"]) assert.ok(OUT.find((o) => o.job.external_id === id).letter.meta.proofs >= 1, id);
});

test("11 vagas: título e resumo coerentes (inglês, sem repetição, anos iguais em todas as versões)", () => {
  const years = new Set();
  for (const { job, cv } of OUT) {
    assert.ok(cv.headline && cv.headline.length <= 100, `${job.title}: título “${cv.headline}”`);
    const parts = cv.headline.split("|").map((s) => s.trim().toLowerCase());
    assert.equal(new Set(parts).size, parts.length, `título repetido: ${cv.headline}`);
    assert.ok(!isPortuguese(cv.headline) && !isPortuguese(cv.summary));
    const n = wc(cv.summary);
    assert.ok(n >= 12 && n <= 110, `${job.title}: resumo com ${n} palavras`);
    for (const m of cv.summary.matchAll(/(\d+) years?\b/g)) years.add(m[1]);
    assert.ok(verifyClaims(cv, mariana, { job }).ok, job.title);
    assert.ok(cv.sections.length >= 5 && cv.sections[0] === "summary", job.title);
  }
  assert.ok(years.size <= 1, `anos diferentes entre versões: ${[...years]}`);
});

test("CV sob medida muda por tipo de vaga: 1 página e certificados no alto para vagas de mão na massa", () => {
  const kp = OUT.find((o) => o.job.title === "Kitchen Porter").cv;
  const csm = OUT.find((o) => o.job.external_id === "gh-intercom-8289272").cv;
  assert.equal(kp.archetype, "hands");
  assert.ok(estimatePages(kp) <= 1.1, `KP com ${estimatePages(kp)} páginas`);
  assert.ok(kp.sections.indexOf("certifications") < kp.sections.indexOf("experience"));
  assert.ok(kp.skills.includes("Manual Handling") && !kp.skills.includes("SQL"), kp.skills.join());
  assert.equal(csm.archetype, "client");
  assert.ok(csm.skills.includes("Zendesk"));
  assert.notDeepEqual(kp.skills, csm.skills);
});

test("cartas diferentes para pessoas diferentes na mesma vaga, sempre iguais para a mesma pessoa", () => {
  const joana = structuredClone(mariana);
  joana.personal.email = "joana.silva@example.com";
  let sameOpen = 0;
  for (const { job, letter } of OUT) {
    assert.equal(heuristicLetter(mariana, job).body, letter.body, "determinística");
    const other = heuristicLetter(joana, job).body;
    if (other.split("\n\n")[1].split(". ")[0] === letter.body.split("\n\n")[1].split(". ")[0]) sameOpen++;
  }
  assert.ok(sameOpen <= 4, `mesma abertura em ${sameOpen} de 11`);
});

test("portão: vaga de outra área bloqueia com código off_field; vaga da área passa", () => {
  const swe = OUT.find((o) => o.job.external_id === "gh-squarespace-8378691");
  const g = qualityGate({ profile: mariana, ...swe });
  assert.ok(g.blockers.some((b) => b.code === "off_field"), JSON.stringify(g.blockers));
  const csm = OUT.find((o) => o.job.external_id === "gh-intercom-8289272");
  assert.equal(qualityGate({ profile: mariana, ...csm }).ok, true);
  // Trabalho fora do CV na mesma área (barista) libera a vaga de atendimento em café.
  const foh = OUT.find((o) => o.job.external_id === "sr-Aramark-3743990017508326");
  assert.ok(!qualityGate({ profile: mariana, ...foh }).blockers.some((b) => b.code === "off_field"));
});

test("encaixe: vaga de gerente para estudante Stamp 2 com inglês B1 fica baixa; Stamp 2 prefere meio período", () => {
  const student = { personal: { name: "Ana", email: "a@example.com" }, ireland: { visaStatus: "stamp2" }, targetRoles: ["Sales Assistant"],
    languages: [{ name: "Portuguese", level: "Native" }, { name: "English", level: "Intermediate (B1)" }],
    experience: [{ role: "Sales Assistant", company: "Renner", start: "Jan 2022", end: "Dec 2023", bullets: ["Sold clothes and hit the monthly sales target 8 times"] }] };
  const mgr = heuristicMatch(student, { title: "Sales Manager, CEE", company: "Stripe", location: "Dublin", description: "Lead a sales team across Central and Eastern Europe. Excellent English communication skills. Sales targets, pipeline, CRM. Full-time." });
  assert.ok(mgr.match_score <= 25, `nota ${mgr.match_score}`);
  assert.ok(mgr.seniority_gap && mgr.blockers.includes("english_level"));
  const pt = heuristicMatch(student, { title: "Sales Assistant", company: "Shop", location: "Dublin", description: "Part-time sales assistant, 15 hours per week. Customer service, tills, sales targets." });
  const ft = heuristicMatch(student, { title: "Sales Assistant", company: "Shop", location: "Dublin", description: "Sales assistant, 39 hours per week, permanent. Customer service, tills, sales targets." });
  assert.ok(pt.match_score > ft.match_score, `${pt.match_score} vs ${ft.match_score}`);
});

test("revisão: resumo com cara de IA perde nota, ganha sugestão só com fatos e correções seguras", () => {
  const ai = structuredClone(mariana);
  ai.summary = "Results-oriented and detail-driven Customer Success professional with a proven ability to drive client satisfaction — combining strategic thinking, data-driven insights, and a customer-centric mindset to deliver exceptional outcomes in fast-paced environments.";
  ai.experience[0].bullets[0] = "Spearheaded onboarding for 12 new enterprise accounts, leveraging best-in-class tools.";
  const r = reviewCV({ profile: ai });
  const base = reviewCV({ profile: mariana });
  assert.ok(r.score <= 84 && r.score < base.score, `${r.score} vs ${base.score}`);
  const f = r.findings.find((x) => x.id === "eng.ai_style" && x.path === "summary");
  assert.equal(f.severity, "high");
  assert.ok(f.suggestion && !aiStyle(f.suggestion).length, f.suggestion);
  const b = r.findings.find((x) => x.id === "eng.ai_style" && x.path === "experience.0.bullets.0");
  assert.equal(b.autofix.to, "Led onboarding for 12 new enterprise accounts, using tools.");
  const fixed = applyFixes(ai, [b.autofix]);
  assert.equal(fixed.experience[0].bullets[0], b.autofix.to);
  // O CV gerado desse perfil não carrega o resumo de IA.
  const cv = heuristicTailor(ai, OUT[3].job);
  assert.ok(!aiStyle(cv.summary).length, cv.summary);
});

test("limpeza de texto: travessão, espaços invisíveis e trocas seguras", () => {
  assert.equal(normaliseText("Led the team \u2014 8 people\u00a0and\u200b more"), "Led the team, 8 people and more");
  assert.equal(normaliseText("Jan 2020 \u2013 Present"), "Jan 2020 \u2013 Present");
  assert.equal(humanise("Leveraged SQL in order to cut costs on a daily basis.").text, "Used SQL to cut costs daily.");
});

test("respostas de formulário também saem limpas (sem travessão nem fallback “my last job”)", () => {
  const csm = OUT.find((o) => o.job.external_id === "gh-intercom-8289272");
  for (const label of ["Why do you want to work at Intercom?", "Describe your experience with customer onboarding"]) {
    const a = answerQuestion({ label, type: "textarea" }, mariana, csm.job, csm.letter);
    const text = typeof a?.answer === "string" ? a.answer : "";
    assert.ok(text && !/\u2014|my last job/i.test(text) && !aiStyle(text).length, `${label}: ${text}`);
  }
});

test("PDF do navegador e do servidor: título e autor da pessoa, sem Producer/Creator", async () => {
  const { cv, letter } = OUT[3];
  const latin = (b) => Buffer.from(b).toString("latin1");
  const b = latin(cvPdfBytes(cv, mariana)), l = latin(letterPdfBytes(letter, mariana)), s = latin(await cvPdf(cv, mariana));
  for (const [raw, title] of [[b, "Mariana Costa CV"], [l, "Mariana Costa Cover Letter"], [s, "Mariana Costa CV"]]) {
    assert.ok(!/\/Producer|\/Creator|StampWise|PDFKit/.test(raw), "sem marca de gerador");
    assert.ok(raw.includes("/Author") && raw.includes("/Title"), "título e autor");
    if (raw !== s) assert.ok(raw.includes(`/Title (${title})`), title);
  }
  // Layout fixo por pessoa, sempre de uma coluna: muda a fonte, nunca a estrutura.
  const other = { ...cv, layout: { variant: 1 } };
  assert.match(latin(cvPdfBytes(other, mariana)), /\/BaseFont \/Times-Roman/);
  assert.ok(!/\u2014/.test(renderCV(cv, mariana) + renderLetter(letter, mariana, OUT[3].job)));
});

test("carreira de outra área + trabalho da área fora do CV: CV e carta começam pelo barista", () => {
  for (const title of ["Kitchen Porter", "Front of House General Assistant"]) {
    const { cv, letter } = OUT.find((o) => o.job.title === title);
    assert.match(cv.headline, /^Barista and front-of-house experience \| HACCP \| Manual Handling/, cv.headline);
    assert.match(cv.summary, /^Part-time barista experience during my MSc/, cv.summary);
    assert.ok(cv.sections.indexOf("additional") < cv.sections.indexOf("experience"));
    assert.equal(cv.additional[0].kind, "relevant");
    const [first, second] = letter.body.split("\n\n").slice(1);
    assert.match(first, /barista/i);
    assert.ok(!/PayFlow/.test(first), `o emprego atual vem depois: ${first}`);
    assert.match(second, /PayFlow/);
  }
});

test("frases do trabalho fora do CV no tempo verbal certo; detalhe do anúncio só seguido da prova", () => {
  for (const { job, letter } of OUT) {
    assert.ok(!/Away from my day job|Alongside my main job, I worked|I worked as a barista part-time during the MSc/.test(letter.body), job.title);
    const m = letter.body.match(/(The ad mentions|I see the job involves|I noticed the role includes)[^.]*\.\s+([^.]*)\./);
    if (m) assert.match(m[2], /^(At |During |I |As )/, `${job.title}: detalhe sem prova logo depois`);
  }
  const kp = OUT.find((o) => o.job.title === "Kitchen Porter").letter.body;
  assert.match(kp, /During my MSc I worked part-time as a barista, which included cash handling and HACCP training\.|I worked part-time as a barista while studying for my MSc, which included cash handling and HACCP training\./);
});

// ---------- Rodada 4 (recrutador) ----------
import { draftEnglish, draftEnglishBullets, applyDrafts } from "../src/review.js";
import { heuristicImport } from "../src/heuristic.js";
import { hashStr } from "../src/jobtext.js";

test("verifyClaims: distrito postal de Dublin não é número inventado", () => {
  const p = { personal: { name: "R", location: "Dublin 2, Ireland" }, experience: [{ role: "Engineer", company: "X", bullets: ["Built APIs"] }] };
  for (const s of ["I'm based in Dublin 2.", "I live in Dublin 15 and can start now.", "I am based in Dublin 6W."]) assert.equal(verifyClaims(s, p).ok, true, s);
  assert.equal(verifyClaims("I served 400 customers a day.", p).ok, false);
});

test("licença obrigatória que o perfil não mostra limita a nota e bloqueia; com a licença, não", () => {
  const mark = { personal: { name: "Mark", email: "m@x.ie", phone: "+353861112233" }, ireland: { counties: ["Meath"] }, skills: ["Manual handling"],
    experience: [{ role: "Warehouse Operative", company: "DHL", start: "Jun 2021", end: "Present", bullets: ["Picked and packed over 300 orders per shift using RF scanners"] }] };
  const job = { title: "HGV Driver - C2", company: "U Value", location: "Dunshaughlin, County Meath", description: "Requirements\n• Hold a C1 or C2 valid licence\n• Manual handling\n• Deliver insulation to sites across Leinster" };
  const m = heuristicMatch(mark, job);
  assert.ok(m.match_score <= 35, String(m.match_score));
  assert.ok(m.blockers.includes("licence") && /caminhão/.test(m.summary));
  assert.ok(qualityGate({ profile: mark, job, cv: heuristicTailor(mark, job), letter: null }).blockers.some((b) => b.code === "licence"));
  const withLic = { ...mark, certifications: ["Rigid truck licence (C)"] };
  assert.ok(!heuristicMatch(withLic, job).blockers.includes("licence"));
  // "an advantage" não é exigência
  assert.ok(!heuristicMatch(mark, { ...job, title: "Delivery Driver", description: "Requirements\n• C licence an advantage\n• Manual handling" }).blockers.includes("licence"));
  // Cargo de outra área com a mesma palavra ("coordinator") não passa de 50
  const bruna = { personal: { name: "B" }, experience: [{ role: "Front Desk Receptionist", company: "Hotel", start: "2023", end: "Present", bullets: ["Checked in 90 guests a day"] }] };
  assert.ok(heuristicMatch(bruna, { title: "BIM Coordinator", company: "D", description: "Revit, Navisworks, BIM models for MEP projects." }).match_score <= 50);
});

test("cartas: sem frase de fábrica repetida e fecho variado", () => {
  const people = Array.from({ length: 12 }, (_, i) => ({ personal: { name: `P${i}`, email: `p${i}@x.ie` }, ireland: { visaStatus: "stamp4" },
    experience: [{ role: "Barista", company: `Cafe ${i}`, start: "2023", end: "Present", bullets: [`Served ${200 + i} customers a day`, "Kept HACCP records"] }] }));
  const job = { title: "Barista", company: "Bewley's", location: "Dublin", description: "We need a barista to serve customers and make coffee. Food safety." };
  const closes = new Map();
  for (const p of people) {
    const b = heuristicLetter(p, job).body;
    assert.doesNotMatch(b, /The job is close to what I do now|This is the kind of work I do now|My experience covers/);
    const last = b.split("\n\n").slice(-2, -1)[0].split(/(?<=[.!?])\s+/).slice(-2).join(" ");
    closes.set(last, (closes.get(last) || 0) + 1);
  }
  assert.ok(Math.max(...closes.values()) <= 4, JSON.stringify([...closes]));
  const c = {}; for (let i = 0; i < 800; i++) { const k = hashStr(`p${i}|j|close`) % 8; c[k] = (c[k] || 0) + 1; }
  assert.ok(Object.values(c).every((n) => n > 60), JSON.stringify(c));
});

test("Europass em uma linha mantém o idioma; KEY SKILLS nunca com 1 item; 'recent' só no emprego mais novo", () => {
  const r = heuristicImport("Pedro Alves\npedro@x.com\nLanguage skills\nMother tongue(s): Portuguese\nOther language(s): English: Listening B2, Reading B2, Spoken production B1, Writing B1");
  assert.deepEqual((r.profile || r).languages.map((l) => l.name), ["Portuguese", "English"]);
  const pedro = { personal: { name: "Pedro" }, skills: ["HACCP"], experience: [
    { role: "Chef de Partie", company: "The Shelbourne", start: "May 2023", end: "Present", bullets: ["Kept HACCP records and allergen checks"] },
    { role: "Cook", company: "Fasano", start: "Jan 2017", end: "Mar 2023", bullets: ["Prepared mise en place for a 90-seat Italian restaurant"] }] };
  const cv = heuristicTailor(pedro, { title: "Chef de Partie", company: "Hotel", description: "Chef de partie for our restaurant. Mise en place, HACCP." });
  assert.ok(cv.skills.length !== 1, JSON.stringify(cv.skills));
  assert.doesNotMatch(cv.summary, /Recent work at Fasano/);
});

test("rascunho em inglês dos bullets em português: só tradução, nada novo; tradução certeira entra sozinha no CV", () => {
  const cases = [["Preparava cerca de 250 bebidas por turno", "Prepared around 250 drinks per shift"], ["Abertura e fechamento de caixa", "Opened and closed the till"],
    ["Atendia clientes e organizava a vitrine", "Served customers and organised the window display"], ["Batia a meta de vendas todo mês", "Hit the sales target every month"],
    ["Reduzi o tempo de espera em 20%", "Reduced waiting time by 20%"], ["Gerenciei redes sociais da empresa com 10 mil seguidores", "Managed social media of the company with 10,000 followers"]];
  for (const [pt, en] of cases) { const r = draftEnglish(pt); assert.equal(r.en, en); assert.equal(r.confidence, 1); }
  const odd = draftEnglish("Fiz um vitrinismo maravilhoso na Zara");
  assert.ok(odd.unknown.length > 0 && odd.confidence < 1);
  if (odd.en) assert.match(odd.en, /\[/);
  // Números do rascunho são os mesmos do original
  const r = draftEnglish("Atendia até 200 clientes por dia no caixa");
  assert.deepEqual(r.en.match(/\d+/g), ["200"]);
  const ana = { personal: { name: "Ana" }, experience: [{ role: "Barista", company: "Starbucks", start: "2021", end: "2023", bullets: ["Preparava cerca de 250 bebidas por turno", "Served 50 tables"] }] };
  const d = draftEnglishBullets(ana);
  assert.equal(d.length, 1); assert.equal(d[0].path, "experience.0.bullets.0");
  // Todas as palavras conhecidas: entra no CV já em inglês, sem a pessoa precisar aceitar; o perfil não muda.
  assert.ok(heuristicTailor(ana, null).experience[0].bullets.includes("Prepared around 250 drinks per shift"), "tradução certeira entra sozinha");
  assert.equal(ana.experience[0].bullets[0], "Preparava cerca de 250 bebidas por turno");
  // Com palavra sem tradução, fica fora (nada de chute no CV).
  const odd2 = { ...ana, experience: [{ ...ana.experience[0], bullets: ["Fiz um vitrinismo maravilhoso na Zara", "Served 50 tables"] }] };
  assert.ok(!heuristicTailor(odd2, null).experience[0].bullets.some((b) => /vitrinismo|Zara/.test(b)));
  const ok = applyDrafts(ana, [{ path: d[0].path, en: d[0].en }, { path: "experience.0.bullets.1", en: "Atendia mesas" }, { path: "experience.0.bullets.0", en: "[x]" }]);
  assert.equal(ok.experience[0].bullets[0], "Prepared around 250 drinks per shift");
  assert.equal(ok.experience[0].bullets[1], "Served 50 tables");
  assert.equal(ana.experience[0].bullets[0], "Preparava cerca de 250 bebidas por turno", "não muta o original");
  assert.ok(heuristicTailor(ok, null).experience[0].bullets.some((b) => /250 drinks/.test(b)));
});
