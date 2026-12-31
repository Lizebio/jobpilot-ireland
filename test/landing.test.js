// Página inicial honesta: preço só quando dá para pagar, números do dia, demonstração marcada como exemplo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { landingHtml, canSell, oneclickShare, fillFeedNumbers } from "../public/landing.js";

const READY = { appUrl: "https://pro.example", contactEmail: "ajuda@example.ie", legalName: "Exemplo Ltd" };

test("sem checkout: grátis no lançamento, sem Stripe, passe, reembolso nem garantia", () => {
  for (const o of [{ local: true }, { local: true, appUrl: READY.appUrl }, { local: true, appUrl: READY.appUrl, contactEmail: READY.contactEmail }, { local: false, contactEmail: "a@b.ie", legalName: "X" }]) {
    assert.equal(canSell(o), false);
    const h = landingHtml(o);
    assert.match(h, /Grátis durante o lançamento/);
    assert.doesNotMatch(h, /Stripe|€4,90|€12,90|reembolso|[Gg]arantia/);
  }
});

test("com link de pagamento, contato e responsável: preços voltam", () => {
  assert.equal(canSell({ local: true, ...READY }), true);
  assert.match(landingHtml({ local: true, ...READY }), /€12,90[\s\S]*Pagamento seguro pelo Stripe/);
  const server = { local: false, passes: [{ days: 30, price: "€12,90", url: "https://buy.stripe.com/x", best: true }], contactEmail: "a@b.ie", legalName: "X" };
  assert.equal(canSell(server), true);
  // Garantia só quando o dono liga (site-config.js: guarantee: true); "mais escolhido" nunca (não há dado de venda).
  assert.doesNotMatch(landingHtml(server), /[Gg]arantia|mais escolhido/);
  assert.match(landingHtml({ ...server, guarantee: true }), /Garantia de resposta/);
});

test("demonstração do Turbo é exemplo com empresas fictícias, nunca 'enviada'", () => {
  const demo = landingHtml({ local: true }).match(/<div class="ts-demo"[\s\S]*?<\/section>/)[0];
  assert.match(demo, />Exemplo</);
  assert.match(demo, /fictícia/);
  assert.doesNotMatch(demo, /enviada|Fintech Dublin|Kilkenny Cloud/);
});

test("promessa vem dos números do dia", () => {
  assert.equal(oneclickShare({ count: 2987, oneclick: 1063 }), "cerca de 1 em cada 3");
  assert.equal(oneclickShare({ count: 1000, oneclick: 500 }), "cerca de 1 em cada 2");
  assert.equal(oneclickShare({ count: 1000, oneclick: 900 }), "cerca de 9 em cada 10");
  assert.equal(oneclickShare({ count: 1000, oneclick: 970 }), "quase todas as");
  assert.equal(oneclickShare(null), "uma parte das");
  // 1.8: SmartRecruiters e Ashby também saem em 1 clique (quando ligados no feed)
  assert.equal(oneclickShare({ count: 2644, oneclick: 965, assist: 1363, auto: { smartrecruiters: true, ashby: true } }), "cerca de 9 em cada 10");
  assert.equal(oneclickShare({ count: 2644, oneclick: 965, assist: 1363, auto: { greenhouse: true } }), "cerca de 1 em cada 3");
  const h = fillFeedNumbers(landingHtml({ local: true }), { count: 2987, oneclick: 1063 });
  assert.match(h, /<b data-feed-count>2\.987<\/b>/);
  assert.match(h, /<b data-feed-oneclick>1\.063<\/b>/);
  assert.doesNotMatch(h, /sem abrir site nenhum/);
  assert.doesNotMatch(h, /data-feed-share>uma parte das/);
});
