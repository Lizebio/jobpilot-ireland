// iPhone e Safari (public/persist.js): o WebKit apaga os dados do site depois de 7 dias sem uso. Quem corre risco,
// que aviso aparece, quando some, e a cópia (Compartilhar no iPhone, download no resto). Também o CSS de 16 px nos campos.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { platform, risk, decide, installSteps, saveBackup, snoozeFor, inAppText, lastBackup, KEYS, ITP_DAYS } from "../public/persist.js";

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  instaIOS: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.32.112 (iPhone14,5; iOS 17_4; pt_BR)",
  fbAndroid: "Mozilla/5.0 (Linux; Android 13; SM-A135F Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/445.0.0.34.118;]",
};
const P = (ua, { touch = 0, standalone = false } = {}) => platform({ userAgent: ua, maxTouchPoints: touch, standalone }, (q) => ({ matches: standalone && /standalone/.test(q) }));
const NOW = Date.parse("2026-12-24T10:00:00Z"), DAY = 864e5;

test("quem corre risco de perder os dados", () => {
  assert.equal(risk(P(UA.iphone, { touch: 5 })), "itp", "iPhone no Safari");
  assert.equal(risk(P(UA.iphoneChrome, { touch: 5 })), "itp", "Chrome do iPhone também é WebKit");
  assert.equal(risk(P(UA.ipad, { touch: 5 })), "itp", "iPad se diz Mac, mas tem toque");
  assert.equal(risk(P(UA.macSafari)), "itp", "Safari do Mac");
  assert.equal(risk(P(UA.iphone, { touch: 5, standalone: true })), "", "app da Tela de Início: contagem própria");
  assert.equal(risk(P(UA.macChrome)), "");
  assert.equal(risk(P(UA.android, { touch: 5 })), "");
  assert.equal(risk(P(UA.instaIOS, { touch: 5 })), "inapp");
  assert.equal(risk(P(UA.fbAndroid, { touch: 5 })), "inapp");
  assert.equal(P(UA.instaIOS).inApp, "Instagram");
  assert.equal(P(UA.fbAndroid).inApp, "Facebook");
  assert.equal(P(UA.iphoneChrome, { touch: 5 }).chrome, "chrome-ios");
});

test("aviso do iPhone: primeira vez, some depois da cópia, volta em 7 dias", () => {
  const p = P(UA.iphone, { touch: 5 });
  assert.equal(decide({ p, hasData: false, now: NOW }), null, "sem dados, nada a perder");
  const first = decide({ p, hasData: true, now: NOW });
  assert.equal(first.kind, "itp-first");
  assert.match(first.text, /7 dias/);
  assert.match(first.text, /Tela de Início/);
  assert.deepEqual(first.actions, ["backup", "install", "later"]);
  assert.equal(decide({ p, hasData: true, lastBackup: NOW - 2 * DAY, now: NOW }), null, "cópia recente");
  const again = decide({ p, hasData: true, lastBackup: NOW - (ITP_DAYS + 1) * DAY, now: NOW });
  assert.equal(again.kind, "itp-remind");
  assert.match(again.text, /última cópia é de \d\d\/\d\d/);
  assert.equal(decide({ p, hasData: true, snoozeUntil: NOW + DAY, now: NOW }), null, "Agora não");
  assert.equal(snoozeFor("itp-first"), 3 * DAY);
});

test("instalado no iPhone ou Chrome com persist(): sem aviso; Chrome sem persist(): uma vez por mês", () => {
  assert.equal(decide({ p: P(UA.iphone, { touch: 5, standalone: true }), hasData: true, persisted: true, now: NOW }), null);
  assert.equal(decide({ p: P(UA.android, { touch: 5 }), hasData: true, persisted: true, now: NOW }), null);
  const r = decide({ p: P(UA.android, { touch: 5 }), hasData: true, persisted: false, now: NOW });
  assert.equal(r.kind, "remind");
  assert.doesNotMatch(r.text, /7 dias/, "o Chrome não apaga em 7 dias: não assustar à toa");
  assert.equal(decide({ p: P(UA.android, { touch: 5 }), hasData: true, persisted: false, lastBackup: NOW - 10 * DAY, now: NOW }), null);
});

test("navegador do Instagram: manda abrir no Safari/Chrome", () => {
  const r = decide({ p: P(UA.instaIOS, { touch: 5 }), hasData: true, now: NOW });
  assert.equal(r.kind, "inapp");
  assert.match(r.text, /Instagram/);
  assert.match(r.text, /Abrir no Safari/);
  assert.match(inAppText(P(UA.fbAndroid)), /Abrir no Chrome/);
});

test("passo a passo de instalar: cópia antes e restaurar depois", () => {
  const s = installSteps(P(UA.iphone, { touch: 5 }));
  assert.match(s[0], /cópia/);
  assert.match(s.join(" "), /Adicionar à Tela de Início/);
  assert.match(s.at(-1), /Restaurar cópia/);
  assert.match(installSteps(P(UA.iphoneChrome, { touch: 5 })).join(" "), /ao lado do endereço/);
  assert.match(installSteps(P(UA.macSafari)).join(" "), /Adicionar ao Dock/);
  for (const t of [...s, inAppText(P(UA.instaIOS))]) assert.doesNotMatch(t, /—/, "sem travessão longo");
});

test("cópia: no iPhone vai pelo Compartilhar e marca a data; cancelar não marca", async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const shared = [];
  const nav = { canShare: ({ files }) => files[0].type === "application/json", share: async (d) => { shared.push(d.files[0]); } };
  assert.equal(await saveBackup('{"profile":{},"jobs":[]}', { nav, p: P(UA.iphone, { touch: 5 }), now: NOW }), "shared");
  assert.equal(shared[0].name, "stampwise-backup-2026-12-24.json");
  assert.equal(lastBackup(), NOW);
  store.clear();
  const nav2 = { canShare: () => true, share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); } };
  assert.equal(await saveBackup("{}", { nav: nav2, p: P(UA.iphone, { touch: 5 }), now: NOW }), "cancelled");
  assert.equal(store.get(KEYS.backup), undefined);
  delete globalThis.localStorage;
});

test("CSS: campos com 16 px em tela de toque (zoom do Safari) e dvh na folha de baixo", () => {
  const css = fs.readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /@media \(pointer: coarse\) \{\s*input:where\([^)]*\)\), select, textarea \{ font-size: max\(var\(--t-input\), 1em\); \}/);
  assert.match(css, /--t-input: 16px/);
  assert.match(css, /\.modal-box \{ max-height: min\(92dvh, calc\(100dvh/);
  assert.match(css, /safe-area-inset-left/);
});
