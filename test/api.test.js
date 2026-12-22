import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { startServer, makePdf, sampleProfile } from "./helpers.js";
import { signStripePayload } from "../src/stripe.js";

const uniq = () => `u${Date.now()}${Math.random().toString(36).slice(2, 7)}@test.ie`;

describe("fluxo principal (cadastro aberto)", () => {
  let srv, req;
  before(async () => { srv = await startServer(); req = srv.client(); });
  after(() => srv.stop());

  test("cadastro, perfil, busca, lote, status e estatísticas", async () => {
    assert.equal((await req("POST", "/api/auth/register", { name: "Ana", email: uniq(), password: "password123" })).status, 200);
    const me = (await req("GET", "/api/me")).json;
    assert.equal(me.hasAccess, true);
    const p = (await req("GET", "/api/profile")).json;
    assert.equal((await req("PUT", "/api/profile", sampleProfile(p))).status, 200);

    const s = (await req("POST", "/api/search", { keywords: "Node", kind: "job", sources: ["demo"] })).json;
    assert.equal(s.jobs.length, 8);
    const dev = s.jobs.find((j) => /Developer/.test(j.title)), sup = s.jobs.find((j) => /Support/.test(j.title));
    assert.equal(dev.visa_sponsorship, 1);

    const batch = (await req("POST", "/api/jobs/prepare-batch", { ids: [dev.id, sup.id] })).json;
    assert.ok(batch.every((b) => b.ok));
    const a = batch.find((b) => b.id === dev.id).application;
    assert.equal(a.status, "ready");

    await req("PATCH", `/api/applications/${a.id}`, { status: "applied" });
    const a2 = batch.find((b) => b.id === sup.id).application;
    await req("PATCH", `/api/applications/${a2.id}`, { status: "applied" });
    await req("PATCH", `/api/applications/${a2.id}`, { status: "interview" });
    const st = (await req("GET", "/api/stats")).json;
    assert.deepEqual([st.applied, st.responded, st.responseRate, st.interviews], [2, 1, 50, 1]);

    const cv = await req("GET", `/cv/${a.id}`);
    assert.match(cv.text, /Work authorisation/);
    assert.equal((await req("GET", `/letter/${a.id}`)).status, 200);

    const prep = (await req("POST", `/api/applications/${a2.id}/interview-prep`)).json;
    assert.ok(prep.questions.length >= 6);
    assert.ok((await req("GET", `/api/applications/${a2.id}`)).json.prep.questions.length >= 6);

    const fu = (await req("POST", `/api/applications/${a.id}/followup`)).json;
    assert.match(fu.subject, /Following up/);
    const after = (await req("POST", `/api/applications/${a.id}/followup`, { sent: true })).json;
    assert.ok(after.events.some((e) => e.type === "followup_sent"));
  });

  test("importa CV em PDF", async () => {
    const pdf = makePdf(["Maria Silva", "Customer Support Agent at Acme (2021-2024)", "Skills: Zendesk, CRM, Excel, Communication", "Handled 50 tickets per day with high satisfaction"]);
    const r = await req("POST", "/api/profile/import-file", { filename: "cv.pdf", data: pdf.toString("base64") });
    assert.equal(r.status, 200, r.text);
    const names = r.json.profile.skills.map((s) => (s.name || s).toLowerCase());
    assert.ok(names.includes("zendesk") && names.includes("excel"), names.join(","));
    const badFile = await req("POST", "/api/profile/import-file", { filename: "x.bin", data: Buffer.from([0, 1, 2, 0, 5]).toString("base64") });
    assert.equal(badFile.status, 415);
  });

  test("exporta e exclui a conta (GDPR)", async () => {
    const exp = await req("GET", "/api/account/export");
    assert.equal(exp.status, 200);
    assert.ok(exp.json.profile && exp.json.applications.length >= 2);
    assert.match(exp.headers.get("content-disposition"), /attachment/);
    assert.equal((await req("DELETE", "/api/account", { password: "errada123" })).status, 403);
    assert.equal((await req("DELETE", "/api/account", { password: "password123" })).status, 200);
    assert.equal((await req("GET", "/api/me")).status, 401);
  });

  test("trocar senha", async () => {
    const r2 = srv.client(), email = uniq();
    await r2("POST", "/api/auth/register", { name: "B", email, password: "password123" });
    assert.equal((await r2("POST", "/api/account/password", { current: "nope", password: "newpass123" })).status, 403);
    assert.equal((await r2("POST", "/api/account/password", { current: "password123", password: "newpass123" })).status, 200);
    const r3 = srv.client();
    assert.equal((await r3("POST", "/api/auth/login", { email, password: "newpass123" })).status, 200);
  });

  test("isolamento entre usuários", async () => {
    const u1 = srv.client(), u2 = srv.client();
    await u1("POST", "/api/auth/register", { name: "U1", email: uniq(), password: "password123" });
    await u2("POST", "/api/auth/register", { name: "U2", email: uniq(), password: "password123" });
    const j = (await u1("POST", "/api/jobs", { title: "Secreta", description: "Vaga do usuário 1" })).json;
    assert.equal((await u2("GET", `/api/jobs/${j.id}`)).status, 404);
    assert.equal((await u2("GET", "/api/jobs?kind=job")).json.length, 0);
  });
});

describe("venda: link de pagamento + webhook do Stripe + admin", () => {
  const SECRET = "whsec_test123";
  let srv;
  before(async () => {
    srv = await startServer({ PAYMENT_LINK_URL: "https://buy.stripe.com/test", STRIPE_WEBHOOK_SECRET: SECRET, ADMIN_EMAILS: "boss@test.ie", NODE_ENV: "production" });
  });
  after(() => srv.stop());

  const hook = (event, secret = SECRET) => {
    const body = JSON.stringify(event);
    return srv.client()("POST", "/api/stripe/webhook", body, { "Content-Type": "application/json", "Stripe-Signature": signStripePayload(body, secret) });
  };

  test("plano grátis: entra, usa 3 candidaturas completas, 4ª pede o Pro; pagamento libera; cancelamento volta ao grátis", async () => {
    const req = srv.client(), email = uniq();
    assert.equal((await req("POST", "/api/auth/register", { name: "C", email, password: "password123" })).status, 200);
    const me = (await req("GET", "/api/me")).json;
    assert.equal(me.pro, false);
    assert.deepEqual([me.plan.tier, me.plan.creditsLeft, me.plan.freeCredits], ["free", 3, 3]);
    assert.equal(me.paymentLink, "https://buy.stripe.com/test");
    const p = (await req("GET", "/api/profile")).json;
    assert.equal((await req("PUT", "/api/profile", sampleProfile(p))).status, 200, "grátis usa o perfil");

    const jobs = (await req("POST", "/api/search", { keywords: "Support", kind: "job", sources: ["demo"] })).json.jobs;
    const batch = (await req("POST", "/api/jobs/prepare-batch", { ids: jobs.slice(0, 4).map((j) => j.id) })).json;
    assert.equal(batch.filter((b) => b.ok).length, 3, "3 grátis");
    const blocked = batch.find((b) => !b.ok);
    assert.equal(blocked.upgrade, true);
    assert.equal((await req("GET", "/api/me")).json.plan.creditsLeft, 0);

    const one = await req("POST", `/api/jobs/${jobs[4].id}/prepare`);
    assert.equal(one.status, 402);
    assert.equal(one.json.upgrade, true);
    // Regerar uma do teste não consome nem bloqueia.
    assert.equal((await req("POST", `/api/jobs/${batch[0].id}/prepare`)).status, 200);
    // Entrevista nas candidaturas do teste: liberada.
    const a1 = batch.find((b) => b.ok).application;
    assert.equal((await req("POST", `/api/applications/${a1.id}/interview-prep`)).status, 200);
    // Só acompanhar (enviada por fora): grátis e ilimitado, mas sem recursos Pro.
    const tracked = (await req("POST", `/api/jobs/${jobs[4].id}/track`)).json;
    assert.equal(tracked.status, "applied");
    assert.ok(tracked.applied_at);
    assert.equal((await req("POST", `/api/applications/${tracked.id}/interview-prep`)).status, 402);
    assert.equal((await req("GET", "/api/stats")).json.applied, 1);

    assert.equal((await hook({ type: "checkout.session.completed", data: { object: { customer_details: { email }, customer: "cus_1", payment_status: "paid" } } }, "errado")).status, 400);
    assert.equal((await hook({ type: "checkout.session.completed", data: { object: { customer_details: { email: email.toUpperCase() }, customer: "cus_1", payment_status: "paid" } } })).status, 200);
    assert.equal((await req("GET", "/api/me")).json.pro, true);
    assert.equal((await req("POST", `/api/jobs/${jobs[4].id}/prepare`)).status, 200, "Pro prepara sem limite");

    await hook({ type: "customer.subscription.deleted", data: { object: { customer: "cus_1", status: "canceled" } } });
    const after = (await req("GET", "/api/me")).json;
    assert.deepEqual([after.pro, after.plan.tier], [false, "free"]);
    assert.equal((await req("GET", "/api/applications")).status, 200, "dados continuam acessíveis");
    await hook({ type: "invoice.paid", data: { object: { customer: "cus_1" } } });
    assert.equal((await req("GET", "/api/me")).json.pro, true);
  });

  test("passes: referência da conta, soma de dias, reembolso revoga, aviso repetido não conta duas vezes", async () => {
    const req = srv.client(), email = uniq();
    await req("POST", "/api/auth/register", { name: "P", email, password: "password123" });
    const me = (await req("GET", "/api/me")).json;
    assert.equal(me.passes.length, 1, "PAYMENT_LINK_URL antigo vira um passe de 30 dias");
    assert.equal(me.passes[0].days, 30);
    // Pagou com outro e-mail, mas a referência aponta a conta certa.
    const ev = (id, extra) => ({ id, type: "checkout.session.completed", data: { object: { mode: "payment", payment_status: "paid", client_reference_id: `u${me.id}d30`, customer_details: { email: "outro@pagador.ie" }, amount_total: 1290, payment_intent: "pi_A", ...extra } } });
    assert.equal((await hook(ev("evt_1"))).status, 200);
    let m = (await req("GET", "/api/me")).json;
    assert.equal(m.pro, true);
    const d1 = new Date(m.plan.passUntil);
    assert.ok(Math.abs(d1 - Date.now() - 30 * 864e5) < 120e3, "30 dias a partir de agora");
    assert.equal((await hook(ev("evt_1"))).json.duplicate, true, "mesmo aviso de novo é ignorado");
    assert.equal(+new Date((await req("GET", "/api/me")).json.plan.passUntil), +d1);
    // Comprar de novo antes de acabar soma ao que resta.
    await hook(ev("evt_2", { payment_intent: "pi_B" }));
    m = (await req("GET", "/api/me")).json;
    assert.ok(Math.abs(new Date(m.plan.passUntil) - d1 - 30 * 864e5) < 120e3, "soma 30 dias ao prazo");
    // Reembolso do último pagamento: o passe termina na hora.
    await hook({ id: "evt_3", type: "charge.refunded", data: { object: { payment_intent: "pi_B", refunded: true } } });
    m = (await req("GET", "/api/me")).json;
    assert.deepEqual([m.pro, m.plan.tier, m.plan.status], [false, "free", "refunded"]);
    // Admin libera 7 dias.
    const boss = srv.client();
    await boss("POST", "/api/auth/register", { name: "Boss", email: "boss@test.ie", password: "password123" });
    await boss("POST", "/api/auth/login", { email: "boss@test.ie", password: "password123" });
    assert.equal((await boss("POST", "/api/admin/grant", { email, days: 7 })).status, 200);
    m = (await req("GET", "/api/me")).json;
    assert.ok(m.pro && Math.abs(new Date(m.plan.passUntil) - Date.now() - 7 * 864e5) < 120e3, "7 dias pelo admin");
  });

  test("importa o backup da versão gratuita (navegador) para a conta", async () => {
    const req = srv.client();
    await req("POST", "/api/auth/register", { name: "F", email: uniq(), password: "password123" });
    const backup = {
      profile: sampleProfile({ personal: {}, ireland: {}, experience: [], education: [], projects: [], knowledgeBank: [], skills: [], languages: [], certifications: [], targetRoles: [] }),
      jobs: [{ id: 5, kind: "job", source: "manual", external_id: "x1", title: "Barista", company: "Cafe", description: "Coffee and customer service" }],
      applications: [{ id: 9, job_id: 5, status: "applied", applied_at: "2026-11-01T10:00:00.000Z", cover_letter: { subject: "s", body: "b" }, notes: "n" }],
      events: [{ application_id: 9, type: "status", detail: "ready → applied" }],
    };
    const r = (await req("POST", "/api/account/import-local", { data: backup })).json;
    assert.deepEqual([r.jobs, r.applications, r.profile], [1, 1, true]);
    const apps = (await req("GET", "/api/applications")).json;
    assert.equal(apps[0].title, "Barista");
    assert.equal(apps[0].applied_at, "2026-11-01 10:00:00");
    assert.equal((await req("POST", "/api/account/import-local", { data: { nope: 1 } })).status, 400);
  });

  test("pagou antes de criar a conta: entra direto", async () => {
    const email = uniq();
    await hook({ type: "checkout.session.completed", data: { object: { customer_email: email, customer: "cus_2", payment_status: "paid" } } });
    const req = srv.client();
    await req("POST", "/api/auth/register", { name: "D", email, password: "password123" });
    assert.equal((await req("GET", "/api/me")).json.pro, true);
  });

  test("admin libera, revoga e reseta senha; não-admin é barrado", async () => {
    const adm = srv.client();
    await adm("POST", "/api/auth/register", { name: "Boss", email: "boss@test.ie", password: "password123" });
    await adm("POST", "/api/auth/login", { email: "boss@test.ie", password: "password123" });
    assert.equal((await adm("GET", "/api/me")).json.isAdmin, true);
    const user = srv.client(), email = uniq();
    await user("POST", "/api/auth/register", { name: "E", email, password: "password123" });
    assert.equal((await user("GET", "/api/admin/users")).status, 403);

    assert.equal((await user("GET", "/api/me")).json.pro, false);
    assert.equal((await adm("POST", "/api/admin/grant", { email })).status, 200);
    assert.equal((await user("GET", "/api/me")).json.pro, true);
    const list = (await adm("GET", "/api/admin/users")).json;
    assert.ok(list.users.find((u) => u.email === email).access);
    await adm("POST", "/api/admin/revoke", { email });
    assert.equal((await user("GET", "/api/me")).json.pro, false);

    const { tempPassword } = (await adm("POST", "/api/admin/reset-password", { email })).json;
    assert.equal((await user("GET", "/api/me")).status, 401, "sessões antigas caem");
    assert.equal((await srv.client()("POST", "/api/auth/login", { email, password: tempPassword })).status, 200);
  });

  test("produção: cookie Secure, cabeçalhos e limite de tentativas", async () => {
    const req = srv.client();
    const r = await req("POST", "/api/auth/register", { name: "F", email: uniq(), password: "password123" });
    assert.match(r.headers.get("set-cookie"), /Secure/);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    let last;
    for (let i = 0; i < 22; i++) last = await req("POST", "/api/auth/login", { email: "x@y.ie", password: "wrongpass" });
    assert.equal(last.status, 429);
  });
});

describe("venda: só códigos de convite", () => {
  let srv;
  before(async () => { srv = await startServer({ INVITE_CODES: "ABC,XYZ" }); });
  after(() => srv.stop());

  test("cadastro exige código válido", async () => {
    const req = srv.client();
    assert.equal((await req("GET", "/api/config")).json.inviteRequired, true);
    assert.equal((await req("POST", "/api/auth/register", { name: "G", email: uniq(), password: "password123" })).status, 403);
    assert.equal((await req("POST", "/api/auth/register", { name: "G", email: uniq(), password: "password123", invite: "nope" })).status, 403);
    assert.equal((await req("POST", "/api/auth/register", { name: "G", email: uniq(), password: "password123", invite: "XYZ" })).status, 200);
    assert.equal((await req("GET", "/api/me")).json.pro, true, "código de convite dá o Pro");
  });
});
