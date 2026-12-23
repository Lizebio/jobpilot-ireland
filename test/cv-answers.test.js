import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, classifyQuestion, answerKey } from "../src/answers.js";
import { heuristicLetter } from "../src/heuristic.js";
import { verifyClaims } from "../src/jobtext.js";
import { SAMPLE_PROFILE as mariana } from "../public/sample-profile.js";

const JOB = {
  id: "a-csm", title: "Customer Success Manager", company: "Intercom", location: "Dublin, Ireland",
  description: `What you'll do
- Own a portfolio of customers and drive adoption and retention
- Run onboarding for new accounts
What we're looking for
- 3+ years in a customer-facing role, ideally customer success or account management
- Experience with Zendesk or a similar ticketing tool`,
};
const letter = heuristicLetter(mariana, JOB);
const yn = ["Yes", "No"];

test("perguntas do formulário ficam com o preenchimento automático (null aqui)", () => {
  for (const label of ["First Name", "Are you legally authorized to work in Ireland?", "Will you now or in the future require sponsorship?", "What is your expected salary?",
    "How did you hear about this job?", "LinkedIn Profile", "Gender", "What is your notice period?", "Have you previously worked for Intercom?"]) {
    assert.equal(classifyQuestion(label).owner, "form", label);
    assert.equal(answerQuestion({ label, type: "text" }, mariana, JOB, letter), null, label);
  }
});

test("sim/não de experiência: responde só com prova e sempre com uma das opções", () => {
  const z = answerQuestion({ label: "Do you have experience with Zendesk?", type: "select", options: yn }, mariana, JOB, letter);
  assert.deepEqual([z.answer, z.source], ["Yes", "profile"]);
  assert.equal(answerQuestion({ label: "Do you have experience with Gainsight?", type: "select", options: yn }, mariana, JOB, letter), null);
  const opts = [{ label: "Yes, I do", value: 1 }, { label: "No, I don't", value: 0 }];
  assert.equal(answerQuestion({ label: "Do you have experience with Zendesk?", type: "radio", options: opts }, mariana, JOB, letter).answer, "Yes, I do");
});

test("anos de experiência: sim/não e faixas", () => {
  const facing = answerQuestion({ label: "Do you have 3+ years of experience in a customer-facing role?", type: "select", options: yn }, mariana, JOB, letter);
  assert.equal(facing.answer, "Yes");
  const many = answerQuestion({ label: "Do you have 15+ years of experience in customer success?", type: "select", options: yn }, mariana, JOB, letter);
  assert.equal(many.answer, "No");
  const range = answerQuestion({ label: "How many years of experience do you have with Zendesk?", type: "select", options: ["0-1", "1-3", "3-5", "5+"] }, mariana, JOB, letter);
  assert.ok(["0-1", "1-3", "3-5", "5+"].includes(range.answer));
});

test("idioma específico", () => {
  assert.equal(answerQuestion({ label: "Are you fluent in German?", type: "select", options: yn }, mariana, JOB, letter).answer, "No");
  assert.equal(answerQuestion({ label: "Are you fluent in Portuguese?", type: "select", options: yn }, mariana, JOB, letter).answer, "Yes");
  assert.equal(answerQuestion({ label: "Are you fluent in Spanish?", type: "select", options: yn }, mariana, JOB, letter).answer, "No", "B1 não é fluente");
});

test("texto livre: por que nós, experiência e carta — em inglês, curto e verdadeiro", () => {
  const why = answerQuestion({ label: "Why do you want to join Intercom?", type: "textarea" }, mariana, JOB, letter);
  assert.equal(why.source, "letter");
  assert.ok(verifyClaims(why.answer, mariana, { job: JOB }).ok);
  assert.ok(why.answer.split(/\s+/).length <= 90);
  const exp = answerQuestion({ label: "Describe your experience with customer onboarding", type: "textarea" }, mariana, JOB, letter);
  assert.match(exp.answer, /onboarding/);
  assert.ok(verifyClaims(exp.answer, mariana, { job: JOB }).ok);
  const short = answerQuestion({ label: "In 1-2 sentences, describe your experience in a similar role", type: "textarea" }, mariana, JOB, letter);
  assert.ok((short.answer.match(/[.!?](\s|$)/g) || []).length <= 2, short.answer);
  const cl = answerQuestion({ label: "Cover Letter", type: "textarea" }, mariana, JOB, letter);
  assert.equal(cl.answer, letter.body);
  assert.equal(answerQuestion({ label: "What was your largest deal size?", type: "text" }, mariana, JOB, letter), null);
});

test("respostas salvas valem para a mesma pergunta em outra vaga", () => {
  const label = "Do you have experience with Gainsight?";
  const p = { ...mariana, answers: { [answerKey(label)]: { a: "No" } } };
  const r = answerQuestion({ label, type: "select", options: yn }, p, JOB, letter);
  assert.deepEqual([r.answer, r.source], ["No", "saved"]);
  assert.equal(answerKey("Why do you want to join Intercom?", JOB), answerKey("Why do you want to join Stripe?", { company: "Stripe" }));
});
