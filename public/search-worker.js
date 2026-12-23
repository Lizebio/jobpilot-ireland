// Worker da busca: o índice, a correção de digitação e o cálculo de encaixe rodam aqui, fora da tela.
import { createEngine } from "./search-engine.js";

const engine = createEngine(new URL("./", self.location.href));
self.onmessage = (e) => {
  const msg = e.data || {};
  engine.handle(msg, (data) => self.postMessage({ id: msg.id, ...data }))
    .catch((err) => self.postMessage({ id: msg.id, error: err?.message || "Busca indisponível" }));
};
self.postMessage({ ready: true });
