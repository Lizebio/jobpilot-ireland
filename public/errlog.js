// Registro de erros só neste aparelho: os últimos 20, sem dados pessoais, nada vai para servidor nenhum.
// "Relatar problema" monta um texto que a pessoa lê antes e manda se quiser (e-mail de suporte ou copiar).
// Guarda: quando, mensagem limpa (sem texto entre aspas, e-mails, links, números longos), arquivo:linha, tela e versão.
const KEY = "stampwise-errors";
const MAX = 20;
let version = "";

// Tira o que pode ser da pessoa: trechos entre aspas (JSON.parse mostra o texto), e-mails, links, números longos.
export function clean(msg) {
  return String(msg ?? "")
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/g, "\"…\"")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]")
    .replace(/\b(https?|blob|data|file|chrome-extension|wss?|ftp|mailto|tel):[^\s)]+/gi, "[link]")
    .replace(/\b[A-Z]:\\(?:[^\\\n]+\\)*[^\\\s]*/g, "[arquivo]") // caminho do Windows (C:\Users\Nome Sobrenome\...)
    .replace(/\/(?:home|Users)\/[^\s)]+/g, "[arquivo]")
    .replace(/\b[ACDEFHKNPRTVWXY]\d{2}\s?[0-9ACDEFHKNPRTVWXY]{4}\b/gi, "[eircode]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, (m) => (m.replace(/\D/g, "").length >= 7 ? "[n]" : m)) // telefone com espaços
    .replace(/\d{5,}/g, "[n]")
    .replace(/\s+/g, " ").trim().slice(0, 180);
}
// Só o 1º trecho da pilha que é deste site: "app.js:1234:5". Nada de caminhos de outros sites.
export function where(stack, origin = globalThis.location?.origin || "") {
  for (const line of String(stack || "").split("\n")) {
    const m = line.match(/(https?:\/\/[^\s)]+?):(\d+):(\d+)/);
    if (m && (!origin || m[1].startsWith(origin))) return `${m[1].split(/[?#]/)[0].split("/").pop()}:${m[2]}:${m[3]}`;
  }
  return "";
}
const view = () => (globalThis.location?.hash || "#/").split(/[/?]/).slice(0, 2).join("/").replace(/\d+/g, "n").slice(0, 24);
const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch { return []; } };

export function record(err, extra = {}) {
  try {
    const e = err instanceof Error ? err : { name: "Error", message: String(err?.message ?? err ?? "") };
    if (e?.stale || /ResizeObserver loop/.test(e.message || "")) return;
    const item = { at: new Date().toISOString().slice(0, 16), msg: clean(`${e.name || "Error"}: ${e.message || ""}`),
      src: extra.src || where(e.stack), view: view(), v: version };
    const list = read();
    const last = list[list.length - 1];
    if (last && last.msg === item.msg && last.src === item.src) { last.n = (last.n || 1) + 1; last.at = item.at; }
    else list.push(item);
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch { /* sem armazenamento: não atrapalha o app */ }
}
export const errors = () => read();
export const clear = () => { try { localStorage.removeItem(KEY); } catch { /* nada */ } };
export const setVersion = (v) => { version = String(v || "").slice(0, 40); };

let on = false;
export function install(target = globalThis) {
  if (on || !target?.addEventListener) return;
  on = true;
  target.addEventListener("error", (ev) => {
    if (!ev.error && !ev.message) return; // recurso que não carregou (img/script): o navegador já avisa
    const f = String(ev.filename || "").split(/[?#]/)[0].split("/").pop();
    record(ev.error || { message: ev.message }, { src: f && ev.lineno ? `${f}:${ev.lineno}:${ev.colno || 0}` : "" });
  });
  target.addEventListener("unhandledrejection", (ev) => { if (!ev.reason?.stale) record(ev.reason); });
}

// Navegador e sistema em uma palavra cada (para reproduzir o erro), sem a string completa do navegador.
function browser(ua = globalThis.navigator?.userAgent || "") {
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "outro";
  const v = (ua.match(/(?:Edg|Firefox|Chrome|Version)\/(\d+)/) || [])[1] || "";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "outro";
  return `${b} ${v} · ${os}`.trim();
}
export function reportText(list = read(), ua) {
  const lines = list.slice().reverse().map((e) => `- ${e.at.replace("T", " ")} ${e.view || ""} ${e.src || ""} ${e.msg}${e.n > 1 ? ` (${e.n}x)` : ""}`.replace(/\s+/g, " "));
  return [
    "Problema no StampWise",
    "",
    "O que eu estava fazendo: ",
    "",
    `Versão: ${version || list[list.length - 1]?.v || "?"}`,
    `Navegador: ${browser(ua)}`,
    `Erros registrados neste aparelho (${list.length}):`,
    ...(lines.length ? lines : ["- nenhum"]),
    "",
    "Este texto não tem currículo, e-mail nem dados do perfil.",
  ].join("\n");
}
// E-mail de suporte (site-config contactEmail) ou, sem ele, copia o texto. Devolve o que fez: "mail" | "copied" | "".
export async function report({ text = reportText(), email = globalThis.JOBPILOT_SITE?.contactEmail || "", open = (u) => { globalThis.location.href = u; } } = {}) {
  if (email) { open(`mailto:${email}?subject=${encodeURIComponent("Problema no StampWise")}&body=${encodeURIComponent(text)}`); return "mail"; }
  try { await navigator.clipboard.writeText(text); return "copied"; } catch { return ""; }
}
