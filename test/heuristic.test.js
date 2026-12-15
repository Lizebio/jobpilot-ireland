import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicMatch, heuristicTailor, detectVisa, demoJobs, heuristicInterviewPrep, heuristicFollowup } from "../src/heuristic.js";
import { verifyStripeSignature, signStripePayload } from "../src/stripe.js";
import { renderCV } from "../src/render.js";
import { sampleProfile } from "./helpers.js";

const profile = sampleProfile({ personal: { name: "Ana" }, ireland: {} });
const [support, dev, , barista] = demoJobs("Node");

test("detecta sponsorship de visto", () => {
  assert.equal(detectVisa("Visa sponsorship available via Critical Skills Employment Permit"), 1);
  assert.equal(detectVisa("Must have the right to work in Ireland"), 0);
  assert.equal(detectVisa("We do not offer visa sponsorship"), 0);
  assert.equal(detectVisa("Great team, free coffee"), null);
});

test("match maior para vagas alinhadas ao perfil", () => {
  const a = heuristicMatch(profile, dev), b = heuristicMatch(profile, barista);
  assert.ok(a.match_score > b.match_score, `${a.match_score} > ${b.match_score}`);
  assert.ok(a.keywords_matched.includes("react"));
});

test("quem precisa de sponsorship tem match baixo em vaga que exige permissão", () => {
  const needs = { ...profile, ireland: { visaStatus: "needs_sponsorship" } };
  assert.ok(heuristicMatch(needs, support).match_score <= 15);
});

test("CV adaptado traz item 'fora do CV' relevante e não inventa experiência", () => {
  const cv = heuristicTailor(profile, dev);
  assert.match(cv.experience[0].bullets[0], /Node\.js/);
  assert.equal(cv.experience.length, profile.experience.length);
  assert.ok(!cv.languages.some((l) => l.includes("()")));
});

test("preparação de entrevista e follow-up", () => {
  const prep = heuristicInterviewPrep(profile, dev);
  assert.ok(prep.questions.length >= 6);
  assert.ok(prep.questions.some((q) => /right to work/i.test(q.question)));
  const f = heuristicFollowup(profile, dev);
  assert.match(f.body, /Node Developer/);
});

test("assinatura do Stripe", () => {
  const body = JSON.stringify({ type: "x" });
  assert.ok(verifyStripeSignature(body, signStripePayload(body, "whsec_a"), "whsec_a"));
  assert.ok(!verifyStripeSignature(body, signStripePayload(body, "whsec_b"), "whsec_a"));
  assert.ok(!verifyStripeSignature(body + " ", signStripePayload(body, "whsec_a"), "whsec_a"));
  const old = Math.floor(Date.now() / 1000) - 3600;
  assert.ok(!verifyStripeSignature(body, signStripePayload(body, "whsec_a", old), "whsec_a"));
  assert.ok(!verifyStripeSignature(body, "", "whsec_a"));
});

test("CV escapa HTML (sem injeção)", () => {
  const html = renderCV({ ...heuristicTailor(profile, dev), summary: "<script>alert(1)</script>" }, { ...profile, personal: { name: "<b>x</b>" } });
  assert.ok(!html.includes("<script>alert(1)"));
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
});
