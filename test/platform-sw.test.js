// Service worker versionado (src/swbuild.js), pré-carregamento de módulos e arquivos do modo servidor (src/static.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import express from "express";
import { versionOf, swSource, shellFiles, moduleGraph, buildServiceWorker } from "../src/swbuild.js";
import { staticFiles } from "../src/static.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TEMPLATE = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");

test("versão muda quando um arquivo muda, mas não com o número de vagas do dia", () => {
  const html = (n) => Buffer.from(`<p><b data-feed-count>${n}</b> vagas</p>`);
  const a = versionOf([["index.html", html(936)], ["app.js", Buffer.from("1")]]);
  assert.equal(a, versionOf([["app.js", Buffer.from("1")], ["index.html", html(1012)]]));
  assert.notEqual(a, versionOf([["index.html", html(936)], ["app.js", Buffer.from("2")]]));
});

test("sw.js recebe a versão e a lista; feed, leitor de PDF e downloads ficam de fora", () => {
  const files = shellFiles(["index.html", "app.js", "feed/index.json", "feed/d-1.json", "vendor/unpdf/pdfjs.mjs", "stampwise-extension.zip", "og.png", "sw.js", "fonts/OFL-LICENSES.txt", "fonts/geist.woff2", ".nojekyll", "robots.txt", "sitemap.xml"]);
  assert.deepEqual(files, ["app.js", "fonts/geist.woff2", "index.html"]);
  const src = swSource(TEMPLATE, { version: "abc123", files });
  assert.match(src, /const VERSION = "abc123";/);
  assert.match(src, /const PRECACHE = \["app\.js","fonts\/geist\.woff2","index\.html"\];/);
  assert.match(src, /SKIP_WAITING/);
  assert.doesNotMatch(src, /self\.skipWaiting\(\);\s*\}\);\s*self\.addEventListener\("activate"/, "não pula a espera sozinho na instalação");
});

test("grafo de módulos da abertura inclui os await import() do topo do app.js", async () => {
  const read = (f) => fs.promises.readFile(path.join(ROOT, "public", f), "utf8").catch(() => fs.promises.readFile(path.join(ROOT, "src", f), "utf8"));
  const mods = await moduleGraph("app.js", read);
  for (const m of ["ui.js", "local-api.js"]) assert.ok(mods.includes(m), `falta ${m}: ${mods}`);
  // oneclick.js (16 KB) baixa junto, mas não segura a 1ª tela: entrar no app espera por ele (app.js › ocReady).
  assert.ok(!mods.includes("oneclick.js"), "oneclick.js não segura a 1ª tela");
  // O motor do CV e da busca e o gerador de PDF carregam sob demanda (local-api.js › engineReady, app.js › pdfReady).
  for (const m of ["review.js", "heuristic.js", "lexicon.js", "jobtext.js", "feed.js", "search.js", "cv-pdf.js"]) assert.ok(!mods.includes(m), `${m} não entra na abertura`);
});

test("build: sw.js do site estático com todos os arquivos do app", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-"));
  for (const f of ["index.html", "app.js", "sw.js"]) fs.writeFileSync(path.join(dir, f), f === "sw.js" ? TEMPLATE : f);
  fs.mkdirSync(path.join(dir, "feed")); fs.writeFileSync(path.join(dir, "feed/index.json"), "{}");
  const { version, files, source } = await buildServiceWorker(dir);
  assert.deepEqual(files, ["app.js", "index.html"]);
  assert.match(source, new RegExp(`const VERSION = "${version}";`));
});

test("modo servidor: brotli/gzip, ETag/304, cache por tipo, sw.js versionado e index com modulepreload", async () => {
  const app = express();
  app.use(staticFiles({ root: path.join(ROOT, "public"), modules: { "oneclick.js": path.join(ROOT, "src/oneclick.js"), "heuristic.js": path.join(ROOT, "src/heuristic.js"), "jobtext.js": path.join(ROOT, "src/jobtext.js"), "lexicon.js": path.join(ROOT, "src/lexicon.js") } }));
  const srv = await new Promise((ok) => { const s = app.listen(0, () => ok(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const raw = fs.readFileSync(path.join(ROOT, "public/app.js"));
    const br = await fetch(base + "/app.js", { headers: { "Accept-Encoding": "br" } });
    assert.equal(br.headers.get("content-encoding"), "br");
    assert.equal(br.headers.get("cache-control"), "no-cache");
    assert.ok(Number(br.headers.get("content-length")) < raw.length / 2);
    // fetch descomprime: o conteúdo tem que ser o arquivo
    assert.equal((await br.text()).length, raw.toString("utf8").length);
    const gz = await new Promise((ok) => import("node:http").then((http) => http.get(base + "/styles.css", { headers: { "Accept-Encoding": "gzip" } }, (r) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => ok({ h: r.headers, b: Buffer.concat(c) })); })));
    assert.equal(gz.h["content-encoding"], "gzip");
    assert.equal(zlib.gunzipSync(gz.b).toString(), fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8"));
    const etag = br.headers.get("etag");
    assert.equal((await fetch(base + "/app.js", { headers: { "If-None-Match": etag } })).status, 304);
    const font = await fetch(base + "/fonts/geist.woff2");
    assert.match(font.headers.get("cache-control"), /max-age=604800/);
    assert.equal(font.headers.get("content-encoding"), null);
    const sw = await (await fetch(base + "/sw.js")).text();
    assert.match(sw, /const VERSION = "[0-9a-f]{12}";/);
    const pre = JSON.parse(sw.match(/const PRECACHE = (\[.*\]);/)[1]);
    assert.ok(pre.includes("index.html") && pre.includes("oneclick.js") && pre.includes("heuristic.js"));
    assert.ok(!pre.includes("local-api.js") && !pre.includes("cv.html"), "arquivos só do GitHub Pages ficam de fora");
    const html = await (await fetch(base + "/")).text();
    assert.match(html, /<link rel="modulepreload" href="ui\.js">/);
    assert.doesNotMatch(html, /modulepreload" href="local-api\.js"/);
    assert.equal((await fetch(base + "/../package.json")).status, 404);
  } finally { srv.close(); }
});
