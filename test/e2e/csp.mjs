// CSP no navegador (build do GitHub Pages): nada do app é bloqueado pela política.
// Lê CV em Word e PDF (worker do pdf.js), abre o CV pronto e troca o modelo pela barra.
// O OCR (wasm + worker em blob) com a CSP é coberto por test/e2e/primeira-vez.mjs ([escaneado]).
// Uso: node test/e2e/csp.mjs
import path from "node:path";
import { startStatic, openBrowser, FIX, ROOT, cleanup } from "./lib.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };
const site = await startStatic(path.join(FIX, "feed"));
const { ctx, close } = await openBrowser();
const violations = [];
await ctx.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP-VIOLATION ${e.violatedDirective} ${e.blockedURI}`)));
const watch = (pg) => pg.on("console", (m) => { if (/Content Security Policy|CSP-VIOLATION/i.test(m.text())) violations.push(`${pg.url()} :: ${m.text().slice(0, 200)}`); });
try {
  const pg = await ctx.newPage(); watch(pg);
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  ok(await pg.evaluate(() => Boolean(window.JOBPILOT_LOCAL)), "modo local ligado sem script inline");
  for (const f of ["word-cv.docx", "classic-2pages.pdf", "canva-2col.pdf"]) {
    await pg.goto(site.url); await pg.waitForSelector(".hero");
    const [fc] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 5000 }), pg.click("#lp-pick")]);
    await fc.setFiles(path.join(ROOT, "test/fixtures/cv-files", f));
    const got = await pg.waitForFunction(() => document.querySelector("#fr-magic") || document.querySelector("#fr-steps li.err")
      || ["confira", "q", "diff"].includes(document.querySelector(".fr")?.dataset.step), null, { timeout: 120000 }).then(() => true, () => false);
    const err = await pg.$("#fr-steps li.err");
    ok(got && !err, `${f}: CV lido${err ? ` (erro: ${(await err.textContent()).trim()})` : ""}`);
    await pg.evaluate(() => { localStorage.clear(); });
  }
  // CV pronto: abre cv.html e troca o modelo pela barra (único script permitido por hash).
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  const id = await pg.evaluate(async () => {
    const L = await import("./local-api.js");
    L.startGuest();
    const { SAMPLE_PROFILE } = await import("./sample-profile.js").catch(() => ({}));
    if (SAMPLE_PROFILE) await L.localApi("/api/profile", { method: "PUT", body: SAMPLE_PROFILE });
    const j = await L.localApi("/api/jobs", { method: "POST", body: { title: "Barista", company: "Bean Co", description: "Barista role in Dublin. Coffee, customer service, cash handling, teamwork." } });
    const a = await L.localApi(`/api/jobs/${j.id}/prepare`, { method: "POST" });
    return a.id ?? a.application?.id;
  });
  ok(Boolean(id), "candidatura preparada");
  const cv = await ctx.newPage(); watch(cv);
  await cv.goto(`${site.url}cv.html?id=${id}&kind=cv`);
  await cv.waitForSelector(".toolbar button[data-tpl='classic']", { timeout: 15000 });
  await Promise.all([cv.waitForURL(/template=classic/, { timeout: 10000 }), cv.click(".toolbar button[data-tpl='classic']")]);
  ok(/template=classic/.test(cv.url()), "barra de modelos funciona com a CSP");
  await cv.waitForSelector("h1");
  ok(violations.length === 0, `nenhuma violação de CSP${violations.length ? ":\n  " + violations.join("\n  ") : ""}`);
} finally { await close(); site.close(); cleanup(); }
if (fails) { console.log(`\n${fails} falha(s)`); process.exit(1); }
console.log("\nTudo certo.");
