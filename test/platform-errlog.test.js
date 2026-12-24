// Registro de erros local (public/errlog.js): nada pessoal entra, no máximo 20, relatório que a pessoa confere.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const E = await import("../public/errlog.js");
beforeEach(() => store.clear());

test("clean: tira texto entre aspas, e-mails, links e números longos", () => {
  const m = E.clean(`SyntaxError: Unexpected token 'J', "John Smith, Senior Barista at Starbucks" is not valid JSON`);
  assert.doesNotMatch(m, /John|Starbucks/);
  assert.equal(E.clean("falhou para maria.silva+cv@example.com"), "falhou para [e-mail]");
  assert.equal(E.clean("GET https://boards.greenhouse.io/acme/jobs/123?gh_src=x 404"), "GET [link] 404");
  assert.equal(E.clean("telefone 0871234567"), "telefone [n]");
  assert.ok(E.clean("x".repeat(500)).length <= 180);
});

test("where: só o 1º trecho deste site, sem caminho completo", () => {
  const stack = "TypeError: x\n    at f (chrome-extension://abc/page.js:1:2)\n    at g (https://lizebio.github.io/jobpilot-ireland/app.js?v=3:1234:56)";
  assert.equal(E.where(stack, "https://lizebio.github.io"), "app.js:1234:56");
  assert.equal(E.where("sem pilha", "https://x"), "");
});

test("record: guarda no máximo 20, junta repetidos e ignora 'stale'", () => {
  for (let i = 0; i < 25; i++) E.record(new Error(`erro ${i}`));
  assert.equal(E.errors().length, 20);
  E.record(new Error("igual")); E.record(new Error("igual"));
  assert.equal(E.errors().at(-1).n, 2);
  const before = E.errors().length;
  E.record(Object.assign(new Error("velho"), { stale: true }));
  assert.equal(E.errors().length, before);
});

test("relatório: sem dados pessoais, com navegador resumido e espaço para a pessoa contar", () => {
  E.setVersion("abc123");
  E.record(new Error(`Falha ao ler "Ana Souza - CV.pdf" de ana@x.ie`));
  const t = E.reportText(undefined, "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36");
  assert.doesNotMatch(t, /Ana|ana@x\.ie/);
  assert.match(t, /Versão: abc123/);
  assert.match(t, /Navegador: Chrome 131 · Android/);
  assert.match(t, /O que eu estava fazendo:/);
  assert.match(t, /Erros registrados neste aparelho \(1\)/);
});

test("report: com e-mail de suporte abre mailto; sem ele copia", async () => {
  let opened = "";
  assert.equal(await E.report({ text: "oi", email: "ajuda@stampwise.ie", open: (u) => { opened = u; } }), "mail");
  assert.match(opened, /^mailto:ajuda@stampwise\.ie\?subject=Problema%20no%20StampWise&body=oi$/);
  let copied = "";
  Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async (t) => { copied = t; } } }, configurable: true });
  assert.equal(await E.report({ text: "texto", email: "" }), "copied");
  assert.equal(copied, "texto");
});

test("install: pega erros e rejeições, sem duplicar ouvintes", () => {
  const ls = {};
  const target = { addEventListener: (t, f) => { (ls[t] ||= []).push(f); } };
  E.install(target); E.install(target);
  assert.equal(ls.error.length, 1);
  ls.error[0]({ message: "boom", filename: "https://x/app.js?v=1", lineno: 10, colno: 2 });
  ls.unhandledrejection[0]({ reason: new Error("rej") });
  ls.unhandledrejection[0]({ reason: { stale: true } });
  ls.error[0]({}); // imagem que não carregou
  const list = E.errors();
  assert.equal(list.length, 2);
  assert.equal(list[0].src, "app.js:10:2");
});
