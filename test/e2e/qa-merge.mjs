// qa: soltar o CV de novo e tocar em "Juntar com o meu perfil" (Ana, iPhone). ID em agents5/qa-bugs.md.
//  QA-18  juntar não apaga o que a pessoa já corrigiu (resumo, bullets em inglês) e avisa quando o CV é de outra pessoa
// Uso: node test/e2e/qa-merge.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures, dropFileOn } from "./lib.mjs";
import { qaFeed, firstVisit, text, localApi } from "./qa-lib.mjs";

const R = reporter("qa: juntar com o perfil");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = Object.fromEntries((await buildCvFixtures()).map((x) => [x.id, x.file]));
const put = (pg, body) => pg.evaluate(async (b) => (await import("./local-api.js")).localApi("/api/profile", { method: "PUT", body: b }), body);

// Solta o arquivo com o app aberto e toca em "Juntar". Devolve o texto da tela de escolha.
async function dropAndMerge(pg, file) {
  await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(1200);
  await dropFileOn(pg, "body", file);
  const btn = await pg.waitForSelector("#fr-merge", { timeout: 40000 });
  const diff = await text(pg, ".fr-diff");
  await btn.click();
  for (let i = 0; i < 15 && !(await pg.$("#fr-magic")); i++) {
    const step = await pg.getAttribute(".fr", "data-step").catch(() => null);
    if (step === "confira") await pg.click("#fr-ok");
    else if (step === "q") { const pre = await pg.$(".frq button.fro.pre"); if (pre) await pre.click(); else if (await pg.$("#fr-skip")) await pg.click("#fr-skip"); else { await pg.click(".frq button.fro"); if (await pg.$("#fr-multi:not([disabled])")) await pg.click("#fr-multi"); } }
    await pg.waitForTimeout(1200);
  }
  return diff;
}

const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
pg.on("dialog", (d) => d.accept());
try {
  R.section("O mesmo CV de novo");
  await firstVisit(pg, site.url, cvs.portugues);
  // O que a pessoa fez no app: aceitou o inglês dos bullets e escreveu o resumo.
  const p = await localApi(pg, "/api/profile");
  const EN = ["Prepared around 250 drinks per shift", "Opened and closed the till", "Served customers and organised the window display", "Hit the sales target every month"];
  let k = 0; for (const e of p.experience) e.bullets = (e.bullets || []).map(() => EN[k++] || "Served customers");
  p.summary = "Barista with 3 years in busy coffee shops, on Stamp 2 and available 20 hours a week.";
  await put(pg, p);
  const diff = await dropAndMerge(pg, cvs.portugues);
  const q = await localApi(pg, "/api/profile");
  R.check(q.summary === p.summary, `QA-18 resumo depois de “Juntar”: “${(q.summary || "").slice(0, 60)}” (tela dizia: “${diff.slice(0, 80)}”)`, "produto");
  const pt = q.experience.flatMap((e) => e.bullets || []).filter((x) => /\b(preparava|abertura|atendia|batia)\b/i.test(x));
  R.check(!pt.length, `QA-18 bullets já em inglês continuam em inglês (voltaram ao português: ${pt.join(" / ") || "nenhum"})`, "produto");

  R.section("Perfil antigo em português, CV novo em inglês");
  // Feedback real (28/12): o perfil antigo (de antes do leitor novo) tinha cargo, itens e resumo em português; reenviar o
  // CV e juntar deixava o português e os empregos novos não apareciam direito. Agora fica o inglês e entram todos.
  await put(pg, { ...p, summary: "Barista com 3 anos de experiência em cafeterias movimentadas.", experience: [
    { role: "Barista", company: "Starbucks Shopping Iguatemi, São Paulo", start: "mar/2021", end: "dez/2023", bullets: ["Preparava cerca de 250 bebidas por turno", "Abertura e fechamento de caixa"], hidden: [] },
    { role: "Vendedora", company: "Renner", start: "jan/2019", end: "fev/2021", bullets: ["Atendia clientes e organizava a vitrine", "Batia a meta de vendas todo mês"], hidden: [] }] });
  await dropAndMerge(pg, cvs["ingles-ana"]);
  const m = await localApi(pg, "/api/profile");
  const roles = m.experience.map((e) => e.role);
  R.check(roles.includes("Waitress") && roles.includes("Sales Assistant") && !roles.includes("Vendedora") && m.experience.length === 3, `todos os empregos, com o cargo em inglês: ${roles.join(", ")}`, "produto");
  const ptLeft = m.experience.flatMap((e) => e.bullets || []).filter((x) => /\b(preparava|abertura|atendia|batia)\b/i.test(x));
  R.check(!ptLeft.length, `itens em inglês no lugar dos em português (sobrou: ${ptLeft.join(" / ") || "nada"})`, "produto");
  R.check(/^Barista with 3 years/.test(m.summary || ""), `resumo em inglês: “${(m.summary || "").slice(0, 50)}”`, "produto");

  R.section("CV de outra pessoa");
  const diff2 = await dropAndMerge(pg, cvs.barista);
  const r = await localApi(pg, "/api/profile");
  R.check(/Lucas|outra pessoa|outro nome|não é seu/i.test(diff2), `QA-18 a tela avisa que o CV é de outra pessoa (Lucas Pereira × Ana Souza): “${diff2.slice(0, 120)}”`, "produto");
  R.check(r.personal?.name === "Ana Souza", `QA-18 depois de juntar o CV do Lucas, o nome do perfil é “${r.personal?.name}”`, "produto");
} catch (e) { R.check(false, `fluxo: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
