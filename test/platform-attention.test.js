// "O que precisa de você" (public/attention.js): número no ícone do app e da extensão. Contrato: agents5/attention-contract.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { attention, badgeCount, setBadge, FOLLOWUP_DAYS, WAIT_USER } from "../public/attention.js";
import fs from "node:fs";
import path from "node:path";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const ago = (d) => new Date(NOW - d * 864e5).toISOString();

test("vazio: zero e nenhum item", () => {
  assert.deepEqual(attention({ now: NOW }), { total: 0, newMatches: 0, forms: 0, followups: 0, items: [] });
  assert.equal(attention().total, 0);
});

test("conta formulários, follow-ups e vagas novas, nessa ordem", () => {
  const a = attention({
    now: NOW,
    applications: [
      { id: 1, status: "applied", applied_at: ago(8) },
      { id: 2, status: "applied", applied_at: ago(8) }, // follow-up já mandado
      { id: 3, status: "applied", applied_at: ago(2) }, // cedo demais
      { id: 4, status: "interview", applied_at: ago(20) },
      { id: 5, status: "applied" }, // sem data
    ],
    events: [{ application_id: 2, type: "followup_sent" }],
    queue: { items: [{ st: "needs_you" }, { st: "review" }, { st: "queued" }, { st: "sent" }, { st: "unconfirmed" }, { status: "needs_code" }] },
    newMatches: 5,
  });
  assert.equal(a.forms, 4);
  assert.equal(a.followups, 1);
  assert.equal(a.newMatches, 5);
  assert.equal(a.total, 10);
  assert.deepEqual(a.items.map((i) => [i.key, i.count, i.href]), [["forms", 4, "#/turbo"], ["followups", 1, "#/pipeline"], ["new", 5, "#/hoje"]]);
  assert.equal(a.items[0].text, "4 formulários esperam você");
  assert.equal(a.items[1].text, "1 candidatura pede follow-up");
});

test("follow-up exatamente no 7º dia conta; entrada estranha não quebra", () => {
  assert.equal(FOLLOWUP_DAYS, 7);
  assert.equal(attention({ now: NOW, applications: [{ id: 1, status: "applied", applied_at: ago(7) }] }).followups, 1);
  const a = attention({ now: NOW, applications: [null, {}], events: [null], queue: { items: "x" }, newMatches: "abc" });
  assert.equal(a.total, 0);
  assert.equal(attention({ newMatches: -3 }).newMatches, 0);
  assert.equal(attention({ newMatches: 2.7 }).newMatches, 2);
});

test("mesmas regras da extensão e do local-api", () => {
  const q = fs.readFileSync(path.join(import.meta.dirname, "../extension/queue.js"), "utf8");
  assert.match(q, new RegExp(`WAIT_USER = ${JSON.stringify(WAIT_USER).replace(/[[\]]/g, "\\$&").replace(/,/g, ", ")}`));
  const api = fs.readFileSync(path.join(import.meta.dirname, "../public/local-api.js"), "utf8");
  assert.match(api, new RegExp(`FOLLOWUP_DAYS = ${FOLLOWUP_DAYS};`));
});

test("badge: limita a 99, limpa no zero, sem suporte não faz nada", async () => {
  assert.equal(badgeCount({ total: 250 }), 99);
  assert.equal(badgeCount(null), 0);
  const calls = [];
  const nav = { setAppBadge: async (n) => calls.push(["set", n]), clearAppBadge: async () => calls.push(["clear"]) };
  assert.equal(await setBadge(3, nav), true);
  assert.equal(await setBadge(0, nav), true);
  assert.deepEqual(calls, [["set", 3], ["clear"]]);
  assert.equal(await setBadge(3, {}), false);
  assert.equal(await setBadge(3, { setAppBadge: async () => { throw new Error("x"); } }), false);
});

test("módulo puro: sem imports, DOM, chrome.* nem rede (a extensão pode usar o mesmo arquivo)", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "../public/attention.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(src, /^\s*import\b|document\.|window\.|chrome\.|fetch\(|localStorage/m);
});

test("feedAge (QA-19): hoje até 36 h, depois a data; aviso de atraso acima de 48 h", async () => {
  const { feedAge } = await import("../public/attention.js");
  const up = "2026-12-23T06:00:00Z", h = (n) => Date.parse(up) + n * 36e5;
  assert.equal(feedAge("", h(1)), null);
  assert.deepEqual([feedAge(up, h(10)).fresh, feedAge(up, h(10)).label, feedAge(up, h(10)).note], [true, "Vagas de hoje", ""]);
  const d = new Date(up), dm = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const a = feedAge(up, h(40));
  assert.deepEqual([a.fresh, a.late, a.label, a.when], [false, false, `Vagas de ${dm}`, `em ${dm}`]);
  assert.equal(feedAge(up, h(60)).note, "A atualização diária atrasou.");
});

test("landing (QA-19): feed parado troca 'hoje' e 'toda manhã' pela data", async () => {
  const { applyFeedAge } = await import("../public/landing.js");
  const els = { "[data-feed-when]": [{ textContent: "hoje" }], "[data-feed-fresh]": [{ textContent: "Atualizadas toda manhã." }] };
  const root = { querySelectorAll: (s) => els[s] || [] };
  const up = "2026-12-13T06:00:00Z";
  applyFeedAge(root, { updated_at: up }, Date.parse(up) + 10 * 864e5);
  assert.match(els["[data-feed-when]"][0].textContent, /^em \d\d\/12$/);
  assert.match(els["[data-feed-fresh]"][0].textContent, /^Última atualização: \d\d\/12\. A atualização diária atrasou\.$/);
  const fresh = { "[data-feed-when]": [{ textContent: "hoje" }] };
  applyFeedAge({ querySelectorAll: (s) => fresh[s] || [] }, { updated_at: up }, Date.parse(up) + 3600e3);
  assert.equal(fresh["[data-feed-when]"][0].textContent, "hoje");
});
