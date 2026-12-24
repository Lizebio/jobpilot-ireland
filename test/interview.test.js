// Entrevista, e-mails e oferta (src/interview.js): nada inventado, inglês sem marca de IA, regras da Irlanda certas.
// Perfis: o de exemplo, a Ana (barista, CV em português), o Rafael (LinkedIn) e o perfil vazio.
// Vagas: test/fixtures/firstrun/feed.json (recorte do feed real de 23/12/2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { heuristicImport } from "../src/heuristic.js";
import { lintText } from "../src/jobtext.js";
import { SAMPLE_PROFILE } from "../public/sample-profile.js";
import {
  interviewKit, emailsFor, applicationFollowUp, checkOffer, parsePay, hourlyOf, stamp2Holiday, firstPerson, splitResult, gapCount, groupOf, IE, factsOf,
} from "../src/interview.js";

const F = new URL("./fixtures/", import.meta.url);
const feed = JSON.parse(fs.readFileSync(new URL("firstrun/feed.json", F), "utf8"));
const jobs = feed.jobs.map((j) => ({ ...j, description: j.snippet || "" }));
const ana = heuristicImport(fs.readFileSync(new URL("cvs/ana-pt.txt", F), "utf8"));
const rafael = heuristicImport(fs.readFileSync(new URL("cvs/rafael-linkedin.txt", F), "utf8"));
const PROFILES = { sample: SAMPLE_PROFILE, ana, rafael, empty: {} };
const pick = (re) => jobs.find((j) => re.test(j.title));
const SAMPLE_JOBS = [pick(/barista|waiter|front of house|bar staff|server/i), pick(/customer (support|service)/i), pick(/engineer|developer/i), pick(/retail|sales assistant|store/i), pick(/account manager|sales/i), ...jobs.slice(0, 15)].filter(Boolean);
// Texto fora das lacunas [..] (as lacunas são da pessoa).
const outside = (s) => String(s || "").replace(/\[[^\]]*\]/g, " ");
const nums = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", "."));

test("rascunhos usam só números que estão no perfil, na vaga ou nas regras de visto", () => {
  let checked = 0;
  for (const [name, p] of Object.entries(PROFILES)) for (const job of SAMPLE_JOBS) {
    const kit = interviewKit(p, job, { today: new Date("2026-03-10") });
    const allowed = new Set([...nums(JSON.stringify(p)), ...nums(`${job.title} ${job.salary || ""} ${job.description}`), "20", "40", "15", String(IE.stamp2.term), String(IE.stamp2.holiday)]);
    for (const s of kit.sections) for (const q of s.items) {
      assert.ok(q.en && q.why && q.tip, `${name}/${job.title}: pergunta incompleta ${q.id}`);
      for (const n of nums(outside(q.draft))) assert.ok(allowed.has(n) || allowed.has(n.replace(/\.0+$/, "")), `${name}/${job.title}/${q.id}: número ${n} não está no perfil: ${q.draft}`);
      assert.ok(!/\u2014/.test(q.draft || ""), `travessão em ${q.id}`);
      checked++;
    }
  }
  assert.ok(checked > 400, `poucas perguntas conferidas: ${checked}`);
});

test("cada exemplo STAR vem de um ponto real do perfil", () => {
  for (const p of [SAMPLE_PROFILE, ana, rafael]) for (const job of SAMPLE_JOBS.slice(0, 6)) {
    const facts = factsOf(p).map((f) => f.text);
    for (const q of interviewKit(p, job).sections.flatMap((s) => s.items)) if (q.star) assert.ok(facts.includes(q.star.fact), `fato desconhecido: ${q.star.fact}`);
  }
});

test("área da vaga escolhe as perguntas certas", () => {
  assert.equal(groupOf({ title: "Barista" }), "hospitality");
  assert.equal(groupOf({ title: "Kitchen Porter" }), "kitchen");
  assert.equal(groupOf({ title: "Healthcare Assistant" }), "care");
  assert.equal(groupOf({ title: "Software Engineer" }), "tech");
  assert.equal(groupOf({ title: "Room Attendant" }), "cleaning");
  const kit = interviewKit(ana, { title: "Barista - Part Time", company: "Butlers", description: "Part-time, 20 hours per week. Weekend availability." });
  const ids = kit.sections.flatMap((s) => s.items.map((q) => q.id));
  assert.ok(ids.includes("unhappy") && ids.includes("availability") && ids.includes("rtw") && ids.includes("about"));
  assert.ok(kit.ask.some((q) => /rota/i.test(q)), "pergunta sobre escala em hotelaria");
});

test("perfil vazio: só lacunas, nada inventado", () => {
  const kit = interviewKit({}, { title: "Customer Service Agent", company: "Acme" });
  const items = kit.sections.flatMap((s) => s.items);
  assert.ok(items.every((q) => !q.star));
  assert.ok(kit.gaps >= items.length - 1);
  const about = items.find((q) => q.id === "about").draft;
  assert.match(about, /^\[complete/);
});

test("Stamp 2: resposta de disponibilidade e direito de trabalho", () => {
  const p = { ireland: { visaStatus: "stamp2", availableFrom: "Immediately" }, experience: [] };
  const kit = interviewKit(p, { title: "Barista", company: "Café", description: "Full-time, 39 hours per week" }, { today: new Date("2026-03-10") });
  const q = (id) => kit.sections.flatMap((s) => s.items).find((x) => x.id === id);
  assert.match(q("rtw").draft, /20 hours a week during term/);
  assert.match(q("availability").draft, /tempo integral/);
  assert.equal(q("start").draft, "I can start immediately.");
  assert.equal(stamp2Holiday(new Date("2026-07-01")), true);
  assert.equal(stamp2Holiday(new Date("2026-12-20")), true);
  assert.equal(stamp2Holiday(new Date("2027-01-15")), true);
  assert.equal(stamp2Holiday(new Date("2027-01-16")), false);
  assert.equal(stamp2Holiday(new Date("2026-10-01")), false);
});

test("primeira pessoa e resultado separados do ponto do CV", () => {
  assert.equal(firstPerson("Led onboarding for 12 accounts"), "I led onboarding for 12 accounts");
  assert.equal(firstPerson("Promoted to team lead"), "I was promoted to team lead");
  assert.equal(firstPerson("Responsible for the till"), "I was responsible for the till");
  assert.deepEqual(splitResult("Led onboarding for 12 new accounts, cutting time-to-live from 21 to 12 days."), { action: "Led onboarding for 12 new accounts", result: "That cut time-to-live from 21 to 12 days." });
  assert.deepEqual(splitResult("Resolved 60+ tickets a day with 95% CSAT"), { action: "Resolved 60+ tickets a day", result: "The result was 95% CSAT." });
  assert.equal(splitResult("Served customers at 2 busy cafés").result, "");
});

test("e-mails: inglês natural, sem travessão, sem clichê, assinados", () => {
  for (const p of [SAMPLE_PROFILE, ana, rafael]) for (const job of SAMPLE_JOBS.slice(0, 8)) {
    const list = emailsFor(p, job, { who: "Sarah Byrne", when: "2026-12-29T10:30:00", kind: "video" }, { status: "offer" });
    assert.deepEqual(list.map((m) => m.id), ["confirm", "thanks", "chase", "written", "accept", "decline"]);
    for (const m of [...list, applicationFollowUp(p, job, { applied_at: "2026-12-15 09:00:00" })]) {
      assert.match(m.body, /^Dear /);
      assert.match(m.body, /Kind regards,\n/);
      assert.ok(!/\u2014|I hope this (e-?mail|message) finds you|I am writing to express|!|\bdelve\b|\bleverage\b/i.test(m.body), `${m.id}: ${m.body}`);
      const bad = lintText(outside(m.body), { kind: "email" }).filter((x) => ["high", "blocker"].includes(x.severity));
      assert.deepEqual(bad.map((x) => x.title_pt), [], `${m.id}: ${m.body}`);
      if (p.personal?.name) assert.ok(m.body.includes(p.personal.name));
    }
  }
  const t = emailsFor(SAMPLE_PROFILE, { title: "Barista", company: "X" }, { who: "Sarah Byrne" }).find((m) => m.id === "thanks");
  assert.match(t.body, /^Dear Sarah,/);
});

test("follow-up varia entre vagas", () => {
  const subj = new Set(SAMPLE_JOBS.map((j) => applicationFollowUp(SAMPLE_PROFILE, j, {}).subject.replace(j.title, "").replace(/\s+/g, " ")));
  const first = new Set(SAMPLE_JOBS.map((j) => applicationFollowUp(SAMPLE_PROFILE, j, {}).body.split("\n\n")[1].slice(0, 12)));
  assert.ok(subj.size >= 2 && first.size >= 2, "texto igual para todas as vagas");
});

test("salário do anúncio e valor por hora", () => {
  assert.deepEqual(parsePay("€14.50 per hour"), { amount: 14.5, unit: "hour" });
  assert.deepEqual(parsePay("€30k-€35k"), { amount: 30000, max: 35000, unit: "year" });
  assert.deepEqual(parsePay("Salary: €28,000 - €32,000 per annum"), { amount: 28000, max: 32000, unit: "year" });
  assert.deepEqual(parsePay("€600 per week"), { amount: 600, unit: "week" });
  assert.equal(parsePay("competitive"), null);
  assert.equal(hourlyOf({ amount: 39000, unit: "year" }, 39), 39000 / 52 / 39);
  assert.equal(hourlyOf({ amount: 39000, unit: "year" }, null), null);
});

test("oferta: mínimo legal, Stamp 2, 48 horas e contrato escrito", () => {
  const term = new Date("2026-03-10"), hol = new Date("2026-07-10");
  const get = (r, id) => r.items.find((x) => x.id === id);
  let r = checkOffer({ amount: 13.5, unit: "hour", hours: 20 }, { visa: "stamp2", today: term });
  assert.equal(get(r, "pay").ok, false);
  assert.match(get(r, "pay").detail, /14,15/);
  assert.equal(get(r, "stamp").ok, true);
  r = checkOffer({ amount: 15, unit: "hour", hours: 30 }, { visa: "stamp2", today: term });
  assert.equal(get(r, "pay").ok, true);
  assert.equal(get(r, "stamp").ok, false);
  r = checkOffer({ amount: 15, unit: "hour", hours: 30 }, { visa: "stamp2", today: hol });
  assert.equal(get(r, "stamp").ok, null, "nas férias pode, mas só até voltar às aulas");
  r = checkOffer({ amount: 30000, unit: "year", hours: 50, written: "no" }, { visa: "stamp1g", today: term });
  assert.equal(get(r, "maxweek").ok, false);
  assert.equal(get(r, "written").ok, false);
  assert.equal(get(r, "stamp").ok, true);
  assert.ok(r.bad >= 2);
  r = checkOffer({ amount: 30000, unit: "year" }, { today: term });
  assert.equal(get(r, "pay").ok, null, "sem horas não dá para comparar");
  r = checkOffer({ amount: 14, unit: "hour", hours: 39 }, { job: { salary: "€15 per hour" }, today: term });
  assert.equal(get(r, "advert").ok, false);
  r = checkOffer({ amount: 15, unit: "hour", hours: 20 }, { group: "hospitality", today: term });
  assert.ok(get(r, "tips"));
  for (const x of checkOffer({}, { today: term }).items) if (x.source) assert.match(x.source, /^https:\/\/(www\.)?(citizensinformation\.ie|irishimmigration\.ie|gov\.ie)\//);
});

test("lacunas contadas", () => {
  assert.equal(gapCount("I [a] and [b]."), 2);
  assert.equal(gapCount("Nothing here."), 0);
});

test("saudação do e-mail", async () => {
  const { greeting } = await import("../src/interview.js");
  assert.equal(greeting("Sarah Byrne"), "Dear Sarah,");
  assert.equal(greeting("Ms. Byrne"), "Dear Ms Byrne,");
  assert.equal(greeting("dr kelly"), "Dear Dr kelly,");
  assert.equal(greeting(""), "Dear Hiring Team,");
});
