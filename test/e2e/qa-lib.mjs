// Peças dos testes do qa (test/e2e/qa-*.mjs). Cada teste prova um defeito de qa-bugs.md (QA-NN) e passa quando ele for corrigido.
// Feed: QA_FEED=<pasta> usa uma pasta pronta; sem ela, baixa o feed publicado (só leitura, GET de JSON públicos) para a pasta
// temporária; sem internet, cai no feed congelado das personas (aí alguns defeitos podem não aparecer: o teste avisa).
import fs from "node:fs";
import path from "node:path";
import { TMP, FIX, dropFileOn } from "./lib.mjs";

export const SITE = process.env.QA_SITE || "https://lizebio.github.io/jobpilot-ireland/";

export async function qaFeed() {
  if (process.env.QA_FEED) return { dir: process.env.QA_FEED, real: true };
  const dir = path.join(TMP, "qa-feed"); fs.mkdirSync(dir, { recursive: true });
  try {
    const get = async (f) => { const r = await fetch(new URL("feed/" + f, SITE), { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); fs.writeFileSync(path.join(dir, f), Buffer.from(await r.arrayBuffer())); };
    await get("index.json");
    for (const f of ["meta.json", "market.json"]) await get(f).catch(() => {});
    for (let i = 0; i < 64; i++) { try { await get(`d-${i}.json`); } catch { break; } }
    return { dir, real: true };
  } catch (e) {
    console.log(`⚠ sem o feed publicado (${e.message}); usando o feed congelado das personas`);
    return { dir: path.join(FIX, "personas-feed"), real: false };
  }
}

// A 1ª vez como a pessoa faz: solta o CV na página inicial e responde o que o app perguntar (pula o que dá para pular,
// autorização só com "Sim" explícito). Para na tela "Pronto" (#fr-magic) e espera o 1º CV ficar pronto.
export async function firstVisit(pg, url, file, answers = {}) {
  await pg.goto(url); await pg.waitForSelector(".hero");
  await dropFileOn(pg, "body", file);
  await pg.waitForSelector(".fr", { timeout: 20000 });
  for (let i = 0; i < 30; i++) {
    if (await pg.$("#fr-magic")) break;
    const step = await pg.getAttribute(".fr", "data-step").catch(() => null);
    const q = await pg.getAttribute(".frq", "data-q").catch(() => "");
    const sig = `${step}|${q}`;
    if (await pg.$("#fr-steps li.err")) throw new Error("a leitura parou: " + (await pg.textContent("#fr-steps li.err")));
    if (step === "confira") await pg.click("#fr-ok");
    else if (step === "q") {
      const want = answers[q], pre = await pg.$(".frq button.fro.pre");
      if (want && await pg.$(`.frq button.fro[data-v="${want}"]`)) await pg.click(`.frq button.fro[data-v="${want}"]`);
      else if (pre) await pre.click();
      else if (/^consent|declarations/.test(q)) await pg.click('.frq button.fro[data-v="true"]');
      else if (await pg.$("#fr-skip")) await pg.click("#fr-skip");
      else { await pg.click(".frq button.fro"); if (await pg.$("#fr-multi:not([disabled])")) await pg.click("#fr-multi"); }
    } else if (step === "diff") await pg.click("#fr-merge");
    await pg.waitForFunction((sig) => document.querySelector("#fr-magic") || document.querySelector("#fr-steps li.err") || `${document.querySelector(".fr")?.dataset.step}|${document.querySelector(".frq")?.dataset.q || ""}` !== sig, sig, { timeout: 90000 }).catch(() => {});
  }
  if (!(await pg.$("#fr-magic"))) throw new Error("não chegou à tela Pronto");
  await pg.waitForSelector("#fr-cv .fr-cvcard", { timeout: 60000 }).catch(() => null);
}

export const text = async (pg, sel = "main") => ((await pg.textContent(sel).catch(() => "")) || "").replace(/\s+/g, " ").trim();
// O plano da 1ª vez com o perfil e o feed que estão no navegador (o mesmo cálculo da tela "Pronto").
export const planNow = (pg) => pg.evaluate(async () => {
  const { firstRun } = await import("./firstrun.js"); const { localApi } = await import("./local-api.js");
  const p = await localApi("/api/profile"); const feed = await (await fetch("feed/index.json")).json();
  const fr = firstRun(p, feed, { rawText: p._rawText });
  return { terms: fr.terms, stats: fr.stats, batch: fr.firstBatch, targetRoles: p.targetRoles || [], counties: p.ireland?.counties || [] };
});
export const localApi = (pg, url, body) => pg.evaluate(async ([url, body]) => (await import("./local-api.js")).localApi(url, body ? { method: "POST", body } : undefined), [url, body]);
