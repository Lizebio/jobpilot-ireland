// Feeds públicos novos (Recruitee, Personio, Teamtailor, Pinpoint, Breezy): leitura, Irlanda, meio período,
// segurança dos endereços e o caminho inteiro até o feed (buildFeed + splitFeed + laneOf).
// Fixtures: exemplos fictícios no formato documentado de cada plataforma (test/fixtures/providers/README.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { recruitee } from "../src/providers/recruitee.js";
import { personio } from "../src/providers/personio.js";
import { teamtailor } from "../src/providers/teamtailor.js";
import { pinpoint } from "../src/providers/pinpoint.js";
import { breezy } from "../src/providers/breezy.js";
import { SOURCES, slugVariants, probeCandidates } from "../src/providers/catalog.js";
import { slugOk, stripHtml, toIso, hoursOf, salaryText, xmlText, decodeEntities } from "../src/providers/util.js";
import { buildFeed, splitFeed, PLATFORMS, inIreland, remoteEurope, sectorOf } from "../src/feed.js";
import { laneOf } from "../src/oneclick.js";

const fx = (f) => fs.readFileSync(new URL(`./fixtures/providers/${f}`, import.meta.url), "utf8");
const json = (f) => JSON.parse(fx(f));
const getFrom = (map) => async (url) => { if (!(url in map)) throw new Error(`HTTP 404 ${url}`); return map[url]; };
const inScope = (j) => inIreland(j.location) || remoteEurope(j.location);
const SHAPE = ["id", "title", "company", "location", "url", "description", "remote", "posted_at", "ats"];
const shapeOk = (j) => SHAPE.every((k) => k in j) && typeof j.title === "string" && /^https:\/\//.test(j.url) && typeof j.description === "string";

test("Recruitee: só publicadas, local com país, meio período e salário publicado", async () => {
  const jobs = await recruitee.list(getFrom({ "https://examplecoffee.recruitee.com/api/offers/": json("recruitee-offers.json") }), "examplecoffee", "Example Coffee Co");
  assert.deepEqual(jobs.map((j) => j.id), ["rc-examplecoffee-1450001", "rc-examplecoffee-1450002", "rc-examplecoffee-1450003", "rc-examplecoffee-1450005"], "rascunho e entrada sem id ficam de fora");
  assert.ok(jobs.every(shapeOk));
  const [barista, store, ams, remote] = jobs;
  assert.equal(barista.location, "Dublin, Ireland");
  assert.equal(barista.hours, "part");
  assert.equal(barista.salary, "EUR 13.5-14.25 per hour");
  assert.equal(barista.posted_at, "2026-12-20T09:15:00.000Z");
  assert.match(barista.description, /great coffee & serve customers/);
  assert.match(barista.description, /• Weekend shifts/);
  assert.doesNotMatch(barista.description, /<|&amp;/);
  assert.equal(store.location, "Cork, Ireland / Galway, Ireland");
  assert.equal(store.hours, "full");
  assert.ok(!("salary" in store), "salário vazio não vira texto");
  assert.ok(inIreland(barista.location) && inIreland(store.location) && !inIreland(ams.location));
  assert.equal(remote.remote, true);
});

test("Personio: XML com CDATA e entidades, marca do hotel, escritório como local, Vollzeit", async () => {
  const urls = [];
  const jobs = await personio.list(null, "examplehotels", "Example Hospitality Group", { getText: async (u) => (urls.push(u), fx("personio.xml")) });
  assert.deepEqual(urls, ["https://examplehotels.jobs.personio.de/xml?language=en"]);
  assert.equal(jobs.length, 3, "posição com id inválido fica de fora");
  assert.ok(jobs.every(shapeOk));
  const [room, chef, berlin] = jobs;
  assert.equal(room.title, "Room Attendant & Housekeeper", "título vem do <name> da posição, não da descrição");
  assert.equal(room.company, "The Example Hotel Dublin", "subempresa com outro nome é a marca que contrata");
  assert.equal(chef.company, "Example Hospitality Group", "razão social do próprio grupo fica com o nome conhecido");
  assert.equal(room.location, "Dublin", "escritório repetido aparece uma vez");
  assert.equal(room.hours, "part");
  assert.equal(room.url, "https://examplehotels.jobs.personio.de/job/1820001?language=en");
  assert.match(room.description, /^Your role\nClean and prepare/);
  assert.match(room.description, /Attention to detail & a friendly attitude/);
  assert.match(chef.description, /Busy kitchen in Galway city\./);
  assert.equal(chef.hours, "full");
  assert.equal(berlin.hours, "full", "Vollzeit é tempo integral");
  assert.equal(room.posted_at, "2026-12-21T08:30:00.000Z");
  assert.deepEqual(jobs.filter(inScope).map((j) => j.location), ["Dublin", "Galway"]);
  assert.equal(sectorOf(room.title), sectorOf("Housekeeper"), "a área sai do título como nas outras fontes");
});

test("Personio: resposta que não é o feed (página de erro, HTML) falha com mensagem clara", async () => {
  await assert.rejects(personio.list(null, "nobody", "X", { getText: async () => "<html><body>Not found</body></html>" }), /não é o feed XML/);
});

test("Teamtailor: RSS com tt:locations, remoto, link próprio da empresa e item sem link seguro", async () => {
  const jobs = await teamtailor.list(null, "examplecare", "", { getText: async () => fx("teamtailor.rss") });
  assert.deepEqual(jobs.map((j) => j.id), ["tt-examplecare-5120001", "tt-examplecare-5120002", "tt-examplecare-5120003"]);
  assert.ok(jobs.every(shapeOk));
  const [hca, coord, payroll] = jobs;
  assert.equal(hca.company, "Example Care Services", "sem nome na lista: usa o título do canal");
  assert.equal(hca.title, "Healthcare Assistant – Home Care");
  assert.equal(hca.location, "Limerick, Ireland / Ennis, Ireland");
  assert.equal(hca.posted_at, "2026-12-21T09:00:00.000Z");
  assert.match(hca.description, /QQI Level 5/);
  assert.equal(coord.url, "https://careers.examplecare.ie/jobs/5120002-care-coordinator");
  assert.ok(!inIreland(coord.location), "Belfast é Irlanda do Norte, fora do feed");
  assert.equal(payroll.remote, true);
  assert.equal(payroll.location, "Remote");
  assert.ok(!("hours" in hca), "RSS não diz a jornada: não adivinhamos pelo texto");
});

test("Pinpoint: descrição com seções, salário só quando visível, meio período", async () => {
  const jobs = await pinpoint.list(getFrom({ "https://exampleretail.pinpointhq.com/postings.json": json("pinpoint-postings.json") }), "exampleretail", "Example Retail");
  assert.equal(jobs.length, 2, "vaga sem título fica de fora");
  assert.ok(jobs.every(shapeOk));
  const [sales, mgr] = jobs;
  assert.equal(sales.location, "Kilkenny, Co. Kilkenny");
  assert.ok(inIreland(sales.location));
  assert.equal(sales.hours, "part");
  assert.equal(sales.salary, "€13.50 - €14.00 per hour");
  assert.match(sales.description, /Responsibilities\n• Till\n• Stock/);
  assert.ok(!("salary" in mgr), "compensation_visible=false: não publica o salário");
  assert.ok(!inIreland(mgr.location));
});

test("Breezy: jornada pelo tipo, link fora da Breezy é trocado pelo link oficial", async () => {
  const jobs = await breezy.list(getFrom({ "https://examplecleaning.breezy.hr/json": json("breezy.json") }), "examplecleaning", "Example Cleaning");
  assert.equal(jobs.length, 3);
  assert.ok(jobs.every(shapeOk));
  const [cleaner, sup, madrid] = jobs;
  assert.equal(cleaner.location, "Dublin, Ireland", "cidade e condado iguais aparecem uma vez");
  assert.equal(cleaner.hours, "part");
  assert.equal(cleaner.salary, "€13.50/hr");
  assert.equal(sup.url, "https://examplecleaning.breezy.hr/p/f6e5d4c3b2a1-supervisor", "nunca um link de outro domínio");
  assert.equal(sup.hours, "full");
  assert.ok(!("hours" in madrid));
  assert.deepEqual(jobs.filter(inScope).map((j) => j.title), ["Commercial Cleaner (Evenings)", "Cleaning Supervisor"]);
});

test("identificador da empresa não consegue mudar o endereço buscado", async () => {
  for (const bad of ["evil.com/x", "a@b", "../x", "x y", "", "-x", "a.b", "x?y=1"]) {
    assert.throws(() => slugOk(bad), /inválido/, bad);
    await assert.rejects(recruitee.list(async () => ({ offers: [] }), bad, "X"), /inválido/);
    await assert.rejects(personio.list(null, bad, "X", { getText: async () => "<workzag-jobs/>" }), /inválido/);
  }
  assert.equal(slugOk("Example-Co"), "example-co");
});

test("feed vazio ou quebrado não derruba nada: lista vazia", async () => {
  for (const [p, body] of [[recruitee, {}], [recruitee, { offers: "x" }], [pinpoint, null], [pinpoint, { data: {} }], [breezy, { error: 1 }], [breezy, []]]) {
    assert.deepEqual(await p.list(async () => body, "acme", "Acme"), []);
  }
  assert.deepEqual(await personio.list(null, "acme", "Acme", { getText: async () => "<workzag-jobs></workzag-jobs>" }), []);
  assert.deepEqual(await teamtailor.list(null, "acme", "Acme", { getText: async () => "<rss><channel><title>x</title></channel></rss>" }), []);
});

test("util: datas, jornada, salário, entidades e XML", () => {
  assert.equal(toIso("2026-12-01 10:00:00 UTC"), "2026-12-01T10:00:00.000Z");
  assert.equal(toIso("Mon, 21 Dec 2026 09:00:00 +0000"), "2026-12-21T09:00:00.000Z");
  assert.equal(toIso(1766300000), new Date(1766300000 * 1000).toISOString());
  assert.equal(toIso("soon"), null);
  assert.equal(toIso(""), null);
  assert.deepEqual(["part_time", "Part-Time", "parttime", "Teilzeit", "full_time", "fullTime", "Vollzeit", "contract", null].map(hoursOf), ["part", "part", "part", "part", "full", "full", "full", null, null]);
  assert.equal(salaryText({ min: 30000, max: 30000, currency: "eur", period: "year" }), "EUR 30000 per year");
  assert.equal(salaryText({ min: 0, max: null }), null);
  assert.equal(decodeEntities("caf&eacute; &#8364;12 &#x2013; &bogus;"), "café €12 – &bogus;");
  assert.equal(stripHtml("<p>A&nbsp;B</p><script>x()</script><ul><li>C</li></ul>"), "A B\n• C");
  assert.equal(xmlText("<a><tt:city>Cork</tt:city></a>", "city"), "Cork");
  assert.equal(xmlText("<locations><location>x</location></locations>", "location"), "x", "location não casa com locations");
});

test("caminho inteiro: com o adaptador registrado, as vagas entram no feed, no índice e na faixa certa", async () => {
  // Registro só neste processo de teste (o arquivo de registro é da automação: ver agents5/fontes-done.md).
  const fake = {
    "https://examplecoffee.recruitee.com/api/offers/": json("recruitee-offers.json"),
    "https://exampleretail.pinpointhq.com/postings.json": json("pinpoint-postings.json"),
    "https://examplecleaning.breezy.hr/json": json("breezy.json"),
  };
  const texts = { "https://examplehotels.jobs.personio.de/xml?language=en": fx("personio.xml"), "https://examplecare.teamtailor.com/jobs.rss": fx("teamtailor.rss") };
  const getText = async (u) => { if (!(u in texts)) throw new Error("HTTP 404"); return texts[u]; };
  const saved = { ...PLATFORMS };
  try {
    for (const [id, src] of Object.entries(SOURCES)) PLATFORMS[id] = { list: (g, s, n, o) => src.list(g, s, n, { ...o, getText }) };
    const companies = [["recruitee", "examplecoffee", "Example Coffee Co"], ["personio", "examplehotels", "Example Hospitality Group"], ["teamtailor", "examplecare", "Example Care Services"], ["pinpoint", "exampleretail", "Example Retail"], ["breezy", "examplecleaning", "Example Cleaning"], ["recruitee", "gone", "Gone Ltd"]];
    const feed = await buildFeed(getFrom(fake), { companies, wkGapMs: 0, now: Date.parse("2026-12-24T00:00:00Z") });
    assert.deepEqual(feed.failures, ["Gone Ltd: HTTP 404 https://gone.recruitee.com/api/offers/"], "uma empresa fora do ar não derruba as outras");
    const byAts = feed.jobs.reduce((a, j) => ((a[j.ats] = (a[j.ats] || 0) + 1), a), {});
    assert.deepEqual(byAts, { recruitee: 2, personio: 2, teamtailor: 1, pinpoint: 1, breezy: 2 }, "\"Remote\" sem dizer Europa fica de fora, como nas outras fontes");
    assert.ok(!feed.jobs.some((j) => /Amsterdam|Berlin|Leeds|Madrid|Belfast/.test(j.location)), "só Irlanda ou remoto na Europa");
    assert.equal(new Set(feed.jobs.map((j) => j.id)).size, feed.jobs.length);
    const { index, shards } = splitFeed(feed);
    assert.equal(index.count, 8);
    const room = index.jobs.find((j) => j.id === "pe-examplehotels-1820001");
    assert.equal(room.hours, "part", "jornada chega ao índice da busca");
    assert.match(shards.find((s) => s[room.id])[room.id], /Clean and prepare guest rooms/);
    for (const j of index.jobs) {
      const lane = laneOf(j, { ext: true, auto: { greenhouse: true, workable: true, smartrecruiters: true } });
      assert.equal(lane.ok, false, "fonte nova nunca entra no envio automático");
      assert.ok(!lane.lane, "nem como preenchida para você");
    }
  } finally {
    for (const k of Object.keys(PLATFORMS)) if (!(k in saved)) delete PLATFORMS[k];
  }
});

test("sonda: subdomínios prováveis e só empregadores com vaga na Irlanda", async () => {
  assert.deepEqual(slugVariants("Press Up Group", ["pressup"]), ["pressup", "pressupgroup", "press-up-group", "press-up"]);
  assert.deepEqual(slugVariants("Eddie Rocket's"), ["eddierockets", "eddie-rockets"]);
  assert.deepEqual(slugVariants("Sprout & Co"), ["sproutandco", "sprout-and-co", "sprout"]);
  const fake = { "https://examplecoffee.recruitee.com/api/offers/": json("recruitee-offers.json"), "https://exampleretail.pinpointhq.com/postings.json": json("pinpoint-postings.json") };
  const texts = { "https://examplehotels.jobs.personio.de/xml?language=en": fx("personio.xml") };
  const res = await probeCandidates([["Example Coffee", "alimentação", ["examplecoffee"]], ["Example Hotels", "hotelaria", []], ["Example Retail", "varejo", []], ["Nobody Here", "varejo", []]], {
    get: getFrom(fake), getText: async (u) => { if (!(u in texts)) throw new Error("HTTP 404"); return texts[u]; }, inScope, min: 2,
  });
  assert.deepEqual(res.found.map((f) => [f.platform, f.slug, f.ie, f.part]), [["recruitee", "examplecoffee", 2, 1], ["personio", "examplehotels", 2, 1]], "Pinpoint com 1 vaga na Irlanda fica abaixo do mínimo");
  assert.deepEqual(res.errors, [], "404 de subdomínio que não existe não é erro");
  assert.ok(res.found[0].sample[0].startsWith("Barista (Part-Time)"));
});

test("registro fica no robô diário: feed.js vai para o navegador sem a pasta providers", () => {
  // build-pages.sh copia src/feed.js sozinho para o site. Um import de ./providers/ ali quebraria a busca no navegador.
  const feedSrc = fs.readFileSync(new URL("../src/feed.js", import.meta.url), "utf8");
  assert.doesNotMatch(feedSrc, /from\s+["']\.\/providers\//);
  for (const src of Object.values(SOURCES)) assert.equal(typeof src.list, "function");
});
