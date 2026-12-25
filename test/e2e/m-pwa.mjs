// O app instalado no celular, num Chrome de verdade e sem internet (site em /jobpilot-ireland/, como no GitHub Pages):
// - manifesto: instalável, fotos para a folha de instalação, 4 atalhos com ícone próprio, ícone monocromático
// - barra de status da cor do topo no claro e no escuro (theme-color)
// - atalho do ícone com o app já aberto (launch_handler focus-existing): leva à tela pedida
// - aviso de vagas novas: ligar na Ajuda grava só cargo e cidade; feed novo no periodicsync → 1 notificação local
// - convite para instalar: só depois de voltar outro dia, e "Instalar" chama o convite do navegador
// - Ajuda › O StampWise como app: passo a passo no Android sem convite, no iPhone (persist.js) e "instalado"
// Uso: node test/e2e/m-pwa.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { ROOT, FIX, TMP, cleanup, reporter, chromium, devices } from "./lib.mjs";

const R = reporter("App instalado (PWA) no celular");
const PREFIX = "/jobpilot-ireland/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const NO_INTERNET = { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" };

const site = path.join(TMP, "site-pwa");
execFileSync("bash", ["scripts/build-pages.sh", site], { cwd: ROOT, env: { ...process.env, FEED_SRC: path.join(FIX, "personas-feed") }, stdio: "ignore" });
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!p.startsWith(PREFIX)) return res.writeHead(404, { "Content-Type": "text/html" }).end("<p>fora</p>");
  let f = path.join(site, p.slice(PREFIX.length));
  if (!f.startsWith(site)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache" }).end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const ORIGIN = `http://localhost:${srv.address().port}`, BASE = ORIGIN + PREFIX;
// channel "chromium" (headless novo): o headless antigo diz "denied" para notificações mesmo com a permissão dada.
const browser = await chromium.launch({ channel: "chromium", proxy: NO_INTERNET });

// Conta de exemplo, Barista em Cork, já dentro do app (sem a primeira vez).
async function seed(pg, { visits = 0 } = {}) {
  await pg.goto(BASE);
  await pg.evaluate(async (visits) => {
    const L = await import("./local-api.js"); const { SAMPLE_PROFILE } = await import("./sample-profile.js");
    await L.localApi("/api/auth/register", { method: "POST", body: { name: "Bia", email: "bia@example.com", password: "12345678" } });
    await L.localApi("/api/profile", { method: "PUT", body: { ...SAMPLE_PROFILE, targetRoles: ["Barista"], personal: { ...SAMPLE_PROFILE.personal, location: "Cork" }, ireland: { ...SAMPLE_PROFILE.ireland, counties: ["Cork"] } } });
    localStorage.setItem("jp-onboarded:bia@example.com", "1"); localStorage.setItem("jp-started", "1");
    if (visits) localStorage.setItem("sw-visits", JSON.stringify({ last: "2000-01-01", days: visits }));
  }, visits);
}
const swReady = (pg) => pg.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 }).catch(() => pg.reload().then(() => pg.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 })));
const themeColor = (pg) => pg.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content);
const toastText = (pg) => pg.evaluate(() => document.querySelector("#toast.show")?.textContent || "");

async function manifest() {
  R.section("Manifesto e tema");
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const pg = await ctx.newPage();
  try {
    await pg.goto(BASE); await swReady(pg);
    const cdp = await ctx.newCDPSession(pg);
    const m = await cdp.send("Page.getAppManifest");
    R.check(!m.errors.length, `manifesto sem erro (${m.errors.map((e) => e.message).join("; ") || "ok"})`, "pwa");
    const inst = await cdp.send("Page.getInstallabilityErrors");
    const instErr = inst.installabilityErrors.filter((e) => e.errorId !== "in-incognito"); // contexto do Playwright é anônimo
    R.check(!instErr.length, `instalável no Chrome (${JSON.stringify(instErr)})`, "pwa");
    const man = JSON.parse(m.data);
    const narrow = man.screenshots.filter((s) => s.form_factor === "narrow");
    R.check(narrow.length >= 3 && man.screenshots.some((s) => s.form_factor === "wide"), `fotos para a folha de instalação (${narrow.length} do celular)`, "pwa");
    for (const s of man.screenshots) R.check((await pg.request.get(new URL(s.src, BASE).href)).ok(), `foto ${s.src} existe`, "pwa");
    R.check(man.shortcuts.length === 4 && man.shortcuts[0].url === "./#/hoje" && new Set(man.shortcuts.map((s) => s.icons[0].src)).size === 4, "4 atalhos (Hoje primeiro), cada um com ícone próprio", "pwa");
    R.check(man.icons.some((i) => i.purpose === "monochrome"), "ícone monocromático (Android 13+)", "pwa");
    R.check((await themeColor(pg)) === "#123826", `barra de status verde no claro (${await themeColor(pg)})`, "pwa");
    await pg.evaluate(() => localStorage.setItem("sw-theme", "dark")); await pg.reload();
    R.check((await themeColor(pg)) === "#0b1f15", `barra de status do topo escuro no modo escuro (${await themeColor(pg)})`, "pwa");
    const off = await pg.request.get(BASE + "screenshots/phone-hoje.jpg");
    const pre = await pg.evaluate(async () => (await caches.keys()).find((k) => k.startsWith("stampwise-shell-")) && (await (await caches.open((await caches.keys()).find((k) => k.startsWith("stampwise-shell-")))).keys()).map((r) => r.url));
    R.check(off.ok() && !pre.some((u) => u.includes("/screenshots/")) && pre.some((u) => u.endsWith("/feed-watch.js")), "fotos fora do pacote offline; o contador de vagas dentro", "pwa");
  } finally { await ctx.close(); }
}

async function shortcut() {
  R.section("Atalho do ícone com o app aberto");
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  // launchQueue de mentira (o do Chrome só recebe pedidos com o app instalado): por cima do de verdade.
  await ctx.addInitScript(() => { Object.defineProperty(window, "launchQueue", { configurable: true, value: { setConsumer(fn) { window.__launch = fn; } } }); });
  const pg = await ctx.newPage();
  try {
    await seed(pg);
    await pg.goto(BASE + "#/dashboard"); await pg.reload();
    await pg.waitForFunction(() => typeof window.__launch === "function" && document.querySelector("#main"), null, { timeout: 20000 });
    await pg.evaluate(() => window.__launch({ targetURL: location.href, files: [] })); // o que abriu a página
    await pg.waitForTimeout(300);
    R.check(await pg.evaluate(() => location.hash) === "#/dashboard", "a abertura não muda a tela", "pwa");
    await pg.evaluate((u) => window.__launch({ targetURL: u, files: [] }), BASE + "#/search");
    await pg.waitForFunction(() => location.hash === "#/search", null, { timeout: 5000 }).catch(() => {});
    R.check(await pg.evaluate(() => location.hash) === "#/search", "tocar em “Buscar” com o app aberto leva para Vagas", "pwa");
    await pg.evaluate(() => window.__launch({ targetURL: "https://example.com/#/turbo", files: [] }));
    await pg.waitForTimeout(300);
    R.check(await pg.evaluate(() => location.hash) === "#/search", "endereço de fora é ignorado", "pwa");
  } finally { await ctx.close(); }
}

async function notify() {
  R.section("Aviso de vagas novas (periodicsync + notificação local)");
  const feed = path.join(site, "feed/index.json"), orig = fs.readFileSync(feed, "utf8");
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  await ctx.grantPermissions(["notifications"], { origin: ORIGIN });
  const pg = await ctx.newPage();
  try {
    await seed(pg);
    await pg.goto(BASE + "#/help"); await pg.reload(); await swReady(pg);
    await pg.evaluate(() => fetch("feed/index.json").then((r) => r.json())); // o feed de ontem, guardado pelo service worker
    await pg.waitForSelector("#notifybtn", { timeout: 15000 }).catch(() => {});
    const btn = pg.locator("#notifybtn");
    R.check(await btn.count() === 1 && (await btn.textContent()).trim() === "Ligar", "Ajuda oferece “Avisar vagas novas”, desligado de início", "pwa");
    await btn.click();
    await pg.waitForFunction(() => document.querySelector("#notifybtn")?.textContent.trim() === "Desligar", null, { timeout: 5000 }).catch(() => {});
    R.check(/Ligado/.test(await toastText(pg)), `toque liga e explica (${await toastText(pg)})`, "pwa");
    await pg.waitForFunction(async () => Boolean(await (await caches.open("stampwise-watch")).match(new URL("watch/spec", location.href).href)), null, { timeout: 8000, polling: 300 }).catch(() => {});
    const spec = await pg.evaluate(async () => { const r = await (await caches.open("stampwise-watch")).match(new URL("watch/spec", location.href).href); return r && r.json(); });
    R.check(spec?.on && spec.roles.includes("Barista") && spec.towns.includes("cork") && spec.towns.includes("ballincollig"), `grava cargo e cidades (${JSON.stringify(spec && { roles: spec.roles, towns: spec.towns.length })})`, "pwa");
    R.check(spec && !/bia@|Bia|phone|email|experience/i.test(JSON.stringify({ ...spec, seen: [] })), "nada de nome, e-mail ou CV no que o aviso guarda", "pwa");

    // Feed do dia novo, com 2 vagas de Barista em Cork e 1 em Dublin. A página sai do escopo (app "fechado").
    const idx = JSON.parse(orig);
    idx.updated_at = new Date().toISOString();
    idx.jobs = [...idx.jobs, { id: "new-1", title: "Barista", company: "Cafe Uno", location: "Cork, Ireland", posted_at: idx.updated_at }, { id: "new-2", title: "Head Barista", company: "Cafe Dos", location: "Douglas, Co. Cork", posted_at: idx.updated_at }, { id: "new-3", title: "Barista", company: "Cafe Tres", location: "Dublin 2", posted_at: idx.updated_at }];
    fs.writeFileSync(feed, JSON.stringify(idx));
    const cdp = await ctx.newCDPSession(pg);
    const regs = [];
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => regs.push(...e.registrations));
    await cdp.send("ServiceWorker.enable");
    await pg.goto(ORIGIN + "/fora-do-app");
    await pg.waitForTimeout(500);
    const reg = regs.find((r) => r.scopeURL === BASE && !r.isDeleted);
    R.check(Boolean(reg), "service worker registrado", "pwa");
    await cdp.send("ServiceWorker.dispatchPeriodicSyncEvent", { origin: ORIGIN, registrationId: reg.registrationId, tag: "feed" });
    // Espera o service worker terminar (a página fora do app lê o mesmo Cache): abrir o app antes faria o aviso virar toast.
    await pg.waitForFunction(async (u) => { const r = await (await caches.open("stampwise-watch")).match(u); return r && (await r.json()).seen?.length > 0; }, BASE + "watch/spec", { timeout: 15000, polling: 300 }).catch(() => {});
    const page2 = await ctx.newPage();
    await page2.goto(BASE + "#/dashboard");
    const list = () => page2.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, tag: x.tag, data: x.data, badge: x.badge })));
    let notes = [];
    for (let i = 0; i < 30 && !notes.length; i++) { notes = await list(); if (!notes.length) await page2.waitForTimeout(300); }
    const diag = notes.length === 1 ? "" : await page2.evaluate(async () => { const f = await (await caches.open("stampwise-feed")).match(new URL("feed/index.json", location.href).href); const w = await (await caches.open("stampwise-watch")).match(new URL("watch/spec", location.href).href); return JSON.stringify({ feed: f && (await f.json()).updated_at, watch: w && (await w.json()), perm: Notification.permission }); });
    R.check(notes.length === 1, `uma notificação só (${notes.length}) ${diag}`, "pwa");
    R.check(notes[0]?.title === "2 vagas novas no seu cargo" && /Cafe Uno/.test(notes[0]?.body) && !/Cafe Tres/.test(notes[0]?.body), `conta só cargo e cidade da pessoa (${notes[0]?.title} | ${notes[0]?.body})`, "pwa");
    R.check(/#\/hoje$/.test(notes[0]?.data?.url || "") && /badge-96\.png$/.test(notes[0]?.badge || ""), "toque abre Vagas de hoje; selo próprio na barra", "pwa");
    // De novo, o mesmo feed: nada de notificação repetida.
    await page2.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));
    await page2.goto(ORIGIN + "/fora-do-app");
    await cdp.send("ServiceWorker.dispatchPeriodicSyncEvent", { origin: ORIGIN, registrationId: reg.registrationId, tag: "feed" });
    await pg.waitForTimeout(1500);
    await page2.goto(BASE + "#/dashboard");
    const again = await page2.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).length);
    R.check(again === 0, `mesmo feed: não avisa de novo (${again})`, "pwa");
    // Desligar apaga o que foi guardado.
    await page2.goto(BASE + "#/help"); await page2.waitForSelector("#notifybtn");
    await page2.click("#notifybtn");
    await page2.waitForFunction(() => document.querySelector("#notifybtn")?.textContent.trim() === "Ligar", null, { timeout: 5000 }).catch(() => {});
    const gone = await page2.evaluate(async () => !(await (await caches.open("stampwise-watch")).match(new URL("watch/spec", location.href).href)));
    R.check(gone, "desligar apaga cargos e cidades guardados", "pwa");
  } finally { fs.writeFileSync(feed, orig); await ctx.close(); }
}

async function nudge() {
  R.section("Convite para instalar e Ajuda");
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  await ctx.addInitScript(() => {
    // O convite do navegador (beforeinstallprompt), de mentira, 1 s depois de abrir.
    setTimeout(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: "accepted" }); dispatchEvent(e); }, 1000);
  });
  const pg = await ctx.newPage();
  try {
    await seed(pg); // 1ª visita: nada de convite
    await pg.goto(BASE + "#/dashboard"); await pg.reload();
    await pg.waitForTimeout(10500);
    R.check(!/Instale o StampWise/.test(await toastText(pg)), "primeira visita: sem convite", "pwa");
    await pg.evaluate(() => localStorage.setItem("sw-visits", JSON.stringify({ last: "2000-01-01", days: 1 })));
    await pg.reload();
    await pg.waitForFunction(() => /Instale o StampWise/.test(document.querySelector("#toast.show")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
    R.check(/Instale o StampWise/.test(await toastText(pg)), "voltou outro dia: convite com “Instalar”", "pwa");
    await pg.click("#toast .toast-act").catch(() => {});
    await pg.waitForTimeout(300);
    R.check(await pg.evaluate(() => window.__prompted === true), "“Instalar” abre o convite do navegador", "pwa");
    await pg.reload(); await pg.waitForTimeout(10500);
    R.check(!/Instale o StampWise/.test(await toastText(pg)), "não repete no mesmo dia", "pwa");
    await pg.goto(BASE + "#/help"); await pg.waitForSelector("#instalar");
    R.check(await pg.locator("#instalar #instbtn").count() === 1, "Ajuda: botão Instalar quando o navegador oferece", "pwa");
    const top = await pg.evaluate(() => [...document.querySelectorAll("#main .card")].findIndex((c) => c.id === "instalar"));
    R.check(top === 0, `no celular o cartão do app vem antes da extensão (posição ${top})`, "pwa");
  } finally { await ctx.close(); }
  // Android sem convite (ex.: Samsung Internet) e iPhone: passo a passo.
  for (const [dev, want, label] of [["Pixel 7", /Instalar app|Adicionar à tela inicial/, "Android sem convite: três pontinhos › Instalar app"], ["iPhone 13", /Adicionar à Tela de Início/, "iPhone: passo a passo do Safari"]]) {
    const c = await browser.newContext({ ...devices[dev] });
    const p = await c.newPage();
    try {
      await seed(p); await p.goto(BASE + "#/help"); await p.reload(); await p.waitForSelector("#instalar", { timeout: 15000 }).catch(() => {});
      const t = await p.locator("#instalar").textContent().catch(() => "");
      R.check(want.test(t), label, "pwa");
      if (dev.startsWith("iPhone")) R.check(/não consegue checar vagas novas com ele fechado/.test(t) && !(await p.locator("#notifybtn").count()), "iPhone: aviso de vagas não é oferecido, e o texto diz por quê", "pwa");
      // Aberto pelo ícone: o Chromium não emula display-mode (nem pelo CDP), então a consulta responde "standalone".
      await c.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode:\s*standalone/.test(q) ? { ...mm(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q)); });
      await p.reload(); await p.waitForSelector("#instalar", { timeout: 15000 }).catch(() => {});
      R.check(/instalado neste aparelho/.test(await p.locator("#instalar").textContent().catch(() => "")), `${dev}: aberto como app mostra “instalado”`, "pwa");
    } finally { await c.close(); }
  }
}

try {
  await manifest();
  await shortcut();
  await notify();
  await nudge();
} catch (e) {
  R.check(false, `erro: ${e.stack || e}`, "pwa");
} finally { await browser.close(); srv.close(); cleanup(); }
process.exit(R.done());
