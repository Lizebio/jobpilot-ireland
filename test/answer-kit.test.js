// Kit de respostas para formulários sem lista oficial de perguntas (SmartRecruiters e outros de várias páginas).
// Caso real (30/12, AECOM, "Preliminary questions"): as perguntas da página 2 ficavam em branco.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerKit, kitAnswer, VISA_DEFAULTS } from "../src/oneclick.js";

const profile = { personal: { name: "Rafael Moreira", location: "Dublin 8, Ireland" }, ireland: { visaStatus: "stamp4" },
  experience: [{ company: "Acme Analytics", role: "Data Analyst" }], languages: [{ name: "English", level: "Fluent" }] };
const answers = { ...VISA_DEFAULTS.stamp4, visa: "stamp4", notice: "1 month", salary_year: 55000, declarations: true, texts: { "what is your preferred working pattern?": "Hybrid" } };
const kit = answerKit({ profile, answers, job: { company: "AECOM", title: "Digital Data Analyst" } });
const ask = (l, o = [], required = true) => kitAnswer(kit, l, { options: o, required })?.v ?? null;

test("as perguntas da página 2 da AECOM saem das respostas prontas", () => {
  assert.equal(ask("Have you previously been employed by AECOM or a subsidiary of AECOM?", ["Yes", "No"]), "No"); // não está no CV
  assert.equal(ask("Will you now or in the future require visa sponsorship?", ["Yes", "No"]), "No");
  assert.equal(ask("Will you now or in the future require visa sponsorship?"), "No"); // lista que só mostra opções depois
  assert.equal(ask("What is your notice period?"), "1 month");
  assert.equal(ask("What are your salary expectations?", [], false), "€55,000 per year");
  assert.equal(ask("Are you currently an employee of a government entity?", ["Yes", "No"]), "No");
  assert.equal(ask("Do you have relatives that are currently an employee of a government entity?", ["Yes", "No"], false), "No");
});

test("o que é só da pessoa fica em branco", () => {
  assert.equal(ask("If you currently require visa sponsorship, or will in the future, please provide details of your current visa status.", [], false), null);
  assert.equal(ask("Gender", ["Male", "Female", "Prefer not to say"]), null); // diversidade: sempre a pessoa
  assert.equal(ask("I consent to the processing of my personal data", ["Yes"]), null); // consentimento: sempre a pessoa
  assert.equal(ask("Tell us why you want to join AECOM"), null); // texto livre
  const noJob = answerKit({ profile, answers });
  assert.equal(kitAnswer(noJob, "Have you previously been employed by AECOM?", { options: ["Yes", "No"] }), null, "sem a vaga não dá para saber");
  const unsure = answerKit({ profile, answers: { visa: "stamp4" }, job: { company: "AECOM" } });
  assert.equal(kitAnswer(unsure, "Are you currently an employee of a government entity?", { options: ["Yes", "No"] }), null, "sem declarações confirmadas, não responde");
});

test("resposta salva pela pessoa vale primeiro; kit é só dado (vai para a extensão e o favorito)", () => {
  assert.equal(ask("What is your preferred working pattern?"), "Hybrid");
  const json = JSON.stringify(kit);
  assert.deepEqual(JSON.parse(json), kit);
  assert.ok(!/Rafael/.test(json), "o kit não leva nome nem contato (esses vêm do perfil da extensão)");
  assert.ok(json.length < 4000, `kit pequeno (${json.length})`);
});
