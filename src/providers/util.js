// Ferramentas comuns dos adaptadores de feeds públicos de vagas (Recruitee, Personio, Teamtailor, Pinpoint, Breezy).
// Sem dependências: XML e RSS simples lidos com expressões, HTML virando texto, busca de texto com tempo limite.
// Só lê feeds que as próprias plataformas publicam para divulgar vagas. Nada de login, formulário ou envio.

export const UA = "StampWiseIE/1.0 (job search assistant; +https://lizebio.github.io/jobpilot-ireland/)";

// Subdomínio da empresa na plataforma. Recusa qualquer coisa que mude o endereço (ponto, barra, @, espaço).
export function slugOk(s) {
  const v = String(s || "").trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(v)) throw new Error(`identificador inválido: ${JSON.stringify(v).slice(0, 40)}`);
  return v.toLowerCase();
}

const NAMED = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", hellip: "…", euro: "€", pound: "£", bull: "•", eacute: "é", aacute: "á", oacute: "ó", iacute: "í", uacute: "ú", ccedil: "ç", atilde: "ã", otilde: "õ" };
export const decodeEntities = (s = "") => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") {
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  }
  return NAMED[e.toLowerCase()] ?? m;
});

// HTML (do anúncio) -> texto com quebras de linha e marcadores.
export const stripHtml = (html = "") => decodeEntities(String(html || "")
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
  .replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr|ul|ol)>/gi, "\n")
  .replace(/<li[^>]*>/gi, "• ")
  .replace(/<[^>]+>/g, " "))
  .replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

// ---------- XML/RSS mínimo ----------
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Aceita prefixo de namespace (tt:city, g:location...). "location" não casa com "locations".
const tagRe = (name) => new RegExp(`<(?:[\\w.-]+:)?${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${esc(name)}\\s*>`, "gi");
// Conteúdo bruto de cada <name>…</name> (CDATA preservado).
export const xmlBlocks = (xml = "", name) => [...String(xml).matchAll(tagRe(name))].map((m) => m[1]);
// Texto do primeiro <name>: tira o CDATA ou decodifica as entidades XML.
export const unwrap = (raw = "") => {
  const s = String(raw).trim();
  const cdata = [...s.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)];
  return cdata.length ? cdata.map((m) => m[1]).join("") : decodeEntities(s);
};
export const xmlText = (xml, name) => { const b = xmlBlocks(xml, name)[0]; return b == null ? "" : unwrap(b).trim(); };
export const xmlTexts = (xml, name) => xmlBlocks(xml, name).map((b) => unwrap(b).trim()).filter(Boolean);

// ---------- Normalização ----------
export const uniq = (xs) => [...new Set(xs.map((x) => String(x || "").trim()).filter(Boolean))];
export const joinLoc = (...parts) => uniq(parts.flat()).join(", ");

// Jornada só quando a fonte diz de forma estruturada (campo próprio), nunca adivinhada pelo texto.
export function hoursOf(v) {
  const s = String(v || "").toLowerCase().replace(/[\s_-]+/g, "");
  if (/parttime|teilzeit|halftime/.test(s)) return "part";
  if (/fulltime|vollzeit/.test(s)) return "full";
  return null;
}

// Datas como "2026-12-01 10:00:00 UTC" ou RFC 822 (RSS) viram ISO. Data ilegível: null.
export function toIso(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  let s = String(v).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(UTC|GMT|Z)?$/i);
  if (m) s = `${m[1]}T${m[2]}${m[3] ? "Z" : ""}`;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// Salário só quando a fonte publica um valor. Sem valor: null (nunca estimado aqui).
export function salaryText({ min, max, currency = "", period = "" } = {}) {
  const n = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) || Number(x) <= 0 ? null : Number(x));
  const a = n(min), b = n(max);
  if (a == null && b == null) return null;
  const per = { hour: "per hour", hourly: "per hour", day: "per day", week: "per week", month: "per month", monthly: "per month", year: "per year", yearly: "per year", annual: "per year", annually: "per year" }[String(period).toLowerCase()] || "";
  const range = a != null && b != null && a !== b ? `${a}-${b}` : String(a ?? b);
  return [String(currency).toUpperCase(), range, per].filter(Boolean).join(" ");
}

// Texto (XML/RSS) de uma URL. O robô diário passa o próprio getText; este é o padrão (Node 22 ou navegador).
export async function getText(url, { tries = 2, timeoutMs = 25000 } = {}) {
  for (let i = 1; ; i++) {
    let r;
    try {
      r = await fetch(url, { headers: { Accept: "application/xml, application/rss+xml, text/xml, */*", "User-Agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 800 * i)); continue; }
    if (r.ok) return r.text();
    if ((r.status === 429 || r.status >= 500) && i < tries) {
      const wait = Math.min(30, Number(r.headers.get("retry-after")) || 3 * i) * 1000;
      await new Promise((ok) => setTimeout(ok, wait)); continue;
    }
    throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  }
}
