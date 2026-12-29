// Feed mais limpo e SmartRecruiters "preenchida para você" (amostra real da API pública de 23/12/2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildFeed, splitFeed, addForms, srEmployer, remoteEurope, otherLanguage, TALENT_POOL, sectorOf, PLATFORMS, inIreland } from "../src/feed.js";
import { laneOf, queueKey, srApplyUrl } from "../src/oneclick.js";

const SR = JSON.parse(fs.readFileSync(new URL("./fixtures/smartrecruiters/postings.json", import.meta.url)));
const byAcct = (a) => SR.filter((j) => j.account === a);

test("SmartRecruiters: nome de quem contrata (hotel ou marca), não a conta do grupo", () => {
  const names = (a) => [...new Set(byAcct(a).map((j) => srEmployer(j, j.display)))].sort();
  assert.deepEqual(names("RelaisChateaux"), ["Cashel Palace", "Park Hotel Kenmare"]);
  assert.deepEqual(names("WSHGroup"), ["BaxterStorey", "Brook Foods"]);
  assert.deepEqual(names("AccorHotel"), ["The Hoxton Dublin"]);
  assert.deepEqual(names("MotelOne"), ["Motel One Dublin"]);
  assert.deepEqual(names("Aramark"), ["Aramark"], "marca genérica (Northern-Europe, Ireland) fica com o nome da conta");
  assert.deepEqual(names("Primark"), ["Primark / Penneys"], "marca igual à conta: fica o nome que já usamos");
  assert.deepEqual(names("Securitas"), ["Securitas"]);
});

test("SmartRecruiters: a lista da API vira vaga com o nome certo e o link do formulário", async () => {
  const items = byAcct("RelaisChateaux");
  const get = async (u) => (/postings\?/.test(u) ? { content: items, totalFound: items.length } : { postingUrl: `https://jobs.smartrecruiters.com/RelaisChateaux/${u.split("/").pop()}-chef`, jobAd: { sections: {} } });
  const jobs = await PLATFORMS.smartrecruiters.list(get, "RelaisChateaux", "Relais & Châteaux");
  assert.ok(jobs.length && jobs.every((j) => ["Cashel Palace", "Park Hotel Kenmare"].includes(j.company)));
  const u = jobs[0].url;
  assert.equal(srApplyUrl(u), u + "?oga=true");
  assert.match(queueKey({ url: u }), /^sr:relaischateaux:\d+$/);
  assert.equal(srApplyUrl("https://evil.example/x"), null);
});

test("remoto só conta quando todo o local é remoto/região", () => {
  assert.equal(remoteEurope("Remote - EMEA"), true);
  assert.equal(remoteEurope("Remote in Europe / Remote in the United States or Canada"), true);
  assert.equal(remoteEurope("India / India / Remote, Worldwide / Remote - Europe"), false);
  assert.equal(remoteEurope("Albania / Albania / Remote - Europe"), false);
  assert.equal(remoteEurope("Berlin, Germany"), false);
  assert.equal(inIreland("Hybrid/Remote - Europe (incl. UK) / Ireland (remote) / Belgium (remote)"), true);
});

test("outro idioma no título vira mm; português não", () => {
  for (const t of ["German Speaking Customer Support", "(Native Mandarin & fluent English) KYC Specialist", "English to Albanian Linguist for Life Sciences", "Account Executive, DACH", "Fluent French Sales Rep"]) assert.equal(otherLanguage(t), true, t);
  for (const t of ["Portuguese Speaking Customer Support", "Kitchen Porter", "Language Data Analyst", "Account Executive, UK&I"]) assert.equal(otherLanguage(t), false, t);
});

test("banco de talentos e áreas novas", () => {
  for (const t of ["Register your interest: Account Executive", "Register your C.V. for upcoming positions", "Speculative Applications (Quantum Computing)", "Expression of Interest - Projects"]) assert.ok(TALENT_POOL.test(t), t);
  assert.ok(!TALENT_POOL.test("Talent Acquisition Partner"));
  assert.equal(sectorOf("Project Quantity Surveyor – Buildings"), "construction");
  assert.equal(sectorOf("Registrar in Cardiology - Sligo"), "care");
  assert.equal(sectorOf("Senior Psychologist - Ireland"), "care");
  assert.equal(sectorOf("Cabin Crew - Dublin, Ireland"), "hospitality");
  assert.equal(sectorOf("Summer Interns 2027 - Dublin"), "management");
});

test("buildFeed: tira vaga velha, banco de talentos, local de fora e repetida igual; marca as parecidas", async () => {
  const now = Date.parse("2026-12-23T12:00:00Z"), d = (days) => new Date(now - days * 864e5).toISOString();
  const jobs = [
    { id: 1, title: "Kitchen Porter", location: { name: "Dublin, Ireland" }, updated_at: d(3), content: "Site A" },
    { id: 2, title: "Kitchen Porter", location: { name: "Dublin, Ireland" }, updated_at: d(4), content: "Site B" },
    { id: 3, title: "Kitchen Porter", location: { name: "Dublin, Ireland" }, updated_at: d(5), content: "Site A" },
    { id: 4, title: "Barista", location: { name: "Cork, Ireland" }, updated_at: d(2), first_published: d(400), content: "x" }, // editada ontem, publicada há 400 dias
    { id: 5, title: "Register your interest: Chef", location: { name: "Dublin, Ireland" }, updated_at: d(2), content: "x" },
    { id: 6, title: "Linguist", location: { name: "India / Remote - Europe" }, updated_at: d(2), content: "x" },
    { id: 7, title: "German Speaking Agent", location: { name: "Dublin, Ireland" }, updated_at: d(2), content: "x" },
  ].map((j) => ({ ...j, absolute_url: `https://boards.greenhouse.io/acme/jobs/${j.id}` }));
  const feed = await buildFeed(async () => ({ jobs }), { companies: [["greenhouse", "acme", "Acme"]], now });
  assert.deepEqual(feed.jobs.map((j) => j.id).sort(), ["gh-acme-1", "gh-acme-2", "gh-acme-7"]);
  assert.deepEqual(feed.dropped, { old: 1, pool: 1, same: 1 });
  assert.equal(feed.jobs.find((j) => j.id === "gh-acme-1").same, 2);
  assert.equal(feed.jobs.find((j) => j.id === "gh-acme-7").mm, true);
});

test("SmartRecruiters entra como 'assist' e o laneOf separa do 1 clique", async () => {
  const feed = { jobs: [
    { id: "sr-Aramark-1", ats: "smartrecruiters", title: "Kitchen Porter" },
    { id: "sr-Aramark-2", ats: "smartrecruiters", title: "German Speaking Host", mm: true },
  ] };
  await addForms(feed, async () => ({}), { ghSpec: () => ({}), classifySpec: () => ({}) });
  assert.equal(feed.jobs[0].oc, "assist");
  assert.equal(feed.jobs[1].oc, undefined, "vaga com outro idioma não é preenchida");
  const { index } = splitFeed({ ...feed, jobs: feed.jobs.map((j) => ({ ...j, description: "" })) });
  assert.equal(index.assist, 1);
  assert.equal(index.oneclick, 0, "preenchida não conta como 1 clique");
  const j = feed.jobs[0];
  const on = laneOf(j, { ext: true, auto: { greenhouse: true, smartrecruiters: true } });
  assert.equal(on.ok, false); assert.equal(on.lane, "assist"); assert.match(on.why, /clica em Enviar/);
  assert.equal(laneOf(j, { ext: false, auto: { smartrecruiters: true } }).lane, "assist");
  assert.equal(laneOf(j, { ext: true, auto: { greenhouse: true } }).lane, undefined, "desligado no feed: fica de fora");
  assert.equal(laneOf(j, { ext: true, server: true, auto: { smartrecruiters: true } }).lane, "assist");
});
