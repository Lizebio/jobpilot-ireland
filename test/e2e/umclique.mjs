// Aba "Vagas de 1 clique" (public/screen-turbo.js, viewUmClique), no build do GitHub Pages e sem internet.
// Confere: (1) está no menu do computador e na barra do celular; (2) mostra só vagas de 1 clique, já marcadas, com um
// botão só ("Enviar todas"); (3) cada tela diz para que serve (linha embaixo do título) e a Ajuda tem "O que cada parte faz";
// (4) no celular explica que o envio sozinho roda no computador; (5) 320 px sem rolagem para o lado.
// Uso: node test/e2e/umclique.mjs
import { cleanup, reporter, startStatic, openBrowser, register, devices } from "./lib.mjs";

const R = reporter("Aba Vagas de 1 clique");
const site = await startStatic();
const shot = process.env.SHOT_DIR;
async function setup(pg) {
  await register(pg, site.url, "Mariana Costa", `mc${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
}
try {
  // ---------- computador ----------
  {
    const B = await openBrowser(), { ctx, errs } = B, pg = await B.page();
    await setup(pg);
    await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector(".side");
    R.check(await pg.locator('.side a[data-nav="umclique"]').count() === 1, "menu do computador: “Vagas de 1 clique”", "menu");
    R.check(/envia sozinho/.test(await pg.getAttribute('.side a[data-nav="umclique"]', "title") || ""), "passar o mouse no menu diz para que serve", "menu");
    await pg.click('.side a[data-nav="umclique"]');
    await pg.waitForFunction(() => document.querySelector("#turbo .tlist, #turbo .tstat, #turbo a[href='#/profile/base']"), null, { timeout: 30000 });
    const v = await pg.evaluate(() => ({
      h1: document.querySelector("h1")?.textContent, rows: [...document.querySelectorAll("#turbo .trow")].map((r) => r.textContent.replace(/\s+/g, " ")),
      checked: document.querySelectorAll("#turbo .trow input:checked").length, free: [...document.querySelectorAll("#turbo .trow")].filter((r) => !/outra área|2 por empresa/i.test(r.textContent)).length, btn: document.querySelector("#tgen")?.textContent.replace(/\s+/g, " ").trim(),
      tags: [...document.querySelectorAll("#turbo .trow .tag")].map((t) => t.textContent.trim()), steps: !!document.querySelector(".tsteps"), sub: document.querySelector(".pagehead .sub")?.textContent || "",
    }));
    R.check(/1 clique/.test(v.h1), `título: ${v.h1}`, "tela");
    R.check(v.rows.length > 0, `mostra vagas de 1 clique (${v.rows.length})`, "tela");
    R.check(v.tags.every((t) => /1 clique|2 por empresa|outra área/i.test(t)), `só vagas de 1 clique na lista (${[...new Set(v.tags)].join(", ")})`, "tela");
    R.check(v.checked === v.free && /Enviar todas/.test(v.btn), `já vêm marcadas as que combinam (${v.checked} de ${v.free}; outra área só se a pessoa marcar) e um botão só: “${v.btn}”`, "tela");
    R.check(!v.steps, "sem passos para escolher (isso fica no Modo Turbo)", "tela");
    R.check(/envia/.test(v.sub) && /confirma/.test(v.sub), "explica o que acontece e quando conta como enviada", "tela");
    if (shot) await pg.screenshot({ path: `${shot}/umclique-pc.png`, fullPage: false });
    // cada tela diz para que serve
    for (const [h, re] of [["#/search", /vagas reais/i], ["#/pipeline", /candidatura/i], ["#/profile", /respostas prontas/i], ["#/turbo", /escolher você mesmo/i]]) {
      await pg.goto(site.url + h); await pg.waitForFunction((h) => location.hash === h && !document.querySelector("#turbo .tstat"), h).catch(() => {}); await pg.waitForTimeout(1200); await pg.waitForSelector("p.what, .pagehead .sub", { timeout: 15000 }).catch(() => {});
      const w = await pg.locator("p.what, .pagehead .sub").first().textContent().catch(() => "");
      R.check(re.test(w || ""), `${h}: diz para que serve (“${(w || "").trim().slice(0, 70)}…”)`, "o que faz");
    }
    await pg.goto(site.url + "#/help"); await pg.waitForSelector("#partes");
    const parts = await pg.$$eval("#partes dt", (d) => d.map((x) => x.textContent));
    R.check(parts.length >= 8 && parts[0] === "Vagas de 1 clique", `Ajuda › O que cada parte faz (${parts.join(", ")})`, "o que faz");
    R.check(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`, "geral");
    await B.close();
  }
  // ---------- celular ----------
  {
    const B = await openBrowser({ device: devices["iPhone 13"] }), { ctx, errs } = B, pg = await B.page();
    await setup(pg);
    await pg.goto(site.url + "#/dashboard"); await pg.waitForSelector(".tabbar");
    const tab = await pg.$$eval(".tabbar a", (a) => a.map((x) => x.textContent.trim()));
    R.check(tab.includes("1 clique"), `barra de baixo: ${tab.join(" · ")}`, "celular");
    await pg.click('.tabbar a[data-nav="umclique"]');
    await pg.waitForFunction(() => document.querySelector("#turbo .tstat, #turbo a[href='#/profile/base']"), null, { timeout: 30000 });
    const m = await pg.evaluate(() => ({ txt: document.querySelector("#turbo").textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
    R.check(/roda no computador/.test(m.txt) && /Continuar no computador/.test(m.txt), "explica que o envio sozinho roda no computador", "celular");
    R.check(!m.wide, "sem rolagem para o lado", "celular");
    if (shot) await pg.screenshot({ path: `${shot}/umclique-iphone.png`, fullPage: false });
    await pg.setViewportSize({ width: 320, height: 640 }); await pg.waitForTimeout(300);
    R.check(!(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "320 px sem rolagem para o lado", "celular");
    R.check(!errs.length, `sem erros no navegador${errs.length ? ": " + errs.join(" · ") : ""}`, "geral");
    await B.close();
  }
} catch (e) { R.check(false, `falhou: ${e.message.split("\n")[0]}`, "geral"); }
site.close(); cleanup();
process.exit(R.done());
