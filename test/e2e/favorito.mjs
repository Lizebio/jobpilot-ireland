// Favorito StampWise (preencher sem extensão), pedido real (30/12): "a melhor forma gratuita para funcionar com um
// clique e um tutorial fácil para quem tem iOS, Android ou PC".
//  A. Passo a passo: o formulário de treino abre, o favorito preenche e o app mostra "Funcionou!".
//  B. "Abrir e preencher" sem extensão num formulário Greenhouse (o mesmo simulador do envio automático): o favorito
//     preenche tudo com as respostas da vaga (cidade da lista, perguntas, CV e carta) e não envia sozinho.
//  C. Página aberta sem o StampWise: o favorito abre a janelinha, a pessoa confirma a vaga e o formulário é preenchido.
//  D. Celular (iPhone e Android): o passo a passo abre no aparelho certo e copia o código.
// Uso: node test/e2e/favorito.mjs
import fs from "node:fs";
import path from "node:path";
import { cleanup, reporter, startStatic, openBrowser, register, FIX } from "./lib.mjs";

const R = reporter("Favorito StampWise: preencher sem extensão");
const site = await startStatic();
const FID = "gh-toast-8464994";
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
// O que o navegador roda quando a pessoa toca no favorito: o endereço "javascript:" do botão, decodificado.
const bmCode = (pg) => pg.evaluate(async () => decodeURIComponent((await import("./favorito.js")).bmHref().slice("javascript:".length)));
async function setup(pg) {
  await register(pg, site.url, "Mariana Costa", `mc${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
  const p = await call(pg, "/api/profile");
  p.answers = { ...(p.answers || {}), consent_privacy: true, how_heard: "job_board" };
  await call(pg, "/api/profile", "PUT", p);
  await pg.evaluate(async () => { const A = await import("./app.js"); A.state.profile = await (await import("./local-api.js")).localApi("/api/profile", { method: "GET" }); });
  const job = await call(pg, "/api/feed/job", "POST", { fid: FID });
  await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  return (await call(pg, "/api/applications")).find((a) => a.job_id === job.id).id;
}
const submits = [];
async function ghRoutes(ctx) {
  await ctx.route("https://job-boards.greenhouse.io/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/__submit") { submits.push(u.search); return r.fulfill({ status: 200, body: "ok" }); }
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(FIX, "gh-form.html"), "utf8") });
  });
}
const formState = (pg) => pg.evaluate(() => {
  const v = (id) => document.getElementById(id)?.value || "";
  const combos = [...document.querySelectorAll("[role=combobox]")].filter((c) => c.id !== "candidate-location").map((c) => [c.id, c.dataset.v || ""]);
  return { first: v("first_name"), email: v("email"), city: v("candidate-location"), lat: v("latitude"),
    cv: document.getElementById("resume")?.files[0]?.name || "", letter: document.getElementById("cover_letter")?.files[0]?.name || "",
    combos, gdpr: document.getElementById("gdpr_consent")?.checked, banner: [...document.querySelectorAll("div")].map((d) => d.shadowRoot?.textContent || "").join(" ") };
});

const B = await openBrowser();
try {
  await ghRoutes(B.ctx);
  const pg = await B.page();
  const id = await setup(pg);

  R.section("A. Passo a passo com teste");
  await pg.evaluate(() => { location.hash = "#/favorito"; }); await pg.waitForSelector(".bm-steps");
  R.check(await pg.getAttribute('[data-bmdev="pc"]', "aria-selected") === "true", "no computador, abre no passo a passo do computador", "tutorial");
  const href = await pg.getAttribute(".bm-drag", "href");
  R.check(/^javascript:/.test(href || "") && href.includes(new URL(site.url).origin), "o botão para arrastar é o favorito com o endereço deste site", "tutorial");
  const [tr] = await Promise.all([pg.waitForEvent("popup"), pg.click("[data-bmtest]")]);
  await tr.waitForLoadState("domcontentloaded"); await tr.waitForSelector("#first_name");
  await tr.evaluate(await bmCode(pg));
  await tr.waitForSelector("#ok.on", { timeout: 10000 }).catch(() => {});
  R.check(await tr.$eval("#first_name", (e) => e.value) === "Mariana" && /@/.test(await tr.$eval("#email", (e) => e.value)), "o favorito preenche o formulário de treino", "tutorial");
  await pg.waitForSelector("#bm-test-ok:not([hidden])", { timeout: 8000 }).catch(() => {});
  R.check(Boolean(await pg.$("#bm-test-ok:not([hidden])")) && await pg.evaluate(() => localStorage.getItem("sw-bm-ok")) === "1", "o app mostra “Funcionou!” e lembra que o favorito está pronto", "tutorial");
  await tr.close();

  R.section("B. Abrir e preencher (sem extensão) num formulário Greenhouse");
  await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
  R.check(Boolean(await pg.$("#bmfill")) && !(await pg.$("#extfill")), "sem extensão, a candidatura mostra “Abrir e preencher” (favorito)", "envio");
  const [gh] = await Promise.all([pg.waitForEvent("popup"), pg.click("#bmfill")]);
  await gh.waitForURL(/job-boards\.greenhouse\.io/, { timeout: 15000 }); await gh.waitForSelector("#first_name");
  await gh.evaluate(await bmCode(pg));
  await gh.waitForFunction(() => document.getElementById("latitude")?.value && document.getElementById("cover_letter")?.files.length, null, { timeout: 30000 }).catch(() => {});
  await gh.waitForTimeout(1500);
  const s = await formState(gh);
  R.check(s.first === "Mariana" && /@/.test(s.email), `nome e e-mail (${s.first})`, "envio");
  R.check(/ireland/i.test(s.city) && Boolean(s.lat), `cidade escolhida na lista, da Irlanda (${s.city})`, "envio");
  R.check(/\.pdf$/.test(s.cv) && /\.pdf$/.test(s.letter), `CV e carta anexados (${s.cv} / ${s.letter})`, "envio");
  R.check(s.combos.length > 0 && s.combos.every(([, v]) => v), `perguntas da empresa respondidas (${s.combos.map(([k, v]) => `${k}=${v || "vazio"}`).join(", ")})`, "envio");
  R.check(/confira/i.test(s.banner), "aviso: confira e clique em Submit", "envio");
  await gh.waitForTimeout(1500);
  R.check(submits.length === 0, "o favorito nunca envia sozinho", "envio");
  await gh.close();

  R.section("C. Página aberta por fora: janelinha do StampWise");
  const solo = await B.ctx.newPage();
  await solo.goto("https://job-boards.greenhouse.io/embed/job_app?for=toast&token=8464994"); await solo.waitForSelector("#first_name");
  const code = await bmCode(pg);
  const [pop] = await Promise.all([solo.waitForEvent("popup"), solo.evaluate(code)]);
  await pop.waitForSelector("#bmgo", { timeout: 15000 });
  R.check(/job-boards\.greenhouse\.io/.test(await pop.textContent(".bm-site")), "a janelinha mostra o site do formulário", "janela");
  R.check(/Customer Care/i.test(await pop.textContent(".bm-opt")), "e já marca a vaga certa", "janela");
  await pop.click("#bmgo");
  await solo.waitForFunction(() => document.getElementById("first_name")?.value && document.getElementById("resume")?.files.length, null, { timeout: 30000 }).catch(() => {});
  const s2 = await formState(solo);
  R.check(s2.first === "Mariana" && /\.pdf$/.test(s2.cv), "o formulário é preenchido depois do toque em Preencher", "janela");
  R.check(submits.length === 0, "e nada é enviado", "janela");
  R.check(B.errs.filter((e) => !/greenhouse/.test(e)).length === 0, `sem erros no navegador${B.errs.length ? ` (${B.errs.slice(0, 2).join(" | ")})` : ""}`, "janela");
} finally { await B.close(); }

R.section("E. Com a extensão: “Abrir e preencher” usa as respostas da vaga (caso do print de 30/12)");
{
  const X = await openBrowser({ extension: true });
  try {
    await ghRoutes(X.ctx);
    const pg = await X.page();
    const id = await setup(pg);
    await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
    await pg.waitForSelector("#extfill", { timeout: 8000 }).catch(() => {});
    const n0 = submits.length;
    const [gh] = await Promise.all([X.ctx.waitForEvent("page"), pg.click("#extfill")]);
    await gh.waitForURL(/job-boards\.greenhouse\.io/, { timeout: 15000 }); await gh.waitForSelector("#first_name");
    await gh.waitForFunction(() => document.getElementById("latitude")?.value && document.getElementById("cover_letter")?.files.length, null, { timeout: 40000 }).catch(() => {});
    await gh.waitForTimeout(1500);
    const s = await formState(gh);
    R.check(/ireland/i.test(s.city) && Boolean(s.lat), `cidade da lista (antes ficava vazia): ${s.city || "vazia"}`, "extensão");
    R.check(/\.pdf$/.test(s.letter), `carta anexada (antes ficava sem): ${s.letter || "sem"}`, "extensão");
    R.check(s.combos.length > 0 && s.combos.every(([, v]) => v), `perguntas da empresa respondidas (antes ficavam em “Select…”): ${s.combos.map(([k, v]) => `${k}=${v || "vazio"}`).join(", ")}`, "extensão");
    await gh.waitForTimeout(1500);
    R.check(submits.length === n0, "não envia sozinho: a pessoa confere e clica em Submit", "extensão");
  } finally { await X.close(); }
}

R.section("D. Celular: o passo a passo abre no aparelho certo");
for (const [dev, want] of [["iPhone 13", "ios"], ["Pixel 7", "android"]]) {
  const M = await openBrowser({ device: dev });
  try {
    await M.ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    const pg = await M.page();
    await register(pg, site.url, "Ana Lima", `al${Date.now()}@example.com`);
    await pg.evaluate(() => { location.hash = "#/favorito"; }); await pg.waitForSelector(".bm-steps");
    R.check(await pg.getAttribute(`[data-bmdev="${want}"]`, "aria-selected") === "true", `${dev}: abre nos passos do ${want === "ios" ? "iPhone" : "Android"}`, "tutorial");
    const w = await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    R.check(w, `${dev}: sem rolagem para o lado`, "tutorial");
    await pg.click("[data-bmcopy]");
    const clip = await pg.evaluate(() => navigator.clipboard.readText().catch(() => ""));
    R.check(/^javascript:/.test(clip), `${dev}: “Copiar código” copia o favorito`, "tutorial");
  } finally { await M.close(); }
}
cleanup();
process.exit(R.done());
