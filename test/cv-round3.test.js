// Motor de CV e carta, rodada 3 (recrutador irlandês): 8 perfis reais x vagas do feed.
// Importação que não perde empresa nem carteira, formação inteira, carta sem inglês errado, sem bloqueio falso, rascunho PT→EN de trabalhos de entrada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicTailor, heuristicLetter, heuristicImport } from "../src/heuristic.js";
import { cleanTitle, draftEnglish, verifyClaims } from "../src/jobtext.js";
import { answerQuestion } from "../src/answers.js";
import { reviewCV } from "../src/review.js";

const job = (title, company, description, extra = {}) => ({ id: `t-${title}-${company}`, title, company, location: "Dublin", description, ...extra });
const withIE = (p, ire = {}) => ({ ...p, ireland: { visaStatus: "stamp4", ...ire } });

const DRIVER = `Marcos Silva
Clondalkin, Dublin 22 | 087 555 1212 | marcos.silva@example.com

Experience
Van Driver / Warehouse Operative | DPD Ireland, Clondalkin | Apr 2023 – Present
- Deliver 90-110 parcels a day on multi-drop routes in Dublin 12, 22 and 24
- Picking and packing orders in the warehouse on Saturdays
Warehouse Operative | Mercado Livre, Cajamar (São Paulo) | Jan 2019 – Dec 2022
- Picked around 300 items per shift with 99.8% accuracy

Licences and training
Full Irish Driving Licence (Category B), clean
Counterbalance Forklift Licence (RTITB, 2023)
Safe Pass (2024)

Languages
Portuguese (native), English (intermediate)`;

const ACCOUNTANT = `Paulo Henrique Costa
Rathmines, Dublin 6 | +353 86 777 3344 | paulo.costa@example.com

Experience
Accounts Assistant — Grant Thornton Ireland (outsourcing), Dublin | Oct 2023 – Present
- Prepare month-end journals and balance sheet reconciliations for 6 SME clients
Senior Accounting Analyst — Ambev, São Paulo | Mar 2018 – Aug 2023
- Led the month-end close for 3 legal entities in SAP FI, closing in 5 working days

Education
Bachelor's degree in Accounting (Ciências Contábeis), Universidade de São Paulo, 2017
ACCA – 9 of 13 exams passed (in progress)

Skills
Month-end close, Reconciliations, SAP FI, Excel (VBA, pivot tables), Xero

Languages
Portuguese (native), English (C1)`;

const HCA = `Fernanda Alves
Navan, Co. Meath · 085 123 4567 · fernanda.alves@example.com

Summary
Healthcare Assistant with QQI Level 5 in Healthcare Support and 3 years of experience in nursing homes in Ireland. Caring and reliable.

Experience
Healthcare Assistant, Beechwood Nursing Home, Navan (Jun 2023 – Present)
- Provide personal care to 12 residents per shift, including washing, dressing and feeding
- Use hoists and slide sheets for safe moving and handling

Education
QQI Level 5 Major Award in Healthcare Support (5M4339), Navan College of FE, 2023
Técnico em Enfermagem, ETEC Campinas, 2018

Training
Garda vetted (2023)

Languages
Portuguese (native), English (B2)

Driving licence
Full Irish driving licence (B)`;

test("importação: empresa com nome de lugar e cargo com barra não somem", () => {
  const d = heuristicImport(DRIVER);
  assert.equal(d.experience[0].role, "Van Driver / Warehouse Operative");
  assert.equal(d.experience[0].company, "DPD Ireland, Clondalkin");
  assert.equal(d.experience[1].company, "Mercado Livre");
  assert.equal(d.experience[1].location, "Cajamar (São Paulo)");
  const a = heuristicImport(ACCOUNTANT);
  assert.equal(a.experience[0].company, "Grant Thornton Ireland (outsourcing)");
  assert.equal(a.experience[0].location, "Dublin");
  // Continua certo o que já funcionava: lugar sozinho é local, não empresa.
  const b = heuristicImport("Ana Silva\nana@x.com\nExperience\nBarista | Dublin, Ireland | Jan 2020 - Present\n• Served 200 customers a day\n");
  assert.equal(b.experience[0].company, "");
  assert.equal(b.experience[0].location, "Dublin, Ireland");
});

test("importação: carteiras e cursos vão para certificações, não para o emprego nem para idiomas", () => {
  const d = heuristicImport(DRIVER);
  assert.ok(d.certifications.some((c) => /Forklift Licence/.test(c)) && d.certifications.some((c) => /Safe Pass/.test(c)), JSON.stringify(d.certifications));
  assert.ok(!d.experience.some((e) => e.bullets.some((b) => /Licence|Safe Pass/.test(b))), JSON.stringify(d.experience));
  const h = heuristicImport(HCA);
  assert.ok(!h.languages.some((l) => /driving/i.test(l.name)), JSON.stringify(h.languages));
  assert.ok(h.certifications.some((c) => /driving licence/i.test(c)));
});

test("importação: formação inteira (QQI, Técnico em, nome original entre parênteses) e competência com parênteses", () => {
  const h = heuristicImport(HCA);
  assert.equal(h.education[0].degree, "QQI Level 5 Major Award in Healthcare Support (5M4339)");
  assert.equal(h.education[1].degree, "Técnico em Enfermagem");
  assert.ok(!h.skills.some((s) => /^(nursing|qqi|healthcare assistant)$/i.test(s.name)), JSON.stringify(h.skills));
  const cv = heuristicTailor(withIE(h), job("Healthcare Assistant", "Liquid Personnel", "Relevant qualifications (QQI Level 5 or equivalent). Car driver preferred. Providing personal care."));
  assert.ok(cv.education.some((e) => e.degree === "Technical diploma in Nursing"), JSON.stringify(cv.education));
  assert.ok(cv.skills.includes("Moving and Handling") && cv.skills.includes("Personal Care"), JSON.stringify(cv.skills));
  const a = heuristicImport(ACCOUNTANT);
  assert.ok(a.skills.some((s) => s.name === "Excel (VBA, pivot tables)"), JSON.stringify(a.skills));
  assert.ok(!a.skills.some((s) => /^(Excel \(VBA|pivot tables\))$/.test(s.name)));
  const acv = heuristicTailor(withIE(a, { visaStatus: "stamp1g" }), job("Client Accountant", "IQ-EQ", "Month-end close, reconciliations, ACCA qualified or part-qualified."));
  assert.ok(acv.education.some((e) => e.degree === "Bachelor's degree in Accounting"), JSON.stringify(acv.education));
});

test("CV: competências com o mesmo estilo de maiúsculas", () => {
  const p = withIE({ personal: { name: "Camila R", email: "c@x.com", phone: "+353 83 000 0000", location: "Dublin 15" }, skills: ["Visual merchandising", "stock control", "cash handling", "Customer Service"],
    experience: [{ role: "Sales Assistant", company: "Penneys", start: "Mar 2024", end: "Present", bullets: ["Served around 150 customers per shift at the tills"] }] });
  const cv = heuristicTailor(p, job("Sales Assistant", "JYSK", "Retail sales assistant. Stock control, cash handling, visual merchandising, customer service."));
  for (const s of cv.skills) assert.match(s, /^[A-Z0-9]/, JSON.stringify(cv.skills));
  assert.ok(cv.skills.includes("Stock Control") && cv.skills.includes("Cash Handling"), JSON.stringify(cv.skills));
});

test("carta: Garda vetting, ACCA em andamento, QQI pedida, carteira e empresa sem repetir o bairro", () => {
  const h = withIE(heuristicImport(HCA));
  const L = heuristicLetter(h, job("Healthcare Assistant - Disabilities", "Liquid Personnel", "Providing personal care to service users. Relevant qualifications (QQI Level 5 or equivalent). Car driver preferred.", { location: "Navan" }));
  assert.ok(!/vetted training/i.test(L.body), L.body);
  assert.match(L.body, /I was Garda vetted in 2023\./);
  assert.match(L.body, /QQI Level 5 Major Award in Healthcare Support/);
  assert.match(L.body, /a full Irish driving licence/);
  assert.ok(!/Beechwood Nursing Home, Navan,/.test(L.body), L.body);
  const a = withIE(heuristicImport(ACCOUNTANT), { visaStatus: "stamp1g" });
  for (const t of ["Client Accountant - Funds", "Accounts Payable Specialist", "Senior Financial Accountant"]) {
    const La = heuristicLetter(a, job(t, "IQ-EQ", "Month-end close, reconciliations, accounts payable. ACCA qualified or part-qualified."));
    assert.ok(!/completed an? ACCA|ACCA at /i.test(La.body), La.body);
    assert.ok(!/a outsourcing/.test(La.body), La.body);
    if (/ACCA/.test(La.body)) assert.match(La.body, /part-way through the ACCA qualification \(9 of 13 exams passed\)/);
  }
  const d = withIE(heuristicImport(DRIVER));
  const Ld = heuristicLetter(d, job("Warehouse Op / Van Driver - Celbridge", "REXEL", "Van driver. Full clean driving licence essential. Picking and packing orders accurately. Forklift licence. Manual handling."));
  assert.match(Ld.body, /a full, clean Irish driving licence/);
  assert.ok(!/in DPD Ireland|the Full Irish/.test(Ld.body), Ld.body);
});

test("título: sigla fica em maiúscula e barra com espaço certo", () => {
  assert.equal(cleanTitle("BARISTA/FOH", "Aramark"), "Barista/FOH");
  assert.equal(cleanTitle("Catering Assistant/ Barista", "Aramark"), "Catering Assistant / Barista");
});

test("conferência de fatos: sem bloqueio falso, e número inventado continua bloqueado", () => {
  const eng = { personal: { name: "R" }, experience: [{ role: "Software Engineer", company: "Intercom", start: "Feb 2023", end: "Present", bullets: ["Cut p99 latency of the invoices API from 800 ms to 220 ms"] }] };
  assert.ok(verifyClaims("In my current job I cut p99 latency of the invoices API from 800 ms to 220 ms.", eng).ok);
  const bar = { personal: { name: "L" }, experience: [{ role: "Barista", company: "3fe Coffee", start: "Sep 2021", end: "Present", bullets: ["Served around 400 customers on Saturdays"] }, { role: "Waiter", company: "Outback", start: "Jan 2019", end: "Jul 2021", bullets: [] }] };
  assert.ok(verifyClaims({ summary: "Barista with 5 years in hospitality roles." }, bar).ok);
  const kp = { personal: { name: "J" }, experience: [{ role: "Auxiliar de cozinha", company: "Restaurante Sabor", bullets: ["Washed dishes, pots and pans"] }] };
  assert.ok(verifyClaims({ summary: "Kitchen Assistant. Available to start immediately." }, kp).ok);
  const ret = { personal: { name: "C" }, experience: [{ role: "Sales Assistant", company: "Penneys", bullets: ["Served customers"] }] };
  assert.ok(verifyClaims("I'd like to be considered for the Sales Assistant position at Kurt Geiger in Brown Thomas Cork.", ret, { job: { title: "Sales Assistant, Brown Thomas, Cork", company: "Kurt Geiger", description: "" } }).ok);
  assert.ok(!verifyClaims("At Penneys, I served 500 customers a day.", ret).ok);
});

test("rascunho em inglês: frases de cozinha, cuidado, armazém e loja sem palavra solta", () => {
  const want = {
    "Lavava louça e panelas": "Washed dishes, pots and pans",
    "Limpava a cozinha no fechamento": "Cleaned the kitchen at closing time",
    "Ajudava a descarregar as entregas de fornecedores": "Helped unload supplier deliveries",
    "Cuidava de 6 idosos por turno, com banho, alimentação e medicação": "Looked after 6 older people per shift, including washing, feeding and medication",
    "Acompanhava os pacientes nas consultas médicas": "Accompanied the patients to medical appointments",
    "Atendia clientes no balcão": "Served customers at the counter",
    "Fazia entregas na região": "Made deliveries in the local area",
    "Repunha o estoque": "Replenished stock",
    "Separava pedidos e montava paletes": "Picked orders and assembled pallets",
  };
  for (const [pt, en] of Object.entries(want)) { const d = draftEnglish(pt); assert.equal(d.en, en, pt); assert.deepEqual(d.unknown, [], pt); }
});

test("respostas: mesmo cargo = 'Yes'; anos 'deste tipo de cargo' batem com a descrição; suporte não é 'o mesmo trabalho' que CSM", () => {
  const bar = withIE({ personal: { name: "Lucas P", email: "l@x.com" }, experience: [{ role: "Barista", company: "3fe Coffee, Grand Canal Dock", start: "Sep 2024", end: "Present", bullets: ["Served around 400 customers on Saturday shifts"] }] }, { visaStatus: "stamp2" });
  const j = job("Barista", "Aramark", "Barista needed. Customer service, coffee, food safety.");
  assert.equal(answerQuestion({ label: "Do you have previous experience in a similar role?", type: "select", options: ["Yes", "No"] }, bar, j, "")?.answer, "Yes");
  const rel = answerQuestion({ label: "Please describe your relevant experience.", type: "textarea" }, bar, j, "")?.answer || "";
  assert.ok(!/Grand Canal Dock/.test(rel), rel);
  const cs = withIE({ personal: { name: "Bia L", email: "b@x.com" }, experience: [
    { role: "Customer Support Specialist", company: "Zendesk", start: "May 2024", end: "Present", bullets: ["Resolve around 35 technical tickets a day"] },
    { role: "Customer Success Analyst", company: "RD Station", start: "Jan 2020", end: "Mar 2024", bullets: ["Managed a portfolio of 80 SMB accounts with 92% gross retention"] }] }, { visaStatus: "stamp1g" });
  const jc = job("Customer Success Manager, Scale", "Intercom", "Customer success manager for SMB accounts: onboarding, adoption, retention, QBRs.");
  const yrs = answerQuestion({ label: "How many years of experience do you have in this type of role?", type: "text" }, cs, jc, "")?.answer;
  assert.equal(yrs, "4");
  const L = heuristicLetter(cs, jc);
  assert.ok(!/It's the job I do now|I already do this job|It's the same role/.test(L.body), L.body);
});

test("revisão: resumo com anos que não batem com as datas", () => {
  const p = withIE({ personal: { name: "Camila R", email: "c@x.com", phone: "+353 83 000 0000", location: "Dublin 15" },
    summary: "Retail sales assistant with 4 years of experience in fashion stores in Brazil and Ireland, good at visual merchandising and stock control and selling to tourists.",
    experience: [{ role: "Sales Assistant", company: "Penneys", start: "Mar 2024", end: "Present", bullets: ["Served around 150 customers per shift"] }, { role: "Sales Associate", company: "Renner", start: "Feb 2018", end: "Dec 2023", bullets: ["Trained 4 new sales associates"] }] });
  const r = reviewCV({ profile: p }, { today: new Date("2026-12-24") });
  assert.ok(r.findings.some((f) => f.id === "rel.summary" && /resumo diz 4 anos/.test(f.title_pt)), JSON.stringify(r.findings.map((f) => f.title_pt)));
  const p2 = { ...p, summary: p.summary.replace("4 years", "15 years") };
  assert.ok(reviewCV({ profile: p2 }, { today: new Date("2026-12-24") }).findings.some((f) => f.id === "rel.summary" && f.severity === "medium"));
});

test("importação: Europass com cargo em caixa alta ('COOK Restaurante Fasano') continua separando cargo e empresa; sigla (QQI) não", () => {
  const p = heuristicImport("Pedro Lima\npedro@example.com\nWork experience\nCOOK Restaurante Fasano [ 01/2017 – 03/2023 ]\nCity: São Paulo | Country: Brazil\n• Cooked 200 dishes a day\nEducation\nQQI Level 5 Major Award in Healthcare Support, Navan College of FE, 2023\n");
  assert.equal(p.experience[0].role, "Cook");
  assert.equal(p.experience[0].company, "Restaurante Fasano");
  assert.equal(p.education[0].degree, "QQI Level 5 Major Award in Healthcare Support");
});
