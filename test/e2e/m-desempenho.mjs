// Desempenho num celular barato de verdade: CPU 6x mais lenta, 4G lento (1,6 Mbps, 150 ms) e pouca memória.
// Mede: 1ª abertura, busca automática da tela Vagas (dados baixados), busca enquanto digita, troca de tela,
// rolagem da lista, ler o CV (PDF e foto/OCR: tempo e memória) e gerar o PDF do CV.
// O servidor de teste comprime (gzip, como o GitHub Pages) e limita a banda de TODO pedido (página, worker e
// service worker), porque o limite de rede do Chromium só vale para a página.
// O limite de CPU do Chromium vale só para a página: o worker da busca e o OCR rodam na velocidade da máquina.
// Uso: node test/e2e/m-desempenho.mjs            (feed de teste, rápido; o que roda na CI)
//      FEED_SRC=<pasta do feed real> node test/e2e/m-desempenho.mjs   (2.769 vagas: os números do relatório)
//      OUT=<arquivo.json> grava os números. Tempo é aviso (⚠), não falha; bytes e travadas longas falham.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { ROOT, FIX, TMP, cleanup, reporter, openBrowser, buildCvFixtures } from "./lib.mjs";

const R = reporter("Desempenho: celular barato (CPU 6x, 4G lento)");
const warn = (ok, msg) => console.log(`${ok ? "✓" : "⚠"} ${msg}${ok ? "" : "  (aviso, não falha)"}`);
const FEED = process.env.FEED_SRC || path.join(FIX, "personas-feed");
const REAL = Boolean(process.env.FEED_SRC);
const out = { feed: REAL ? "real" : "teste" };
const kb = (n) => Math.round(n / 1024);

// ---------- site com gzip e banda limitada ----------
const site = path.join(TMP, "site-perf");
execFileSync("bash", ["scripts/build-pages.sh", site], { cwd: ROOT, env: { ...process.env, FEED_SRC: FEED }, stdio: "ignore" });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".gz": "application/gzip" };
const NET = { bps: 1.6e6 / 8, rtt: 150 }; // 4G lento (Lighthouse): 1,6 Mbps, 150 ms
let sent = { feed: 0, shell: 0, other: 0, list: [] }, nextFree = Date.now();
const resetSent = () => { sent = { feed: 0, shell: 0, other: 0, list: [] }; };
const gz = new Map();
const srv = http.createServer(async (req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = path.join(site, rel);
  if (!f.startsWith(site)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  const ext = path.extname(f), zip = /^\.(html|js|mjs|css|json|svg|webmanifest|txt|xml)$/.test(ext) && /gzip/.test(req.headers["accept-encoding"] || "");
  let body = fs.readFileSync(f);
  if (zip) { if (!gz.has(f)) gz.set(f, zlib.gzipSync(body, { level: 6 })); body = gz.get(f); }
  // Como o GitHub Pages: cache de 10 min e ETag (pedido "no-cache" com o arquivo igual volta 304, sem corpo).
  const etag = `"${zlib.crc32(body).toString(16)}-${body.length}"`;
  const head = { "Cache-Control": "max-age=600", ETag: etag, "Content-Type": TYPES[ext] || "application/octet-stream", ...(zip ? { "Content-Encoding": "gzip" } : {}) };
  if (req.headers["if-none-match"] === etag) { await new Promise((r) => setTimeout(r, NET.rtt)); return res.writeHead(304, head).end(); }
  // Banda dividida entre todos os pedidos (fila única), mais a latência de ida e volta.
  const start = Math.max(Date.now() + NET.rtt, nextFree); nextFree = start + (body.length / NET.bps) * 1000;
  const k = rel.includes("/feed/") || rel.startsWith("feed/") ? "feed" : /\.(js|mjs|css|html|woff2|svg|png|webmanifest)$/.test(ext) ? "shell" : "other";
  sent[k] += body.length; sent.list.push([rel, body.length, Date.now()]);
  await new Promise((r) => setTimeout(r, nextFree - Date.now()));
  res.writeHead(200, head).end(body);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const URL0 = `http://localhost:${srv.address().port}/`;

// Celular Android barato: tela 360×640, toque.
const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  userAgent: "Mozilla/5.0 (Linux; Android 11; moto e20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36" };
// Travadas da página (tarefas > 50 ms), interações (INP aproximado) e pintura, anotadas desde o início.
const OBS = () => {
  window.__perf = { long: [], ev: [], lcp: 0 };
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__perf.long.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true }); } catch { /* */ }
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__perf.ev.push([e.name, e.duration, e.startTime]))).observe({ type: "event", buffered: true, durationThreshold: 16 }); } catch { /* */ }
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__perf.lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true }); } catch { /* */ }
};
const since = (pg, t0) => pg.evaluate((t0) => {
  const L = window.__perf.long.filter(([s]) => s >= t0), E = window.__perf.ev.filter(([, , s]) => s >= t0);
  return { tbt: Math.round(L.reduce((n, [, d]) => n + Math.max(0, d - 50), 0)), maxLong: Math.round(Math.max(0, ...L.map(([, d]) => d))), longs: L.length, inp: Math.round(Math.max(0, ...E.map(([, d]) => d))) };
}, t0);
const now = (pg) => pg.evaluate(() => performance.now());
const heap = (pg) => pg.evaluate(() => Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576));
// Espera a tela parar de mudar (600 ms sem mudança no #app) e devolve quando foi a última mudança.
const settle = (pg, t0, quiet = 600, max = 30000) => pg.evaluate(async ([t0, quiet, max]) => {
  let last = performance.now();
  const mo = new MutationObserver(() => { last = performance.now(); });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  const end = performance.now() + max;
  while (performance.now() - last < quiet && performance.now() < end) await new Promise((r) => setTimeout(r, 50));
  mo.disconnect();
  return Math.round(last - t0);
}, [t0, quiet, max]);

async function phone() {
  const b = await openBrowser({ device: PHONE }), pg = await b.page();
  await b.ctx.addInitScript(OBS);
  const cdp = await b.ctx.newCDPSession(pg);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  return { b, pg, cdp };
}
// Pessoa com perfil pronto (Stamp 2, barista em Cork), entrando direto no app.
const PROFILE = { personal: { name: "Lucas Teste", headline: "Barista", email: "lucas@example.com", phone: "+353 83 000 0000", location: "Cork, Ireland", linkedin: "", github: "", website: "" },
  ireland: { visaStatus: "stamp2", availableFrom: "Immediately", counties: ["Cork"], remoteOk: false }, targetRoles: ["Barista", "Catering Assistant"],
  summary: "Barista with 3 years of experience in busy cafés.", skills: ["Coffee", "Customer service", "Cash handling", "Latte art"],
  experience: [{ role: "Barista", company: "Café Central", start: "2021-01", end: "2024-01", bullets: ["Prepared 300 coffees a day", "Opened and closed the shop"] }],
  education: [], projects: [], certifications: [], languages: [{ name: "English", level: "B2" }, { name: "Portuguese", level: "Native" }], knowledgeBank: [] };
async function signIn(pg) {
  await pg.evaluate(async (p) => {
    const L = await import(new URL("local-api.js", location.href).href);
    L.startGuest(); await L.localApi("/api/profile", { method: "PUT", body: p });
    localStorage.setItem("jp-started", "1"); localStorage.setItem("jp-terms:guest", "1");
  }, PROFILE);
}

try {
  if (process.env.ONLY !== "cv") {
  // ---------- 1. Primeira abertura ----------
  R.section("1. Primeira abertura (sem nada guardado)");
  {
    const { b, pg } = await phone();
    resetSent();
    const t0 = Date.now();
    await pg.goto(URL0, { waitUntil: "domcontentloaded" });
    await pg.waitForFunction(() => document.getElementById("app") && !document.getElementById("app").classList.contains("prerendered"), null, { timeout: 60000 });
    const ready = Date.now() - t0;
    const nav = await pg.evaluate(() => { const n = performance.getEntriesByType("navigation")[0], p = performance.getEntriesByName("first-contentful-paint")[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), fcp: Math.round(p?.startTime || 0), lcp: Math.round(window.__perf.lcp) }; });
    const lt = await since(pg, 0);
    // Pré-carga com rede boa (leitor de PDF, motor, índice do feed): roda nos workers, sem travar a página inicial.
    const tw = await now(pg); await pg.waitForTimeout(12000);
    const warm = await since(pg, tw);
    out.abertura = { ...nav, pronto: ready, tbt: lt.tbt, maxLong: lt.maxLong, preCargaMaxLong: warm.maxLong, preCargaTbt: warm.tbt, kbApp12s: kb(sent.shell + sent.other), kbFeed12s: kb(sent.feed) };
    warn(nav.fcp < 2500, `1ª pintura em ${nav.fcp} ms, LCP ${nav.lcp} ms, DOMContentLoaded ${nav.dcl} ms`);
    warn(ready < 6000, `app pronto para tocar em ${ready} ms (bloqueio total ${lt.tbt} ms, maior travada ${lt.maxLong} ms)`);
    R.check(warm.maxLong < 300, `a pré-carga (pdf.js, motor, índice) não trava a página inicial: maior travada ${warm.maxLong} ms em 12 s (${kb(sent.shell + sent.other)} KB de app, ${kb(sent.feed)} KB de feed)`, "desempenho");
    await b.close();
  }
  {
    // Economia de dados (3G): a página inicial não baixa o leitor de PDF nem o índice do feed.
    const { b, pg } = await phone();
    await b.ctx.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "3g", addEventListener() {} }, configurable: true }));
    const got = [];
    b.ctx.on("request", (r) => { if (!r.serviceWorker() && /vendor\/unpdf|feed\/(index|d-\d+)\.json/.test(r.url())) got.push(new URL(r.url()).pathname); });
    await pg.goto(URL0); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"), null, { timeout: 60000 });
    await pg.waitForTimeout(6000);
    R.check(!got.length, `com economia de dados, a página inicial não baixa pdf.js nem vagas${got.length ? ": " + got.join(", ") : ""}`, "desempenho");
    await b.close();
  }

  // ---------- 2. Tela Vagas: busca automática com o perfil ----------
  R.section("2. Vagas: a lista que abre sozinha com o cargo do perfil");
  const { b, pg } = await phone();
  {
    await pg.goto(URL0); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"), null, { timeout: 60000 });
    await signIn(pg);
    await pg.goto(URL0 + "#/dashboard"); await pg.reload(); await pg.waitForSelector("#app .side", { state: "attached", timeout: 60000 });
    await settle(pg, await now(pg), 800);
    resetSent();
    const t0 = await now(pg), w0 = Date.now();
    await pg.evaluate(() => { location.hash = "#/search"; });
    await pg.waitForSelector("#results .jobs", { timeout: 120000 });
    const tList = Date.now() - w0, lt = await since(pg, t0);
    const shards = sent.list.filter(([p]) => /\/feed\/d-\d+\.json/.test(p)).length;
    if (process.env.DEBUG) console.log(sent.list.map(([p, n]) => `${p} ${kb(n)}`).join(" | "));
    out.buscaAuto = { ms: tList, kbFeed: kb(sent.feed), fatias: shards, tbt: lt.tbt, maxLong: lt.maxLong, heapMB: await heap(pg) };
    warn(tList < 8000, `lista pronta em ${tList} ms (bloqueio ${lt.tbt} ms, maior travada ${lt.maxLong} ms)`);
    R.check(shards <= 4, `a 1ª lista não baixa todas as descrições: ${shards} fatia(s) de descrição, ${kb(sent.feed)} KB de feed`, "desempenho");
  }

  // ---------- 3. Busca enquanto digita ----------
  R.section("3. Busca enquanto digita");
  {
    await settle(pg, await now(pg), 1500);
    const box = pg.locator("[name=keywords]");
    await box.fill(""); await pg.waitForTimeout(300);
    const t0 = await now(pg);
    await box.focus();
    for (const ch of "vendedora") await pg.keyboard.type(ch, { delay: 140 });
    const tKey = await now(pg);
    await pg.waitForFunction(() => /vaga/.test(document.querySelector("#live")?.textContent || ""), null, { timeout: 30000 });
    const done = await settle(pg, tKey, 700);
    const lt = await since(pg, t0);
    out.digitar = { ultimaTeclaAteLista: done, inp: lt.inp, tbt: lt.tbt, maxLong: lt.maxLong };
    warn(done < 1500, `da última tecla à prévia final: ${done} ms`);
    R.check(lt.maxLong < 250, `digitar não trava a tela: maior travada ${lt.maxLong} ms, maior interação ${lt.inp} ms (INP aprox.)`, "desempenho");
  }

  // ---------- 4. Rolagem da lista ----------
  R.section("4. Rolagem da lista de vagas");
  {
    await pg.evaluate(() => window.scrollTo(0, 0));
    const t0 = await now(pg);
    const fr = await pg.evaluate(async () => {
      const gaps = []; let last = performance.now(), on = true;
      const loop = (t) => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      for (let i = 0; i < 30; i++) { window.scrollBy(0, 120); await new Promise((r) => setTimeout(r, 40)); }
      on = false; await new Promise((r) => setTimeout(r, 100));
      return { frames: gaps.length, slow: gaps.filter((g) => g > 50).length, max: Math.round(Math.max(...gaps)) };
    });
    const lt = await since(pg, t0);
    out.rolagem = { ...fr, maxLong: lt.maxLong };
    warn(fr.slow <= 3, `rolagem: ${fr.slow} de ${fr.frames} quadros acima de 50 ms (pior ${fr.max} ms)`);
  }

  // ---------- 5. Troca de tela ----------
  R.section("5. Troca de tela");
  {
    out.telas = {};
    for (const h of ["#/dashboard", "#/pipeline", "#/profile", "#/search", "#/dashboard"]) {
      const t0 = await now(pg);
      await pg.evaluate((h) => { location.hash = h; }, h);
      const ms = await settle(pg, t0, 700);
      const lt = await since(pg, t0);
      out.telas[h] = { ms, maxLong: lt.maxLong };
      warn(ms < 1500, `${h}: pronta em ${ms} ms (maior travada ${lt.maxLong} ms)`);
    }
  }

  // ---------- 6. Gerar o PDF do CV ----------
  R.section("6. Gerar o PDF do CV");
  {
    const prep = await pg.evaluate(async () => {
      const L = await import(new URL("local-api.js", location.href).href);
      const s = await L.localApi("/api/search", { method: "POST", body: { keywords: "barista", location: "" } });
      const id = s.jobs[0]?.id; if (!id) return null;
      return (await L.localApi(`/api/jobs/${id}/prepare`, { method: "POST" })).id;
    });
    if (!prep) R.check(false, "candidatura de teste preparada", "desempenho");
    else {
      await pg.evaluate(async (id) => { location.hash = "#/pipeline"; (await import(new URL("app.js", location.href).href)).openApplication(id); }, prep);
      await pg.waitForSelector("#modal:not([hidden]) #cvpdf", { timeout: 30000 }); await settle(pg, await now(pg), 600);
      if (await pg.$("#modal .terms-ck")) await pg.check("#modal .terms-ck");
      const t0 = await now(pg), w0 = Date.now();
      const dl = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }).catch(() => null), pg.click("#cvpdf")]).then(([d]) => d);
      const ms = Date.now() - w0, lt = await since(pg, t0);
      out.pdf = { ms, maxLong: lt.maxLong, tbt: lt.tbt, ok: Boolean(dl) };
      R.check(Boolean(dl), "o PDF do CV baixa", "desempenho");
      warn(ms < 4000, `PDF do CV em ${ms} ms (maior travada ${lt.maxLong} ms)`);
    }
  }
  out.heapFinalMB = await heap(pg);
  await b.close();
  }

  // ---------- 7. Ler o CV: PDF e foto (OCR) ----------
  R.section("7. Ler o CV (PDF e PDF escaneado com OCR)");
  {
    const cvs = await buildCvFixtures(path.join(TMP, "cvs-perf")), by = Object.fromEntries(cvs.map((x) => [x.id, x]));
    out.lerCv = {};
    for (const id of ["barista", "escaneado"]) {
      const { b, pg } = await phone();
      await pg.goto(URL0); await pg.waitForFunction(() => !document.getElementById("app").classList.contains("prerendered"), null, { timeout: 60000 });
      // A pessoa lê a página inicial antes de escolher o CV: espera a rede parar (3 s sem pedido, até 60 s).
      for (const end = Date.now() + 60000; Date.now() < end && Date.now() - (sent.list.at(-1)?.[2] || 0) < 3000;) await pg.waitForTimeout(500);
      const samples = []; let on = true;
      (async () => { while (on) { samples.push(await heap(pg).catch(() => 0)); await new Promise((r) => setTimeout(r, 250)); } })();
      resetSent();
      const t0 = await now(pg), w0 = Date.now();
      const [fc] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 15000 }), pg.click("#lp-pick")]);
      await fc.setFiles(by[id].file);
      await pg.waitForFunction(() => performance.getEntriesByName("sw:profile").length, null, { timeout: 180000 }).catch(() => null);
      const ms = Date.now() - w0; on = false;
      const lt = await since(pg, t0);
      if (process.env.DEBUG) console.log(sent.list.map(([p, n, t]) => `${p} ${kb(n)}@${((t - w0) / 1000).toFixed(1)}`).join(" | "));
      out.lerCv[id] = { ms, heapPicoMB: Math.max(...samples), maxLong: lt.maxLong, tbt: lt.tbt, kbBaixados: kb(sent.shell + sent.other) };
      warn(ms < (id === "barista" ? 6000 : 40000), `${id}: perfil montado em ${ms} ms, memória da página até ${Math.max(...samples)} MB, ${kb(sent.shell + sent.other)} KB baixados (maior travada ${lt.maxLong} ms)`);
      await b.close();
    }
  }
} finally {
  srv.close();
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
  console.log("\n" + JSON.stringify(out));
  cleanup();
}
process.exit(R.done());
