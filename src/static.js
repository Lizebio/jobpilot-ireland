// Arquivos do app no modo servidor: compressão (brotli/gzip, sem dependências), ETag, cache certo por tipo
// e o service worker com a versão calculada a partir dos próprios arquivos (o mesmo sw.js do GitHub Pages).
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { buildServiceWorker, listFiles, shellFiles, moduleGraph, preloadTags } from "./swbuild.js";

const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".zip": "application/zip",
};
const COMPRESS = /^(text\/|application\/(json|manifest\+json|xml)|image\/svg)/;
// Fontes e imagens mudam pouco: 7 dias. O resto (HTML, JS, CSS, JSON) é conferido a cada uso (ETag → 304).
const cacheControl = (ext) => ([".woff2", ".png", ".ico", ".svg"].includes(ext) ? "public, max-age=604800" : "no-cache");
// Só a versão do navegador (GitHub Pages) usa: não entram no pacote offline do servidor.
const PAGES_ONLY = ["local-api.js", "search.js", "search-worker.js", "search-engine.js", "cv.html", "cv-page.js"];

export function staticFiles({ root, modules = {} }) {
  root = path.resolve(root);
  const memo = new Map();
  const readAny = (f) => readFile(modules[f] || path.join(root, f));

  async function encoded(key, body, type) {
    const etag = `"${createHash("sha1").update(body).digest("base64url").slice(0, 20)}"`;
    return { body, type, etag, br: null, gz: null, key };
  }
  async function load(rel, file, mtime, build) {
    const key = `${rel}|${mtime}`;
    if (memo.get(rel)?.key === key) return memo.get(rel);
    const body = await build();
    const e = await encoded(key, body, TYPES[path.extname(rel)] || "application/octet-stream");
    memo.set(rel, e);
    return e;
  }
  // index.html ganha os <link rel="modulepreload"> do grafo de módulos (sem os da versão do navegador).
  async function indexHtml(file) {
    let html = await readFile(file, "utf8");
    if (html.includes('rel="modulepreload"')) return Buffer.from(html);
    const mods = await moduleGraph("app.js", (f) => (PAGES_ONLY.includes(f) ? Promise.reject(new Error("só no Pages")) : readAny(f)));
    if (mods.length) html = html.replace("</head>", `  ${preloadTags(["app.js", ...mods])}\n</head>`);
    return Buffer.from(html);
  }
  let swMemo = null;
  async function serviceWorker() {
    const files = [...shellFiles(await listFiles(root), { exclude: PAGES_ONLY }), ...Object.keys(modules)].sort();
    const stamps = await Promise.all(files.map((f) => stat(modules[f] || path.join(root, f)).then((s) => s.mtimeMs).catch(() => 0)));
    const key = files.join(",") + stamps.join(",");
    if (swMemo?.key === key) return swMemo;
    const template = await readFile(path.join(root, "sw.js"), "utf8");
    const { source } = await buildServiceWorker(root, { files, template, read: readAny });
    swMemo = { ...(await encoded(key, Buffer.from(source), TYPES[".js"])), key };
    return swMemo;
  }

  return async function serve(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let rel;
    try { rel = decodeURIComponent(req.path).replace(/^\/+/, ""); } catch { return next(); }
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    let e;
    try {
      if (rel === "sw.js") e = await serviceWorker();
      else {
        const file = modules[rel] || path.join(root, rel);
        if (!modules[rel] && !file.startsWith(root + path.sep)) return next();
        const st = await stat(file).catch(() => null);
        if (!st?.isFile()) return next();
        e = await load(rel, file, st.mtimeMs, () => (rel === "index.html" ? indexHtml(file) : readFile(file)));
      }
    } catch (err) { return next(err); }
    const ext = path.extname(rel);
    res.setHeader("Content-Type", e.type);
    res.setHeader("Cache-Control", cacheControl(ext));
    res.setHeader("ETag", e.etag);
    res.setHeader("Vary", "Accept-Encoding");
    if (req.headers["if-none-match"] === e.etag) return res.status(304).end();
    let body = e.body;
    const accept = String(req.headers["accept-encoding"] || "");
    if (COMPRESS.test(e.type) && body.length > 1024) {
      if (/\bbr\b/.test(accept)) { e.br ??= await brotli(e.body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }); body = e.br; res.setHeader("Content-Encoding", "br"); }
      else if (/\bgzip\b/.test(accept)) { e.gz ??= await gzip(e.body, { level: 9 }); body = e.gz; res.setHeader("Content-Encoding", "gzip"); }
    }
    res.setHeader("Content-Length", body.length);
    return req.method === "HEAD" ? res.end() : res.end(body);
  };
}
