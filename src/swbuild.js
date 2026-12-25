// Monta o service worker (public/sw.js) com a versão e a lista de arquivos do app, e calcula o grafo de módulos
// para os <link rel="modulepreload">. Usado pelo build do GitHub Pages (scripts/sw-build.mjs, scripts/prerender.mjs)
// e pelo servidor (src/server.js), para que os dois modos tenham o mesmo comportamento offline.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

// Fora do pacote offline: o feed (cache próprio), o leitor de PDF (só quando usado), downloads e arquivos para robôs.
// screenshots/ só servem para a folha de instalação (manifest), lidas uma vez pelo navegador: fora do pacote.
// vagas/ e guia/ são páginas para buscadores, refeitas todo dia (scripts/seo-pages.mjs): não podem mudar a versão do app.
const SKIP = [/^feed\//, /^vendor\//, /^vagas\//, /^guia\//, /^screenshots\//, /^seo\.css$/, /\.zip$/, /^og\.png$/, /^robots\.txt$/, /^sitemap\.xml$/, /^\.nojekyll$/, /LICENSE/i, /^sw\.js$/, /\.map$/, /(^|\/)\./];

export async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}
export const shellFiles = (files, { exclude = [] } = {}) => files.filter((f) => !SKIP.some((re) => re.test(f)) && !exclude.includes(f)).sort();

// O número de vagas impresso na página inicial muda todo dia: não pode gerar uma versão nova do app.
const stable = (name, buf) => (name.endsWith(".html") ? Buffer.from(buf.toString("utf8").replace(/(<b data-feed-count>)[^<]*(<\/b>)/g, "$1$2")) : buf);
export function versionOf(entries) {
  const h = createHash("sha256");
  for (const [name, buf] of [...entries].sort((a, b) => a[0].localeCompare(b[0]))) { h.update(name); h.update("\0"); h.update(stable(name, buf)); h.update("\0"); }
  return h.digest("hex").slice(0, 12);
}
export function swSource(template, { version, files }) {
  const out = template.replace(/^const VERSION = .*;$/m, `const VERSION = ${JSON.stringify(version)};`)
    .replace(/^const PRECACHE = .*;$/m, `const PRECACHE = ${JSON.stringify(files)};`);
  if (!out.includes(`const VERSION = ${JSON.stringify(version)};`) || !out.includes("const PRECACHE = [")) throw new Error("sw.js: VERSION/PRECACHE não encontrados");
  return out;
}
// Lê os arquivos de `dir` e devolve { version, files, source } do sw.js pronto.
export async function buildServiceWorker(dir, { files, template, read = (f) => readFile(path.join(dir, f)) } = {}) {
  files ??= shellFiles(await listFiles(dir));
  const entries = await Promise.all(files.map(async (f) => [f, await read(f)]));
  const version = versionOf(entries);
  template ??= await readFile(path.join(dir, "sw.js"), "utf8");
  return { version, files, source: swSource(template, { version, files }) };
}

// Módulos que o app carrega logo na abertura: imports estáticos e os import() das linhas de topo com await
// (ex.: `const [local, OC] = await Promise.all([import("./local-api.js"), import("./oneclick.js")])`).
const STATIC_RE = /^\s*import\s+(?:[^"'`;]*?\sfrom\s+)?["'](\.\/[^"']+)["']/gm;
const TOP_AWAIT_RE = /^(?:const|let|var|await)\b[^\n]*\bawait\b[^\n]*$/gm;
const DYN_RE = /import\(\s*["'](\.\/[^"']+)["']\s*\)/g;
export async function moduleGraph(entry, read) {
  const seen = new Set(), queue = [entry];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f)) continue;
    let src; try { src = String(await read(f)); } catch { continue; }
    seen.add(f);
    const deps = [...src.matchAll(STATIC_RE)].map((m) => m[1]);
    for (const line of src.match(TOP_AWAIT_RE) || []) deps.push(...[...line.matchAll(DYN_RE)].map((m) => m[1]));
    for (const d of deps) { const dep = path.posix.normalize(path.posix.join(path.posix.dirname(f), d)); if (!seen.has(dep)) queue.push(dep); }
  }
  seen.delete(entry);
  return [...seen];
}
export const preloadTags = (mods) => mods.map((m) => `<link rel="modulepreload" href="${m}">`).join("\n  ");
