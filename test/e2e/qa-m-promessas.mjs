// qa (rodada 7): o celular não promete o que só o computador faz, e a 1ª vez não manda a pessoa para longe sem dizer.
// IDs em agents7/achados.md (rodada 7 do qa).
//  QA-M1  tela Pronto no celular: "saem preenchidas para você" só com "no computador"
//  QA-M3  cuidadora em Galway sem vaga perto: nada de "achamos 0 vagas"; 1º CV em outro condado diz que é longe
//  QA-M9  sem CV: quem pula a pergunta dos cargos não recebe "Customer Service" calado (último trabalho: Vendedora)
//  QA-M10 Turbo no celular: "preenchidas para você" diz "no computador" e o botão não promete enviar
//  QA-M4  lista de vagas no celular: "envio em 1 clique" (etiqueta e filtro) diz que é no computador
// Uso: node test/e2e/qa-m-promessas.mjs   (QA_FEED=<pasta> usa um feed já baixado; sem ela baixa o publicado)
import fs from "node:fs";
import path from "node:path";
import { reporter, cleanup, startStatic, openBrowser, buildCvFixtures, docxFromLines, TMP } from "./lib.mjs";
import { qaFeed, firstVisit, text, planNow } from "./qa-lib.mjs";

const R = reporter("qa: promessas no celular");
const feed = await qaFeed();
const site = await startStatic(feed.dir);
const cvs = await buildCvFixtures(path.join(TMP, "cvs"));
const ana = cvs.find((c) => c.id === "portugues").file;
const joana = path.join(TMP, "CV Joana.docx");
fs.writeFileSync(joana, docxFromLines(`[caixa] Joana Ribeiro
[caixa] joana.ribeiro@example.com | 087 123 4567 | Galway, Ireland
Stamp 1G
PROFILE
Healthcare Assistant with 4 years of experience caring for elderly residents in nursing homes.
EXPERIENCE
Healthcare Assistant
Nazareth House Nursing Home, Galway | June 2023 – Present
- Supported 12 residents a shift with personal care, meals and mobility
- Recorded care notes and reported changes to the nurse in charge
Cuidadora de Idosos
Lar São Vicente, Belo Horizonte | 2020 – 2023
- Cuidava de idosos acamados e administrava a medicação com supervisão
EDUCATION
QQI Level 5 Healthcare Support – GTI Galway, 2023
LANGUAGES
Portuguese – Native; English – B2`));

async function persona(device, file, answers, fn) {
  const b = await openBrowser({ device }); const pg = await b.page();
  try { await firstVisit(pg, site.url, file, answers); await fn(pg); }
  catch (e) { R.check(false, `${device}: ${e.message.split("\n")[0]}`, "qa"); }
  finally { await b.close(); }
}

try {
  R.section("Ana, barista Stamp 2 em Cork, iPhone SE");
  await persona("iPhone SE", ana, { visa: "stamp2" }, async (pg) => {
    const t = await text(pg, ".fr");
    const fill = (t.match(/[^.]*preenchidas? para você[^.]*\./) || [""])[0];
    R.check(!fill || /computador|PC\b/.test(fill), `QA-M1 Pronto: “${fill || "(não fala de preenchida)"}”`, "inicio");
  });

  R.section("Joana, cuidadora em Galway, Android barato");
  await persona("Moto G4", joana, {}, async (pg) => {
    const t = await text(pg, ".fr"), plan = await planNow(pg);
    R.check(!/achamos 0 vagas/.test(t), `QA-M3 Pronto sem “achamos 0 vagas”: “${(t.match(/Em Galway[^.]*\./) || ["(sem frase de Galway)"])[0]}”`, "inicio");
    const card = await text(pg, "#fr-cv");
    const far = plan.stats?.local === 0 && plan.stats?.nearby === 0 && card && !/Galway|Clare|Mayo|Roscommon/.test(card);
    R.check(!far || /longe|fora de Galway|Irlanda toda|outro condado|outra regi/i.test(card + " " + t), `QA-M3 1º CV longe de Galway diz que é longe: “${card.slice(0, 160)}”`, "inicio");
  });

  R.section("Lista de vagas no Pixel 7");
  await persona("Pixel 7", ana, { visa: "stamp2" }, async (pg) => {
    await pg.goto(site.url + "#/search"); await pg.waitForSelector("#sf");
    await pg.fill("#sf [name=keywords]", "customer service"); await pg.fill("#sf [name=location]", "").catch(() => {});
    await pg.click("#sf .btn.primary"); await pg.waitForSelector("#results .job", { timeout: 20000 });
    const tags = await pg.$$eval("#results .tag.oc", (els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.trim()));
    R.check(tags.every((s) => /computador|PC\b/.test(s)), `QA-M4 etiqueta de 1 clique na lista (${tags.length}): “${tags[0] || "nenhuma"}”`, "vagas");
    const chip = await pg.$eval("#ocf", (e) => e.textContent.trim()).catch(() => ""); // pode estar dentro da folha "Filtros"
    R.check(!chip || /computador|PC\b/.test(chip), `QA-M4 filtro: “${chip || "(sem filtro no celular)"}”`, "vagas");
  });

  R.section("Mariana, customer success em Dublin, Turbo no Moto G4");
  await persona("Moto G4", cvs.find((c) => c.id === "linkedin").file, {}, async (pg) => {
    await pg.goto(site.url + "#/turbo"); await pg.click("#tgo"); await pg.waitForSelector("#tgen", { timeout: 60000 });
    const stat = await text(pg, ".tstat"), btn = await text(pg, "#tgen");
    const fill = (stat.match(/\d+\s*preenchidas? para você[^\d]*/) || [""])[0];
    R.check(!fill || /computador/.test(fill), `QA-M10 placar do Turbo: “${fill.trim() || "(sem preenchidas)"}”`, "envio");
    R.check(!/enviar/i.test(btn), `QA-M10 botão do Turbo no celular: “${btn}”`, "envio");
  });

  R.section("Bruna, sem CV em Dublin, Pixel 7");
  {
    const b = await openBrowser({ device: "Pixel 7" }); const pg = await b.page();
    try {
      await pg.goto(site.url); await pg.waitForSelector(".hero");
      await pg.click("text=Sem CV? Comece do zero"); await pg.waitForSelector("#wz-next");
      let blocked = false;
      const A = { name: "Bruna Alves", phone: "087 765 4321", x_role: "Vendedora", x_company: "Renner", x_did: "Atendia clientes e organizava a vitrine" };
      for (let i = 0; i < 12 && !/#\/start\/3/.test(pg.url()); i++) {
        const q = await pg.$eval(".wq.cur", (x) => x.dataset.wq).catch(() => null); if (!q) break;
        for (const [k, v] of Object.entries(A)) { const el = await pg.$(`.wq.cur [name=${k}]`); if (el) await el.fill(v); }
        if (q === "visa") { await pg.click(".wq.cur >> text=Stamp 1G (graduado)"); await pg.waitForTimeout(900); if (await pg.$eval(".wq.cur", (x) => x.dataset.wq).catch(() => "") !== "visa") continue; }
        if (q === "places") await pg.click('.wq.cur >> text="Dublin"');
        if (await pg.$('.wq.cur input[name=consent_privacy]')) await pg.check('.wq.cur input[name=consent_privacy][value="true"]', { force: true });
        if (await pg.$('.wq.cur input[name=declarations]')) await pg.check('.wq.cur input[name=declarations][value="true"]', { force: true });
        await pg.click("#wz-next"); await pg.waitForTimeout(400); // "roles" fica vazio: a pessoa toca em Pular
        if (q === "roles" && await pg.$eval(".wq.cur", (x) => x.dataset.wq).catch(() => "") === "roles") { // não deixou pular: escolhe
          blocked = await pg.isVisible("#wz-err"); await pg.click('.wq.cur >> text="Sales Assistant"'); await pg.click("#wz-next"); await pg.waitForTimeout(400);
        }
      }
      await pg.waitForSelector("#wcount b, #wcount p", { timeout: 30000 }).catch(() => {});
      const t = await text(pg, ".wizard");
      R.check(blocked || !/Customer Service/.test(t) || /n[aã]o escolheu/i.test(t), `QA-M9 ${blocked ? "a pergunta dos cargos não deixa pular; " : ""}passo 3 sem cargo escolhido (último trabalho Vendedora): “${(t.match(/Tudo pronto[^.]*\.[^.]*\./) || [t.slice(0, 120)])[0]}”`, "inicio");
    } catch (e) { R.check(false, `Pixel 7 sem CV: ${e.message.split("\n").slice(0, 3).join(" ")}`, "qa"); }
    finally { await b.close(); }
  }
} finally { site.close(); cleanup(); }
process.exit(R.done());
