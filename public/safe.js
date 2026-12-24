// Links que vêm de fora (vaga, feed, prova de envio): só http(s) e mailto viram href. javascript:, data: e afins viram "".
export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (!s) return "";
  try {
    const x = new URL(s, globalThis.location?.href || "https://invalid.local/");
    return ["http:", "https:", "mailto:"].includes(x.protocol) ? x.href : "";
  } catch { return ""; }
}

// "Apagar tudo deste navegador" / "Apagar conta": local-api.js apaga a conta; aqui sai o que sobrava fora dela
// (preferências de vagas, marcas da primeira vez, CV lido esperando na aba, arquivo compartilhado na caixa de entrada)
// e a cópia que a extensão guarda (perfil, fila com os PDFs, resumo diário). email = conta apagada ("" = convidado).
// othersLeft: ainda há outras contas neste navegador (aí as marcas comuns a todas ficam).
export async function wipeLeftovers(email = "", { othersLeft = false, win = globalThis } = {}) {
  const owner = String(email || "guest").toLowerCase();
  const ls = win.localStorage, ss = win.sessionStorage;
  try {
    const mine = (k) => /^(sw-prefs|jp-firstcv|jp-onboarded|jp-wstep|jp-terms):/.test(k) && [owner, String(email || "").toLowerCase(), "guest", ""].includes(k.slice(k.indexOf(":") + 1).toLowerCase());
    const common = ["sw-nudged", "sw-qsynced", "sw-daily", "sw-auto", "sw-cap", "stampwise-errors"];
    const keys = []; for (let i = 0; i < ls.length; i++) keys.push(ls.key(i));
    for (const k of keys) if (mine(k) || (!othersLeft && common.includes(k))) ls.removeItem(k);
    for (const k of ["sw-pending-cv", "sw-capture-wait", "sw-captured"]) ss?.removeItem(k);
  } catch { /* sem armazenamento: nada a apagar */ }
  try { await win.caches?.delete("stampwise-inbox"); } catch { /* nada */ }
  // Extensão (se instalada): a ponte repassa e ela apaga o que guardou. Sem extensão, ninguém escuta.
  try { win.postMessage({ source: "stampwise-app", type: "forget" }, win.location.origin); } catch { /* nada */ }
}
