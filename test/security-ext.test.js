// Segurança da extensão e do "apagar tudo" (rodada 6): quem pode pedir o quê, o que o "esquecer" apaga,
// e o registro de erros sem dados pessoais.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ID = "abcdefghijklmnop";
const APP = "https://lizebio.github.io/jobpilot-ireland/";

// ---------- ponte (bridge.js) ----------
function bridge({ active = false, host = "lizebio.github.io" } = {}) {
  let onMsg = null;
  const sent = [], posted = [];
  const win = { addEventListener: (t, f) => { if (t === "message") onMsg = f; }, postMessage: (m) => posted.push(m) };
  const ctx = {
    location: { hostname: host, origin: `https://${host}`, pathname: "/jobpilot-ireland/" }, window: win,
    navigator: { userActivation: { hasBeenActive: active, isActive: active } },
    document: { title: "StampWise", documentElement: { dataset: {} }, querySelector: () => null },
    chrome: { runtime: { getManifest: () => ({ version: "1.4.0", update_url: "x" }), sendMessage: async (m) => { sent.push(m); return { ok: true, added: [] }; } },
      storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: { addListener() {} } } },
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync("extension/bridge.js", "utf8"), ctx);
  const send = async (data, from = win, origin = ctx.location.origin) => { await onMsg({ source: from, origin, data: { source: "stampwise-app", ...data } }); await new Promise((r) => setImmediate(r)); };
  return { ctx, sent, posted, send, activate: () => { ctx.navigator.userActivation.hasBeenActive = true; } };
}

test("ponte: o que pode levar a um envio só passa depois de um clique da pessoa nesta aba", async () => {
  const B = bridge();
  const q = (t) => B.sent.filter((m) => m.type === t);
  for (const [type, extra] of [["q-add", { items: [{ id: 1 }], auto: true, cap: 30 }], ["q-auto", { auto: true, cap: 30 }], ["q-resolve", { id: 1, how: "sent" }], ["q-code", { id: 1, code: "123" }], ["q-pause", { paused: false }]]) {
    await B.send({ type, rid: 7, ...extra });
    assert.equal(q(type).length, 0, `${type} sem clique não chega ao service worker`);
    const r = B.posted.filter((m) => m.type === "q-reply").at(-1);
    assert.equal(r.reply.blocked, true); assert.match(r.reply.error, /clique/);
  }
  // Ler a fila, pausar e o resumo diário não enviam nada: passam sem clique.
  await B.send({ type: "q-get", rid: 1 }); await B.send({ type: "q-pause", rid: 2, paused: true }); await B.send({ type: "q-daily", rid: 3, on: true });
  assert.deepEqual(B.sent.filter((m) => /^q-/.test(m.type)).map((m) => m.type).filter((t) => t !== "q-get"), ["q-pause", "q-daily"]);
  B.activate();
  await B.send({ type: "q-add", rid: 8, items: [{ id: 1 }] });
  assert.equal(q("q-add").length, 1, "depois do clique, chega");
  assert.equal(q("q-add")[0].source, undefined);
});

test("ponte: ignora mensagens de outra janela ou de outra origem", async () => {
  const B = bridge({ active: true });
  await B.send({ type: "q-add", rid: 1, items: [] }, {}, B.ctx.location.origin);
  await B.send({ type: "q-add", rid: 2, items: [] }, B.ctx.window, "https://evil.example");
  assert.equal(B.sent.filter((m) => m.type === "q-add").length, 0);
});

test("ponte: 'forget' do app pede ao service worker para apagar tudo", async () => {
  const B = bridge();
  await B.send({ type: "forget" });
  assert.ok(B.sent.some((m) => m.type === "forget"));
});

// ---------- service worker (background.js) ----------
function background({ store = {}, update_url, firefoxAndroid = false } = {}) {
  const local = new Map(Object.entries(store)), session = new Map();
  const area = (m) => ({
    get: async (k) => { if (k == null) return Object.fromEntries(m); const ks = Array.isArray(k) ? k : [k]; return Object.fromEntries(ks.filter((x) => m.has(x)).map((x) => [x, m.get(x)])); },
    set: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v)); },
    remove: async (k) => { for (const x of [].concat(k)) m.delete(x); },
  });
  const ev = () => ({ addListener() {} });
  let onMessage = null;
  const injected = [], tabsMade = [];
  const chrome = {
    runtime: { id: ID, getManifest: () => ({ version: "1.4.0", ...(update_url ? { update_url } : {}) }), getURL: (p) => `chrome-extension://${ID}/${p}`, onMessage: { addListener: (f) => { onMessage = f; } }, onStartup: ev(), onInstalled: ev() },
    storage: { local: area(local), session: area(session) },
    alarms: { create() {}, clear() {}, get: async () => null, onAlarm: ev() },
    notifications: { create: (...a) => a.at(-1)?.(), clear() {}, onClicked: ev() },
    windows: { onRemoved: ev() }, tabs: { onRemoved: ev(), onUpdated: ev(), create: async (o) => { tabsMade.push(o); return { id: 40 + tabsMade.length, windowId: 1 }; }, update: async (id, o) => ({ id, ...o }), get: async (id) => ({ id, windowId: 1 }) },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    scripting: { executeScript: async (o) => { injected.push(o); return [{ result: { title: "x", description: "y", done: [], files: [] } }]; } },
  };
  const ctx = { chrome, console, setTimeout, clearTimeout, crypto: globalThis.crypto, structuredClone, URL, fetch: async () => ({ ok: false }) };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  if (firefoxAndroid) {
    // Firefox para Android: sem chrome.windows e sem importScripts; o manifesto (background.scripts) carrega os 3 arquivos em ordem.
    delete chrome.windows;
    for (const f of JSON.parse(fs.readFileSync("extension/manifest.json", "utf8")).background.scripts) vm.runInContext(fs.readFileSync(`extension/${f}`, "utf8"), ctx);
  } else {
    ctx.importScripts = (...fs_) => { for (const f of fs_) vm.runInContext(fs.readFileSync(`extension/${f}`, "utf8"), ctx); };
    vm.runInContext(fs.readFileSync("extension/background.js", "utf8"), ctx);
  }
  const ask = (m, sender) => new Promise((r) => onMessage(m, { id: ID, ...sender }, (x) => r(x === undefined ? x : JSON.parse(JSON.stringify(x))))); // objetos de outro "realm" (vm)
  return { ask, local, injected, ctx, tabsMade, session };
}
const appTab = { tab: { id: 5 }, url: APP + "#/turbo" };
const linkedin = { tab: { id: 6 }, url: "https://www.linkedin.com/jobs/view/1" };
const sibling = { tab: { id: 7 }, url: "https://lizebio.github.io/outro-projeto/" };
const popup = { url: `chrome-extension://${ID}/popup.html` };

test("service worker: a fila só aceita pedidos da aba do app", async () => {
  const W = background();
  const add = { type: "q-add", items: [{ id: 1, key: "k1", url: "https://job-boards.greenhouse.io/acme/jobs/1", company: "Acme" }], auto: true };
  for (const s of [linkedin, sibling, popup]) assert.deepEqual(await W.ask(add, s), { ok: false }, s.url);
  const r = await W.ask(add, appTab);
  assert.equal(r.ok, true); assert.deepEqual(r.added, [1]);
  // localhost só na extensão carregada da pasta.
  assert.equal((await W.ask({ type: "q-get" }, { tab: { id: 8 }, url: "http://localhost:5173/" })).items.length, 1);
  const store = background({ update_url: "https://clients2.google.com/service/update2/crx" });
  assert.deepEqual(await store.ask({ type: "q-get" }, { tab: { id: 8 }, url: "http://localhost:5173/" }), { ok: false });
});

test("service worker: preencher e capturar uma aba qualquer só pelo botão da extensão", async () => {
  const W = background();
  for (const type of ["fill-tab", "capture-tab"]) {
    assert.deepEqual(await W.ask({ type, tabId: 99 }, linkedin), { ok: false }, `${type} vindo de um site`);
    assert.deepEqual(await W.ask({ type, tabId: 99 }, appTab), { ok: false }, `${type} vindo do app`);
  }
  assert.equal(W.injected.length, 0);
  assert.equal((await W.ask({ type: "fill-tab", tabId: 99 }, popup)).ok, true);
  assert.equal(W.injected[0].target.tabId, 99);
});

test("service worker: 'esquecer' apaga perfil, fila, PDFs e resumo; fica só o livro das vagas enviadas", async () => {
  const W = background({ store: {
    profile: { name: "Ana Souza", email: "ana@x.ie" }, pending: { at: Date.now(), cv: "..." }, captured: { id: "c" },
    daily: { on: true, roles: ["barista"], apps: [{ id: "1", title: "Barista", company: "Bean", at: "2026-12-01" }] },
    "qf:2": { cv: "PDF" },
    q: { items: [{ id: 2, key: "k2", url: "https://job-boards.greenhouse.io/a/jobs/2", st: "queued", fills: [{ v: "Ana" }], company: "Acme" }],
      ledger: { k1: { at: 1, id: 1, ok: true, co: "acme" } }, reviewed: 3, auto: true },
  } });
  assert.deepEqual(await W.ask({ type: "forget" }, linkedin), { ok: false }, "site de vagas não apaga");
  assert.equal((await W.ask({ type: "forget" }, popup)).ok, true);
  assert.deepEqual([...W.local.keys()], ["q"]);
  const q = JSON.parse(JSON.stringify(W.local.get("q")));
  assert.deepEqual(q.items, []); assert.deepEqual(Object.keys(q.ledger), ["k1"]); assert.equal(q.auto, false); assert.equal(q.paused, true);
  assert.doesNotMatch(JSON.stringify(q), /Ana|ana@x/);
  // O livro continua valendo: a mesma vaga não volta para a fila.
  const r = await W.ask({ type: "q-add", items: [{ id: 9, key: "k1", url: "https://job-boards.greenhouse.io/a/jobs/1", company: "Acme" }] }, appTab);
  assert.deepEqual(r.refused, [{ id: 9, why: "already_sent" }]);
});

test("service worker: carta e CV abertos para preencher saem depois de 2 horas", async () => {
  const W = background({ store: { pending: { at: Date.now() - 3 * 3600e3, cv: "x" } } });
  await new Promise((r) => setTimeout(r, 20));
  await W.ctx.__swDaily();
  assert.equal(W.local.has("pending"), false);
});

test("popup: o rodapé não promete que a pessoa sempre clica em Enviar (a fila envia sozinha)", () => {
  const html = fs.readFileSync("extension/popup.html", "utf8");
  assert.match(html, /Envio sozinho, só das candidaturas que você pôs na fila/);
});

// ---------- app: apagar tudo ----------
test("apagar tudo: limpa o que sobrava fora da conta e avisa a extensão", async () => {
  const { wipeLeftovers } = await import("../public/safe.js");
  const mk = (o) => { const m = new Map(Object.entries(o)); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => m.delete(k), m }; };
  const ls = mk({ "sw-prefs:ana@x.ie": "{}", "sw-prefs:bia@x.ie": "{}", "jp-firstcv:ana@x.ie": "3", "jp-onboarded:ana@x.ie": "1", "sw-nudged": "{}", "sw-qsynced": "[]", "sw-theme": "dark", "jobpilot-data-v1:bia@x.ie": "{}" });
  const ss = mk({ "sw-pending-cv": "Ana Souza CV ..." });
  const posted = [], deleted = [];
  const win = { localStorage: ls, sessionStorage: ss, caches: { delete: async (n) => deleted.push(n) }, location: { origin: "https://lizebio.github.io" }, postMessage: (m, o) => posted.push([m, o]) };
  await wipeLeftovers("ana@x.ie", { othersLeft: true, win });
  assert.deepEqual([...ls.m.keys()].sort(), ["jobpilot-data-v1:bia@x.ie", "sw-nudged", "sw-prefs:bia@x.ie", "sw-qsynced", "sw-theme"], "a outra conta e as marcas comuns ficam");
  assert.equal(ss.m.size, 0);
  assert.deepEqual(deleted, ["stampwise-inbox"]);
  assert.deepEqual(posted, [[{ source: "stampwise-app", type: "forget" }, "https://lizebio.github.io"]]);
  await wipeLeftovers("bia@x.ie", { othersLeft: false, win });
  assert.deepEqual([...ls.m.keys()].sort(), ["jobpilot-data-v1:bia@x.ie", "sw-theme"], "última conta: as marcas comuns saem (os dados da conta saem por local-api.js)");
});

test("app: as 4 telas de apagar chamam wipeLeftovers", () => {
  const n = ["public/app.js", "public/screen-account.js", "public/screen-start.js"].map((f) => (fs.readFileSync(f, "utf8").match(/local\.wipe\(\); import\("\.\/safe\.js"\)\.then\(\(m\) => m\.wipeLeftovers\(gone/g) || []).length);
  assert.deepEqual(n, [1, 2, 1]);
});

// ---------- registro de erros ----------
test("registro de erros: tira telefone com espaços, Eircode e caminhos de arquivo", async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { clean } = await import("../public/errlog.js");
  for (const [inp, bad] of [["ligue +353 87 123 4567", /353|4567/], ["tel 087-123-4567", /4567/], ["Eircode D08 X1Y2 falhou", /X1Y2/],
    ["C:\\Users\\Ana Souza\\cv.pdf não abriu", /Ana|Souza/], ["falhou /home/ana/cv.pdf", /ana/], ["file:///Users/ana/cv.pdf", /ana/]]) assert.doesNotMatch(clean(inp), bad, inp);
  assert.equal(clean("Cannot read properties of undefined (reading 0) at app.js:1234:5"), "Cannot read properties of undefined (reading 0) at app.js:1234:5");
});

// ---------- privacidade ----------
test("privacidade: conta o resumo diário e o que o 'esquecer' apaga (e o que fica)", () => {
  const t = fs.readFileSync("public/privacy.html", "utf8");
  assert.match(t, /resumo diário/); assert.match(t, /notificação/); assert.match(t, /Fica só a lista das vagas já enviadas/);
  assert.doesNotMatch(t, /“Esquecer meu perfil”, no botão da extensão, apaga tudo/);
});

test("service worker no Firefox para Android: carrega sem janelas e a fila abre o formulário numa aba, na frente", async () => {
  const W = background({ firefoxAndroid: true });
  const r = await W.ask({ type: "q-add", items: [{ id: 1, key: "k1", url: "https://job-boards.greenhouse.io/acme/jobs/1", company: "Acme" }], auto: true }, appTab);
  assert.equal(r.ok, true);
  for (let i = 0; i < 50 && !W.tabsMade.length; i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.ok(W.tabsMade.length >= 1, "abriu uma aba para o formulário");
  assert.equal(W.tabsMade[0].windowId, undefined, "sem janela separada (o Android não tem)");
  assert.equal(W.tabsMade[0].active, true, "a aba fica na frente: a pessoa vê o envio");
  assert.equal(W.session.has("runWin"), false);
});
