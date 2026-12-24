// Segurança no navegador (build do GitHub Pages): vagas do feed e vagas capturadas pela extensão com HTML
// malicioso no título, empresa, local, salário, descrição, link e e-mail. Nada disso pode virar elemento na página,
// link javascript: ou script bloqueado pela CSP (sinal de que algo tentou rodar).
// Uso: node test/e2e/seguranca.mjs
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { startStatic, openBrowser, extWorker, FIX, TMP, cleanup, reporter } from "./lib.mjs";

const R = reporter("Segurança: dados de fora não viram HTML");
// Fecha atributo com " e com ', abre uma tag marcada. Se aparecer [data-xss] no DOM, o texto virou HTML.
const P = `"'><i data-xss>X</i><img src=/xss.png data-xss onerror=window.__xss=1>`;

// Feed envenenado: cópia do feed de teste com o payload em todo texto que vem da vaga.
const feed = path.join(TMP, "feed-xss");
fs.mkdirSync(feed, { recursive: true });
for (const f of fs.readdirSync(path.join(FIX, "feed"))) {
  const j = JSON.parse(fs.readFileSync(path.join(FIX, "feed", f), "utf8"));
  if (f === "index.json") {
    j.jobs.forEach((x, i) => {
      x.title += " " + P; x.company = P + x.company; x.location += P; x.snippet = (x.snippet || "") + P; x.salary = "€30,000 " + P;
      if (i % 5 === 1) x.url = "javascript:window.__xss=1//";
      if (i % 5 === 2) x.apply_email = `jobs@example.ie" data-xss="1`;
      if (Array.isArray(x.need)) x.need = x.need.map((n) => n + P);
    });
  } else if (/^d-\d+\.json$/.test(f)) for (const k of Object.keys(j)) j[k] = `${j[k]}\n<script>window.__xss=1</script>${P}`;
  fs.writeFileSync(path.join(feed, f), JSON.stringify(j));
}

const site = await startStatic(feed);
const b = await openBrowser();
const csp = [];
await b.ctx.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP-VIOLATION ${e.violatedDirective} ${e.blockedURI}`)));
const audit = async (pg, where, mustShow = false) => {
  await pg.waitForTimeout(400);
  const r = await pg.evaluate(() => ({
    tags: document.querySelectorAll("[data-xss]").length,
    js: [...document.querySelectorAll("a[href], area[href], form[action], iframe[src]")].filter((a) => /^\s*javascript:/i.test(a.getAttribute("href") || a.getAttribute("action") || a.getAttribute("src") || "")).length,
    ran: !!window.__xss,
    shown: document.body.innerText.includes("<i data-xss>"),
  }));
  if (mustShow) R.check(r.shown, `${where}: o texto da vaga aparece (como texto)`, "seguranca2");
  R.check(!r.tags && !r.js && !r.ran, `${where}: nada vira HTML${r.tags ? ` (${r.tags} elemento(s) injetado(s))` : ""}${r.js ? ` (${r.js} link javascript:)` : ""}${r.ran ? " (script rodou!)" : ""}`, "seguranca2");
};
try {
  const pg = await b.page();
  pg.on("console", (m) => { if (/CSP-VIOLATION|Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 160)); });
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  await audit(pg, "página inicial");
  await pg.evaluate(async () => {
    const L = await import("./local-api.js");
    L.startGuest();
    const { SAMPLE_PROFILE } = await import("./sample-profile.js");
    await L.localApi("/api/profile", { method: "PUT", body: SAMPLE_PROFILE });
    localStorage.setItem("jp-started", "1");
  });
  await pg.goto(site.url + "#/dashboard"); await pg.reload(); await pg.waitForSelector("#main", { timeout: 15000 });
  for (const h of ["#/dashboard", "#/hoje", "#/jobs", "#/turbo", "#/pipeline", "#/guia", "#/help", "#/account"]) {
    await pg.goto(site.url + h); await pg.waitForLoadState("networkidle").catch(() => {});
    const on = await pg.waitForSelector("#main", { timeout: 15000 }).then(() => true, () => false);
    R.check(on, `tela ${h} abriu`, "seguranca2");
    await audit(pg, `tela ${h}`);
  }
  // Busca: lista de resultados, detalhe da vaga e candidatura preparada.
  await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
  await pg.fill("[name=keywords]", "manager"); await pg.click("#sf .btn.primary");
  await pg.waitForSelector("#results .job", { timeout: 20000 });
  await audit(pg, "resultados da busca", true);
  const n = Math.min(4, await pg.locator("#results .job").count());
  for (let i = 0; i < n; i++) {
    await pg.locator("#results .job [data-open]").nth(i * 2).click();
    await pg.waitForSelector("#modal:not([hidden])", { timeout: 10000 }).catch(() => {});
    await audit(pg, `detalhe da vaga ${i + 1}`, true);
    await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
  }
  const prep = pg.locator("#results [data-prep]").first();
  if (await prep.count()) {
    await prep.click();
    await pg.waitForSelector("#modal:not([hidden])", { timeout: 20000 }).catch(() => {});
    await audit(pg, "candidatura preparada (modal)");
    await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
  }
  for (const h of ["#/pipeline", "#/dashboard", "#/turbo"]) { await pg.goto(site.url + h); await pg.waitForLoadState("networkidle").catch(() => {}); await audit(pg, `${h} com candidatura`); }
  // CV e carta (src/render.js) de uma vaga com empresa envenenada.
  const id = await pg.evaluate(async () => {
    const L = await import("./local-api.js");
    const apps = await L.localApi("/api/applications");
    return (apps.applications || apps)[0]?.id;
  });
  if (id) for (const kind of ["cv", "letter"]) {
    const cv = await b.page();
    cv.on("console", (m) => { if (/CSP-VIOLATION|Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 160)); });
    await cv.goto(`${site.url}cv.html?id=${id}&kind=${kind}`); await cv.waitForSelector("h1, .letter, body", { timeout: 15000 });
    await audit(cv, `cv.html (${kind})`, kind === "letter"); // o CV não cita a empresa; a carta cita
    await cv.close();
  } else R.check(false, "candidatura criada para abrir o CV", "seguranca2");
  // Vaga capturada pela extensão em outro site (LinkedIn, Indeed...): o texto vem da página de terceiros.
  await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector("#main");
  await pg.evaluate((P) => {
    window.postMessage({ source: "stampwise-ext", type: "hello", version: "9.9.9", queue: true }, location.origin);
    window.postMessage({ source: "stampwise-ext", type: "captured", job: { id: "cap-1", title: "Shop Assistant " + P, company: P, location: P, description: "Great role " + P + " ".repeat(60) + "customer service retail", url: "javascript:window.__xss=1", apply_email: `x@y.ie"${P}` } }, location.origin);
  }, P);
  await pg.waitForSelector("#modal:not([hidden])", { timeout: 10000 }).catch(() => {});
  await audit(pg, "vaga capturada pela extensão", true);
  R.check(csp.length === 0, `nenhuma tentativa barrada pela CSP${csp.length ? ":\n  " + csp.slice(0, 5).join("\n  ") : ""}`, "seguranca2");
  R.check(!b.errs.some((e) => /xss/.test(e)), `nenhum pedido a /xss.png (imagem injetada)${b.errs.filter((e) => /xss/.test(e)).slice(0, 2).join(" ")}`, "seguranca2");
} catch (e) { R.check(false, `parou: ${e.message.split("\n")[0]}`, "seguranca2"); }
finally { await b.close(); site.close(); }
// Extensão: código que roda na página do app sem nenhum clique da pessoa (ex.: outro site do mesmo domínio
// lizebio.github.io abriu o app e rodou script nele) não liga o envio sozinho. Depois de um clique de verdade, liga.
// (page.evaluate do Playwright conta como gesto da pessoa, por isso o "ataque" mora no HTML da página.)
R.section("Extensão: envio sozinho só com gesto da pessoa");
const attack = `<!doctype html><title>StampWise</title><h1>StampWise</h1><script>
  const ask = (rid) => window.postMessage({ source: "stampwise-app", type: "q-auto", rid, auto: true, cap: 30 }, location.origin);
  addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "q-reply") document.body.dataset["r" + e.data.rid] = JSON.stringify(e.data.reply); });
  addEventListener("message", (e) => { if (e.data?.source === "stampwise-ext" && e.data.type === "hello" && !window.sent) { window.sent = 1; ask(1); } });
  document.querySelector("h1").addEventListener("click", () => ask(2));
</script>`;
const evil = http.createServer((req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(attack));
await new Promise((r) => evil.listen(0, "127.0.0.1", r));
const xb = await openBrowser({ extension: true });
try {
  const sw = await extWorker(xb.ctx);
  const pg = await xb.page();
  await pg.goto(`http://localhost:${evil.address().port}/`);
  const r1 = await pg.waitForSelector("body[data-r1]", { timeout: 10000 }).then((h) => h.getAttribute("data-r1"), () => null);
  const q1 = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q || {});
  R.check(/"blocked":true/.test(r1 || "") && !q1.auto && q1.cap !== 30, `sem clique: a ponte recusa ligar o envio sozinho (resposta ${r1}, auto=${q1.auto})`, "seguranca2");
  await pg.click("h1");
  const r2 = await pg.waitForSelector("body[data-r2]", { timeout: 10000 }).then((h) => h.getAttribute("data-r2"), () => null);
  const q2 = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q || {});
  R.check(/"ok":true/.test(r2 || "") && q2.auto === true && q2.cap === 30, `depois de um clique de verdade: liga (resposta ${r2})`, "seguranca2");
} catch (e) { R.check(false, `extensão parou: ${e.message.split("\n")[0]}`, "seguranca2"); }
finally { await xb.close(); evil.close(); }

const code = R.done();
cleanup();
process.exit(code);
