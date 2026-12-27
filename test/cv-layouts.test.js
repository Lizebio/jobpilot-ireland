// Formatos de CV que apareceram de verdade (dados inventados): cada regra do leitor tem um caso aqui.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicImport } from "../src/heuristic.js";

const rows = (p) => p.experience.map((e) => [e.role, e.company, e.start, e.end]);

test("Canva: títulos com letras espaçadas, “Empresa ⇥ datas”, cargo embaixo e o que fez em parágrafo", () => {
  const p = heuristicImport(`C O N T A C T
+353 85 111 2233
ana.lima@example.com
E D U C A T I O N
2015 - 2019
FEDERAL UNIVERSITY OF
PERNAMBUCO
• Computer science
2024 - NOW
EMERALD LANGUAGE SCHOOL
• English
S K I L L S
Excel
Power BI
L A N G U A G E S
Portuguese (Native)
English (Advanced)
ANA LIMA
DATA ANALYST
P R O F I L E
Analyst with six years of reporting experience.
W O R K E X P E R I E N C E
Fennel Group\t2023 - PRESENT
Data Support Assistant
At Fennel Group, I keep the booking records up to date and build the weekly occupancy report in Excel for the operations
manager. I also answer data questions from the front desk team.
Marimar Distribuidora\t2019 - 2023
Stock Controller
As a Stock Controller, I ran weekly cycle counts and fixed the differences with the warehouse team.`);
  assert.deepEqual(rows(p), [["Data Support Assistant", "Fennel Group", "2023", "Present"], ["Stock Controller", "Marimar Distribuidora", "2019", "2023"]]);
  // Parágrafo quebrado no meio da frase vira uma frase só; um ponto por frase.
  assert.deepEqual(p.experience[0].bullets, [
    "At Fennel Group, I keep the booking records up to date and build the weekly occupancy report in Excel for the operations manager.",
    "I also answer data questions from the front desk team.",
  ]);
  assert.deepEqual(p.education.map((e) => [e.degree, e.school, e.start, e.end]), [["Computer science", "FEDERAL UNIVERSITY OF PERNAMBUCO", "2015", "2019"], ["English", "EMERALD LANGUAGE SCHOOL", "2024", "Present"]]);
  assert.deepEqual(p.languages.map((l) => l.name), ["Portuguese", "English"]);
  assert.equal(p.personal.name, "Ana Lima");
  assert.equal(p.personal.headline, "DATA ANALYST");
  for (const s of ["Excel", "Power BI"]) assert.ok(p.skills.some((x) => x.name === s), s);
});

test("“mar” dentro de um nome não é março: “Primark ⇥ 2021 - 2023” fica com a data certa", () => {
  const p = heuristicImport("EXPERIENCE\nPrimark\t2021 - 2023\nRetail Assistant\n• Kept the shop floor tidy");
  assert.deepEqual(rows(p), [["Retail Assistant", "Primark", "2021", "2023"]]);
});

test("sem palavra que decida quem é cargo, vale a ordem que o CV usa nos outros empregos", () => {
  const p = heuristicImport(`EXPERIENCE
Fennel Group\t2023 - Present
Data Assistant
• Built the weekly report
Casa Nunes\t2020 - 2022
Floor Staff
• Opened the shop`);
  assert.deepEqual(rows(p).map((r) => r.slice(0, 2)), [["Data Assistant", "Fennel Group"], ["Floor Staff", "Casa Nunes"]]);
});

test("títulos com ícone na frente (“💼 Experience”, “🎓 Education”)", () => {
  const p = heuristicImport(`Carla Dias
carla@example.com
💼 Experience
Front Desk Agent at The Harbour Hotel
Mar 2023 – Atual
✓ Checked in around 80 guests a day
🎓 Education
Hospitality Course at SENAC
2019
🛠 Skills
Opera PMS · Cash Handling`);
  assert.deepEqual(rows(p), [["Front Desk Agent", "The Harbour Hotel", "Mar 2023", "Present"]]);
  assert.deepEqual(p.experience[0].bullets, ["Checked in around 80 guests a day"]);
  assert.ok(p.skills.some((s) => s.name === "Cash Handling"));
});

test("celular brasileiro com DDD entre parênteses", () => {
  const p = heuristicImport("Thiago Melo\nthiago@example.com | (83) 98877-6655 | Galway");
  assert.equal(p.personal.phone.replace(/\D/g, ""), "83988776655");
});

test("títulos de seção comuns em CVs brasileiros e irlandeses", () => {
  const exp = (h) => heuristicImport(`Ana Lima\nana@example.com\n${h}\nBarista at Café Sol\nJan 2020 - Dec 2022\n• Made coffee`).experience.length;
  for (const h of ["Experiências Profissionais", "Experiência Profissional", "EXPERIÊNCIAS", "Trajetória Profissional", "Atuação Profissional", "Experiencia Laboral", "Professional Background", "Experience Summary", "Employment Record"]) assert.equal(exp(h), 1, h);
  const edu = (h) => heuristicImport(`Ana Lima\nana@example.com\n${h}\nBSc Computing at DCU\n2016 - 2020`).education.length;
  for (const h of ["Academic Qualifications", "Education & Qualifications", "Formação Académica", "Formação Escolar", "Educational Background"]) assert.equal(edu(h), 1, h);
  const sk = (h) => heuristicImport(`Ana Lima\nana@example.com\n${h}\nTrello\nCanva`).skills.some((s) => s.name === "Trello");
  for (const h of ["Habilidades e Competências", "Skills & Abilities", "Hard Skills", "Soft Skills", "Ferramentas", "Informática", "Areas of Expertise"]) assert.ok(sk(h), h);
  const sum = (h) => heuristicImport(`Ana Lima\nana@example.com\n${h}\nFriendly barista with five years of experience.`).summary || "";
  for (const h of ["Professional Profile", "Career Profile", "Objetivo Profissional", "Apresentação"]) assert.match(sum(h), /Friendly/, h);
  // "Dados pessoais" é seção de contato: não vira o título do CV.
  const p = heuristicImport("Ana Lima\nDados Pessoais\nana@example.com\n087 123 4567\nExperiência\nBarista at Café Sol\n2020 - 2022");
  assert.equal(p.personal.email, "ana@example.com");
  assert.notEqual(p.personal.headline, "Dados Pessoais");
});
