// QA-24: buscar um cargo mostra esse cargo primeiro; cargo que não existe no feed é dito com honestidade (titleHits = 0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, search, titlePhrases } from "../src/search-core.js";

const ix = buildIndex([
  { id: "a", title: "Catering Assistant", company: "X", location: "Dublin", sector: "hospitality", snippet: "Chef de partie support, kitchen, cook" },
  { id: "b", title: "Chef de Partie", company: "Y", location: "Dublin", sector: "hospitality" },
  { id: "c", title: "Night Audit", company: "Z", location: "Dublin", sector: "hospitality", snippet: "front desk receptionist cover" },
  { id: "d", title: "Receptionist", company: "W", location: "Dublin", sector: "office" },
  { id: "e", title: "General Operative", company: "V", location: "Dublin", sector: "construction" },
]);

test("o cargo digitado vem primeiro, também em português", () => {
  assert.equal(search(ix, "chef de partie").items[0].j.id, "b");
  assert.equal(search(ix, "receptionist").items[0].j.id, "d");
  assert.equal(search(ix, "recepcionista").items[0].j.id, "d");
  assert.ok(titlePhrases("recepcionista").includes("receptionist"));
});

test("cargo sem nenhuma vaga com o nome: titleHits 0 (a tela diz que não achou e mostra parecidas)", () => {
  assert.deepEqual(titlePhrases("pedreiro"), ["pedreiro"]);
  assert.equal(search(ix, "pedreiro").titleHits, 0);
  assert.equal(search(ix, "receptionist").titleHits, 1);
});
