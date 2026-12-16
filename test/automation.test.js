import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { startServer, sampleProfile } from "./helpers.js";
import { makeBoardsProvider, inIreland } from "../src/providers/boards.js";

const uniq = () => `a${Date.now()}${Math.random().toString(36).slice(2, 7)}@test.ie`;
async function newUser(req) {
  const email = uniq();
  assert.equal((await req("POST", "/api/auth/register", { name: "Ana Lima", email, password: "password123" })).status, 200);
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
      assert.equal(r.lastSummary.newJobs, 5);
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
      assert.equal(me.newJobs, 2); // as 2 que não couberam no grátis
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

describe("páginas de carreira (Greenhouse/Lever/Ashby)", () => {
  test("filtra Irlanda e a busca, de várias plataformas", async () => {
    process.env.EMPLOYER_BOARDS = "greenhouse:acme,lever:beta,ashby:gamma,greenhouse:down";
    const calls = [];
    const getJSON = async (url) => {
      calls.push(url);
      if (url.includes("/down/")) throw new Error("404");
      if (url.includes("greenhouse")) return { jobs: [
        { id: 1, title: "Customer Support Specialist", location: { name: "Dublin, Ireland" }, absolute_url: "https://x/1", content: "&lt;p&gt;Zendesk&lt;/p&gt;" },
        { id: 2, title: "Customer Support Specialist", location: { name: "San Francisco, CA" }, absolute_url: "https://x/2", content: "" },
      ] };
      if (url.includes("lever")) return [{ id: "b1", text: "Support Engineer", categories: { location: "Cork", team: "Customer" }, hostedUrl: "https://l/1", descriptionPlain: "Help customers" }];
      return { jobs: [{ id: "g1", title: "Barista", location: "Remote - EMEA", jobUrl: "https://a/1", descriptionPlain: "Coffee", isRemote: true }] };
    };
    const p = makeBoardsProvider({ getJSON, strip: (h) => h.replace(/<[^>]+>/g, "") });
    const r = await p.search({ keywords: "support", location: "" });
    assert.deepEqual(r.map((j) => j.title).sort(), ["Customer Support Specialist", "Support Engineer"]);
    assert.equal(r.find((j) => j.company === "Acme").description, "Zendesk");
    assert.equal((await p.search({ keywords: "barista" })).length, 1);
    assert.equal((await p.search({ keywords: "support", location: "Cork" })).length, 1);
    assert.equal(calls.length, 6); // cache: as que responderam não são chamadas de novo; a que falhou tenta de novo
    assert.ok(inIreland("Remote, Ireland") && !inIreland("New York"));
    delete process.env.EMPLOYER_BOARDS;
  });
});
