// qa: a pessoa sem CV (João, quer Kitchen Porter em Cork, Stamp 2, iPhone). IDs em agents5/qa-bugs.md.
//  QA-06  "Sem CV? Comece do zero" não obriga a criar conta antes de qualquer valor
//  QA-07  perfil vazio não ganha nota alta; a nota é a mesma no assistente, em Meu perfil e no Início
//  QA-09  "N vagas abertas de <cargo> em <cidade>" conta vagas do cargo, não o teto da busca
//  QA-10  nenhuma cidade vem marcada sem a pessoa escolher
//  QA-29  CV quase vazio (perfil sem experiência) não fica "Pronta para enviar": "CV precisa de você" e o próximo passo é o perfil
// Uso: node test/e2e/qa-semcv.mjs   (QA_FEED=<pasta> usa um feed já baixado)
import fs from "node:fs";
import path from "node:path";
import { reporter, cleanup, startStatic, openBrowser, register } from "./lib.mjs";
import { qaFeed, text, localApi } from "./qa-lib.mjs";

const R = reporter("qa: sem CV");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const b = await openBrowser({ device: "iPhone 15" }); const pg = await b.page();
try {
  R.section("Página inicial");
  await pg.goto(site.url); await pg.waitForSelector(".hero");
  await pg.click("text=Sem CV? Comece do zero"); await pg.waitForTimeout(1500);
  const h = new URL(pg.url()).hash;
  R.check(!/criar-conta|entrar/.test(h), `QA-06 “Sem CV? Comece do zero” leva a ${h} (quem solta o CV não precisa de conta)`, "produto");

  R.section("Assistente do zero");
  await register(pg, site.url, "João Lima", "joao@example.com");
  await pg.click("#wzero"); await pg.waitForSelector("#w2");
  const pre = await pg.$$eval("#w2 [aria-pressed=true], #w2 .chip.on, #w2 input[type=checkbox]:checked", (e) => e.map((x) => x.textContent.trim() || x.value).filter(Boolean));
  // No celular, "Começar do zero" é uma pergunta por tela (#wz-next); no computador, o formulário inteiro.
  const next = async () => { if (await pg.$("#wz-next")) { await pg.click("#wz-next"); await pg.waitForTimeout(150); } };
  await pg.fill("#w2 [name=name]", "João Lima"); await next(); await pg.fill("#w2 [name=phone]", "+353 87 123 4567");
  if (await pg.$("#w2 [name=email]")) await pg.fill("#w2 [name=email]", "joao@example.com");
  await next(); await pg.click("#w2 >> text=Stamp 2 (estudante)"); await next();
  await pg.click('#w2 >> text="Kitchen Porter"'); await next(); await pg.click('#w2 >> text="Cork"');
  if (await pg.$("#wz-next")) { for (let i = 0; i < 6 && !/start\/3/.test(pg.url()); i++) await next(); }
  else await pg.click('#w2 >> text="Continuar"');
  await pg.waitForFunction(() => /\d+<\/b> vaga/.test(document.querySelector("#wcount")?.innerHTML || "") || /Vamos às vagas/.test(document.querySelector("#wcount")?.textContent || ""), null, { timeout: 30000 }).catch(() => {});
  const step3 = await text(pg, ".wizard");
  const p = await localApi(pg, "/api/profile");
  R.check(JSON.stringify(p.ireland?.counties) === '["Cork"]', `QA-10 marcou só Cork; o perfil guardou ${JSON.stringify(p.ireland?.counties)} (já vinha marcado: ${JSON.stringify(pre)}); passo 3: “${(step3.match(/vagas? abertas?[^.]*\./) || [""])[0]}”`, "produto");

  // QA-07: o perfil está vazio (sem experiência, competências, resumo nem formação).
  const empty = !(p.experience || []).length && !(p.skills || []).length && !p.summary && !(p.education || []).length;
  const wiz = +((step3.match(/nota do seu perfil é (\d+)/) || [])[1] || NaN);
  R.check(!empty || wiz <= 40, `QA-07 perfil vazio: o assistente dá nota ${wiz} de 100`, "produto + design");
  await pg.goto(site.url + "#/profile"); await pg.waitForTimeout(2000);
  const prof = +((await text(pg, "main")).match(/(\d+)\s*Nota do perfil/) || [])[1];
  await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(2000);
  const dash = await text(pg, ".card.hero.next");
  const dashSaysEmpty = /Monte seu perfil/.test(dash);
  R.check(!(dashSaysEmpty && (wiz > 40 || prof > 40)), `QA-07 a nota bate entre telas: assistente ${wiz}, Meu perfil ${prof}, Início “${dash.slice(0, 60)}”`, "produto + design");

  // QA-09: o número do passo 3 é de vagas do cargo na cidade, não o teto da busca.
  const m = step3.match(/(\d+) vagas? abertas? de (.+?) em ([A-Za-z]+)\./);
  if (m) {
    const ix = JSON.parse(fs.readFileSync(path.join(feed.dir, "index.json"), "utf8"));
    const role = m[2].toLowerCase(), city = m[3].toLowerCase();
    const real = ix.jobs.filter((j) => j.title.toLowerCase().includes(role) && (j.location || "").toLowerCase().includes(city)).length;
    R.check(+m[1] <= real, `QA-09 passo 3 diz “${m[0]}”; o feed tem ${real} vagas com “${m[2]}” no título em ${m[3]}`, "produto + automacao");
  } else R.check(false, `QA-09 passo 3 sem a contagem esperada: “${step3.slice(0, 160)}”`, "produto");

  // QA-29: João (perfil sem experiência) prepara um CV; a vaga não pode aparecer como pronta.
  if (empty) {
    const found = await localApi(pg, "/api/search", { keywords: "Kitchen Porter", location: "Cork" });
    const job = found.jobs[0];
    await localApi(pg, `/api/jobs/${job.id}/prepare`, {});
    const app = (await localApi(pg, "/api/applications")).find((a) => a.job_id === job.id);
    R.check(app?.status !== "ready" && app?.cv_blocked, `QA-29 CV quase vazio: status “${app?.status}”, cv_blocked ${app?.cv_blocked}`, "produto");
    await pg.goto(site.url + "#/pipeline"); await pg.waitForTimeout(2000);
    const pipe = await text(pg, "main");
    R.check(!/Pronta para enviar/.test(pipe) && /CV precisa de você/.test(pipe), `QA-29 Candidaturas: “${(pipe.match(/Pronta para enviar|CV precisa de você/) || ["?"])[0]}”`, "produto");
    await pg.goto(site.url + `#/pipeline/${app.id}`); await pg.waitForTimeout(2000);
    const sel = await pg.$eval("#st", (e) => e.options[e.selectedIndex].textContent).catch(() => "?");
    R.check(sel === "CV precisa de você", `QA-29 dentro da candidatura, “Situação:” mostra “${sel}”`, "produto");
    await pg.goto(site.url + "#/dashboard"); await pg.waitForTimeout(2000);
    const nx = await text(pg, ".card.hero.next");
    // O próximo passo é o perfil: "Monte seu perfil" (perfil abaixo de 40) ou "Seu CV ainda está quase vazio"; nunca "pronta".
    R.check(/quase vazio|Monte seu perfil/.test(nx) && !/candidatura pronta|já estão feitos/.test(nx), `QA-29 Início: “${nx.slice(0, 100)}”`, "produto");
  }
} catch (e) { R.check(false, `fluxo sem CV: ${e.message.split("\n")[0]}`, "?"); }
R.check(!b.errs.length, `sem erros no navegador${b.errs.length ? ": " + b.errs.slice(0, 3).join(" · ") : ""}`, "?");
await b.close(); site.close(); cleanup();
process.exit(R.done());
