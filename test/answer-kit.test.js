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
  assert.match(ask("Tell us why you want to join AECOM") || "", /AECOM/); // pergunta aberta: pacote de respostas (desde 31/12)
  assert.match(ask("Describe a time you resolved a conflict with a supervisor") || "", /listen/); // situação: pela forma de agir
  assert.equal(ask("Employee ID"), null); // campo de dado desconhecido: nunca o texto de reserva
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

test("perguntas abertas: pacote em inglês só com fatos do perfil e da vaga; o texto da pessoa vence", async () => {
  const { answerKit, kitAnswer } = await import("../src/oneclick.js");
  const profile = { personal: { location: "Dublin 8" }, experience: [{ role: "Barista", company: "Bean Co", start: "2022" }, { role: "Atendente de loja", company: "Loja X", start: "2019", end: "2021" }], skills: ["Latte art", "Atendimento ao cliente"], languages: ["Portuguese", "English"] };
  const k = answerKit({ profile, answers: {}, job: { title: "Retail Assistant", company: "Acme" } });
  const why = kitAnswer(k, "Why do you want to join Acme?")?.v || "";
  assert.match(why, /Retail Assistant/); assert.match(why, /Acme/); assert.match(why, /Barista at Bean Co/);
  assert.doesNotMatch(kitAnswer(k, "Tell us about yourself").v, /Atendimento|Atendente/, "nada em português");
  assert.equal(kitAnswer(k, "What is your favourite colour?"), null, "pergunta desconhecida continua parando");
  assert.equal(kitAnswer(k, "Why do you want to join Acme?", { options: ["A", "B"] }), null, "só em campo de texto");
  const own = answerKit({ profile, answers: { open_why: "I love {empresa}." }, job: { company: "Acme" } });
  assert.equal(kitAnswer(own, "Why are you interested in this role?").v, "I love Acme.");
});
