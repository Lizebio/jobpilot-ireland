// Celular e PWA, num Chrome de verdade e sem internet:
// - "Compartilhar" do Android: o POST multipart em ./share-target passa pelo service worker, vai para a caixa de
//   entrada (Cache) e o app abre em ./?inbox=1#/start. O Playwright não abre a folha de compartilhamento, então o
//   POST sai da própria página (fetch e formulário), no mesmo formato que o Android manda.
// - "Abrir com" no PC: launchQueue simulado.
// - "Levar para o computador": arquivo .stampwise gerado num "celular" e aberto em outro "aparelho".
// O site estático roda em /jobpilot-ireland/, como no GitHub Pages. O modo servidor também é testado.
// Uso: node test/e2e/mobile.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { ROOT, FIX, TMP, cleanup, reporter, openBrowser, startApp } from "./lib.mjs";
const { STRINGS: { shareFailed: SHARE_FAILED } } = await import("../../public/share.js");

const R = reporter("Celular e PWA (Compartilhar, Abrir com, Levar para o computador)");
const PREFIX = "/jobpilot-ireland/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".zip": "application/zip", ".txt": "text/plain", ".xml": "application/xml", ".wasm": "application/wasm" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

// GitHub Pages em subpasta. POST em arquivo estático dá 405, como lá.
const site = path.join(TMP, "site-mobile");
execFileSync("bash", ["scripts/build-pages.sh", site], { cwd: ROOT, env: { ...process.env, FEED_SRC: path.join(FIX, "personas-feed") }, stdio: "ignore" });
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!p.startsWith(PREFIX)) return res.writeHead(404).end();
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  let f = path.join(site, p.slice(PREFIX.length));
  if (!f.startsWith(site)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const STATIC = `http://localhost:${srv.address().port}${PREFIX}`;

// Dentro da página: o módulo share.js do próprio site (resolve certo em / e em /jobpilot-ireland/).
const SHARE = 'import(new URL("share.js", location.href).href)';
const inPage = (pg, body, arg) => pg.evaluate(`(async (arg) => { const m = await ${SHARE}; ${body} })(${JSON.stringify(arg ?? null)})`);

async function swReady(pg, base) {
  await pg.goto(base);
  await pg.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  if (!(await pg.evaluate(() => !!navigator.serviceWorker.controller))) await pg.reload();
  await pg.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
}
// POST igual ao do Android, feito pela página: o service worker atende e o app não abre de novo.
const postShare = (pg, { file, fields = {} }) => pg.evaluate(async ({ file, fields }) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append("cv", new File([Uint8Array.from(atob(file.b64), (c) => c.charCodeAt(0))], file.name, { type: file.type }));
  const r = await fetch(new URL("share-target", location.href), { method: "POST", body: fd, redirect: "manual" });
  return r.type;
}, { file, fields });
const take = (pg) => inPage(pg, `const b = await m.takeInbox();
  return b && { name: b.file?.name, size: b.file?.size, type: b.file?.type, head: b.file ? await b.file.slice(0, 5).text() : null, text: b.text, title: b.title, source: b.source };`);
const hasInbox = (pg) => inPage(pg, "return m.hasInbox();");
const pdfFile = { b64: PDF.toString("base64"), name: "CV Ana Souza.pdf", type: "application/pdf" };
const jpgFile = { b64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).toString("base64"), name: "IMG_2041.jpg", type: "image/jpeg" };

async function inbox(base, label, { navForm = true } = {}) {
  R.section(`${label}: Compartilhar (Android)`);
  const b = await openBrowser({ device: "Pixel 7" });
  try {
    const pg = await b.page();
    await swReady(pg, base);
    const m = await pg.evaluate(async () => { const r = await fetch("manifest.webmanifest"); const j = await r.json(); return { action: new URL(j.share_target.action, r.url).href, open: new URL(j.file_handlers[0].action, r.url).href }; });
    R.check(m.action === base + "share-target", `manifest: share_target aponta para ${m.action}`, "mobile");
    R.check(m.open.startsWith(base), "manifest: file_handlers dentro do escopo", "mobile");

    R.check((await postShare(pg, { file: pdfFile })) === "opaqueredirect", "POST com PDF: o service worker responde com redirecionamento", "mobile");
    R.check(await hasInbox(pg), "o PDF fica na caixa de entrada", "mobile");
    const got = await take(pg);
    R.check(got?.name === pdfFile.name && got.size === PDF.length && got.type === "application/pdf" && got.head === "%PDF-" && got.source === "share", `takeInbox entrega o mesmo arquivo (${got?.name}, ${got?.size} bytes)`, "mobile");
    R.check((await take(pg)) === null, "depois de lido, a caixa fica vazia", "mobile");

    await postShare(pg, { file: jpgFile });
    const img = await take(pg);
    R.check(img?.name === jpgFile.name && img.type === "image/jpeg", "foto do CV (JPG) também chega", "mobile");

    await postShare(pg, { fields: { title: "Meu CV", text: "Ana Souza\nCustomer Service Advisor\nDublin" } });
    const t = await take(pg);
    R.check(t?.text?.startsWith("Ana Souza") && t.title === "Meu CV", "texto colado (WhatsApp) também chega", "mobile");

    // Vencido (mais de 24 h): não entrega.
    const old = await inPage(pg, `const c = await caches.open("stampwise-inbox");
      await c.put(new URL("inbox/item", location.href).href, new Response("x", { headers: { "X-Kind": "file", "X-Name": "velho.pdf", "X-At": String(Date.now() - 25 * 36e5) } }));
      return m.takeInbox();`);
    R.check(old === null, "arquivo com mais de 24 h é descartado", "mobile");

    // Guardado antes do login ("Abrir com" sem conta): sobrevive a recarregar.
    await inPage(pg, 'await m.keep(new File(["%PDF-1.4"], "cv.pdf", { type: "application/pdf" })); return true;');
    // Recarrega numa página do site sem o app (privacy.html): o app, ao abrir, lê a caixa e esvaziaria antes da conferência.
    await pg.goto(new URL("privacy.html", base).href);
    const kept = await take(pg);
    await pg.goto(base);
    R.check(kept?.name === "cv.pdf" && kept.source === "open", "keep(): o arquivo espera o cadastro (sobrevive a recarregar)", "mobile");

    if (navForm) {
      // Navegação de verdade (como o Android abre o app): formulário multipart.
      await pg.evaluate(() => {
        const f = Object.assign(document.createElement("form"), { method: "post", enctype: "multipart/form-data", action: "share-target", id: "__share" });
        f.innerHTML = '<input type="file" name="cv"><input type="hidden" name="title" value="">';
        document.body.append(f);
      });
      await pg.setInputFiles("#__share input[type=file]", { name: "cv.pdf", mimeType: "application/pdf", buffer: PDF });
      await Promise.all([pg.waitForURL(/inbox=1/), pg.evaluate(() => document.getElementById("__share").submit())]);
      const u = new URL(pg.url());
      R.check(u.pathname === new URL(base).pathname && u.hash === "#/start", `formulário: abre o app em ${u.pathname}${u.search}${u.hash}`, "mobile");
      // O app lê a caixa ao abrir e tira ?inbox= da URL (share.js › clearInboxParam): espera isso, não um tempo fixo.
      await pg.waitForFunction(() => !new URLSearchParams(location.search).has("inbox"), null, { timeout: 15000 }).catch(() => {});
      const wired = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8").includes("takeInbox");
      const left = await hasInbox(pg);
      if (wired) R.check(true, `o app leu a caixa ao abrir (${left ? "espera o cadastro" : "já consumiu"})`, "ux");
      else R.check(left, "o arquivo espera o app (app.js ainda não chama takeInbox)", "mobile");
      await take(pg);

      // Sem arquivo e sem texto: ?inbox=fail. GET em share-target: volta ao início.
      await pg.evaluate(() => { const f = Object.assign(document.createElement("form"), { method: "post", enctype: "multipart/form-data", action: "share-target", id: "__empty" }); f.innerHTML = '<input type="hidden" name="title" value="">'; document.body.append(f); });
      // O app lê ?inbox=fail ao abrir, avisa e tira o parâmetro da URL (share.js › clearInboxParam). Confere o aviso, não a URL:
      // todo texto que passa pelo #toast fica anotado desde o início da página.
      await pg.addInitScript(() => {
        const seen = (window.__toasts = []);
        new MutationObserver(() => { const t = document.getElementById("toast")?.textContent; if (t && seen.at(-1) !== t) seen.push(t); })
          .observe(document, { subtree: true, childList: true, characterData: true });
      });
      await Promise.all([pg.waitForURL(/inbox=fail/), pg.evaluate(() => document.getElementById("__empty").submit())]);
      const warned = await pg.waitForFunction((msg) => (window.__toasts || []).some((t) => t.includes(msg)), SHARE_FAILED, { timeout: 15000 }).then(() => true, () => false);
      R.check(warned, "compartilhar vazio: o app sabe que não chegou (?inbox=fail) e avisa", "mobile");
      await pg.goto(base + "share-target");
      R.check(new URL(pg.url()).pathname === new URL(base).pathname && !/share-target/.test(pg.url()), `abrir share-target direto volta para o app (${pg.url()})`, "mobile");
    }
    const errs = b.errs.filter((e) => !/\/api\//.test(e));
    R.check(!errs.length, `sem erros de página${errs.length ? ": " + errs.join(" | ") : ""}`, "mobile");
  } finally { await b.close(); }
}

async function launch(base) {
  R.section("Abrir com (PC, app instalado)");
  const b = await openBrowser();
  try {
    const pg = await b.page();
    // O Chrome já tem um launchQueue (só leitura): troca por um que deixa o teste entregar arquivos.
    await pg.addInitScript(() => Object.defineProperty(window, "launchQueue", { configurable: true, value: { setConsumer(fn) { window.__consumer = fn; } } }));
    await pg.goto(base);
    const names = await inPage(pg, `const got = [];
      m.onIncomingFile((f, info) => got.push(f.name + ":" + info.source));
      await window.__consumer({ files: [{ getFile: async () => new File(["%PDF-1.4"], "Ana CV.pdf", { type: "application/pdf" }) }, { getFile: async () => new File(["x"], "outro.pdf") }] });
      await window.__consumer({ files: [] });
      return got;`);
    R.check(names.length === 1 && names[0] === "Ana CV.pdf:open", `launchQueue entrega um arquivo por vez (${names.join(", ")})`, "mobile");
  } finally { await b.close(); }
}

async function transfer(base) {
  R.section("Levar para o computador (.stampwise)");
  const data = JSON.stringify({ profile: { personal: { name: "Ana Souza" }, answers: { visa: "stamp1g" } }, jobs: [{ id: "j1" }], applications: [] });
  const phone = await openBrowser({ device: "iPhone 13" });
  const pc = await openBrowser();
  try {
    const p1 = await phone.page(); await p1.goto(base);
    const out = await inPage(p1, `const { file, code } = await m.exportTransfer(arg, { name: "Ana Souza" });
      const txt = await m.armorTransfer(file);
      const b64 = (f) => f.arrayBuffer().then((a) => { let s = ""; for (const c of new Uint8Array(a)) s += String.fromCharCode(c); return btoa(s); });
      return { code, name: file.name, b64: await b64(file), txt: await b64(txt), txtName: txt.name, ios: m.isIOS() };`, data);
    R.check(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(out.code) && out.name.endsWith(".stampwise"), `celular gera ${out.name} e o código ${out.code}`, "mobile");
    R.check(out.ios, "iPhone reconhecido (mostra a dica Salvar em Arquivos)", "mobile");

    const p2 = await pc.page(); await p2.goto(base);
    const r = await inPage(p2, `const file = (b64, name) => new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name);
      const f = file(arg.b64, arg.name);
      const res = { kind: await m.sniff(f), ios: m.isIOS(), wrongText: m.STRINGS.transferWrongCode };
      res.ok = (await m.importTransfer(f, arg.code.toLowerCase())).data;
      res.txt = (await m.importTransfer(file(arg.txt, arg.txtName), arg.code)).data;
      try { await m.importTransfer(f, "AAAAA-AAAAA"); res.wrong = "abriu"; } catch (e) { res.wrong = e.message; }
      return res;`, out);
    R.check(r.kind === "transfer", "no computador, o arquivo solto é reconhecido como passagem", "mobile");
    R.check(r.ok === data && r.txt === data, "com o código certo, os dados chegam iguais (.stampwise e .txt)", "mobile");
    R.check(r.wrong === r.wrongText, `código errado: "${r.wrong}"`, "mobile");
    R.check(!r.ios, "computador não é tratado como iPhone", "mobile");

    // O tipo do CV vem do sniffCv (src/cvread.js, copiado pelo build): GIF é foto para ele (OCR), e a checagem própria
    // do share.js diria "unknown". Assim dá para ver que a delegação funciona no site de verdade.
    const sn = await inPage(p2, `const f = (b, name, type = "") => new File([new Uint8Array(b)], name, { type });
      return { gif: await m.sniff(f([71, 73, 70, 56, 57, 97, 1, 0], "print.gif", "image/gif")), zip: await m.sniff(f([80, 75, 3, 4, 0, 0, 0, 0], "fotos.zip")),
        pdf: await m.sniff(f([37, 80, 68, 70, 45, 49], "cv.pdf")), backup: await m.sniff(f([...new TextEncoder().encode('{"profile":{},"jobs":[]}')], "stampwise-backup.json", "application/json")) };`);
    R.check(sn.gif === "cv" && sn.zip === "unknown" && sn.pdf === "cv" && sn.backup === "backup", `sniff usa o leitor de CV do site (${JSON.stringify(sn)})`, "mobile");

    // Sem Compartilhar no desktop: baixa o arquivo.
    const [dl, how] = await Promise.all([
      p2.waitForEvent("download", { timeout: 8000 }).catch(() => null),
      inPage(p2, 'const { file } = await m.exportTransfer("{}", { name: "Ana" }); return m.sendFile(file);'),
    ]);
    R.check(how === "downloaded" && /\.stampwise$/.test(dl?.suggestedFilename() || ""), `sem Compartilhar, baixa o arquivo (${dl?.suggestedFilename()})`, "mobile");
  } finally { await phone.close(); await pc.close(); }
}

async function server() {
  R.section("Modo servidor");
  const app = await startApp(`${STATIC}feed`);
  try {
    const fd = new FormData(); fd.append("cv", new Blob([PDF], { type: "application/pdf" }), "cv.pdf");
    const r = await fetch(app.url + "share-target", { method: "POST", body: fd, redirect: "manual" });
    R.check(r.status === 303 && r.headers.get("location") === "/?inbox=fail#/start", `sem service worker, o servidor devolve para o app (${r.status} ${r.headers.get("location")})`, "mobile");
    await inbox(app.url, "Servidor", { navForm: false });
  } finally { app.stop(); }
}

try {
  await inbox(STATIC, "GitHub Pages (/jobpilot-ireland/)");
  await launch(STATIC);
  await transfer(STATIC);
  await server();
} catch (e) {
  R.check(false, `erro: ${e.stack || e}`, "mobile");
} finally { srv.close(); cleanup(); }
process.exit(R.done());
