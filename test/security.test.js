// Segurança: admin/passe só com e-mail confirmado, importar por link sem rede interna, bomba ZIP,
// HTML do CV sempre escapado, links só http(s)/mailto, CSP nas páginas e duas abas sem perder dados.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { startServer } from "./helpers.js";
import { isBlockedIp, safeGet } from "../src/safefetch.js";
import { readCv } from "../src/cvread.js";
import { renderCV, renderLetter, TOOLBAR_JS, TOOLBAR_HASH } from "../src/render.js";
import { safeUrl } from "../public/safe.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("cadastro com o e-mail do admin, sem confirmar, não vira admin nem troca senha de ninguém", async () => {
  const srv = await startServer({ SMTP_URL: "log", ADMIN_EMAILS: "dono@stampwise.test", PAYMENT_LINK_URL: "https://buy.stripe.com/test" });
  try {
    const victim = srv.client();
    assert.equal((await victim("POST", "/api/auth/register", { email: "vitima@x.ie", password: "senha12345", name: "V" })).status, 200);
    const evil = srv.client();
    assert.equal((await evil("POST", "/api/auth/register", { email: "dono@stampwise.test", password: "atacante123", name: "X" })).status, 200);
    const r = await evil("POST", "/api/admin/reset-password", { email: "vitima@x.ie" });
    assert.equal(r.status, 403);
    assert.equal((await evil("GET", "/api/admin/users")).status, 403);
    assert.equal((await evil("GET", "/api/me")).json?.isAdmin ?? false, false);
  } finally { srv.stop(); }
});

test("IPs internos são bloqueados (IPv4, IPv6 e IPv4 dentro de IPv6)", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254"]) assert.ok(isBlockedIp(ip), ip);
  for (const ip of ["8.8.8.8", "151.101.1.69", "2606:4700::1111"]) assert.ok(!isBlockedIp(ip), ip);
});

test("importar por link: endereço interno direto e via redirecionamento são recusados", async () => {
  await assert.rejects(safeGet("http://127.0.0.1:9/"), { code: "EBLOCKED" });
  await assert.rejects(safeGet("http://localhost:9/"), { code: "EBLOCKED" });
  await assert.rejects(safeGet("http://[::1]:9/"), { code: "EBLOCKED" });
  await assert.rejects(safeGet("file:///etc/passwd"), { code: "EBLOCKED" });
  // No teste, 127.0.0.1 faz o papel de "site público" e 127.0.0.2 o de rede interna.
  const isBlocked = (ip) => ip !== "127.0.0.1";
  const secret = http.createServer((q, r) => r.end("SEGREDO")).listen(0, "127.0.0.1");
  const hop = http.createServer((q, r) => { r.writeHead(302, { Location: q.url === "/name" ? "http://localhost.:1/" : `http://127.0.0.2:${secret.address().port}/` }); r.end(); }).listen(0, "127.0.0.1");
  const big = http.createServer((q, r) => { r.write("<title>ok</title>"); const t = setInterval(() => r.write("x".repeat(65536)), 1); r.on("close", () => clearInterval(t)); }).listen(0, "127.0.0.1");
  await new Promise((r) => setTimeout(r, 50));
  try {
    await assert.rejects(safeGet(`http://127.0.0.1:${hop.address().port}/`, { isBlocked }), { code: "EBLOCKED" });
    await assert.rejects(safeGet(`http://127.0.0.1:${hop.address().port}/name`, { isBlocked }), { code: "EBLOCKED" });
    const ok = await safeGet(`http://127.0.0.1:${secret.address().port}/`, { isBlocked });
    assert.equal(ok.text, "SEGREDO");
    const capped = await safeGet(`http://127.0.0.1:${big.address().port}/`, { isBlocked, maxBytes: 200_000 });
    assert.ok(capped.text.length < 400_000, "corpo cortado no teto");
  } finally { secret.close(); hop.close(); big.closeAllConnections?.(); big.close(); }
});

// .docx mínimo cujo word/document.xml descomprime para `mb` MB.
function zipBomb(mb) {
  const name = Buffer.from("word/document.xml");
  const data = zlib.deflateRawSync(Buffer.alloc(mb << 20, 32), { level: 9 });
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(mb << 20, 22); local.writeUInt16LE(name.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(8, 10);
  cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(mb << 20, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(0, 42);
  const cdOff = 30 + name.length + data.length, cdLen = 46 + name.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cdLen, 12); end.writeUInt32LE(cdOff, 16);
  return Buffer.concat([local, name, data, cen, name, end]);
}

test("bomba ZIP: .docx pequeno que vira centenas de MB é recusado sem estourar a memória", async () => {
  const bomb = zipBomb(300);
  assert.ok(bomb.length < 1_000_000);
  const before = process.memoryUsage().rss;
  await assert.rejects(readCv(bomb, { name: "cv.docx" }), { code: "too_big_inside" });
  assert.ok(process.memoryUsage().rss - before < 200 * 1024 * 1024, "memória sob controle");
});

test("CV: texto da pessoa nunca vira HTML (nem começando com <a)", () => {
  const evil = '<a href=x onmouseover=alert(1)>Dublin</a><img src=x onerror=alert(1)>';
  const html = renderCV({ summary: "x", experience: [], education: [], skills: [] }, { personal: { name: "A", location: evil, phone: "<a>1</a>", email: "a@b.ie", linkedin: "javascript:alert(1)" } });
  assert.ok(!html.includes("<img src=x"), "location escapado");
  assert.ok(!html.includes("<a>1</a>"), "telefone escapado");
  assert.ok(!/href="javascript:/i.test(html), "link sem javascript:");
  assert.ok(!/ on[a-z]+="/i.test(html.replace(/&quot;|&lt;[^&]*&gt;/g, "")), "sem atributos de evento");
});

test("CSP: página do CV só roda a barra de modelos (hash confere) e cv.html usa o mesmo hash", () => {
  const h = "sha256-" + crypto.createHash("sha256").update(TOOLBAR_JS).digest("base64");
  assert.equal(TOOLBAR_HASH, h);
  const html = renderCV({ summary: "x", experience: [], education: [], skills: [] }, { personal: { name: "A" } });
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.ok(html.includes(`<script>${TOOLBAR_JS}</script>`));
  assert.ok(!/onclick=/.test(html));
  assert.match(renderLetter({ subject: "s", body: "b" }, { personal: { name: "A" } }, { company: "C" }), /Content-Security-Policy/);
  const cvPage = fs.readFileSync(path.join(ROOT, "public/cv.html"), "utf8");
  assert.ok(cvPage.includes(`'${h}'`), "cv.html permite a barra");
  assert.ok(!/<script>/.test(cvPage), "cv.html sem script inline");
});

test("CSP: páginas do site sem script inline nem onclick, com política que não aceita inline", () => {
  for (const f of ["index.html", "privacy.html", "terms.html"]) {
    const s = fs.readFileSync(path.join(ROOT, "public", f), "utf8");
    const csp = s.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.ok(csp, f);
    const scriptSrc = csp.match(/script-src ([^;]+)/)[1];
    assert.ok(!scriptSrc.includes("'unsafe-inline'") && !scriptSrc.includes("'unsafe-eval'"), f);
    assert.match(csp, /object-src 'none'/);
    assert.ok(!/<script>/.test(s), `${f}: script inline`);
    assert.ok(!/ on[a-z]+="/.test(s), `${f}: atributo de evento`);
  }
  const app = ["app.js", ...fs.readdirSync(path.join(ROOT, "public")).filter((f) => /^screen-.*\.js$/.test(f))].map((f) => fs.readFileSync(path.join(ROOT, "public", f), "utf8")).join("\n"); // app.js e as telas
  assert.ok(!/ on(click|load|error|change|submit)="/.test(app), "app.js sem onclick= em HTML");
});

test("links de fora: só http(s) e mailto viram href", () => {
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl(" JaVaScRiPt:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,<script>"), "");
  assert.equal(safeUrl("vbscript:x"), "");
  assert.equal(safeUrl(""), "");
  assert.equal(safeUrl("https://boards.greenhouse.io/x/jobs/1"), "https://boards.greenhouse.io/x/jobs/1");
  assert.equal(safeUrl("mailto:a@b.ie"), "mailto:a@b.ie");
  const app = ["app.js", ...fs.readdirSync(path.join(ROOT, "public")).filter((f) => /^screen-.*\.js$/.test(f))].map((f) => fs.readFileSync(path.join(ROOT, "public", f), "utf8")).join("\n"); // app.js e as telas
  assert.ok(!/href="\$\{esc\(j\.url\)\}"/.test(app) && !/href="\$\{esc\(x\.proof\.url\)\}"/.test(app), "hrefs de vaga passam por safeUrl");
  assert.ok(!/href="\$\{(mailto|to)\}"/.test(app), "mailto escapado");
});

test("servidor: vaga com link javascript: é gravada sem o link", async () => {
  const srv = await startServer();
  try {
    const req = srv.client();
    await req("POST", "/api/auth/register", { email: "a@b.ie", password: "senha12345", name: "A" });
    const j = await req("POST", "/api/jobs", { title: "T", company: "C", description: "Job description text long enough", url: "javascript:alert(1)" });
    assert.equal(j.status, 200, j.text);
    assert.equal(j.json.url ?? null, null);
    const k = await req("POST", "/api/jobs", { title: "T2", company: "C", description: "Job description text long enough", url: "jobs.example.ie/1" });
    assert.equal(k.json.url, "https://jobs.example.ie/1");
  } finally { srv.stop(); }
});

test("duas abas: operação longa numa aba não apaga o que a outra gravou no meio", async () => {
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stampwise-tabs-"));
  for (const f of ["local-api.js", "lz.js", "attention.js", "search.js", "search-engine.js", "sample-profile.js"]) fs.copyFileSync(path.join(ROOT, "public", f), path.join(DIR, f));
  for (const f of fs.readdirSync(path.join(ROOT, "src")).filter((f) => f.endsWith(".js"))) fs.copyFileSync(path.join(ROOT, "src", f), path.join(DIR, f));
  const store = new Map();
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  try {
    const url = pathToFileURL(path.join(DIR, "local-api.js")).href;
    const A = await import(url + "?abaA");
    A.startGuest();
    const B = await import(url + "?abaB");
    const add = (api, title) => api.localApi("/api/jobs", { method: "POST", body: { title, company: "X", description: "Kitchen porter role in Dublin, full time." } });
    const job = await add(A, "Vaga base");
    // A prepara (rota assíncrona) e, enquanto espera, a aba B grava uma vaga nova.
    const pA = A.localApi(`/api/jobs/${job.id}/prepare`, { method: "POST" });
    const pB = add(B, "Vaga da aba B");
    await Promise.all([pA, pB]);
    const C = await import(url + "?abaC");
    const titles = (await C.localApi("/api/jobs?kind=job")).map((j) => j.title);
    assert.ok(titles.includes("Vaga da aba B"), `vaga da aba B sumiu: ${titles}`);
    const apps = await C.localApi("/api/applications");
    assert.ok(apps.some((a) => a.job_id === job.id), "candidatura preparada na aba A ficou");
  } finally { globalThis.localStorage = saved; fs.rmSync(DIR, { recursive: true, force: true }); }
});
