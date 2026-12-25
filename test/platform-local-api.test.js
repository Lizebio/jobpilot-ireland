// Versão do navegador (public/local-api.js) rodando no Node com localStorage e fetch simulados:
// busca que não grava, sessão presa à aba (duas contas em duas abas), espaço cheio e vaga sem descrição offline.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const FEED = path.join(ROOT, "test/e2e/fixtures/feed");
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-local-"));
// Monta a pasta como o build do GitHub Pages: public/ + os módulos de src/ que o navegador usa.
for (const f of ["local-api.js", "lz.js", "attention.js", "search.js", "search-engine.js", "sample-profile.js"]) fs.copyFileSync(path.join(ROOT, "public", f), path.join(DIR, f));
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter((f) => f.endsWith(".js"))) fs.copyFileSync(path.join(ROOT, "src", f), path.join(DIR, f));

// localStorage compartilhado entre as "abas", com limite de espaço ajustável.
const store = new Map();
let cap = Infinity;
const used = () => [...store].reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => {
    v = String(v);
    if (used() - (store.get(k)?.length || 0) + v.length > cap) { const e = new Error("Failed to execute 'setItem' on 'Storage': exceeded the quota."); e.name = "QuotaExceededError"; throw e; }
    store.set(k, v);
  },
  removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
};
// Rede simulada: o feed de exemplo; `shardsOffline` corta só as descrições (como sem internet, com o índice no cache).
let shardsOffline = false;
globalThis.fetch = async (u) => {
  const name = String(u instanceof URL ? u.pathname : new URL(String(u)).pathname).split("/feed/")[1];
  if (!name) return new Response("", { status: 404 });
  if (shardsOffline && name.startsWith("d-")) throw new TypeError("Failed to fetch");
  const file = path.join(FEED, name.replace(/\?.*/, ""));
  return fs.existsSync(file) ? new Response(fs.readFileSync(file), { headers: { "Content-Type": "application/json" } }) : new Response("", { status: 404 });
};
const tab = (name) => import(`${pathToFileURL(path.join(DIR, "local-api.js")).href}?tab=${name}`);
let SAMPLE;
before(async () => { ({ SAMPLE_PROFILE: SAMPLE } = await import(pathToFileURL(path.join(DIR, "sample-profile.js")).href)); });
const fails = async (p, status, re) => { await assert.rejects(p, (e) => { assert.equal(e.status, status, e.message); if (re) assert.match(e.message, re); return true; }); };
const saved = (email) => JSON.parse(store.get(`jobpilot-data-v1:${email}`));

test("busca não grava as vagas; só o que a pessoa prepara ou salva fica", async () => {
  store.clear();
  const A = await tab("busca");
  await A.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
  await A.localApi("/api/profile", { method: "PUT", body: { ...SAMPLE, personal: { ...SAMPLE.personal, email: "ana@example.com" } } });
  const r = await A.localApi("/api/search", { method: "POST", body: { keywords: "customer", location: "" } });
  assert.ok(r.jobs.length >= 2, "achou vagas");
  // A lista não espera descrição (no celular eram 16 fatias, 4,8 MB): resumo + encaixe pela leitura do feed.
  assert.ok(r.jobs.every((j) => j.description && Number.isFinite(j.match_score)), "com resumo e encaixe");
  assert.equal(saved("ana@example.com").jobs.length, 0, "a busca não gravou nada");
  const open = await A.localApi("/api/jobs/" + r.jobs[0].id);
  assert.equal(open.id, r.jobs[0].id, "a vaga da busca abre");
  assert.ok(!open.desc_partial && open.description.length > r.jobs[0].description.length - 1, "ao abrir, vem a descrição completa");
  const app = await A.localApi(`/api/jobs/${r.jobs[0].id}/prepare`, { method: "POST" });
  assert.ok(app.cv_data && app.cover_letter);
  await A.localApi(`/api/jobs/${r.jobs[1].id}/save`, { method: "POST" });
  assert.deepEqual(saved("ana@example.com").jobs.map((j) => j.id).sort(), [r.jobs[0].id, r.jobs[1].id].sort());
  assert.ok(saved("ana@example.com").jobs.every((j) => !j.desc_partial), "o que fica guardado tem a descrição completa");
  assert.equal((await A.localApi("/api/jobs?kind=job")).length, 2);
  // Vaga vinda da busca enquanto digita (id do feed) → vaga do app, sem gravar.
  const fid = JSON.parse(fs.readFileSync(path.join(FEED, "index.json"), "utf8")).jobs.find((j) => /Kitchen Porter/.test(j.title)).id;
  const j = await A.localApi("/api/feed/job", { method: "POST", body: { fid } });
  assert.equal(j.external_id, fid);
  assert.ok(j.description.length > 50);
  assert.equal(saved("ana@example.com").jobs.length, 2);
});

test("duas contas em duas abas: a aba antiga não grava por cima da outra conta", async () => {
  store.clear();
  const A = await tab("A");
  await A.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
  const B = await tab("B"); // abre com Ana; entra com Rafael
  await B.localApi("/api/auth/logout", { method: "POST" });
  await B.localApi("/api/auth/register", { method: "POST", body: { name: "Rafael", email: "rafael@example.com", password: "12345678" } });
  const anaProfile = await (async () => saved("ana@example.com").profile)();
  await fails(A.localApi("/api/profile", { method: "PUT", body: { ...anaProfile, summary: "texto da Ana" } }), 409, /outra conta em outra aba/);
  assert.equal(saved("rafael@example.com").profile.personal.name, "Rafael", "o perfil do Rafael continua dele");
  assert.equal(saved("ana@example.com").profile.summary, anaProfile.summary, "nada foi gravado pela aba antiga");
  assert.equal((await B.localApi("/api/profile")).personal.name, "Rafael");
  // Sair na aba antiga não derruba a conta da outra aba.
  await A.localApi("/api/auth/logout", { method: "POST" });
  assert.equal(localStorage.getItem("jobpilot-session"), "rafael@example.com");
  assert.equal((await B.localApi("/api/me")).email, "rafael@example.com");
  // Sair na aba B: a aba que ainda achava estar como Rafael pede login de novo.
  const C = await tab("C");
  await B.localApi("/api/auth/logout", { method: "POST" });
  await fails(C.localApi("/api/profile"), 401);
});

test("espaço cheio: mensagem em português, não o erro do navegador", async () => {
  store.clear();
  const A = await tab("quota");
  await A.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
  const p = await A.localApi("/api/profile");
  cap = used() + 2000;
  try {
    await fails(A.localApi("/api/profile", { method: "PUT", body: { ...p, summary: "x".repeat(5000) } }), 507, /espaço deste navegador acabou/);
  } finally { cap = Infinity; }
});

test("sem internet: vaga só com o trecho não vira CV; com internet de volta, vira", async () => {
  store.clear();
  const { resetSearch } = await import(pathToFileURL(path.join(DIR, "search.js")).href);
  await resetSearch();
  const A = await tab("offline");
  await A.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
  await A.localApi("/api/profile", { method: "PUT", body: SAMPLE });
  shardsOffline = true;
  try {
    const r = await A.localApi("/api/search", { method: "POST", body: { keywords: "chef", location: "" } });
    assert.ok(r.jobs.length > 0 && r.jobs.every((j) => j.desc_partial));
    await fails(A.localApi(`/api/jobs/${r.jobs[0].id}/prepare`, { method: "POST" }), 503, /Conecte-se à internet/);
    shardsOffline = false;
    const app = await A.localApi(`/api/jobs/${r.jobs[0].id}/prepare`, { method: "POST" });
    assert.ok(app.cv_data);
    assert.equal(app.job.desc_partial, false);
    assert.ok(app.job.description.length > 200);
  } finally { shardsOffline = false; }
});
