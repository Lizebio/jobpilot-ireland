// Arquivos que chegam de fora e a passagem do celular para o computador (os dois modos: GitHub Pages e servidor).
// - "Compartilhar" do Android (app instalado): o sw.js recebe o POST em ./share-target e guarda o arquivo no Cache
//   "stampwise-inbox" por 24 h; takeInbox() entrega e apaga. Sobrevive ao cadastro.
// - "Abrir com" / dois cliques no PC (app instalado no Chrome ou Edge): onIncomingFile() via launchQueue.
// - sniff(): diz se o arquivo é CV, passagem (.stampwise), backup antigo (.json), foto ou desconhecido.
// - exportTransfer()/importTransfer(): arquivo .stampwise cifrado (AES-GCM, chave do código de 10 caracteres).
//   Nada passa por servidor: o arquivo vai pelo WhatsApp, e-mail ou AirDrop da própria pessoa.
// Não mexe no DOM do app; os textos ficam em STRINGS. Contrato com o app.js: ver o cabeçalho de cada função.

// Mesma lista no manifest (share_target e file_handlers). test/share-transfer.test.js confere.
export const ACCEPT_TYPES = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/msword": [".doc"],
  "application/vnd.oasis.opendocument.text": [".odt"],
  "application/rtf": [".rtf"],
  "text/rtf": [".rtf"],
  "text/plain": [".txt"],
  // Foto do CV: lida com OCR no aparelho (public/cv-file.js). HEIC fica de fora: o iPhone já converte para JPEG ao
  // escolher pelo seletor, e o Chrome do PC não abre HEIC.
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};
// Para <input type="file" accept>. O image/* faz o iPhone oferecer a galeria e converter HEIC em JPEG.
export const ACCEPT = [...new Set([...Object.values(ACCEPT_TYPES).flat(), ...Object.keys(ACCEPT_TYPES), "image/*"])].join(",");
export const TRANSFER_EXT = ".stampwise";
export const TRANSFER_TYPE = "application/x-stampwise";

export const STRINGS = {
  iosHint: "CV no WhatsApp ou no e-mail? Toque no arquivo › Compartilhar › Salvar em Arquivos. Depois toque em Escolher meu CV.",
  androidInstallHint: "Instale o app e mande o CV direto do WhatsApp: toque no arquivo › Compartilhar › StampWise.",
  // Android sem o app instalado: o seletor do Chrome mostra Recentes, Downloads e Drive, mas não a pasta do WhatsApp.
  androidHint: "CV no WhatsApp ou no e-mail? Abra o arquivo › Compartilhar › Salvar no Drive, ou baixe. Depois toque em Escolher meu CV: ele aparece em Recentes ou no Drive.",
  // Android com o app instalado (o share_target do manifesto só existe aí).
  androidSharedHint: "CV no WhatsApp ou no e-mail? Toque e segure o arquivo › Compartilhar › StampWise.",
  sharedArrived: "Seu CV chegou. Vamos ler.",
  shareFailed: "O arquivo não chegou. Abra o StampWise e escolha o CV aqui.",
  transferButton: "Levar para o computador",
  transferCodeHelp: "Mande o arquivo para você mesmo (WhatsApp, e-mail). No computador, solte o arquivo no StampWise e digite este código. Sem o código, ninguém abre.",
  transferAsk: "Digite o código que apareceu no celular.",
  transferWrongCode: "Código não confere. Confira no celular e tente de novo.",
  transferBadFile: "Este arquivo de passagem está incompleto. Gere outro no celular.",
  transferReplace: "Isto troca os dados deste computador pelos do celular. Continuar?",
  transferDone: "Pronto. Seus dados do celular estão aqui.",
  backupPlain: "Este backup não tem senha. Guarde em lugar seguro.",
  unknownFile: (name) => `Não sei abrir “${name}”. Envie o CV em PDF, Word, foto ou .txt.`,
};

// ---------- caixa de entrada (Compartilhar do Android e arquivos guardados antes do login) ----------
const INBOX = "stampwise-inbox";
const INBOX_KEY = () => new URL("./inbox/item", import.meta.url).href; // o mesmo endereço que o sw.js usa
const INBOX_TTL = 24 * 60 * 60 * 1000;
let memInbox = null; // sem Cache Storage (http fora de localhost): fica só na memória desta aba

const hasCaches = () => typeof caches !== "undefined";
const params = () => (typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search));

// Tira ?inbox=... da URL sem recarregar e sem mexer no hash.
function clearInboxParam() {
  if (typeof location === "undefined" || !params().has("inbox")) return;
  const u = new URL(location.href);
  u.searchParams.delete("inbox");
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
}

async function readInbox() {
  if (!hasCaches()) return memInbox ? { res: null, item: memInbox } : null;
  const c = await caches.open(INBOX);
  const res = await c.match(INBOX_KEY());
  return res ? { res, cache: c } : null;
}

// true se há algo esperando (sem consumir). Serve para pular o landing e ir direto ao fluxo.
export async function hasInbox() {
  try {
    const box = await readInbox();
    if (!box) return false;
    if (box.item) return Date.now() - box.item.at < INBOX_TTL;
    return Date.now() - Number(box.res.headers.get("X-At") || 0) < INBOX_TTL;
  } catch { return false; }
}

// A URL tem ?inbox=fail: o compartilhamento chegou sem o service worker (ex.: servidor) e o arquivo se perdeu.
export const inboxFailed = () => params().get("inbox") === "fail";

// Lê e APAGA. Devolve null ou { file?, text?, title?, url?, source: "share"|"open", at }. Vencido (24 h) = null.
export async function takeInbox() {
  try {
    const box = await readInbox();
    if (!box) return null;
    if (box.item) { const it = memInbox; memInbox = null; return Date.now() - it.at < INBOX_TTL ? it : null; }
    const { res, cache } = box;
    await cache.delete(INBOX_KEY());
    const at = Number(res.headers.get("X-At") || 0), source = res.headers.get("X-Source") || "share";
    if (Date.now() - at >= INBOX_TTL) return null;
    if (res.headers.get("X-Kind") === "text") {
      const t = await res.json().catch(() => ({}));
      return { text: t.text || "", title: t.title || "", url: t.url || "", source, at };
    }
    const type = res.headers.get("Content-Type") || "application/octet-stream";
    const name = decodeURIComponent(res.headers.get("X-Name") || "cv");
    return { file: new File([await res.blob()], name, { type }), source, at };
  } catch { return null; } finally { clearInboxParam(); }
}

// Guarda um arquivo para depois do login (ex.: "Abrir com" antes de ter conta). takeInbox() entrega.
export async function keep(file, source = "open") {
  const at = Date.now();
  if (!hasCaches()) { memInbox = { file, source, at }; return; }
  const c = await caches.open(INBOX);
  await c.put(INBOX_KEY(), new Response(file, { headers: {
    "Content-Type": file.type || "application/octet-stream", "X-Kind": "file", "X-Name": encodeURIComponent(file.name || "cv"), "X-At": String(at), "X-Source": source,
  } }));
}

// "Abrir com" / dois cliques num arquivo (PWA instalada no desktop). cb(file, { source: "open" }), um arquivo por vez.
// O navegador guarda o pedido até alguém registrar o consumidor, então pode chamar a qualquer momento do boot.
export function onIncomingFile(cb) {
  if (typeof window === "undefined" || !("launchQueue" in window)) return false;
  window.launchQueue.setConsumer(async (p) => {
    clearInboxParam();
    for (const h of p?.files || []) {
      try { const f = await h.getFile(); if (f) { await cb(f, { source: "open" }); return; } } catch { /* sem permissão para este: tenta o próximo */ }
    }
    // Atalho do ícone ("Vagas", "Turbo"…) com o app já aberto: o launch_handler (focus-existing) só traz a janela
    // para frente; quem leva à tela pedida é este pedaço (rodada 7, pwa). Só troca a tela (#/…), nunca recarrega.
    // O 1º pedido, logo na abertura, é o que abriu esta página (o boot já cuidou da tela, ex.: novato vai para o
    // início): não mexe. Os seguintes são toques no ícone com o app aberto.
    const opening = firstLaunch && (globalThis.performance?.now?.() ?? 0) < 15000;
    firstLaunch = false;
    if (!p?.files?.length && p?.targetURL && !opening) followLaunch(p.targetURL);
  });
  return true;
}
let firstLaunch = true;
export function followLaunch(target, loc = globalThis.location) {
  try {
    const u = new URL(target, loc.href);
    if (u.origin !== loc.origin || !/^#\/[\w-]/.test(u.hash) || u.hash === loc.hash) return false;
    loc.hash = u.hash;
    return true;
  } catch { return false; }
}

// ---------- que arquivo é este ----------
// "transfer" | "backup" | "cv" | "unknown".
// "cv" = tudo que o leitor de CV (public/cv-file.js › readCvFile) sabe abrir ou explicar: PDF, Word, ODT, RTF, TXT,
// foto (OCR), e também .doc antigo, Pages e HEIC, que ele recusa com a mensagem certa.
// O tipo do CV vem do sniffCv (src/cvread.js, copiado para junto do app); sem ele, uma checagem própria pelos bytes.
const CV_KINDS = new Set(["pdf", "docx", "odt", "rtf", "txt", "doc", "pages", "image", "heic"]);
const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to));
let cvread; // import("./cvread.js"), uma vez
export async function sniff(file) {
  const name = String(file?.name || "").toLowerCase();
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (ascii(head, 0, 4) === MAGIC || ascii(head, 0, ARMOR.length) === ARMOR || name.endsWith(TRANSFER_EXT)) return "transfer";
  const start = ascii(head, 0, head.length).trimStart();
  if (start.startsWith("{") && (name.endsWith(".json") || /json/.test(file.type || ""))) {
    try { const d = JSON.parse(await file.text()); if (d?.profile && Array.isArray(d.jobs)) return "backup"; } catch { /* não é backup */ }
    return "unknown";
  }
  cvread ??= import("./cvread.js").catch(() => null);
  const mod = await cvread;
  if (mod?.sniffCv) {
    try { return CV_KINDS.has(mod.sniffCv(new Uint8Array(await file.arrayBuffer()), file.name || "", file.type || "")) ? "cv" : "unknown"; }
    catch { /* cai na checagem própria */ }
  }
  return ownSniff(head, name, file.type || "");
}
function ownSniff(head, name, type) {
  const zip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04; // Word novo, ODT, Pages
  if (ascii(head, 0, 5) === "%PDF-" || ascii(head, 0, 5) === "{\\rtf") return "cv";
  if (zip) return /\.(docx|odt|pages)$/.test(name) || !/\.\w+$/.test(name) ? "cv" : "unknown";
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) return "cv"; // Word antigo (.doc)
  if ((head[0] === 0xff && head[1] === 0xd8) || (head[0] === 0x89 && ascii(head, 1, 4) === "PNG") || (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP")) return "cv";
  if (/^ftyp(heic|heix|hevc|mif1|msf1)/.test(ascii(head, 4, 12)) || /\.hei[cf]$/.test(name)) return "cv"; // o leitor explica HEIC
  if (/^image\//.test(type) || head.includes(0)) return "unknown"; // GIF, AVIF, SVG, binários
  if (/\.(txt|md)$/.test(name) || /^text\//.test(type) || !/\.\w+$/.test(name)) return "cv";
  return "unknown";
}

// ---------- passagem cifrada do celular para o computador ----------
// Arquivo: "SWX1" + sal (16) + iv (12) + AES-GCM(gzip(JSON)). Chave: PBKDF2-SHA256 (600 mil voltas) do código.
// Variante em texto (o Compartilhar do Android só aceita alguns tipos, .txt entre eles): "STAMPWISE1\n" + base64.
const MAGIC = "SWX1", ARMOR = "STAMPWISE1\n", ITER = 600000;
const ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // base32 de Crockford: sem I, L, O, U (não confunde ao digitar)
const enc = new TextEncoder();

export function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(10));
  const s = [...r].map((n) => ALPHA[n % 32]).join(""); // 256 é múltiplo de 32: sem viés
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
// Aceita minúsculas, espaços e hífen; O vira 0, I e L viram 1.
export const normalizeCode = (c) => String(c || "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");

async function keyFrom(code, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(normalizeCode(code)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const slug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/\s+/g, "")), (c) => c.charCodeAt(0));

// data: o texto do backup (local.exportData()). Devolve { file, code }; o código aparece na tela, nunca vai no arquivo.
export async function exportTransfer(data, { name = "" } = {}) {
  if (typeof data !== "string") data = JSON.stringify(data);
  const code = newCode();
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = await pipe(enc.encode(JSON.stringify({ v: 1, name, created: new Date().toISOString(), data })), new CompressionStream("gzip"));
  const magic = enc.encode(MAGIC);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: magic }, await keyFrom(code, salt), plain));
  const out = new Uint8Array(magic.length + 16 + 12 + ct.length);
  out.set(magic, 0); out.set(salt, 4); out.set(iv, 20); out.set(ct, 32);
  const fname = `stampwise-${slug(name) || "dados"}-${new Date().toISOString().slice(0, 10)}${TRANSFER_EXT}`;
  return { file: new File([out], fname, { type: TRANSFER_TYPE }), code };
}

// A mesma passagem como .txt (para o Compartilhar do Android, que recusa extensões desconhecidas).
export async function armorTransfer(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return new File([ARMOR + b64(bytes) + "\n"], file.name.replace(/\.stampwise$/, "") + ".stampwise.txt", { type: "text/plain" });
}

// Devolve { data, name, created }. Código errado: Error(STRINGS.transferWrongCode). Arquivo estragado: transferBadFile.
export async function importTransfer(file, code) {
  let bytes = new Uint8Array(await file.arrayBuffer());
  if (ascii(bytes, 0, ARMOR.length) === ARMOR) {
    try { bytes = unb64(new TextDecoder().decode(bytes.subarray(ARMOR.length))); } catch { throw new Error(STRINGS.transferBadFile); }
  }
  if (bytes.length < 33 || ascii(bytes, 0, 4) !== MAGIC) throw new Error(STRINGS.transferBadFile);
  if (normalizeCode(code).length !== 10) throw new Error(STRINGS.transferWrongCode);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(20, 32), additionalData: bytes.subarray(0, 4) }, await keyFrom(code, bytes.subarray(4, 20)), bytes.subarray(32)); }
  catch { throw new Error(STRINGS.transferWrongCode); } // GCM não diferencia código errado de arquivo alterado
  try {
    const o = JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip"))));
    if (o?.v !== 1 || typeof o.data !== "string") throw new Error("versão");
    return { data: o.data, name: o.name || "", created: o.created || "" };
  } catch { throw new Error(STRINGS.transferBadFile); }
}

// ---------- mandar um arquivo (passagem, CV em PDF) ----------
export const canShareFiles = (file = new File(["x"], "x.pdf", { type: "application/pdf" })) =>
  typeof navigator !== "undefined" && typeof navigator.canShare === "function" && (() => { try { return navigator.canShare({ files: [file] }); } catch { return false; } })();

// No celular abre o Compartilhar (WhatsApp, e-mail, AirDrop); sem suporte, baixa. "shared" | "downloaded" | "cancelled".
export async function sendFile(file, { title = "" } = {}) {
  let f = file;
  if (!canShareFiles(f) && (await sniff(f)) === "transfer" && f.name.endsWith(TRANSFER_EXT)) f = await armorTransfer(f);
  if (canShareFiles(f)) {
    try { await navigator.share({ files: [f], title: title || f.name }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; /* outro erro: baixa */ }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return "downloaded";
}

// ---------- aparelho ----------
export const isIOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isAndroid = () => typeof navigator !== "undefined" && /Android/.test(navigator.userAgent);
// Dica da página inicial: onde achar o CV que está no WhatsApp ou no e-mail, conforme o aparelho. "" no computador.
export const landingHint = () => (isIOS() ? STRINGS.iosHint : isAndroid() ? (installedApp() ? STRINGS.androidSharedHint : STRINGS.androidHint) : "");
export const installedApp = () => typeof matchMedia !== "undefined" && (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true);
