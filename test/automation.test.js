import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { startServer, sampleProfile } from "./helpers.js";
import { makeFeedProvider } from "../src/providers/index.js";
import { searchFeed, sectorOf, inIreland, pickApplyEmail, PLATFORMS, buildFeed, addForms, splitFeed, shardOf } from "../src/feed.js";
import { wkSpec, classifySpec } from "../src/oneclick.js";
import fs from "node:fs";

const uniq = () => `a${Date.now()}${Math.random().toString(36).slice(2, 7)}@test.ie`;
// Abre o link de confirmação que chegou no e-mail (quando o envio de e-mails está ligado).
async function confirmEmail(req, email) {
  const box = (await req("GET", "/api/test/outbox")).json;
  const m = box?.findLast?.((x) => x.to === email && /Confirme seu e-mail/.test(x.subject));
  if (!m) return;
  const t = m.html.match(/verify\?t=([\w-]+)/)[1];
  assert.equal((await req("GET", `/api/auth/verify?t=${t}`, undefined, {}, { redirect: "manual" })).status, 303);
}
async function newUser(req) {
  const email = uniq();
  assert.equal((await req("POST", "/api/auth/register", { name: "Ana Lima", email, password: "password123" })).status, 200);
  await confirmEmail(req, email);
  const p = (await req("GET", "/api/profile")).json;
  await req("PUT", "/api/profile", { ...sampleProfile(p), targetRoles: ["Node"] });
  return email;
}

describe("piloto automático", () => {
  test("busca, guarda as novas e prepara as de maior encaixe (Pro)", async () => {
    const srv = await startServer({ JOB_SOURCES: "demo" }); const req = srv.client();
    try {
      await newUser(req);
      const cfg = (await req("GET", "/api/autopilot")).json;
      assert.deepEqual(cfg.roles, ["Node"]); assert.equal(cfg.enabled, false);
      const on = (await req("PUT", "/api/autopilot", { enabled: true, minScore: 0 })).json;
      assert.equal(on.enabled, true);
      const r = (await req("POST", "/api/autopilot/run")).json;
      assert.equal(r.lastSummary.newJobs, 8);
      assert.equal(r.lastSummary.prepared.length, 5);
      const apps = (await req("GET", "/api/applications")).json;
      assert.equal(apps.filter((a) => a.status === "ready").length, 5);
      // Segunda rodada: nada novo, nada repetido.
      const r2 = (await req("POST", "/api/autopilot/run")).json;
      assert.equal(r2.lastSummary.newJobs, 0); assert.equal(r2.lastSummary.prepared.length, 0);
      assert.equal((await req("PUT", "/api/autopilot", { enabled: true, roles: [] })).status, 400);
    } finally { srv.stop(); }
  });

  test("no plano grátis usa só os créditos e avisa que precisa do Pro", async () => {
    const srv = await startServer({ PAYMENT_LINK_URL: "https://buy.stripe.com/test", JOB_SOURCES: "demo" }); const req = srv.client();
    try {
      await newUser(req);
      await req("PUT", "/api/autopilot", { enabled: true, minScore: 0 });
      const s = (await req("POST", "/api/autopilot/run")).json.lastSummary;
      assert.equal(s.prepared.length, 3); assert.equal(s.needsPro, true);
      const me = (await req("GET", "/api/me")).json;
      assert.equal(me.plan.creditsLeft, 0);
      assert.equal(me.newJobs, 5); // as 5 que não couberam no grátis
      await req("POST", "/api/jobs/seen");
      assert.equal((await req("GET", "/api/me")).json.newJobs, 0);
    } finally { srv.stop(); }
  });
});

describe("e-mails", () => {
  test("recuperar senha por e-mail, link de uso único", async () => {
    const srv = await startServer({ SMTP_URL: "log", APP_URL: "https://app.test" }); const req = srv.client();
    try {
      const email = await newUser(req);
      let box = (await req("GET", "/api/test/outbox")).json;
      assert.match(box.at(-1).subject, /Bem-vindo/);
      assert.equal((await req("GET", "/api/config")).json.mail, true);
      assert.equal((await req("POST", "/api/auth/forgot", { email: "ninguem@test.ie" })).status, 200); // não revela
      assert.equal((await req("POST", "/api/auth/forgot", { email })).status, 200);
      box = (await req("GET", "/api/test/outbox")).json;
      const token = box.at(-1).html.match(/#\/nova-senha\/([\w-]+)/)[1];
      assert.match(box.at(-1).html, /https:\/\/app\.test\/#\/nova-senha\//);
      const other = srv.client();
      assert.equal((await other("POST", "/api/auth/reset", { token, password: "short" })).status, 400);
      assert.equal((await other("POST", "/api/auth/reset", { token, password: "nova-senha-123" })).status, 200);
      assert.equal((await other("GET", "/api/me")).json.email, email);
      assert.equal((await req("GET", "/api/me")).status, 401); // sessões antigas encerradas
      assert.equal((await other("POST", "/api/auth/reset", { token, password: "outra-senha-123" })).status, 410);
      const third = srv.client();
      assert.equal((await third("POST", "/api/auth/login", { email, password: "password123" })).status, 401);
      assert.equal((await third("POST", "/api/auth/login", { email, password: "nova-senha-123" })).status, 200);
    } finally { srv.stop(); }
  });

  test("sem SMTP, recuperar senha explica a alternativa", async () => {
    const srv = await startServer(); const req = srv.client();
    try {
      const r = await req("POST", "/api/auth/forgot", { email: "x@test.ie" });
      assert.equal(r.status, 503); assert.match(r.json.error, /suporte/);
    } finally { srv.stop(); }
  });
});

describe("feed de vagas reais", () => {
  const JOBS = [
    { id: "sr-Aramark-1", title: "Catering Assistant", company: "Aramark", location: "Dublin, Ireland", url: "https://x/1", sector: "hospitality", snippet: "Kitchen and cafe", posted_at: new Date().toISOString() },
    { id: "sr-Aramark-2", title: "Kitchen Porter", company: "Aramark", location: "Galway, Ireland", url: "https://x/2", sector: "hospitality", snippet: "", posted_at: null },
    { id: "gh-intercom-3", title: "Customer Support Specialist", company: "Intercom", location: "Dublin, Ireland", url: "https://x/3", sector: "support", snippet: "Zendesk", posted_at: null },
    { id: "sr-JYSK-4", title: "Warehouse Operative", company: "JYSK", location: "Tullamore, Ireland", url: "https://x/4", sector: "logistics", snippet: "", posted_at: null },
  ];
  test("busca em português e inglês, com cidade", () => {
    assert.deepEqual(searchFeed(JOBS, { keywords: "cozinha" }).map((j) => j.id).sort(), ["sr-Aramark-1", "sr-Aramark-2"]);
    assert.deepEqual(searchFeed(JOBS, { keywords: "atendimento" }).map((j) => j.id), ["gh-intercom-3"]);
    assert.deepEqual(searchFeed(JOBS, { keywords: "armazém" }).map((j) => j.id), ["sr-JYSK-4"]);
    assert.deepEqual(searchFeed(JOBS, { keywords: "kitchen", location: "Galway" }).map((j) => j.id), ["sr-Aramark-2"]);
    assert.equal(searchFeed(JOBS, { keywords: "astronauta" }).length, 0);
    assert.equal(sectorOf("Logistics Responsible - Tullamore"), "logistics");
    assert.ok(inIreland("Remote, Ireland") && !inIreland("New York"));
  });
  test("provedor do servidor: índice + descrições sob demanda, e-mail só quando pedido", async () => {
    const calls = [];
    const get = async (url) => {
      calls.push(url);
      if (url.endsWith("/index.json")) return { updated_at: "2026-12-22", jobs: JOBS };
      return Object.fromEntries(JOBS.map((j) => [j.id, j.id === "sr-Aramark-1" ? "Great cafe role. To apply, send your CV to jobs@aramark-cafe.ie" : "For privacy questions contact privacy@x.ie"]));
    };
    const p = makeFeedProvider(get);
    const r = await p.search({ keywords: "catering", location: "" });
    assert.equal(r[0].title, "Catering Assistant");
    assert.match(r[0].description, /Great cafe role/);
    assert.equal(r[0].apply_email, "jobs@aramark-cafe.ie");
    assert.equal(r[0].source, "feed");
    const s = await p.search({ keywords: "support" });
    assert.equal(s[0].apply_email, null); // e-mail de privacidade nunca vira destino de candidatura
    assert.ok(calls.filter((u) => u.endsWith("/index.json")).length === 1, "índice em cache");
  });
  test("escolhe o e-mail de candidatura com segurança", () => {
    assert.equal(pickApplyEmail("Please email your CV and cover letter to careers@acme.ie"), "careers@acme.ie");
    assert.equal(pickApplyEmail("Apply by email: Recruitment@Acme.ie."), "recruitment@acme.ie");
    assert.equal(pickApplyEmail("If you need accommodations during the process, email accommodations@acme.ie"), null);
    assert.equal(pickApplyEmail("Agencies: please contact talent-partners@acme.ie"), null);
    assert.equal(pickApplyEmail("Read how we use your data: candidateprivacy@acme.ie"), null);
    assert.equal(pickApplyEmail("Questions? Contact John at john.smith@acme.ie"), null);
    assert.equal(pickApplyEmail("Send your CV to noreply@acme.ie"), null);
  });
});

describe("envio automático por e-mail", () => {
  test("envia com CV em PDF anexado, marca como enviada e nunca repete", async () => {
    const srv = await startServer({ SMTP_URL: "log", JOB_SOURCES: "demo", AUTOPILOT_MAX_PREPARE: "20" }); const req = srv.client();
    try {
      const email = await newUser(req);
      const on = (await req("PUT", "/api/autopilot", { enabled: true, minScore: 0, autoSend: true })).json;
      assert.equal(on.autoSend, true); assert.equal(on.canSend, true);
      // Sem telefone no perfil: prepara tudo, mas não envia.
      let s = (await req("POST", "/api/autopilot/run")).json.lastSummary;
      assert.equal(s.prepared.length, 8); assert.equal(s.sent.length, 0);
      assert.equal(s.sendSkipped.profile, 5); assert.equal(s.needsClick, 3);
      const p = (await req("GET", "/api/profile")).json;
      await req("PUT", "/api/profile", { ...p, personal: { ...p.personal, phone: "+353 85 000 0000" } });

      const apps = (await req("GET", "/api/applications")).json;
      const barista = apps.find((a) => /Barista/.test(a.title)), dev = apps.find((a) => /Developer/.test(a.title));
      const d = (await req("GET", `/api/applications/${barista.id}`)).json;
      assert.equal(d.send.ok, true); assert.equal(d.send.to, "jobs@grafton-coffee.example");
      assert.equal((await req("GET", `/api/applications/${dev.id}`)).json.send.code, "noemail");

      const sent = (await req("POST", `/api/applications/${barista.id}/send`)).json;
      assert.equal(sent.status, "applied"); assert.ok(sent.applied_at);
      assert.ok(sent.events.some((e) => e.type === "emailed"));
      const msg = (await req("GET", "/api/test/outbox")).json.at(-1);
      assert.equal(msg.to, "jobs@grafton-coffee.example");
      assert.equal(msg.replyTo, email);
      assert.match(msg.from, /^"Ana Lima via StampWise" </);
      assert.equal(msg.attachments[0].filename, "Ana_Lima_CV.pdf");
      assert.ok(msg.attachments[0].size > 1500);
      assert.match(msg.text, /Dear/);
      assert.equal((await req("POST", `/api/applications/${barista.id}/send`)).status, 400); // nunca repete

      // O piloto envia as outras que têm e-mail; as do site da empresa ficam para 1 clique.
      s = (await req("POST", "/api/autopilot/run")).json.lastSummary;
      assert.equal(s.sent.length, 4); assert.equal(s.needsClick, 3);
      const stats = (await req("GET", "/api/stats")).json;
      assert.equal(stats.applied, 5);

      const pdf = await req("GET", `/cv/${barista.id}.pdf`);
      assert.equal(pdf.status, 200); assert.match(pdf.headers.get("content-type"), /application\/pdf/);
      assert.ok(pdf.text.startsWith("%PDF"));
    } finally { srv.stop(); }
  });

  test("limite diário e uma candidatura por empresa", async () => {
    const srv = await startServer({ SMTP_URL: "log", JOB_SOURCES: "demo", AUTOSEND_MAX: "2", AUTOPILOT_MAX_PREPARE: "10" }); const req = srv.client();
    try {
      await newUser(req);
      const p = (await req("GET", "/api/profile")).json;
      await req("PUT", "/api/profile", { ...p, personal: { ...p.personal, phone: "+353 85 000 0000" } });
      await req("PUT", "/api/autopilot", { enabled: true, roles: ["Node", "Java"], minScore: 0, autoSend: true });
      const s = (await req("POST", "/api/autopilot/run")).json.lastSummary;
      assert.equal(s.sent.length, 2);
      assert.equal(s.sendSkipped.cap, 1);
      assert.equal(new Set(s.sent.map((x) => x.to)).size, 2);
    } finally { srv.stop(); }
  });

  test("sem SMTP não liga o envio", async () => {
    const srv = await startServer({ JOB_SOURCES: "demo" }); const req = srv.client();
    try {
      await newUser(req);
      const cfg = (await req("PUT", "/api/autopilot", { enabled: true, minScore: 0, autoSend: true })).json;
      assert.equal(cfg.autoSend, false); assert.equal(cfg.canSend, false);
      const s = (await req("POST", "/api/autopilot/run")).json.lastSummary;
      assert.equal(s.sent.length, 0);
      const id = (await req("GET", "/api/applications")).json[0].id;
      assert.equal((await req("GET", `/api/applications/${id}`)).json.send.code, "nomail");
      assert.equal((await req("POST", `/api/applications/${id}/send`)).status, 400);
    } finally { srv.stop(); }
  });
});

describe("feed: Irlanda de verdade e Workable", () => {
  test("Irlanda: aceita cidades irlandesas; recusa Irlanda do Norte e as Dublins dos EUA", () => {
    for (const l of ["Dublin, Ireland", "Cork, Co. Cork", "Remote, Ireland", "Dublin 2, IE", "Clonee / County Meath / Ireland", "London, UK; Dublin, Ireland", "Belfast or Dublin", "Lismore, Co. Waterford", "Ireland - Letterkenny | Hybrid"])
      assert.ok(inIreland(l), l);
    for (const l of ["New York", "Dublin, OH", "Dublin, Ohio", "Dublin, CA (HQ)", "US-CA-Dublin", "Dublin, GA, United States", "Waterford, MI", "Belfast, Northern Ireland", "Newry, Northern Ireland, United Kingdom",
      "Derry, UK", "Banbridge / Northern Ireland / United Kingdom / Banbridge, United Kingdom", "Remote (i.e. anywhere)", "Waterford, New Jersey, United States"])
      assert.ok(!inIreland(l), l);
  });
  test("Workable: lista do widget público, só vagas na Irlanda, formulário guardado para o app", async () => {
    const FORMS = JSON.parse(fs.readFileSync(new URL("./fixtures/workable/forms.json", import.meta.url)));
    const form = FORMS["wk-yugo-0CDA6985AD"];
    const widget = { name: "Yugo", jobs: [
      { title: "Night Service Assistant", shortcode: "0CDA6985AD", city: "Cork", state: "County Cork", country: "Ireland", locations: [{ city: "Cork", region: "County Cork", country: "Ireland", countryCode: "IE", hidden: false }], description: "<p>Nights in Cork</p>", published_on: "2026-12-20" },
      { title: "Cashier - Dublin", shortcode: "1111111111", city: "Dublin", state: "California", country: "United States", locations: [{ city: "Dublin", region: "California", country: "United States", countryCode: "US" }], description: "x" },
      { title: "Housekeeper", shortcode: "2222222222", city: "Belfast", state: "Northern Ireland", country: "United Kingdom", locations: [], description: "x" },
    ] };
    const calls = [];
    const get = async (u) => { calls.push(u); if (u.includes("/widget/accounts/yugo")) return widget; if (u.endsWith("/jobs/0CDA6985AD/form")) return form; throw new Error("404 " + u); };
    const feed = await buildFeed(get, { companies: [["workable", "yugo", "Yugo"]], wkGapMs: 0 });
    assert.deepEqual(feed.jobs.map((j) => j.id), ["wk-yugo-0CDA6985AD"]);
    const j = feed.jobs[0];
    assert.equal(j.url, "https://apply.workable.com/yugo/j/0CDA6985AD/"); assert.equal(j.ats, "workable"); assert.match(j.description, /Nights in Cork/);
    await addForms(feed, get, { wkSpec, classifySpec, ghSpec: () => ({ q: [] }), wkGapMs: 0 });
    assert.equal(j.oc, "form"); assert.ok(j.need.includes("work"));
    const { forms, index } = splitFeed(feed);
    const spec = forms[shardOf(j.id)][j.id];
    assert.equal(spec.ats, "workable"); assert.equal(spec.url, "https://apply.workable.com/yugo/j/0CDA6985AD/apply/");
    assert.ok(spec.q.some((q) => q.k === "resume") && spec.q.some((q) => q.k === "how_heard"));
    assert.equal(index.jobs[0].oc, "form");
    assert.ok(typeof PLATFORMS.workable.list === "function");
  });
  test("lista de boards: só plataformas conhecidas, sem repetidos, com a atribuição da fonte aberta", () => {
    const d = JSON.parse(fs.readFileSync(new URL("../scripts/boards-ie.json", import.meta.url)));
    assert.match(d._source, /CC BY 4\.0/);
    assert.ok(d.boards.length > 100);
    const seen = new Set();
    for (const [p, s, n] of d.boards) { assert.ok(PLATFORMS[p], p); assert.ok(s && n && !/function/.test(n)); const k = `${p}:${s.toLowerCase()}`; assert.ok(!seen.has(k), k); seen.add(k); }
    for (const bad of ["workable:aureol-global-connections", "workable:toloka-ai", "lever:jobgether", "workable:next-job-abroad"]) assert.ok(!seen.has(bad), bad);
  });
});

test("e-mail de candidatura: caixas de acessibilidade e privacidade nunca recebem o CV (nem no meio do endereço)", async () => {
  const { pickApplyEmail: p } = await import("../src/feed.js");
  assert.equal(p("If you need assistance or an accommodation during the application process, please email reasonableaccommodationsuki@example.com."), null);
  assert.equal(p("If you require any adjustments please email jobs@acme.ie"), null, "o texto pede ajuda, não candidatura");
  assert.equal(p("Please email us at talent.privacy@acme.com"), null);
  assert.equal(p("Please email your CV to jobs@acme.ie"), "jobs@acme.ie");
  assert.equal(p("Send your CV to hr@hotel.ie. For help, contact x@y.ie"), "hr@hotel.ie");
});
