// App instalado: aviso de vagas novas sem servidor (public/feed-watch.js, usado pelo sw.js), convite para instalar
// (public/offline.js) e coerência do manifesto (atalhos, fotos, ícones). O fluxo no navegador fica em test/e2e/m-pwa.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { shellFiles } from "../src/swbuild.js";

const PUB = new URL("../public/", import.meta.url);
const ctx = { self: {} };
vm.runInNewContext(fs.readFileSync(new URL("feed-watch.js", PUB), "utf8"), ctx);
const W = ctx.self.StampWatch;
const { installNudge, notifySupport } = await import("../public/offline.js");

const job = (id, title, location = "Cork, Ireland", extra = {}) => ({ id, title, company: "Acme", location, ...extra });
const watch = { on: true, roles: ["Barista", "Care Assistant"], towns: ["cork", "ballincollig", "douglas"] };

test("cargo no título: todas as palavras, plural e 'healthcare' valem; outra área não", () => {
  assert.ok(W.roleHit("Barista - Full Time", "Barista"));
  assert.ok(W.roleHit("Healthcare Assistant (Nights)", "Care Assistant"));
  assert.ok(W.roleHit("Baristas wanted", "Barista"));
  assert.ok(W.roleHit("Customer Success Manager, EMEA", "Customer Success Manager"));
  assert.ok(!W.roleHit("Customer Support Agent", "Customer Success Manager"));
  assert.ok(!W.roleHit("Software Engineer", "Barista"));
  assert.ok(W.roleHit("Atendente de Café", "atendente de cafe"), "sem acento e minúsculas");
});

test("lugar: cidade da pessoa, remoto e 'Ireland' sem cidade; outra cidade não", () => {
  assert.ok(W.placeHit(job(1, "x", "Douglas, Co. Cork"), watch.towns));
  assert.ok(W.placeHit(job(1, "x", "Remote - Ireland"), watch.towns));
  assert.ok(W.placeHit(job(1, "x", "Ireland"), watch.towns));
  assert.ok(W.placeHit(job(1, "x", "Dublin", { remote: true }), watch.towns));
  assert.ok(!W.placeHit(job(1, "x", "Dublin 2, Ireland"), watch.towns));
  assert.ok(W.placeHit(job(1, "x", "Galway"), []), "sem lugar escolhido: qualquer um");
});

test("só vagas que chegaram agora, batem e ainda não foram avisadas", () => {
  const old = { updated_at: "2026-12-23T06:00:00Z", jobs: [job("a", "Barista")] };
  const now = { updated_at: "2026-12-24T06:00:00Z", jobs: [job("a", "Barista"), job("b", "Barista Supervisor"), job("c", "Barista", "Dublin"), job("d", "Accountant"), job("e", "Senior Care Assistant", "Ballincollig")] };
  const ids = (o, n, w) => Array.from(W.fresh(o, n, w), (j) => j.id); // o vm devolve arrays de outro "realm"
  assert.deepEqual(ids(old, now, watch), ["b", "e"]);
  assert.deepEqual(ids(old, now, { ...watch, seen: ["b"] }), ["e"], "já avisada não volta");
  assert.deepEqual(ids(old, { ...now, updated_at: old.updated_at }, watch), [], "mesmo feed: nada");
  assert.deepEqual(ids(old, now, { ...watch, on: false }), [], "aviso desligado: nada");
  assert.deepEqual(ids(old, now, { ...watch, roles: [] }), [], "sem cargo: nada de aviso genérico");
  assert.deepEqual(ids(old, null, watch), []);
});

test("texto da notificação: conta o que viu, sem prometer encaixe", () => {
  assert.equal(W.notice([]), null);
  const one = W.notice([job("b", "Barista")]);
  assert.equal(one.title, "1 vaga nova no seu cargo");
  assert.match(one.body, /^Barista \(Acme\)\. Toque para ver/);
  const many = W.notice([job(1, "Barista"), job(2, "Head Barista"), job(3, "Barista"), job(4, "Barista")]);
  assert.equal(many.title, "4 vagas novas no seu cargo");
  assert.match(many.body, /e mais 2\./);
  assert.doesNotMatch(JSON.stringify(many), /perfeit|garantid|enviad/i);
});

test("convite para instalar: só Chrome/Edge, quem voltou outro dia, no máximo 2 vezes com 14 dias entre elas", () => {
  const base = { installed: false, canPrompt: true, days: 2, shown: 0, lastShown: 0, now: Date.UTC(2026, 11, 24) };
  assert.equal(installNudge(base), true);
  assert.equal(installNudge({ ...base, days: 1 }), false, "primeira visita: não");
  assert.equal(installNudge({ ...base, installed: true }), false);
  assert.equal(installNudge({ ...base, canPrompt: false }), false, "sem o botão do navegador (iPhone: aviso do persist.js)");
  assert.equal(installNudge({ ...base, inApp: true }), false);
  assert.equal(installNudge({ ...base, shown: 1, lastShown: base.now - 3 * 864e5 }), false);
  assert.equal(installNudge({ ...base, shown: 1, lastShown: base.now - 15 * 864e5 }), true);
  assert.equal(installNudge({ ...base, shown: 2, lastShown: 0 }), false);
});

test("aviso de vagas: oferecido só onde o navegador checa por trás", () => {
  const sw = { serviceWorker: {} };
  assert.deepEqual(notifySupport({ nav: { ...sw, userAgent: "Android Chrome" }, Notification: { permission: "default" }, periodic: true }), { ok: true, why: "" });
  assert.deepEqual(notifySupport({ nav: { ...sw, userAgent: "iPhone OS 18 Safari" }, Notification: { permission: "default" }, periodic: false }), { ok: false, why: "ios" });
  assert.deepEqual(notifySupport({ nav: { ...sw, userAgent: "Firefox" }, Notification: { permission: "default" }, periodic: false }), { ok: false, why: "browser" });
  assert.deepEqual(notifySupport({ nav: { ...sw, userAgent: "Android" }, Notification: { permission: "denied" }, periodic: true }), { ok: false, why: "denied" });
});

test("manifesto: atalhos com ícone próprio, fotos do celular e do computador, monocromático; fotos fora do offline", () => {
  const m = JSON.parse(fs.readFileSync(new URL("manifest.webmanifest", PUB), "utf8"));
  const exists = (src) => fs.existsSync(new URL(src, PUB));
  assert.ok(m.shortcuts.length <= 4 && m.shortcuts.some((s) => s.url === "./#/hoje"));
  for (const s of m.shortcuts) { assert.ok(/^\.\/#\/[a-z]+$/.test(s.url), s.url); assert.ok(exists(s.icons[0].src), s.icons[0].src); assert.equal(s.icons[0].sizes, "96x96"); }
  const shots = m.screenshots || [];
  assert.ok(shots.filter((s) => s.form_factor === "narrow").length >= 1 && shots.some((s) => s.form_factor === "wide"));
  for (const s of shots) {
    assert.ok(exists(s.src) && s.label, s.src);
    const [w, h] = s.sizes.split("x").map(Number);
    assert.ok(Math.max(w, h) / Math.min(w, h) <= 2.3 && Math.min(w, h) >= 320, `${s.src}: proporção aceita pelo Chrome`);
    assert.ok(fs.statSync(new URL(s.src, PUB)).size < 200 * 1024, `${s.src} leve`);
  }
  assert.ok(m.icons.some((i) => i.purpose === "monochrome" && exists(i.src)));
  assert.ok(m.icons.some((i) => i.purpose === "maskable"));
  assert.ok(exists("icons/badge-96.png"), "selo da notificação");
  assert.deepEqual(shellFiles(["index.html", "screenshots/phone-hoje.jpg", "icons/badge-96.png", "feed-watch.js"]), ["feed-watch.js", "icons/badge-96.png", "index.html"]);
});

test("sw.js: carrega o contador, só notifica com permissão e abre em Vagas de hoje", () => {
  const sw = fs.readFileSync(new URL("sw.js", PUB), "utf8");
  assert.match(sw, /importScripts\("feed-watch\.js"\)/);
  assert.match(sw, /Notification\?\.permission !== "granted"/);
  assert.match(sw, /addEventListener\("notificationclick"/);
  assert.match(sw, /#\/hoje/);
  assert.doesNotMatch(sw, /pushManager|addEventListener\("push"/, "sem push de servidor");
});
