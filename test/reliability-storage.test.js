// Confiabilidade dos dados no navegador (public/local-api.js + public/lz.js), rodada 6:
// compactação sem perda quando os dados crescem, leitura sem regravar, aviso antes de encher,
// backup e restauração (inclusive backup antigo ou cortado) e feed que falha ou chega pela metade.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { lzPack, lzUnpack } from "../public/lz.js";
import { storageWarning } from "../public/attention.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const FEED = path.join(ROOT, "test/e2e/fixtures/feed");
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-rel-"));
for (const f of ["local-api.js", "lz.js", "attention.js", "search.js", "search-engine.js", "sample-profile.js"]) fs.copyFileSync(path.join(ROOT, "public", f), path.join(DIR, f));
for (const f of fs.readdirSync(path.join(ROOT, "src")).filter((f) => f.endsWith(".js"))) fs.copyFileSync(path.join(ROOT, "src", f), path.join(DIR, f));

const store = new Map();
let cap = Infinity, writes = 0;
const used = () => [...store].reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => {
    v = String(v);
    if (used() - (store.get(k)?.length || 0) + v.length > cap) { const e = new Error("exceeded the quota"); e.name = "QuotaExceededError"; throw e; }
    writes++; store.set(k, v);
  },
  removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
};
// feedMode: "ok" | "down" (sem rede) | "half" (index.json cortado no meio da transferência)
let feedMode = "ok";
globalThis.fetch = async (u) => {
  const name = String(u instanceof URL ? u.pathname : new URL(String(u)).pathname).split("/feed/")[1];
  if (feedMode === "down") throw new TypeError("Failed to fetch");
  const file = name && path.join(FEED, name.replace(/\?.*/, ""));
  if (!file || !fs.existsSync(file)) return new Response("", { status: 404 });
  const body = fs.readFileSync(file);
  return new Response(feedMode === "half" && /index|meta/.test(name) ? body.subarray(0, Math.floor(body.length / 2)) : body);
};
let n = 0;
const tab = () => import(`${pathToFileURL(path.join(DIR, "local-api.js")).href}?t=${++n}`);
let SAMPLE;
before(async () => { ({ SAMPLE_PROFILE: SAMPLE } = await import(pathToFileURL(path.join(DIR, "sample-profile.js")).href)); });
const KEY = "jobpilot-data-v1:ana@example.com";
async function fresh() {
  store.clear(); cap = Infinity; feedMode = "ok";
  const A = await tab();
  await A.localApi("/api/auth/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "12345678" } });
  await A.localApi("/api/profile", { method: "PUT", body: { ...SAMPLE, personal: { ...SAMPLE.personal, email: "ana@example.com" } } });
  return A;
}
// Uma candidatura de verdade (vaga do feed de teste → CV e carta → enviada).
async function apply(A, fid) {
  const j = await A.localApi("/api/feed/job", { method: "POST", body: { fid } });
  const a = await A.localApi(`/api/jobs/${j.id}/prepare`, { method: "POST" });
  return A.localApi(`/api/applications/${a.id}`, { method: "PATCH", body: { status: "applied", notes: "ligar na segunda" } });
}
const fids = () => JSON.parse(fs.readFileSync(path.join(FEED, "index.json"), "utf8")).jobs.map((j) => j.id);

test("lz: volta exatamente o mesmo texto (acentos, emoji, aspas, quebras) e nunca gera caractere inválido", () => {
  const samples = ["", "a", "aaaaaaaaaaaaaaaa", "Olá, ção! 😀 \"aspas\" \\ \n\u2028 fim", "x".repeat(5000), JSON.stringify({ a: [1, 2, { b: "ç" }] })];
  let seed = 7; const rnd = (k) => ((seed = (seed * 16807) % 2147483647) % k);
  for (let t = 0; t < 300; t++) { let s = ""; const len = rnd(800); for (let i = 0; i < len; i++) s += String.fromCharCode(t % 2 ? rnd(65536) : 32 + rnd(90)); samples.push(s); }
  for (const s of samples) {
    const p = lzPack(s);
    assert.equal(lzUnpack(p), s);
    assert.ok(!/[\ud800-\udfff]/.test(p), "sem surrogate solto (o localStorage e o JSON aceitam)");
  }
  assert.equal(lzUnpack("\u0100garbage"), null, "dado estragado: null, sem lançar erro");
  const ad = fs.readFileSync(path.join(FEED, "d-0.json"), "utf8");
  assert.ok(lzPack(ad).length < ad.length * 0.5, "descrição de vaga cai para menos da metade");
});

test("leitura não regrava: GET não escreve no localStorage", async () => {
  const A = await fresh();
  await apply(A, fids()[0]);
  const w = writes;
  for (const p of ["/api/me", "/api/applications", "/api/stats", "/api/profile", "/api/jobs?kind=job"]) await A.localApi(p);
  assert.equal(writes, w, "nenhuma gravação em leituras");
  await A.localApi("/api/jobs/seen", { method: "POST" });
  assert.equal(writes, w + 1, "mudança de verdade grava");
});

test("o app mexer no objeto depois de mandar não altera os dados guardados", async () => {
  const A = await fresh();
  const p = await A.localApi("/api/profile");
  await A.localApi("/api/profile", { method: "PUT", body: p });
  p.summary = "rascunho que a pessoa não salvou";
  await A.localApi("/api/jobs/seen", { method: "POST" });
  assert.notEqual(JSON.parse(store.get(KEY)).profile.summary, p.summary);
  assert.notEqual((await A.localApi("/api/profile")).summary, p.summary);
});

test("rota que falha no meio não deixa mudança pela metade na memória da aba", async () => {
  const A = await fresh();
  const before = store.get(KEY);
  await assert.rejects(A.localApi("/api/applications/999", { method: "PATCH", body: { status: "applied" } }));
  await assert.rejects(A.localApi("/api/autopilot", { method: "PUT", body: { enabled: true, roles: [] } }));
  assert.equal(store.get(KEY), before);
  assert.equal((await A.localApi("/api/autopilot")).enabled, false, "a falha não ficou na cópia da aba");
});

test("muitos dados: compacta sem perder nada; backup sai em texto puro e volta igual", async () => {
  const A = await fresh();
  const ids = fids();
  for (const fid of ids.slice(0, 12)) await apply(A, fid);
  const plainBefore = JSON.parse(A.exportData());
  // Simula 300 candidaturas: repete as vagas reais até passar do limite de compactação (~1 M caracteres).
  const d = JSON.parse(store.get(KEY));
  let seq = d.seq;
  const jobs0 = d.jobs.slice(), apps0 = d.applications.slice();
  for (let k = 0; d.applications.length < 300; k++) {
    const j = { ...jobs0[k % jobs0.length], id: seq++, external_id: `x-${k}`, description: `${jobs0[k % jobs0.length].description}\n\nRef ${k}` };
    const a = { ...apps0[k % apps0.length], id: seq++, job_id: j.id };
    d.jobs.push(j); d.applications.push(a);
  }
  d.seq = seq;
  const big = JSON.stringify(d);
  assert.ok(big.length > 1e6, `dados grandes (${big.length})`);
  A.importData(big);
  assert.ok(!JSON.parse(store.get(KEY)).packed, "1ª gravação grande: em texto puro enquanto o compactador (lz.js) baixa");
  await A.localApi("/api/jobs/seen", { method: "POST" }); // próxima gravação: compacta
  const raw = store.get(KEY);
  const packed = JSON.parse(raw);
  assert.ok(packed.packed, "marcado como compactado");
  assert.ok(raw.length < big.length * 0.55, `compactou: ${big.length} → ${raw.length}`);
  assert.ok(A.storageUse().pct < 40, "com 300 candidaturas fica abaixo de 40% do limite do Chrome");
  // Tudo volta igual: candidaturas, CV, carta, descrição.
  const back = JSON.parse(A.exportData());
  assert.ok(!("packed" in back), "backup sem a marca de compactação");
  assert.ok(!JSON.stringify(back).includes("\u0001z"), "backup em texto puro");
  assert.deepEqual(back.applications.slice(0, 12), plainBefore.applications, "as 12 primeiras candidaturas iguais");
  assert.equal(back.jobs.length, 300);
  const one = await A.localApi(`/api/applications/${back.applications[5].id}`);
  assert.ok(one.cv_data?.experience && JSON.stringify(one.cover_letter).length > 200 && one.job.description.length > 200, "abre com CV, carta e descrição");
  // Outra aba (código novo) lê os dados compactados.
  const B = await tab();
  assert.equal((await B.localApi("/api/applications")).length, 300);
  // Continua gravando: mudar uma candidatura não estraga as outras.
  await B.localApi(`/api/applications/${back.applications[0].id}`, { method: "PATCH", body: { status: "interview" } });
  assert.deepEqual((await A.localApi(`/api/applications/${back.applications[1].id}`)).cover_letter, back.applications[1].cover_letter);
  // Gerar CV de novo depois de compactar usa a descrição inteira.
  const again = await A.localApi(`/api/jobs/${back.applications[2].job_id}/prepare`, { method: "POST" });
  assert.ok(again.cv_data && again.job.description === back.jobs.find((j) => j.id === back.applications[2].job_id).description);
});

test("restaurar backup antigo ou cortado: completa o que falta e não repete ids", async () => {
  const A = await fresh();
  await apply(A, fids()[0]);
  const full = JSON.parse(A.exportData());
  // Backup de uma versão antiga: sem events, sem seq.
  const old = { profile: full.profile, jobs: full.jobs, applications: full.applications };
  A.importData(JSON.stringify(old));
  const j = await A.localApi("/api/jobs", { method: "POST", body: { title: "Barista", description: "Coffee shop in Dublin needs a barista." } });
  const ids = [...full.jobs, ...full.applications].map((x) => x.id);
  assert.ok(!ids.includes(j.id), `id novo (${j.id}) não repete um id antigo (${ids})`);
  assert.equal((await A.localApi("/api/applications")).length, 1);
  for (const bad of ["{", "null", "[]", JSON.stringify({ jobs: [] }), JSON.stringify({ profile: "x", jobs: [] })]) assert.throws(() => A.importData(bad), /Arquivo de backup inválido/);
  assert.equal((await A.localApi("/api/applications")).length, 1, "backup ruim não apaga nada");
});

test("espaço: mede, aprende o limite real e avisa antes de encher", async () => {
  const A = await fresh();
  const u = A.storageUse();
  assert.equal(u.limit, 5e6); assert.equal(u.level, "ok");
  globalThis.navigator ??= {};
  const ua = Object.getOwnPropertyDescriptor(globalThis.navigator, "userAgent");
  Object.defineProperty(globalThis.navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", configurable: true });
  try { assert.equal(A.storageUse().limit, 2.5e6, "iPhone: metade (WebKit conta 2 bytes por caractere)"); }
  finally { if (ua) Object.defineProperty(globalThis.navigator, "userAgent", ua); else delete globalThis.navigator.userAgent; }
  // Estoura o espaço: o limite real fica guardado e o uso passa a ser medido contra ele.
  store.set("outro-site-do-github-io", "x".repeat(200000)); // lizebio.github.io é dividido com os outros sites da conta
  cap = used() + 3000;
  await assert.rejects(apply(A, fids()[1]), (e) => e.status === 507);
  const learned = A.storageUse();
  assert.ok(Math.abs(learned.limit - cap) < 6000, `aprendeu o limite (${learned.limit} ~ ${cap})`);
  assert.ok(learned.pct >= 90 && learned.level === "full");
  cap = Infinity;
  // Aviso: uma vez por dia em cada nível.
  assert.equal(storageWarning({ level: "ok", pct: 50 }), null);
  const w = storageWarning({ level: "high", pct: 84 }, "", "2026-12-24");
  assert.match(w.text, /84% cheio/); assert.equal(w.key, "2026-12-24:high");
  assert.equal(storageWarning({ level: "high", pct: 85 }, w.key, "2026-12-24"), null, "não repete no mesmo dia");
  assert.match(storageWarning({ level: "full", pct: 93 }, w.key, "2026-12-24").text, /quase no fim \(93%\)/, "piorou: avisa de novo");
  assert.ok(!/—/.test(w.text), "sem travessão");
});

test("feed fora do ar ou cortado no meio: mensagem clara, nada gravado, dados intactos", async () => {
  const A = await fresh();
  await apply(A, fids()[0]);
  const before = store.get(KEY);
  for (const mode of ["down", "half"]) {
    feedMode = mode;
    await (await import(pathToFileURL(path.join(DIR, "search.js")).href)).resetSearch(); // aba nova: sem o feed na memória
    const S = await tab();
    assert.equal(await S.feedInfo(), null, `${mode}: resumo do feed some em vez de quebrar`);
    await assert.rejects(S.localApi("/api/search", { method: "POST", body: { keywords: "barista", location: "" } }), (e) => /Não consegui carregar as vagas/.test(e.message));
    const ap = await S.localApi("/api/autopilot", { method: "PUT", body: { enabled: true, roles: ["barista"] } });
    assert.ok(ap.enabled);
    const r = await S.localApi("/api/autopilot/run", { method: "POST", body: {} });
    assert.equal(r.lastSummary.found, 0); assert.ok(r.lastSummary.errors.length, `${mode}: o piloto diz que não carregou`);
    assert.equal((await S.localApi("/api/applications")).length, 1, `${mode}: candidaturas intactas`);
    assert.ok((await S.localApi("/api/sources"))[0].label.startsWith("Vagas reais"), `${mode}: fonte sem número inventado`);
  }
  feedMode = "ok";
  assert.equal(JSON.parse(store.get(KEY)).applications.length, JSON.parse(before).applications.length);
});
