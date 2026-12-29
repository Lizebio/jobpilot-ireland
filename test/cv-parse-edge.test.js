// Casos reais de leitura que perdiam ou embaralhavam empregos (reunião de 29/12, QA do fluxo principal).
// Dados inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicImport } from "../src/heuristic.js";

const head = "Ana Souza\nana.souza@example.com | 083 111 2222 | Dublin\n\n";
const exp = (t) => heuristicImport(head + t).experience.map((e) => ({ role: e.role, company: e.company, start: e.start, end: e.end, location: e.location || "", bullets: e.bullets || [] }));

test("títulos de seção que também são de experiência", () => {
  for (const h of ["RELEVANT WORK EXPERIENCE", "Previous Employment", "Employment Experience", "Career Summary", "Experience & Employment", "Work Experience & Employment"]) {
    const x = exp(`${h}\nBarista | Bewley's | 2021 - 2023\n- Made coffee for 200 customers a day\nSales Assistant | Penneys | 2019 - 2021\n- Served customers at the till\n\nEDUCATION\nBA in Business, Dublin Business School, 2018`);
    assert.equal(x.length, 2, `${h}: ${JSON.stringify(x)}`);
    assert.equal(x[0].role, "Barista", h);
  }
});

test("datas em formatos diferentes não somem com o emprego", () => {
  const cases = [
    ["Nurse | Naas General Hospital | Since 2021", "Nurse", "Naas General Hospital", "Present"],
    ["Barista – Bewley's – 2022 –", "Barista", "Bewley's", "Present"],
    ["Barista, Bewley's, 2021/2023", "Barista", "Bewley's", "2023"],
    ["Barista, Bewley's, 2022-01 – 2024-05", "Barista", "Bewley's", "2024"],
    ["Software Developer, Acme Tech Ltd. Jan '21 – Present", "Software Developer", "Acme Tech Ltd.", "Present"],
  ];
  for (const [line, role, company, end] of cases) {
    const x = exp(`EXPERIENCE\n${line}\n- Did good work every day for the team\n\nEDUCATION\nBA in Business, Dublin Business School, 2018`);
    assert.equal(x.length, 1, `${line}: ${JSON.stringify(x)}`);
    assert.equal(x[0].role, role, line); assert.equal(x[0].company, company, line);
    assert.match(String(x[0].end), new RegExp(end, "i"), line);
    assert.doesNotMatch(x[0].role + x[0].company, /\d{4}|present|'\d\d/i, line);
  }
});

test("travessão no fim do local não vai para o CV", () => {
  const x = exp("EXPERIENCE\nFront of House Supervisor, The Quay Hotel, Galway — September 2022 to Present\n- Led a team of 6 on busy weekend shifts");
  assert.equal(x.length, 1);
  assert.doesNotMatch(JSON.stringify(x[0]), /—/);
});

test("PDF do LinkedIn com vários cargos na mesma empresa: cargo e empresa no lugar certo", () => {
  const x = exp("Experience\nPenneys\n4 years 1 month\nTeam Leader\nMarch 2023 - Present (1 year 10 months)\nDublin, Ireland\nLed a team of 8 sales assistants.\nSales Assistant\nDecember 2020 - March 2023 (2 years 4 months)\nServed customers and handled the till.\n\nEducation\nDublin Business School\nBA, Business (2016 - 2019)");
  assert.equal(x.length, 2, JSON.stringify(x));
  assert.equal(x[0].role, "Team Leader"); assert.equal(x[0].company, "Penneys");
  assert.equal(x[1].role, "Sales Assistant"); assert.equal(x[1].company, "Penneys");
});

test("linha sem data entre dois empregos não gruda no item anterior", () => {
  const x = exp("EXPERIENCE\nBarista | Bewley's | 2021 - 2023\n- Made 200 coffees a day\nVolunteer | Focus Ireland\nSales Assistant | Penneys | 2019 - 2021\n- Served customers at the till");
  const barista = x.find((e) => e.role === "Barista");
  assert.ok(barista, JSON.stringify(x));
  assert.ok(!barista.bullets.some((b) => /Volunteer|Focus Ireland/.test(b)), JSON.stringify(barista.bullets));
});

// ---------- carta e checagem final ----------
import { heuristicLetter, heuristicTailor } from "../src/heuristic.js";
import { qualityGate } from "../src/review.js";
const cook = {
  personal: { name: "Rui Lima", email: "rui@example.com", phone: "083 111 3333", location: "Dublin" },
  ireland: { visaStatus: "stamp4", counties: ["Dublin"] },
  languages: [{ name: "English", level: "Intermediate" }, { name: "Portuguese", level: "Native" }],
  skills: [{ name: "Leadership" }, { name: "Empathy" }, { name: "Excel" }, { name: "Punctuality" }],
  experience: [{ role: "Line Cook", company: "Grill House", location: "Dublin", start: "Jan 2022", end: "Mar 2024", bullets: ["Prepared 150 starters a night for a busy grill", "Kept HACCP records every shift"] },
    { role: "Kitchen Porter", company: "Cafe Rio", location: "Dublin", start: "2020", end: "2021", bullets: ["Washed up for 80 covers a night"] }],
  education: [{ degree: "QQI Level 6 Office Administration", school: "", end: "2019" }],
};
const JOB = { title: "Commis Chef", company: "Harbour Hotel", location: "Cork, Ireland; Dublin, Ireland", description: "We need a commis chef to prepare starters and keep HACCP records. Full-time. Customer focus and teamwork." };

test("carta: emprego que já terminou não vira 'current role'; sem 'at .'; inglês intermediário não é oferecido", () => {
  const body = heuristicLetter(cook, JOB).body;
  assert.doesNotMatch(body, /current (role|job)/i, body);
  assert.doesNotMatch(body, / at \./, body);
  assert.doesNotMatch(body, /English \(intermediate\)/i, body);
});

test("resumo do CV: qualidades pessoais não aparecem como ferramentas", () => {
  const cv = heuristicTailor({ ...cook, skills: [{ name: "SQL Server" }, { name: "Python" }, { name: "Leadership" }, { name: "Empathy" }] }, { title: "Data Analyst", company: "Acme", location: "Dublin", description: "SQL and Python reporting." });
  assert.doesNotMatch(cv.summary, /(with|Tools:)[^.]*\b(Leadership|Empathy)\b/, cv.summary);
});

test("checagem final: vaga em várias cidades vale se uma delas é a da pessoa; cabeçalho com data não sai", () => {
  const cv = heuristicTailor(cook, JOB), letter = heuristicLetter(cook, JOB);
  const g = qualityGate({ profile: cook, job: JOB, cv, letter });
  assert.ok(!g.blockers.some((b) => b.code === "location"), JSON.stringify(g.blockers));
  const bad = { ...cv, experience: [{ ...cv.experience[0], role: "Software Developer, Acme Tech Ltd. Jan '21", company: "Present" }, ...cv.experience.slice(1)] };
  assert.ok(qualityGate({ profile: cook, job: JOB, cv: bad, letter }).blockers.some((b) => b.code === "cv_structure"));
  const short = qualityGate({ profile: cook, job: JOB, cv, letter: { body: "Dear Hiring Manager,\n\nI would like this job.\n\nKind regards,\nRui Lima" } });
  assert.ok(short.warnings.some((w) => w.code === "letter_short"), "carta de 13 palavras avisa");
});
