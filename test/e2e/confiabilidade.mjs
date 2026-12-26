// Confiabilidade no navegador de verdade (rodada 6):
//  1. Atualização do app com uma aba velha aberta: outra aba ativa a versão nova; a velha não mistura versões
//     (tela nova presa ao app.js velho) e recarrega ao trocar de tela, sem perder dados.
//  2. 300 candidaturas no Chrome: compactadas, a lista abre, o backup sai em texto puro.
//  3. Espaço quase cheio: aviso antes de encher; cheio: mensagem clara e nada se perde.
// Uso: node test/e2e/confiabilidade.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { ROOT, FIX, TMP, reporter, cleanup, openBrowser, register } from "./lib.mjs";

const R = reporter("confiabilidade");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
// Site estático numa pasta que o teste pode mudar (para publicar uma "versão nova" no meio).
const dir = path.join(TMP, "site-conf");
execFileSync("bash", ["scripts/build-pages.sh", dir], { cwd: ROOT, env: { ...process.env, FEED_SRC: path.join(FIX, "personas-feed") }, stdio: "ignore" });
const srv = http.createServer((req, res) => {
  let f = path.join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(dir)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const url = `http://localhost:${srv.address().port}/`;
const api = (pg, p, o) => pg.evaluate(async ([p, o]) => (await import(new URL("local-api.js", location.href).href)).localApi(p, o), [p, o]);

const b = await openBrowser();
try {
  // ---------- 1. aba velha durante a atualização ----------
  R.section("atualização com uma aba velha aberta");
  const A = await b.page();
  await register(A, url, "Ana Lima", "ana@example.com");
  await A.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 });
  await A.goto(url + "#/dashboard"); await A.waitForTimeout(1500);
  await A.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 });
  const job = await api(A, "/api/jobs", { method: "POST", body: { title: "Barista", company: "Bewley's", description: "Busy café on Grafton Street needs a barista with latte art and customer service skills." } });
  await A.evaluate(() => { window.__mark = 1; window.__cc = 0; navigator.serviceWorker.addEventListener("controllerchange", () => { window.__cc++; }); });
  // Versão nova publicada: a tela de Ajuda passa a usar um nome que só o app.js novo exporta.
  fs.appendFileSync(path.join(dir, "app.js"), "\nexport const __v2probe = 2;\n");
  const help = path.join(dir, "screen-help.js");
  fs.writeFileSync(help, `import { __v2probe } from "./app.js";\nglobalThis.__helpV = __v2probe;\n` + fs.readFileSync(help, "utf8"));
  execFileSync(process.execPath, ["scripts/sw-build.mjs", dir], { cwd: ROOT, stdio: "ignore" });
  // Abrir outra aba ativa a versão nova sozinha (offline.js › waiting, nos 6 s depois de abrir).
  const B = await b.page();
  await B.goto(url + "#/dashboard");
  const cc = await A.waitForFunction(() => window.__cc > 0, null, { timeout: 20000 }).then(() => true, () => false);
  R.check(cc, "a aba velha percebe que outra aba ativou a versão nova");
  // A aba nova só precisa terminar de carregar; o que se testa é a aba velha (A). No Chromium sem tela, cerca de 1 vez em
  // 16 a aba nova some para o Playwright depois do recarregamento da troca de versão (sem erro, sem pedido pendente,
  // sem "crash"/"close"): não trava o teste por isso.
  await B.waitForFunction(() => globalThis.__helpV === 2 || document.readyState === "complete", null, { timeout: 30000 }).catch(() => {});
  const toasts = await A.evaluate(() => window.__toasts.map((t) => t.text));
  R.check(toasts.some((t) => /Nova versão/.test(t)), `a aba velha mostra "Nova versão" com Atualizar (${toasts.slice(-2).join(" | ")})`);
  const errsBefore = b.errs.length;
  await A.evaluate(() => { location.hash = "#/help"; });
  await A.waitForFunction(() => !window.__mark && document.readyState === "complete", null, { timeout: 15000 }).catch(() => {});
  await A.waitForTimeout(2500);
  const st = await A.evaluate(() => ({ mark: window.__mark, helpV: globalThis.__helpV, hash: location.hash, main: document.querySelector("main")?.innerText.slice(0, 80) || "" }));
  R.check(!st.mark, "ao trocar de tela, a aba velha recarrega em vez de misturar versões");
  R.check(st.hash === "#/help" && st.helpV === 2 && st.main.length > 10, `abre a Ajuda já na versão nova (${st.hash}, v${st.helpV}, “${st.main.slice(0, 40)}”)`);
  const newErrs = b.errs.slice(errsBefore).filter((e) => /export named|does not provide|Failed to fetch dynamically/i.test(e));
  R.check(!newErrs.length, `sem erro de módulo de versões misturadas${newErrs.length ? ": " + newErrs[0] : ""}`);
  const jobs = await api(A, "/api/jobs?kind=job");
  R.check(jobs.some((j) => j.id === job.id), "a vaga criada antes da atualização continua lá");
  await B.close();

  // ---------- fila da extensão com duas contas no mesmo navegador (achado do seguranca2) ----------
  R.section("fila da extensão: cada conta só vê e só sincroniza as suas");
  const prep = await api(A, `/api/jobs/${job.id}/prepare`, { method: "POST" });
  const qState = (items) => A.evaluate((items) => window.postMessage({ source: "stampwise-ext", type: "q-state", state: { paused: false, cap: 15, sentToday: 0, items } }, location.origin), items);
  await qState([{ id: `outraconta:${prep.id}`, key: "gh:x:1", st: "sent", sentAt: Date.now(), proof: { url: "https://x/thanks" }, answers: 9, title: "Outra pessoa", company: "Acme" }]);
  await A.waitForTimeout(1200);
  R.check((await api(A, `/api/applications/${prep.id}`)).status !== "applied", "item enviado de outra conta não marca a candidatura de mesmo número desta conta");
  const mine = await A.evaluate(async (id) => (await import(new URL("app.js", location.href).href)).qid(id), prep.id);
  await qState([{ id: mine, key: "gh:x:2", st: "sent", sentAt: Date.now(), proof: { url: "https://x/thanks" }, answers: 3, title: "Barista", company: "Bewley's" }]);
  const synced = await A.waitForFunction(async (id) => (await (await import(new URL("local-api.js", location.href).href)).localApi(`/api/applications/${id}`)).status === "applied", prep.id, { timeout: 8000 }).then(() => true, () => false);
  R.check(synced && /:/.test(mine), `item desta conta (${mine}) sincroniza: candidatura enviada, com prova`);

  // ---------- 2. 300 candidaturas ----------
  R.section("300 candidaturas no Chrome");
  const s = await api(A, "/api/search", { method: "POST", body: { keywords: "barista", location: "" } });
  const s2 = await api(A, "/api/search", { method: "POST", body: { keywords: "retail", location: "" } });
  for (const j of [...s.jobs, ...s2.jobs].slice(0, 8)) await api(A, `/api/jobs/${j.id}/prepare`, { method: "POST" }).catch(() => null);
  const grown = await A.evaluate(async () => {
    const L = await import(new URL("local-api.js", location.href).href);
    const d = JSON.parse(L.exportData());
    const jobs0 = d.jobs.filter((j) => d.applications.some((a) => a.job_id === j.id)), apps0 = d.applications.slice();
    let seq = d.seq;
    for (let k = 0; d.applications.length < 300; k++) {
      const src = jobs0[k % jobs0.length], j = { ...src, id: seq++, external_id: `copy-${k}`, description: `${src.description}\n\nRef ${k}` };
      d.jobs.push(j); d.applications.push({ ...apps0.find((a) => a.job_id === src.id), id: seq++, job_id: j.id, status: k % 3 ? "applied" : "ready", applied_at: new Date(Date.now() - (k % 40) * 864e5).toISOString() });
    }
    d.seq = seq;
    const plain = JSON.stringify(d).length;
    L.importData(JSON.stringify(d));
    await L.localApi("/api/jobs/seen", { method: "POST" }); // a gravação seguinte já compacta (lz.js baixou)
    const raw = localStorage.getItem("jobpilot-data-v1:ana@example.com");
    return { plain, raw: raw.length, packed: JSON.parse(raw).packed === true, use: L.storageUse() };
  });
  R.check(grown.packed && grown.raw < grown.plain * 0.5, `compactado sem perda: ${(grown.plain / 1e6).toFixed(2)} M → ${(grown.raw / 1e6).toFixed(2)} M caracteres (${grown.use.pct}% do limite)`);
  const t0 = Date.now();
  await A.goto(url + "#/pipeline"); await A.waitForTimeout(500);
  await A.waitForFunction(() => /\d+ enviadas?,/.test(document.querySelector("main")?.innerText || ""), null, { timeout: 15000 });
  const n = (await api(A, "/api/applications")).length;
  R.check(n === 300, `Candidaturas abre com as 300 (${Date.now() - t0} ms)`);
  const one = await api(A, "/api/applications").then((l) => api(A, `/api/applications/${l[150].id}`));
  R.check(one.job?.description?.length > 100 && one.cv_data && one.cover_letter, "uma candidatura do meio abre com descrição, CV e carta");
  const bk = await A.evaluate(async () => { const t = (await import(new URL("local-api.js", location.href).href)).exportData(); return { len: t.length, z: t.includes("\u0001z"), packed: "packed" in JSON.parse(t) }; });
  R.check(!bk.z && !bk.packed && bk.len > grown.raw, `backup em texto puro (${(bk.len / 1e6).toFixed(2)} M)`);

  // ---------- 3. espaço quase cheio e cheio ----------
  R.section("espaço");
  const pad = await A.evaluate(() => { const used = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + localStorage.getItem(k).length; } return n; }; localStorage.removeItem("sw-space-warned"); localStorage.setItem("outro-site", "x".repeat(Math.max(0, 4.3e6 - used()))); return used(); });
  await A.evaluate(() => { window.__toasts = []; location.hash = "#/dashboard"; });
  await A.waitForTimeout(2500);
  const warn = await A.evaluate(() => window.__toasts.map((t) => t.text).find((t) => /cheio|no fim/.test(t)) || "");
  R.check(/8\d% cheio|no fim/.test(warn), `com ${(pad / 1e6).toFixed(1)} M usados avisa antes de encher: “${warn}”`);
  const full = await A.evaluate(async () => {
    const L = await import(new URL("local-api.js", location.href).href);
    const big = "y".repeat(400000);
    for (const size of [400000, 20000]) for (let i = 0; i < 40; i++) { try { localStorage.setItem(`outro-site-${size}-${i}`, big.slice(0, size)); } catch { break; } }
    // Texto que não comprime (letras ao acaso): não cabe no que sobrou.
    const desc = Array.from({ length: 200000 }, () => String.fromCharCode(97 + ((Math.random() * 26) | 0))).join("");
    try { await L.localApi("/api/jobs", { method: "POST", body: { title: "Kitchen Porter", description: desc } }); return { ok: true }; }
    catch (e) { return { status: e.status, msg: e.message, quota: localStorage.getItem("stampwise-quota"), apps: (await L.localApi("/api/applications")).length }; }
  });
  R.check(full.status === 507 && /espaço deste navegador acabou/.test(full.msg), `cheio: mensagem em português (${full.status}: ${full.msg || "gravou"})`);
  R.check(full.apps === 300, "cheio: as 300 candidaturas continuam lá");
  await A.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("outro-site")) localStorage.removeItem(k); });
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`); }
const real = b.errs.filter((e) => !/HTTP 404 .*favicon/.test(e));
R.check(!real.length, `sem erros no navegador${real.length ? ": " + real.slice(0, 3).join(" · ") : ""}`);
await b.close(); srv.close(); cleanup();
process.exit(R.done());
