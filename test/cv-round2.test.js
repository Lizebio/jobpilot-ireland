// Motor de CV e carta, rodada 2: o que um recrutador nota de primeira.
// Cronologia certa, emprego relevante primeiro, título limpo, sem lixo de importação, inglês natural, respostas com fato.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicTailor, heuristicLetter, heuristicImport, adDetails } from "../src/heuristic.js";
import { analyzeJob, cleanTitle, normaliseBullet } from "../src/jobtext.js";
import { answerQuestion } from "../src/answers.js";

const job = (title, company, description, extra = {}) => ({ id: `t-${title}-${company}`, title, company, location: "Dublin", description, ...extra });

const mariana = {
  personal: { name: "Mariana Costa", email: "mariana@example.com", location: "Dublin, Ireland" },
  ireland: { visaStatus: "stamp1g" },
  targetRoles: ["Customer Support"],
  experience: [
    { role: "Customer Support Specialist", company: "Intercom", location: "Dublin", start: "Feb 2024", end: "Present", bullets: ["Answered 60 chats a day for European customers in Zendesk with a 96% satisfaction score"] },
    { role: "Customer Success Analyst", company: "Movile", location: "Campinas", start: "Mar 2020", end: "Jul 2023", bullets: ["Onboarded 120 restaurant accounts and cut first-month churn by 18%"] },
  ],
  education: [{ degree: "Bachelor's degree, Business Administration", school: "Universidade Estadual de Campinas", end: "2019" }],
  languages: [{ name: "Portuguese", level: "Native or bilingual proficiency" }, { name: "English", level: "Full professional proficiency" }, { name: "Spanish", level: "Limited working proficiency" }],
  skills: ["Zendesk", "Salesforce", "Customer Support"],
};

test("carta: 'Earlier' nunca aponta para o emprego atual", () => {
  const desc = "We are hiring a Customer Care Expert. Requirements: onboarding restaurant accounts, customer satisfaction (CSAT/NPS), Zendesk, live chat support, churn reduction. Hospitality experience is a plus.";
  for (let i = 0; i < 12; i++) {
    const L = heuristicLetter({ ...mariana, personal: { ...mariana.personal, email: `m${i}@example.com` } }, job("Customer Care Expert - Enterprise", "Toast", desc, { id: `toast-${i}` }));
    assert.ok(!/Earlier, at Intercom/.test(L.body), L.body);
  }
});

test("carta: formação com 'in', idiomas do LinkedIn em inglês natural e idioma fraco fora", () => {
  const L = heuristicLetter(mariana, job("Customer Support Associate", "Padlet", "Customer support role. You will answer customers by chat and email in Zendesk. Portuguese speakers welcome."));
  assert.ok(!/Bachelor's degree, Business/.test(L.body), L.body);
  assert.ok(!/native or bilingual|full professional|limited working/i.test(L.body), L.body);
  assert.ok(!/Spanish/.test(L.body), L.body);
});

const ana = {
  personal: { name: "Ana Souza", email: "ana@example.com", location: "Cork, Ireland" },
  experience: [
    { role: "Barista", company: "Starbucks Shopping Iguatemi", location: "São Paulo", start: "Mar 2021", end: "Dec 2023", bullets: [] },
    { role: "Sales Assistant", company: "Renner", location: "", start: "Jan 2019", end: "Feb 2021", bullets: [] },
  ],
  languages: [{ name: "Portuguese", level: "Native" }, { name: "English", level: "Intermediate" }],
};

test("carta: emprego anterior da área da vaga vem antes do mais novo de outra área", () => {
  const L = heuristicLetter(ana, job("Sales Associate - Part Time (FTC) - Grafton Street", "ALO", "Sales Associate for our Grafton Street store. Part time, 20 hours per week. Retail sales experience and great customer service."));
  const p1 = L.body.split("\n\n")[1];
  assert.ok(/sales assistant at Renner/.test(p1), p1);
  assert.ok(p1.indexOf("Renner") < p1.indexOf("barista") || !/barista/.test(p1), p1);
  assert.ok(/on Grafton Street/.test(p1) && !/Grafton Street.*Grafton Street/.test(p1), p1);
});

test("título de vaga: horas, empresa repetida e loja saem do cargo", () => {
  assert.equal(cleanTitle("39hr Stock Assistant, Kurt Geiger, Brown Thomas Dublin", "Kurt Geiger"), "Stock Assistant");
  assert.equal(cleanTitle("39hr Full Time Sales Assistant, Men's Footwear - Brown Thomas Dublin", "Kurt Geiger"), "Sales Assistant, Men's Footwear");
  const j = job("39hr Stock Assistant, Kurt Geiger, Brown Thomas Dublin", "Kurt Geiger", "Stock Assistant. Receive deliveries, replenish the shop floor, keep the stockroom tidy.");
  const D = adDetails(j, analyzeJob(j));
  assert.equal(D.site, "Brown Thomas Dublin");
  assert.equal(D.team, "");
  const j2 = job("8hr Sales Assistant, Part Time, Kurt Geiger, Brown Thomas, Cork", "Kurt Geiger", "Sales Assistant. Serve customers.");
  assert.equal(adDetails(j2, analyzeJob(j2)).site, "Brown Thomas Cork");
  const L = heuristicLetter(ana, j);
  assert.ok(/Stock Assistant (role|position|vacancy|job) at Kurt Geiger in Brown Thomas Dublin/.test(L.body), L.body);
  assert.ok(!/39hr|Kurt Geiger team/.test(L.body), L.body);
});

test("importação: rótulo de endereço do Europass ('(Home)') não vai para o CV nem para a carta", () => {
  const txt = "Pedro Alves\nAddress: Dublin 1, Ireland (Home)\nEmail: pedro@example.com\nWork experience\nChef de Partie - The Shelbourne, Dublin\nMay 2023 - Present\nRan the sauce section for 180 covers a night\n";
  const imp = heuristicImport(txt); const p = imp.profile || imp;
  assert.ok(!/\(home\)/i.test(p.personal.location), p.personal.location);
  const old = { ...p, personal: { ...p.personal, location: "Dublin 1, Ireland (Home)" } };
  const L = heuristicLetter(old, job("Chef de Partie", "Cashel Palace Hotel", "Chef de Partie in Dublin. Run a section, HACCP, kitchen experience."));
  assert.ok(!/\(Home\)/.test(L.body), L.body);
});

test("respostas: 'por que nós' usa o mesmo trabalho de agora, mas não para cargo diferente da mesma área", () => {
  const bruna = {
    personal: { name: "Bruna Ferreira", email: "bruna@example.com", location: "Limerick, Ireland" },
    targetRoles: ["Receptionist"],
    experience: [{ role: "Front Desk Receptionist", company: "Absolute Hotel Limerick", location: "Limerick", start: "Apr 2023", end: "Present", bullets: ["Checked in up to 90 guests a day using Opera PMS"] }],
  };
  const q = { label: "Why do you want to work at Motel One?", type: "textarea", options: [] };
  const a = answerQuestion(q, bruna, job("Receptionist", "Motel One", "Receptionist for our Dublin hotel. Shifts include weekends."));
  assert.ok(a && /receptionist at Absolute Hotel Limerick/.test(a.answer) && /90 guests/.test(a.answer), JSON.stringify(a));
  const b = answerQuestion({ ...q, label: "Why do you want to work at Kepak?" }, bruna, job("Agricultural Programme Coordinator", "Kepak Group", "Coordinate the agricultural programme with farmers. Office based."));
  assert.equal(b, null);
});

test("bullets: abertura fraca vira verbo, sem fato novo", () => {
  const n = (t, current = false) => normaliseBullet(t, { current }).text;
  assert.equal(n("Was responsible for opening and closing the store"), "Opened and closed the store");
  assert.equal(n("In charge of a team of 5 people"), "Supervised a team of 5 people");
  assert.equal(n("Responsible for customer service and cash register"), "Handled customer service and cash register");
  assert.equal(n("Duties included cleaning rooms and making beds"), "Cleaned rooms and made beds");
  assert.equal(n("Taking orders, serving tables and handling payments"), "Took orders, served tables and handled payments");
  assert.equal(n("Making coffees and serving customers", true), "Make coffees and serve customers");
  // Consequência depois da vírgula fica como está.
  assert.equal(n("Building APIs and leading the migration to AWS, cutting costs by 30%"), "Built APIs and led the migration to AWS, cutting costs by 30%");
  assert.equal(n("Responsible for 3 stores"), "Responsible for 3 stores");
});

test("CV: competência contida em outra mais completa não se repete; resumo sem 'so far'", () => {
  const mark = {
    personal: { name: "Mark O'Brien", email: "mark@example.com", location: "Cork, Ireland" },
    experience: [
      { role: "Warehouse Operative", company: "DHL Supply Chain", location: "Cork", start: "Jun 2021", end: "Present", bullets: ["Picked and packed over 300 orders per shift using RF scanners", "Trained four new starters on health and safety"] },
      { role: "General Operative", company: "Dunnes Stores", location: "Cork", start: "2018", end: "2021", bullets: ["Received deliveries and rotated stock in the chilled section"] },
    ],
    skills: ["Forklift", "Counterbalance Forklift Licence", "Manual Handling", "Stock Replenishment"],
    certifications: ["Counterbalance Forklift Licence (2022)", "Manual Handling (2023)"],
  };
  for (const [i, t] of ["Warehouse Operative", "Warehouse Technician", "Stock Controller"].entries()) {
    const cv = heuristicTailor({ ...mark, personal: { ...mark.personal, email: `mark${i}@example.com` } }, job(t, "Kepak Group", `${t}. Forklift licence required. Picking, packing, stock control and replenishment, RF scanners, manual handling.`));
    const low = cv.skills.map((s) => s.toLowerCase());
    assert.ok(!(low.includes("forklift") && low.some((s) => s !== "forklift" && /\bforklift\b/.test(s))), JSON.stringify(cv.skills));
    assert.ok(!/so far/.test(cv.summary), cv.summary);
    assert.ok(!/ and [a-z ]+ and [a-z ]+ and /.test(cv.summary), cv.summary);
  }
});

test("CV: até 3 anos de carreira cabe em 1 página", async () => {
  const { estimatePages } = await import("../src/jobtext.js");
  const B = ["Served 200 customers a day at the till", "Restocked 3 aisles every morning before opening", "Trained 2 new starters on the tills", "Handled cash and card payments of up to 3,000 euro a day", "Kept the shop floor tidy for weekend peaks of 500 visitors", "Took 40 phone orders a week"];
  const p = { personal: { name: "Lia Rocha", email: "lia@example.com", location: "Dublin" }, experience: [{ role: "Sales Assistant", company: "Penneys", location: "Dublin", start: "Jan 2024", end: "Present", bullets: B }, { role: "Customer Service Assistant", company: "Tesco", location: "Dublin", start: "Jan 2023", end: "Dec 2023", bullets: B }] };
  const cv = heuristicTailor(p, job("Customer Service Representative", "Vodafone", "Customer service by phone and email. Experience with customers, CRM, targets."));
  assert.ok(estimatePages(cv) <= 1.1, String(estimatePages(cv)));
});

test("QA-21: diploma no formato do LinkedIn vira o jeito irlandês na carta", () => {
  const p = { personal: { name: "Mariana Costa", email: "mc@example.com", location: "Dublin" },
    experience: [{ role: "Customer Support Specialist", company: "Intercom", location: "Dublin", start: "Feb 2024", end: "Present", bullets: ["Answered 60 chats a day in Zendesk"] }],
    education: [{ degree: "Master of Science - MS, Management", school: "Dublin City University", end: "2024" }] };
  const L = heuristicLetter(p, job("Customer Success Manager", "MongoDB", "Customer success role. Management degree preferred. Zendesk, onboarding, renewals."));
  assert.ok(/an MSc in Management at Dublin City University/.test(L.body), L.body);
  assert.ok(!/- MS,|Master of Science/.test(L.body), L.body);
});
