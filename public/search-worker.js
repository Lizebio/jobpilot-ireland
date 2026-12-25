// Worker da busca: o índice, a correção de digitação e o cálculo de encaixe rodam aqui, fora da tela.
import { createEngine } from "./search-engine.js";

const BASE = new URL("./", self.location.href);
const engine = createEngine(BASE);
// Primeira vez (firstrun.js): perfil importado + índice do feed → plano pronto, fora da tela.
// O índice vem do mesmo feed/index.json (o service worker já guarda; funciona sem internet).
async function firstRunOp(msg) {
  const [feed, { firstRun }] = await Promise.all([engine.getFeed().catch(() => null), import("./firstrun.js")]);
  return { plan: firstRun(msg.profile || {}, feed && msg.auto ? { ...feed, auto: msg.auto } : feed, msg.ctx || {}) };
}
self.onmessage = (e) => {
  const msg = e.data || {};
  const run = msg.op === "firstRun" ? firstRunOp(msg).then((d) => self.postMessage({ id: msg.id, ...d })) : engine.handle(msg, (data) => self.postMessage({ id: msg.id, ...data }));
  run
    .catch((err) => self.postMessage({ id: msg.id, error: err?.message || "Busca indisponível" }));
};
self.postMessage({ ready: true });
