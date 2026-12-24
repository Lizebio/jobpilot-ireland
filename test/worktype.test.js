// Meio período e "sem experiência": só o que o texto da vaga diz (src/worktype.js) e o filtro da busca no aparelho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { workType } from "../src/worktype.js";
import { buildIndex, search } from "../src/search-core.js";

test("meio período: título, texto e horas por semana até 30", () => {
  assert.equal(workType({ title: "Sales Associate (Part-Time) - Grafton Street" }).part, true);
  assert.equal(workType({ title: "Housekeeper", snippet: "€15,537 per annum • 20 hours per week - friday - monday" }).part, true);
  assert.equal(workType({ title: "Barista", description: "Between 16-24 hrs per week, weekends." }).part, true);
  assert.equal(workType({ title: "Account Executive", snippet: "Monday to Friday 8:00 - 5:00pm (37.5 hrs per week)" }).part, false);
  assert.equal(workType({ title: "AI Trainer", snippet: "at least 10 hours per week of project work" }).part, false);
  assert.equal(workType({ title: "Software Engineer", snippet: "Full-time, hybrid in Dublin" }).part, false);
  // Campo da fonte vale mais que o texto.
  assert.equal(workType({ title: "Crew Member", hours: "part" }).part, true);
  assert.equal(workType({ title: "Sales Assistant (Part Time)", hours: "full" }).part, false);
});

test("sem experiência: entrada, treinamento dado, cargos de entrada; nunca sênior nem com anos pedidos", () => {
  assert.equal(workType({ title: "Catering Assistant" }).entry, true);
  assert.equal(workType({ title: "Software Engineering Intern 2027" }).entry, true);
  assert.equal(workType({ title: "Customer Service Agent", description: "No previous experience required, full training provided." }).entry, true);
  assert.equal(workType({ title: "Senior Barista Trainer" }).entry, false);
  assert.equal(workType({ title: "Junior Developer", description: "You have 3+ years of commercial experience with React." }).entry, false);
  assert.equal(workType({ title: "Operations Manager", description: "Training provided." }).entry, false);
  assert.equal(workType({ title: "Data Engineer" }).entry, false);
});

test("busca no aparelho filtra por meio período e sem experiência e conta nos facets", () => {
  const ix = buildIndex([
    { id: "a", title: "Barista (Part Time)", company: "Cafe", location: "Dublin", sector: "hospitality" },
    { id: "b", title: "Kitchen Porter", company: "Hotel", location: "Dublin", sector: "hospitality", snippet: "Full training provided." },
    { id: "c", title: "Senior Engineer", company: "Tech", location: "Dublin", sector: "tech", snippet: "5+ years of experience" },
  ]);
  const all = search(ix, "", {});
  assert.equal(all.total, 3);
  assert.equal(all.facets.part, 1);
  assert.equal(all.facets.entry, 2);
  assert.deepEqual(search(ix, "", { part: true }).items.map((x) => x.j.id), ["a"]);
  assert.deepEqual(search(ix, "", { entry: true }).items.map((x) => x.j.id).sort(), ["a", "b"]);
  assert.deepEqual(search(ix, "", { part: true, entry: true }).items.map((x) => x.j.id), ["a"]);
});
