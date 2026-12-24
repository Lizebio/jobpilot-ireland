// Guia Irlanda: cada item com fonte oficial, valores que mudam marcados, dica certa por visto e data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GUIA, GUIA_DATA, guiaTip, guiaHtml } from "../public/guia.js";

const OFICIAIS = /^https:\/\/www\.(irishimmigration\.ie|citizensinformation\.ie|mywelfare\.ie|revenue\.ie|workplacerelations\.ie|rtb\.ie)\/|^https:\/\/enterprise\.gov\.ie\//;

test("todo item tem fonte oficial; número em euro só com 'confira na fonte'", () => {
  const items = GUIA.flatMap((s) => s.items);
  assert.ok(items.length >= 15);
  for (const x of items) {
    assert.match(x.src[1], OFICIAIS, x.h);
    const txt = x.p.join(" ");
    if (/€\s?\d/.test(txt)) { assert.equal(x.yearly, true, `${x.h} tem valor e não está marcado`); assert.match(txt, /confira na fonte/i, x.h); }
    assert.doesNotMatch(txt, /—/, `${x.h}: sem travessão longo`);
  }
  assert.match(GUIA_DATA, /\d{4}/);
});

test("página: o caso da pessoa primeiro, aviso de que não é orientação jurídica, links abrem fora", () => {
  const h = guiaHtml({ visa: "stamp2" });
  assert.match(h, /O seu caso[\s\S]*Stamp 2 \(estudante\)/);
  assert.match(h, /Não é orientação jurídica/);
  assert.equal((h.match(/Stamp 2 \(estudante\)/g) || []).length, 1, "o caso da pessoa não repete");
  assert.doesNotMatch(h, /href="#guia-/, "atalhos não trocam a rota");
  for (const a of h.match(/<a [^>]*>/g)) assert.match(a, /target="_blank" rel="noopener"/);
  assert.doesNotMatch(guiaHtml({}), /O seu caso/);
});

test("dica do painel: Stamp 2 nas aulas e nas férias, Stamp 3, UE e o resto", () => {
  assert.match(guiaTip("stamp2", new Date(2026, 2, 10)).t, /20 horas/);
  assert.match(guiaTip("stamp2", new Date(2026, 2, 10)).d, /1 de jun/);
  assert.match(guiaTip("stamp2", new Date(2026, 6, 1)).t, /40 horas/);
  assert.match(guiaTip("stamp2", new Date(2026, 6, 1)).d, /30 de set/);
  assert.match(guiaTip("stamp2", new Date(2026, 11, 24)).d, /15 de jan/);
  assert.match(guiaTip("stamp2", new Date(2027, 0, 10)).t, /40 horas/);
  assert.match(guiaTip("stamp2", new Date(2026, 9, 1)).d, /15 de dez/);
  assert.match(guiaTip("stamp3").t, /não permite/);
  assert.match(guiaTip("eu").t, /não precisa/);
  assert.ok(guiaTip("stamp1g").t);
});

test("o salário mínimo do guia é o mesmo da tela de oferta (um só valor para atualizar em janeiro)", async () => {
  const { IE } = await import("../src/interview.js");
  const item = GUIA.flatMap((s) => s.items || [s]).find((i) => /salário mínimo/i.test(i.h || ""));
  assert.ok(item, "item do salário mínimo no guia");
  const txt = (item.p || []).join(" ");
  assert.match(txt, new RegExp(`Em ${IE.minWage.year} `));
  assert.ok(txt.includes("€" + IE.minWage.hourly.toFixed(2).replace(".", ",")), txt);
});
