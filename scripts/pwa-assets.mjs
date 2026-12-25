// Ícones e fotos do app instalado (manifest.webmanifest), feitos no Chromium a partir do próprio app.
// Uso: node scripts/pwa-assets.mjs [pasta do site montado com scripts/build-pages.sh]
// - sempre: ícones dos atalhos (96 px), ícone monocromático (Android 13+) e o selo da notificação (public/icons/)
// - com a pasta do site: fotos do celular e do computador para a folha de instalação (public/screenshots/)
//   Use um site montado com o feed de verdade (FEED_SRC), para as fotos mostrarem vagas reais.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const { icon } = await import("../public/ui.js");
const OUT_I = path.join(ROOT, "public/icons"), OUT_S = path.join(ROOT, "public/screenshots");
fs.mkdirSync(OUT_I, { recursive: true });

const FOREST = "#123826", PAPER = "#f4f1ea", GOLD = "#e9b949";
// O selo do app (favicon.svg) sem as cores: só a forma, para o Android pintar.
const STAMP = fs.readFileSync(path.join(ROOT, "public/favicon.svg"), "utf8");
const mono = STAMP.replace(/fill="#123826"/, 'fill="#fff"').replace(/stroke="#e9b949" stroke-opacity="\.38"/, 'stroke="#000" stroke-opacity="0"').replace(/stroke="#e9b949"/, 'stroke="#000"');
const glyph = (name, color) => icon(name).replace('class="i "', `width="100%" height="100%" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`);
const SHORTCUTS = { "sc-hoje": "sparkle", "sc-search": "search", "sc-turbo": "bolt", "sc-apps": "board" };

const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
async function shot(html, file, size, transparent = false) {
  const pg = await browser.newPage({ viewport: { width: size, height: size } });
  await pg.setContent(`<html><body style="margin:0;background:transparent">${html}</body></html>`);
  await pg.screenshot({ path: file, omitBackground: transparent });
  await pg.close();
}
// Atalhos: fundo creme (o Android recorta em círculo; o desenho fica no miolo) e o ícone do app em verde.
for (const [file, name] of Object.entries(SHORTCUTS)) {
  await shot(`<div style="width:96px;height:96px;background:${PAPER};display:grid;place-items:center"><div style="width:52px;height:52px;padding:10px;border-radius:14px;background:${FOREST};box-sizing:border-box">${glyph(name, GOLD)}</div></div>`, path.join(OUT_I, `${file}.png`), 96);
}
// Monocromático: silhueta branca no transparente, com área de respiro (igual ao maskable).
await shot(`<div style="width:512px;height:512px;display:grid;place-items:center"><div style="width:256px;height:256px">${mono.replace("<svg ", '<svg width="256" height="256" ')}</div></div>`, path.join(OUT_I, "icon-mono-512.png"), 512, true);
// Selo da notificação (barra de status do Android): só o tique, branco no transparente.
await shot(`<div style="width:96px;height:96px;display:grid;place-items:center"><svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.5 7"/></svg></div>`, path.join(OUT_I, "badge-96.png"), 96, true);
console.log("Ícones em public/icons/.");

const site = process.argv[2] && path.resolve(process.argv[2]);
if (site) {
  fs.mkdirSync(OUT_S, { recursive: true });
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm" };
  const srv = http.createServer((req, res) => {
    let f = path.join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!f.startsWith(site)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const BASE = `http://localhost:${srv.address().port}/`;
  // Conta de exemplo (a mesma do botão "Ver com um perfil de exemplo"): nada de dado de gente de verdade.
  const seed = async (pg) => {
    await pg.goto(BASE);
    await pg.evaluate(async () => {
      const L = await import("./local-api.js"); const { SAMPLE_PROFILE } = await import("./sample-profile.js");
      await L.localApi("/api/auth/register", { method: "POST", body: { name: SAMPLE_PROFILE.personal?.name || "Ana", email: "exemplo@example.com", password: "12345678" } });
      await L.localApi("/api/profile", { method: "PUT", body: SAMPLE_PROFILE });
      localStorage.setItem("jp-onboarded:exemplo@example.com", "1"); localStorage.setItem("jp-started", "1"); localStorage.setItem("sw-theme", "light"); localStorage.setItem("sw-backup-at", String(Date.now())); // cópia recente: a foto mostra o app, não o lembrete
      // Duas candidaturas preparadas (CV e carta feitos pelo app), para o quadro não sair vazio na foto.
      const { jobs = [] } = await L.localApi("/api/search", { method: "POST", body: { keywords: (SAMPLE_PROFILE.targetRoles || [])[0] || "", location: "" } });
      for (const j of jobs.slice(0, 2)) await L.localApi(`/api/jobs/${j.id}/prepare`, { method: "POST" }).catch(() => {});
    });
  };
  const settle = async (pg, hash, wait) => {
    await pg.goto(BASE + hash); await pg.reload();
    await pg.waitForSelector(wait, { timeout: 30000 }).catch(() => {});
    await pg.waitForTimeout(3000);
    await pg.evaluate(() => scrollTo(0, 0));
    await pg.waitForTimeout(300);
    await pg.evaluate(() => { document.querySelector("#toast")?.classList.remove("show"); document.querySelectorAll(".toast, #toast > *").forEach((t) => t.remove()); });
  };
  const phone = await browser.newContext({ ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const pg = await phone.newPage();
  await seed(pg);
  const shots = [["phone-hoje", "#/dashboard", "#main .card"], ["phone-vagas", "#/search", "#main .job, #main .card"], ["phone-candidaturas", "#/pipeline", "#main .app-card, #main .card"]];
  for (const [name, hash, wait] of shots) { await settle(pg, hash, wait); await pg.screenshot({ path: path.join(OUT_S, `${name}.jpg`), type: "jpeg", quality: 78 }); }
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const pw = await wide.newPage();
  await seed(pw);
  await settle(pw, "#/dashboard", "#main .card");
  await pw.screenshot({ path: path.join(OUT_S, "desktop-inicio.jpg"), type: "jpeg", quality: 78 });
  srv.close();
  for (const f of fs.readdirSync(OUT_S)) console.log(`${f}: ${Math.round(fs.statSync(path.join(OUT_S, f)).size / 1024)} KB`);
}
await browser.close();
