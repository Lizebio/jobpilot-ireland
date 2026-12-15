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
    assert.equal(s.jobs.length, 5);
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

  test("sem pagar: cria conta mas vê paywall; pagamento libera; cancelamento bloqueia", async () => {
    const req = srv.client(), email = uniq();
    assert.equal((await req("POST", "/api/auth/register", { name: "C", email, password: "password123" })).status, 200);
    const me = (await req("GET", "/api/me")).json;
    assert.equal(me.hasAccess, false);
    assert.equal(me.paymentLink, "https://buy.stripe.com/test");
    const blocked = await req("GET", "/api/profile");
    assert.equal(blocked.status, 402);

    assert.equal((await hook({ type: "checkout.session.completed", data: { object: { customer_details: { email }, customer: "cus_1", payment_status: "paid" } } }, "errado")).status, 400);
    assert.equal((await hook({ type: "checkout.session.completed", data: { object: { customer_details: { email: email.toUpperCase() }, customer: "cus_1", payment_status: "paid" } } })).status, 200);
    assert.equal((await req("GET", "/api/profile")).status, 200);

    await hook({ type: "customer.subscription.deleted", data: { object: { customer: "cus_1", status: "canceled" } } });
    assert.equal((await req("GET", "/api/profile")).status, 402);
    await hook({ type: "invoice.paid", data: { object: { customer: "cus_1" } } });
    assert.equal((await req("GET", "/api/profile")).status, 200);
  });

  test("pagou antes de criar a conta: entra direto", async () => {
    const email = uniq();
    await hook({ type: "checkout.session.completed", data: { object: { customer_email: email, customer: "cus_2", payment_status: "paid" } } });
    const req = srv.client();
    await req("POST", "/api/auth/register", { name: "D", email, password: "password123" });
    assert.equal((await req("GET", "/api/me")).json.hasAccess, true);
  });

  test("admin libera, revoga e reseta senha; não-admin é barrado", async () => {
    const adm = srv.client();
    await adm("POST", "/api/auth/register", { name: "Boss", email: "boss@test.ie", password: "password123" });
    assert.equal((await adm("GET", "/api/me")).json.isAdmin, true);
    const user = srv.client(), email = uniq();
    await user("POST", "/api/auth/register", { name: "E", email, password: "password123" });
    assert.equal((await user("GET", "/api/admin/users")).status, 403);

    assert.equal((await adm("POST", "/api/admin/grant", { email })).status, 200);
    assert.equal((await user("GET", "/api/profile")).status, 200);
    const list = (await adm("GET", "/api/admin/users")).json;
    assert.ok(list.users.find((u) => u.email === email).access);
    await adm("POST", "/api/admin/revoke", { email });
    assert.equal((await user("GET", "/api/profile")).status, 402);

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
    assert.equal((await req("GET", "/api/profile")).status, 200);
  });
});
