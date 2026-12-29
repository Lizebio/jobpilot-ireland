// Feedback real (28/12): "se a vaga é pronta para enviar, devia já ter um botão para enviar a partir desse menu, para eu
// não precisar refazer todo o caminho até a aplicação da vaga automática".
//  A. Computador com a extensão: a candidatura de uma vaga de 1 clique mostra "Enviar em 1 clique"; um toque guarda o que
//     foi editado e põe a vaga na fila da extensão (o mesmo caminho do Turbo, com a mesma checagem).
//  B. Sem a extensão: o mesmo lugar diz que a vaga sai em 1 clique e leva para instalar (nada de botão que não funciona).
// Uso: node test/e2e/envio-direto.mjs
import { cleanup, reporter, startStatic, openBrowser, register, extWorker } from "./lib.mjs";

const R = reporter("Enviar em 1 clique de dentro da candidatura");
const site = await startStatic();
const FID = "gh-toast-8464994"; // Customer Care Expert (Greenhouse, envio em 1 clique) no feed de teste
const call = (pg, url, method = "GET", body) => pg.evaluate(async ([url, method, body]) => (await import("./local-api.js")).localApi(url, { method, body }), [url, method, body]);
async function setup(pg) {
  await register(pg, site.url, "Mariana Costa", `mc${Date.now()}@example.com`);
  await pg.click("#wsample"); await pg.waitForFunction(() => location.hash.startsWith("#/start/3") || location.hash.startsWith("#/dashboard"), null, { timeout: 15000 });
  const p = await call(pg, "/api/profile");
  p.answers = { ...(p.answers || {}), consent_privacy: true, how_heard: "job_board" };
  await call(pg, "/api/profile", "PUT", p);
  await pg.evaluate(async () => { const A = await import("./app.js"); await A.refreshMe?.().catch(() => {}); A.state.profile = await (await import("./local-api.js")).localApi("/api/profile", { method: "GET" }); });
  const job = await call(pg, "/api/feed/job", "POST", { fid: FID });
  await call(pg, `/api/jobs/${job.id}/prepare`, "POST");
  const id = (await call(pg, "/api/applications")).find((a) => a.job_id === job.id).id;
  await pg.evaluate((h) => { location.hash = h; }, `#/pipeline/${id}`); await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
  return id;
}

const B = await openBrowser({ extension: true });
try {
  const sw = await extWorker(B.ctx);
  const pg = await B.page();
  const id = await setup(pg);
  R.section("A. Com a extensão");
  await pg.waitForSelector("#ocsend", { timeout: 10000 }).catch(() => {});
  R.check(Boolean(await pg.$("#ocsend")), "a candidatura mostra “Enviar em 1 clique”", "envio");
  if (process.env.M_SHOTS) await pg.waitForTimeout(1200), await pg.screenshot({ path: `${process.env.M_SHOTS}/envio-direto.png` });
  await pg.fill('[data-cv="summary"]', "Customer care specialist edited by me just before sending."); await pg.dispatchEvent('[data-cv="summary"]', "input");
  // O caso do print (28/12): a carta tem português. O mesmo toque corrige e envia, sem pedir revisão.
  await pg.click('#modal-body .tabs button[data-t="letter"]'); await pg.waitForSelector('[data-l="body"]');
  const lb = await pg.inputValue('[data-l="body"]');
  await pg.fill('[data-l="body"]', lb.replace("\n\nKind regards,", " Tenho muita experiência com atendimento ao cliente e gosto de trabalhar em equipe.\n\nKind regards,"));
  await pg.dispatchEvent('[data-l="body"]', "input");
  await pg.click("#ocsend");
  await pg.waitForFunction(() => window.__toasts.some((t) => /Na fila de envio/.test(t.text)), null, { timeout: 20000 }).catch(() => {});
  const toasts = await pg.evaluate(() => window.__toasts.map((t) => t.text));
  R.check(toasts.some((t) => /Na fila de envio/.test(t)), `um toque e a vaga vai para a fila (${toasts.at(-1) || "sem aviso"})`, "envio");
  const q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const item = (q?.items || []).find((x) => String(x.id).endsWith(`:${id}`));
  R.check(Boolean(item) && /^gh:toast:8464994$/.test(item.key), `a extensão recebeu a vaga certa (${item?.key || "nada"})`, "envio");
  const a = await call(pg, `/api/applications/${id}`);
  R.check(/edited by me just before sending/.test(a.cv_data.summary), "o que foi editado na tela foi guardado antes de enviar", "envio");
  R.check(!/Tenho muita|atendimento/.test(a.cover_letter.body) && /^Dear Hiring Manager/.test(a.cover_letter.body) && /Kind regards,/.test(a.cover_letter.body), "a frase em português saiu da carta sozinha; o resto ficou", "envio");
  R.check(!B.errs.length, `sem erro na página${B.errs.length ? ": " + B.errs.join(" | ") : ""}`, "envio");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "envio");
} finally { await B.close(); }

// D. Celular Android com o Firefox e a extensão (é como o envio em 1 clique roda no celular): mesmo botão, mesma fila.
const FF_ANDROID = "Mozilla/5.0 (Android 14; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0";
const D = await openBrowser({ extension: true, device: { viewport: { width: 412, height: 915 }, userAgent: FF_ANDROID, hasTouch: true } });
try {
  const sw = await extWorker(D.ctx);
  const pg = await D.page();
  const id = await setup(pg);
  R.section("D. Celular Android (Firefox com a extensão)");
  await pg.waitForSelector("#ocsend", { timeout: 10000 }).catch(() => {});
  R.check(Boolean(await pg.$("#ocsend")), "no celular com a extensão, a candidatura também mostra “Enviar em 1 clique”", "celular");
  if (process.env.M_SHOTS) await pg.waitForTimeout(1200), await pg.screenshot({ path: `${process.env.M_SHOTS}/envio-android.png` });
  await pg.click("#ocsend");
  await pg.waitForFunction(() => window.__toasts.some((t) => /Na fila de envio/.test(t.text)), null, { timeout: 20000 }).catch(() => {});
  const toasts = await pg.evaluate(() => window.__toasts.map((t) => t.text));
  R.check(toasts.some((t) => /Na fila de envio/.test(t)) && !toasts.some((t) => /roda no computador/.test(t)), `um toque e vai para a fila, sem mandar para o computador (${toasts.at(-1) || "sem aviso"})`, "celular");
  const q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  R.check((q?.items || []).some((x) => String(x.id).endsWith(`:${id}`)), "a extensão recebeu a vaga", "celular");
  R.check(!D.errs.length, `sem erro na página${D.errs.length ? ": " + D.errs.join(" | ") : ""}`, "celular");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "celular");
} finally { await D.close(); }

const C = await openBrowser({});
try {
  const pg = await C.page();
  const cid = await setup(pg);
  R.section("B. Sem a extensão");
  const box = (await pg.textContent(".ocbox").catch(() => "")) || "";
  R.check(/sai em 1 clique/.test(box) && Boolean(await pg.$('.ocbox a[href="#/help"]')) && !(await pg.$("#ocsend")), "diz que a vaga sai em 1 clique e leva para instalar a extensão", "envio");
  R.section("C. Português na carta: um botão corrige tudo");
  const addPt = async () => {
    await pg.click('#modal-body .tabs button[data-t="letter"]'); await pg.waitForSelector('[data-l="body"]');
    const v = await pg.inputValue('[data-l="body"]');
    await pg.fill('[data-l="body"]', v.replace("\n\nKind regards,", " Tenho muita experiência com atendimento ao cliente e gosto de trabalhar em equipe.\n\nKind regards,"));
    await pg.dispatchEvent('[data-l="body"]', "input"); await pg.click("#saveapp");
  };
  await addPt(); // 1ª vez: corrige sozinho ao conferir
  await pg.waitForFunction(() => window.__toasts.some((t) => /refizemos|corrig/i.test(t.text)), null, { timeout: 15000 }).catch(() => {});
  await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 });
  const auto = await call(pg, `/api/applications/${cid}`);
  R.check(!/Tenho muita/.test(auto.cover_letter.body), "ao salvar com português, a carta é corrigida sozinha", "envio");
  await pg.waitForTimeout(500); await addPt(); // 2ª vez na mesma sessão: aparece o botão único
  await pg.waitForSelector("#pdfblock [data-fixall]", { timeout: 10000 }).catch(() => {});
  const blk = (await pg.textContent("#pdfblock").catch(() => "")) || "";
  R.check(Boolean(await pg.$("#pdfblock [data-fixall]")) && !(await pg.$("#pdfblock [data-ptdraft]")) && /Corrigir tudo/.test(blk), `um botão só: “Corrigir tudo” (${blk.trim().slice(0, 80)})`, "envio");
  await pg.click("#pdfblock [data-fixall]");
  await pg.waitForFunction(() => window.__toasts.some((t) => /Pronto: CV e carta em inglês/.test(t.text)), null, { timeout: 15000 }).catch(() => {});
  const fixed = await call(pg, `/api/applications/${cid}`);
  R.check(!/Tenho muita|atendimento/.test(fixed.cover_letter.body) && /Kind regards,/.test(fixed.cover_letter.body), "um toque e a carta fica toda em inglês", "envio");
  await pg.waitForSelector("#modal-body .tabs", { timeout: 10000 }); await pg.waitForTimeout(800);
  R.check(!(await pg.$("#pdfblock [data-fixall]")) && !(await pg.isDisabled("#cvpdf")), "sem aviso e com o PDF liberado", "envio");
  R.check(!C.errs.length, `sem erro na página${C.errs.length ? ": " + C.errs.join(" | ") : ""}`, "envio");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "envio");
} finally { await C.close(); site.close(); cleanup(); }
process.exit(R.done());
