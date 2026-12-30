// Favorito StampWise (public/bookmarklet-code.js): gerado da extensão por scripts/build-bookmarklet.mjs.
// Se a extensão mudar e o favorito não for gerado de novo, o favorito ficaria com o preenchedor antigo.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildBookmarklet, buildAnswers, OUT, ANSWERS } from "../scripts/build-bookmarklet.mjs";

test("o favorito está em dia com a extensão (rode node scripts/build-bookmarklet.mjs)", async () => {
  assert.equal(fs.readFileSync(OUT, "utf8"), await buildBookmarklet());
});

test("extension/answers.js está em dia com src/oneclick.js (as mesmas regras de resposta do app)", async () => {
  assert.equal(fs.readFileSync(ANSWERS, "utf8"), await buildAnswers());
});

test("o favorito é um código só, sem dados pessoais, que cabe num favorito", async () => {
  const { BM_CODE } = await import("../public/bookmarklet-code.js");
  assert.ok(BM_CODE.includes("__APP__"), "o endereço do app entra na hora (cada site o seu)");
  assert.ok(BM_CODE.length < 80_000, `tamanho ${BM_CODE.length}`); // favoritos grandes funcionam no Safari, Chrome e Firefox; sem folga infinita
  assert.doesNotThrow(() => new Function(BM_CODE));
  // Nunca clica em enviar sozinho: o modo do favorito é sempre "review" (a pessoa envia).
  assert.match(BM_CODE, /go:"review"/);
  assert.ok(!/@[a-z0-9-]+\.(com|ie)\b/i.test(BM_CODE.replace(/example\.com/g, "")), "sem e-mail de ninguém no código");
});
