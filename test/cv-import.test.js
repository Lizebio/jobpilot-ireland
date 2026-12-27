// Importação de CVs reais em formatos diferentes: PDF do LinkedIn, texto colado do LinkedIn, Europass, Word e CVs em português.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heuristicImport, heuristicTailor } from "../src/heuristic.js";
import { reviewCV, qualityGate } from "../src/review.js";
import { isPortuguese } from "../src/lexicon.js";

const fx = (f) => readFileSync(new URL(`./fixtures/cv-import/${f}`, import.meta.url), "utf8");
const rows = (p) => p.experience.map((e) => [e.role, e.company, e.start, e.end]);
// Nenhum item pode carregar o cabeçalho (datas) de outro emprego.
const noGlued = (p) => p.experience.every((e) => e.bullets.every((b) => !/\b(19|20)\d{2}\s*[-–]\s*((19|20)\d{2}|present)/i.test(b)));

test("PDF exportado do LinkedIn: empresa, cargo e datas em linhas separadas; vários cargos na mesma empresa", () => {
  const p = heuristicImport(fx("linkedin-export.txt"));
  assert.equal(p.personal.name, "Rafael Lima");
  assert.equal(p.personal.location, "Dublin, Ireland");
  assert.deepEqual(rows(p), [
    ["Senior Software Engineer", "Nubank", "Jan 2020", "Present"],
    ["Software Engineer", "Stone Pagamentos", "Mar 2017", "Dec 2019"],
    ["Junior Developer", "Stone Pagamentos", "Mar 2016", "Feb 2017"],
  ]);
  assert.deepEqual(p.experience.map((e) => e.bullets.length), [3, 2, 1]);
  assert.ok(noGlued(p));
  assert.equal(p.education[0].school, "Universidade de São Paulo");
  assert.ok(!p.experience.some((e) => e.bullets.some((b) => /Page \d+ of/.test(b))));
  assert.deepEqual(p.languages.map((l) => l.name), ["Portuguese", "English"]);
  assert.equal(p.hints.visa.value, "stamp1g"); // "Moved to Dublin in 2024 on Stamp 1G": pista com prova, a pessoa confirma
  assert.ok(!p.ireland?.visaStatus);
});

test("texto colado do LinkedIn: cargo, empresa e datas uma por linha", () => {
  const p = heuristicImport(fx("linkedin-pasted.txt"));
  assert.deepEqual(rows(p), [["Senior Software Engineer", "Nubank", "Jan 2020", "Present"], ["Software Engineer", "Stone Pagamentos", "Mar 2016", "Dec 2019"]]);
  assert.ok(noGlued(p));
  assert.deepEqual([p.education[0].degree, p.education[0].school, p.education[0].end], ["BSc Computer Science", "Universidade de São Paulo", "2015"]);
});

test("Europass: datas antes do cargo, “City: … | Country: …”, idioma materno", () => {
  const p = heuristicImport(fx("europass.txt"));
  assert.deepEqual(rows(p), [["Customer Success Associate", "PayFlow", "Feb 2024", "Present"], ["Customer Support Specialist", "LojaMais", "Mar 2019", "Dec 2022"]]);
  assert.equal(p.experience[0].location, "Dublin, Ireland");
  assert.equal(p.personal.phone, "+353 83 000 0000");
  assert.deepEqual(p.education.map((e) => [e.degree, e.school]), [["MSc Business Analytics", "Dublin Business School"], ["BA Business Administration", "Universidade de São Paulo"]]);
  assert.deepEqual(p.languages.map((l) => [l.name, l.level]), [["Portuguese", "Native"], ["English", "C1"], ["Spanish", "B1"]]);
});

test("CV do Word: “Cargo | Empresa | Cidade<TAB>datas” e “Empresa, Cidade — Cargo”", () => {
  const p = heuristicImport(fx("word.txt"));
  assert.equal(p.personal.name, "Mariana Costa");
  assert.deepEqual(rows(p), [["Customer Success Associate", "PayFlow", "Feb 2024", "Present"], ["Customer Support Specialist", "LojaMais", "Mar 2019", "Dec 2022"]]);
  assert.match(p.experience[0].bullets[1], /cutting average time-to-live from 21 to 12 days$/, "linha quebrada continua o item anterior");
  assert.deepEqual(p.education.map((e) => e.school), ["Dublin Business School", "Universidade de São Paulo"]);
});

test("CV em português: “Cargo - Empresa, Cidade” e datas na linha de baixo (bug da Ana)", () => {
  const p = heuristicImport(fx("portugues.txt"));
  assert.deepEqual(p.experience.map((e) => [e.role, e.company, e.location, e.start, e.end]), [
    ["Atendente / Barista", "Café do Ponto", "São Paulo", "2021", "2023"],
    ["Vendedora", "Renner", "São Paulo", "2019", "2021"],
  ]);
  assert.ok(!p.experience[0].bullets.some((b) => /Renner|Vendedora/.test(b)), "o cabeçalho do emprego seguinte não vira item");
  assert.deepEqual(p.ireland.counties, ["Cork"]);
  assert.equal(p.targetRoles[0], "Barista");
  assert.deepEqual(p.languages.map((l) => l.name), ["Português", "Inglês", "Espanhol"]);
  assert.ok(p.skills.some((s) => s.name === "Customer service"), "competências em português viram inglês");
});

test("CV em português com rótulos (Empresa:/Cargo:/Período:) e datas mm/aaaa", () => {
  const p = heuristicImport(fx("portugues-rotulos.txt"));
  assert.deepEqual(rows(p), [["Repositor", "Supermercado Bom Preço", "Mar 2020", "Aug 2023"], ["Motorista", "Transportes Rápido", "Jan 2018", "Feb 2020"]]);
  assert.equal(p.personal.location, "Galway");
});

test("CV gerado de um perfil em português: sai todo em inglês, com os itens traduzidos sozinhos, e o envio não trava", () => {
  const p = { ...heuristicImport(fx("portugues.txt")), personal: { ...heuristicImport(fx("portugues.txt")).personal, email: "ana@example.com" } };
  const job = { title: "Barista", company: "Insomnia", location: "Cork, Ireland", description: "Barista in Cork. Espresso, latte art, cash handling, customer service. Part-time." };
  const cv = heuristicTailor(p, job);
  const text = [cv.headline, cv.summary, ...cv.skills, ...cv.experience.flatMap((e) => [e.role, ...e.bullets]), ...cv.education.map((e) => e.degree), ...cv.languages].join("\n");
  assert.ok(!text.split("\n").some((l) => isPortuguese(l)), text);
  assert.equal(cv.experience[0].role, "Barista");
  assert.match(cv.education[0].degree, /Secondary school/);
  assert.ok(cv.languages.every((l) => /^(Portuguese|English|Spanish) \(/.test(l)), cv.languages.join());
  assert.ok(!/\(\s*\d{4}\s*\)\s*\(\s*\d{4}/.test(JSON.stringify(cv.education)), "ano repetido");
  const g = qualityGate({ profile: p, job, cv, letter: { body: "Dear Hiring Manager,\n\nI would like to apply.\n\nKind regards,\nAna Souza" } });
  // Itens com tradução certeira entram já em inglês; o perfil continua como a pessoa escreveu.
  assert.ok(cv.experience[0].bullets.includes("Served up to 200 customers a day at the till"), JSON.stringify(cv.experience));
  assert.ok(cv.changes.some((c) => c.kind === "auto_translated"));
  assert.match(p.experience[0].bullets.join(" "), /Atendia até 200 clientes/);
  // Português no CV não trava o envio: nada sobra em português, só um aviso.
  assert.ok(!g.blockers.some((b) => b.code === "pt_text"), JSON.stringify(g.blockers));
});

test("revisão e portão bloqueiam emprego sem cargo/empresa e item com cabeçalho colado", () => {
  const base = heuristicImport(fx("word.txt"));
  base.personal.email = "m@example.com";
  const broken = structuredClone(base);
  broken.experience[0].role = "";
  broken.experience[0].bullets.push("Customer Support Specialist LojaMais Mar 2019 – Dec 2022");
  const r = reviewCV({ profile: broken });
  assert.ok(r.score <= 49);
  assert.ok(r.findings.some((f) => f.id === "ats.roles" && /sem cargo/.test(f.title_pt)));
  assert.ok(r.findings.some((f) => f.id === "ats.roles" && /cabeçalho/.test(f.title_pt)));
  assert.ok(reviewCV({ profile: base }).findings.every((f) => f.id !== "ats.roles"));
});
