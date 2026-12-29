import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startServer, sampleProfile } from "./helpers.js";
import { replyAlias, parseAlias, parseInbound, classifyReply, nextStatus, normAlert, pickNew } from "../src/notify.js";

const uniq = () => `u${Date.now()}${Math.random().toString(36).slice(2, 7)}@test.ie`;
const outbox = async (req) => (await req("GET", "/api/test/outbox")).json;
const linkIn = (m, re) => m.html.match(re)?.[1];

describe("e-mail: funções puras", () => {
  test("endereço de resposta é assinado e não pode ser inventado", () => {
    const a = replyAlias(42, "segredo", "in.stampwise.ie");
    assert.match(a, /^r\.42\.[a-z0-9]{10}@in\.stampwise\.ie$/);
    assert.equal(parseAlias(`Recrutamento <${a}>`, "segredo", "in.stampwise.ie"), 42);
    assert.equal(parseAlias(["outro@x.ie", a.toUpperCase()], "segredo", "in.stampwise.ie"), 42);
    assert.equal(parseAlias(a.replace("r.42.", "r.43."), "segredo", "in.stampwise.ie"), null, "trocar o número invalida");
    assert.equal(parseAlias(a, "outro-segredo", "in.stampwise.ie"), null);
    assert.equal(parseAlias(a.replace("in.stampwise.ie", "evil.ie"), "segredo", "in.stampwise.ie"), null);
  });
  test("lê os formatos de Postmark, Mailgun e genérico", () => {
    assert.deepEqual(parseInbound({ OriginalRecipient: "r@x", From: "A <a@b.ie>", Subject: "Oi", TextBody: "corpo" }), { to: "r@x", from: "A <a@b.ie>", subject: "Oi", text: "corpo" });
    assert.equal(parseInbound({ recipient: "r@x", sender: "a@b", subject: "S", "body-plain": "mg" }).text, "mg");
    assert.equal(parseInbound({ to: "r@x", html: "<p>Olá <b>você</b></p>" }).text, "Olá você");
  });
  test("entende a resposta da empresa (e ignora a citação do e-mail original)", () => {
    assert.equal(classifyReply("Re: Barista", "Hi Ana, could you come in for a chat on Tuesday? Let us know your availability for a call.").status, "interview");
    assert.equal(classifyReply("Your application", "Unfortunately we have decided to move forward with other candidates.").status, "rejected");
    assert.equal(classifyReply("Offer", "We are pleased to offer you the position").status, "offer");
    assert.equal(classifyReply("Thanks", "Thank you for applying, we will be in touch.").status, "screening");
    assert.equal(classifyReply("Automatic reply: out of office", "I am away").kind, "auto");
    const quoted = "Thanks, received.\n\nOn Mon, 1 Dec 2026, Ana wrote:\n> I would love an interview";
    assert.equal(classifyReply("Re: application", quoted).status, "screening", "o texto citado não conta");
  });
  test("o quadro só anda para a frente", () => {
    assert.equal(nextStatus("applied", "interview"), "interview");
    assert.equal(nextStatus("interview", "screening"), null);
    assert.equal(nextStatus("interview", "rejected"), "rejected");
    assert.equal(nextStatus("hired", "rejected"), null);
    assert.equal(nextStatus("rejected", "screening"), null);
  });
  test("alertas: palavras limpas e só vagas novas", () => {
    assert.deepEqual(normAlert({ keywords: "  barista ,  chef\n,,a,b,c,d", location: " Dublin " }), { keywords: "barista, chef, a, b, c", location: "Dublin" });
    const now = Date.parse("2026-12-20");
    const jobs = [{ id: "1", posted_at: "2026-12-19" }, { id: "2", posted_at: "2026-10-01" }, { id: "3" }, { id: "4", posted_at: "2026-12-18" }];
    assert.deepEqual(pickNew(jobs, ["4"], now).map((j) => j.id), ["1", "3"]);
  });
});

describe("e-mail: conta, alertas e respostas", () => {
  let srv, feed, feedUrl;
  const recent = new Date(Date.now() - 864e5).toISOString();
  before(async () => {
    const jobs = [
      { id: "gh-1", title: "Barista", company: "Bean Co", location: "Dublin, Ireland", url: "https://jobs.example/1", sector: "hospitality", posted_at: recent },
      { id: "gh-2", title: "Head Barista", company: "Cup Ltd", location: "Dublin", url: "https://jobs.example/2", sector: "hospitality", posted_at: recent },
      { id: "gh-3", title: "Software Engineer", company: "Tech", location: "Cork", url: "https://jobs.example/3", sector: "tech", posted_at: recent },
    ];
    const desc = { "gh-1": "Send your CV to jobs@beanco.ie. Barista with coffee experience.", "gh-2": "Head barista. Please email your CV to jobs@otherco.ie" };
    feed = http.createServer((q, r) => { r.setHeader("Content-Type", "application/json"); r.end(q.url.endsWith("index.json") ? JSON.stringify({ updated_at: recent, jobs }) : JSON.stringify(desc)); });
    await new Promise((ok) => feed.listen(0, "127.0.0.1", ok));
    feedUrl = `http://127.0.0.1:${feed.address().port}`;
    srv = await startServer({ SMTP_URL: "log", APP_URL: "https://app.stampwise.test", FEED: "1", FEED_URL: feedUrl, INBOUND_DOMAIN: "in.stampwise.test", INBOUND_SECRET: "s3cr3t-inbound-token", ALERT_ORIGINS: "https://lizebio.github.io" });
  });
  after(() => { srv?.stop(); feed?.close(); });

  test("conta nova precisa confirmar o e-mail; o link vale uma vez", async () => {
    const req = srv.client(), email = uniq();
    await req("POST", "/api/auth/register", { name: "Rui", email, password: "password123" });
    assert.equal((await req("GET", "/api/me")).json.emailVerified, false);
    const m = (await outbox(req)).findLast((x) => x.to === email && /Confirme seu e-mail/.test(x.subject));
    const t = linkIn(m, /verify\?t=([\w-]+)/);
    assert.ok(t);
    assert.equal((await req("GET", `/api/auth/verify?t=${t}`, undefined, {}, { redirect: "manual" })).status, 303);
    assert.equal((await req("GET", "/api/me")).json.emailVerified, true);
    assert.equal((await req("GET", `/api/auth/verify?t=${t}`, undefined, {}, { redirect: "manual" })).status, 410, "segunda vez não vale");
    assert.equal((await req("GET", "/api/auth/verify?t=inventado", undefined, {}, { redirect: "manual" })).status, 410);
  });

  test("alerta sem conta: confirma, recebe só vagas novas e descadastra em 1 clique", async () => {
    const req = srv.client(), email = uniq();
    const r = await req("POST", "/api/alerts", { email, keywords: "barista", location: "Dublin" }, { origin: "https://lizebio.github.io" });
    assert.equal(r.status, 200); assert.equal(r.json.pending, true);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://lizebio.github.io", "o site do GitHub Pages pode criar alertas");
    assert.equal((await req("POST", "/api/alerts", { email: uniq(), keywords: "x" }, { origin: "https://evil.example" })).headers.get("access-control-allow-origin"), null);
    // Sem confirmar, nada é enviado.
    assert.equal((await req("POST", "/api/test/alerts-tick")).json.sent, 0);
    const conf = (await outbox(req)).findLast((x) => x.to === email);
    assert.match(conf.subject, /Confirme seu alerta/);
    const ct = linkIn(conf, /confirm\?t=([\w.-]+)/);
    assert.equal((await req("GET", `/api/alerts/confirm?t=${ct.slice(0, -1) + (ct.endsWith("x") ? "y" : "x")}`)).status, 410, "token adulterado não confirma");
    assert.equal((await req("GET", `/api/alerts/confirm?t=${ct}`)).status, 200);
    assert.equal((await req("POST", "/api/test/alerts-tick")).json.sent, 1);
    const digest = (await outbox(req)).findLast((x) => x.to === email);
    assert.match(digest.subject, /2 vagas novas: barista em Dublin/);
    assert.ok(digest.html.includes("Bean Co") && !digest.html.includes("Software Engineer"));
    assert.match(digest.headers["List-Unsubscribe"], /unsubscribe\?t=/);
    assert.equal(digest.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    // As mesmas vagas nunca são enviadas de novo.
    assert.equal((await req("POST", "/api/test/alerts-tick")).json.sent, 0);
    // Descadastro: abrir o link não descadastra (robôs de e-mail abrem links); o clique (POST) sim.
    const ut = linkIn(digest, /unsubscribe\?t=([\w.-]+)/);
    assert.match((await req("GET", `/api/alerts/unsubscribe?t=${ut}`)).text, /Parar de receber/);
    assert.match((await req("POST", `/api/alerts/unsubscribe?t=${ut}`, "List-Unsubscribe=One-Click", { "Content-Type": "application/x-www-form-urlencoded" })).text, /alerta desligado/);
  });

  test("alerta com conta confirmada já nasce ativo; limite de 5 por e-mail; apagar", async () => {
    const req = srv.client(), email = uniq();
    await req("POST", "/api/auth/register", { name: "Bia", email, password: "password123" });
    const m = (await outbox(req)).findLast((x) => x.to === email && /Confirme seu e-mail/.test(x.subject));
    await req("GET", `/api/auth/verify?t=${linkIn(m, /verify\?t=([\w-]+)/)}`, undefined, {}, { redirect: "manual" });
    const r = await req("POST", "/api/alerts", { keywords: "chef" });
    assert.equal(r.json.confirmed, true);
    for (const k of ["a1", "a2", "a3", "a4"]) assert.equal((await req("POST", "/api/alerts", { keywords: k })).status, 200);
    assert.equal((await req("POST", "/api/alerts", { keywords: "a5" })).status, 400, "no máximo 5");
    const mine = (await req("GET", "/api/alerts/mine")).json;
    assert.equal(mine.length, 5);
    assert.equal((await req("DELETE", `/api/alerts/${mine[0].id}`)).status, 200);
    assert.equal((await req("GET", "/api/alerts/mine")).json.length, 4);
    // Outra pessoa não apaga o alerta dos outros.
    const other = srv.client();
    await other("POST", "/api/auth/register", { name: "X", email: uniq(), password: "password123" });
    assert.equal((await other("DELETE", `/api/alerts/${mine[1].id}`)).status, 404);
  });

  test("resposta da empresa atualiza o quadro e chega no e-mail do candidato", async () => {
    const req = srv.client(), email = uniq();
    await req("POST", "/api/auth/register", { name: "Ana Lima", email, password: "password123" });
    const vm = (await outbox(req)).findLast((x) => x.to === email && /Confirme seu e-mail/.test(x.subject));
    await req("GET", `/api/auth/verify?t=${linkIn(vm, /verify\?t=([\w-]+)/)}`, undefined, {}, { redirect: "manual" });
    const p = (await req("GET", "/api/profile")).json;
    await req("PUT", "/api/profile", { ...sampleProfile(p), personal: { ...sampleProfile(p).personal, email, phone: "+353 85 000 0000" } });
    // Vaga digitada à mão nunca sai pelo SMTP do site (senão viraria um disparador de e-mail para qualquer endereço).
    const fake = (await req("POST", "/api/jobs", { title: "Barista", company: "Bean Co", location: "Dublin", description: "Send your CV to victim@other.ie.", apply_email: "victim@other.ie", source: "feed" })).json;
    const fa = (await req("POST", `/api/jobs/${fake.id}/prepare`)).json;
    assert.equal((await req("POST", `/api/applications/${fa.id}/send`)).status, 400);
    assert.ok(!(await outbox(req)).some((x) => x.to === "victim@other.ie"));
    await req("DELETE", `/api/jobs/${fake.id}`);
    const sr = (await req("POST", "/api/search", { keywords: "barista", location: "Dublin" })).json;
    const job = sr.jobs?.find((j) => j.company === "Bean Co");
    assert.ok(job, JSON.stringify(sr).slice(0, 400));
    assert.equal(job.apply_email, "jobs@beanco.ie");
    const app = (await req("POST", `/api/jobs/${job.id}/prepare`)).json;
    assert.equal((await req("POST", `/api/applications/${app.id}/send`)).status, 200);
    const sent = (await outbox(req)).findLast((x) => x.to === "jobs@beanco.ie");
    assert.match(sent.replyTo, new RegExp(`^r\\.${app.id}\\.[a-z0-9]{10}@in\\.stampwise\\.test$`), "respostas passam pelo endereço da candidatura");
    assert.equal(sent.bcc, email, "cópia para o candidato");

    const hook = (secret, body) => req("POST", `/api/inbound/email/${secret}`, body);
    assert.equal((await hook("errado-errado-errado", { To: sent.replyTo })).status, 404, "segredo errado: nada acontece");
    const forged = sent.replyTo.replace(`r.${app.id}.`, `r.${app.id + 1}.`);
    assert.equal((await hook("s3cr3t-inbound-token", { To: forged, From: "x@y.ie", Subject: "Interview", TextBody: "interview" })).json.ignored, true);

    const r = await hook("s3cr3t-inbound-token", { To: sent.replyTo, From: "Maria <maria@beanco.ie>", Subject: "Re: Barista", TextBody: "Hi Ana, thanks! Could you come in for a trial shift on Friday?" });
    assert.deepEqual([r.json.status, r.json.kind], ["interview", "interview"]);
    const d = (await req("GET", `/api/applications/${app.id}`)).json;
    assert.equal(d.status, "interview"); assert.ok(d.responded_at);
    assert.ok(d.events.some((e) => e.type === "reply" && /maria@beanco\.ie/.test(e.detail)));
    const fwd = (await outbox(req)).findLast((x) => x.to === email);
    assert.equal(fwd.replyTo, "maria@beanco.ie", "responder vai direto para a empresa");
    assert.match(fwd.subject, /\[Entrevista\] Re: Barista/);
    assert.ok(fwd.html.includes("trial shift"));
    // "Recebemos sua candidatura" depois não desfaz a entrevista.
    await hook("s3cr3t-inbound-token", { To: sent.replyTo, From: "hr@beanco.ie", Subject: "Thanks", TextBody: "Thank you for applying" });
    assert.equal((await req("GET", `/api/applications/${app.id}`)).json.status, "interview");
  });

  test("sem e-mail confirmado não envia candidatura", async () => {
    const req = srv.client(), email = uniq();
    await req("POST", "/api/auth/register", { name: "Ana Lima", email, password: "password123" });
    const p = (await req("GET", "/api/profile")).json;
    await req("PUT", "/api/profile", { ...sampleProfile(p), personal: { ...sampleProfile(p).personal, email, phone: "+353 85 000 0000" } });
    const job = (await req("POST", "/api/search", { keywords: "barista", location: "Dublin" })).json.jobs.find((j) => j.company === "Cup Ltd");
    const app = (await req("POST", `/api/jobs/${job.id}/prepare`)).json;
    const d = (await req("GET", `/api/applications/${app.id}`)).json;
    assert.equal(d.send.code, "verify");
    assert.equal((await req("POST", "/api/auth/resend-verify")).status, 200);
  });
});
