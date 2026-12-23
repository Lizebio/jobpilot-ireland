// Busca no aparelho (src/search-core.js): erro de digitação, português, filtros e "1 clique".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildIndex, search, editDistance, correctWord, isOneClick } from "../src/search-core.js";

const day = (n) => new Date(Date.UTC(2026, 11, 22) - n * 864e5).toISOString();
const NOW = Date.UTC(2026, 11, 22);
const J = (id, title, extra = {}) => ({ id, title, company: "Acme", location: "Dublin, Ireland", snippet: "", sector: "other", posted_at: day(1), ...extra });
const jobs = [
  J("a", "Customer Service Assistant", { sector: "support", snippet: "Help customers by phone and email." }),
  J("b", "Barista", { sector: "hospitality", location: "Cork, Ireland", snippet: "Coffee and latte art." }),
  J("c", "Warehouse Operative", { sector: "logistics", snippet: "Picking and packing." }),
  J("d", "Receptionist", { sector: "hospitality", snippet: "Front desk of a hotel." }),
  J("e", "Software Engineer", { sector: "tech", ats: "greenhouse", oc: "form", snippet: "Build APIs." }),
  J("f", "Senior Software Engineer", { sector: "tech", ats: "greenhouse", oc: "form", mm: true }),
  J("g", "Waiter / Waitress", { sector: "hospitality", snippet: "Restaurant floor staff." }),
  J("h", "Kitchen Porter", { sector: "hospitality", posted_at: day(40) }),
  J("i", "Remote Customer Support Specialist", { sector: "support", location: "Remote - Ireland", remote: true }),
  ...Array.from({ length: 6 }, (_, k) => J(`s${k}`, `Sales Assistant ${k}`, { sector: "retail" })),
];
const ix = buildIndex(jobs);
const ids = (r) => r.items.map((x) => x.j.id);

test("tolera erro de digitação e mostra a correção", () => {
  const r = search(ix, "costumer servise", { now: NOW });
  assert.equal(r.corrected, "customer service");
  assert.ok(ids(r).includes("a"));
  assert.ok(ids(search(ix, "warehous", { now: NOW })).includes("c"));
  assert.equal(editDistance("baristta", "barista"), 1);
  assert.equal(correctWord(ix, "softwere"), "software");
  assert.equal(correctWord(ix, "barista"), null, "palavra certa não muda");
});

test("entende português (sinônimos e cargos do lexicon)", () => {
  assert.ok(ids(search(ix, "garçom", { now: NOW })).includes("g"));
  assert.ok(ids(search(ix, "recepcionista", { now: NOW })).includes("d"));
  assert.ok(ids(search(ix, "atendente", { now: NOW })).includes("a"));
  assert.equal(search(ix, "garçom", { now: NOW }).corrected, null, "português não vira 'correção'");
});

test("completa a última palavra enquanto digita", () => {
  assert.deepEqual(ids(search(ix, "barist", { typing: true, now: NOW })), ["b"]);
  assert.ok(ids(search(ix, "recep", { typing: true, now: NOW })).includes("d"));
});

test("filtros: cidade (com fallback para a Irlanda toda), área, remoto, 1 clique e idade", () => {
  const cork = search(ix, "barista", { location: "Cork", now: NOW });
  assert.deepEqual(ids(cork), ["b"]);
  const wide = search(ix, "software", { location: "Galway", now: NOW });
  assert.equal(wide.wide, true);
  assert.ok(ids(search(ix, "", { sector: "hospitality", now: NOW })).every((id) => ["b", "d", "g", "h"].includes(id)));
  assert.deepEqual(ids(search(ix, "customer", { remote: true, now: NOW })), ["i"]);
  const oc = search(ix, "software engineer", { oneclick: true, now: NOW });
  assert.deepEqual(ids(oc), ["e"], "vaga para quem está fora da Irlanda (mm) não é 1 clique");
  assert.equal(oc.facets.oneclick, 1);
  assert.ok(!ids(search(ix, "kitchen porter", { days: 7, now: NOW })).includes("h"));
  assert.equal(isOneClick(jobs[4]), true);
});

test("busca vazia lista tudo (mais novas primeiro) e conta por área", () => {
  const r = search(ix, "", { now: NOW, limit: 100 });
  assert.equal(r.total, jobs.length);
  assert.equal(r.facets.sector.hospitality, 4);
  assert.equal(r.items.at(-1).j.id, "h");
});

test("feed real de exemplo: rápido o bastante para cada tecla", () => {
  const feed = JSON.parse(fs.readFileSync(new URL("./e2e/fixtures/feed/index.json", import.meta.url), "utf8"));
  const big = buildIndex(Array.from({ length: 12 }, (_, k) => feed.jobs.map((j) => ({ ...j, id: `${j.id}-${k}` }))).flat()); // ~900 vagas, como o feed de verdade
  const t = performance.now();
  for (const q of ["customer", "costumer servise", "chef", "software engineer", "garçom"]) search(big, q, { location: "Dublin" });
  const ms = (performance.now() - t) / 5;
  assert.ok(ms < 60, `busca levou ${ms.toFixed(1)} ms`);
});
