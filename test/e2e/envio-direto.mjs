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
  await pg.click("#ocsend");
  await pg.waitForFunction(() => window.__toasts.some((t) => /Na fila de envio/.test(t.text)), null, { timeout: 20000 }).catch(() => {});
  const toasts = await pg.evaluate(() => window.__toasts.map((t) => t.text));
  R.check(toasts.some((t) => /Na fila de envio/.test(t)), `um toque e a vaga vai para a fila (${toasts.at(-1) || "sem aviso"})`, "envio");
  const q = await sw.evaluate(async () => (await chrome.storage.local.get("q")).q);
  const item = (q?.items || []).find((x) => String(x.id).endsWith(`:${id}`));
  R.check(Boolean(item) && /^gh:toast:8464994$/.test(item.key), `a extensão recebeu a vaga certa (${item?.key || "nada"})`, "envio");
  const a = await call(pg, `/api/applications/${id}`);
  R.check(/edited by me just before sending/.test(a.cv_data.summary), "o que foi editado na tela foi guardado antes de enviar", "envio");
  R.check(!B.errs.length, `sem erro na página${B.errs.length ? ": " + B.errs.join(" | ") : ""}`, "envio");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "envio");
} finally { await B.close(); }

const C = await openBrowser({});
try {
  const pg = await C.page();
  await setup(pg);
  R.section("B. Sem a extensão");
  const box = (await pg.textContent(".ocbox").catch(() => "")) || "";
  R.check(/sai em 1 clique/.test(box) && Boolean(await pg.$('.ocbox a[href="#/help"]')) && !(await pg.$("#ocsend")), "diz que a vaga sai em 1 clique e leva para instalar a extensão", "envio");
  R.check(!C.errs.length, `sem erro na página${C.errs.length ? ": " + C.errs.join(" | ") : ""}`, "envio");
} catch (e) {
  R.check(false, `falhou: ${e.stack || e}`, "envio");
} finally { await C.close(); site.close(); cleanup(); }
process.exit(R.done());
