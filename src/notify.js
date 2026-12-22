// E-mail opcional: alertas de vagas, endereço de resposta por candidatura e leitura das respostas das empresas.
// Funções puras (sem banco), para testar sem servidor.
import crypto from "node:crypto";

// ---------- Endereço de resposta por candidatura ----------
// r.<id>.<assinatura>@INBOUND_DOMAIN: a resposta da empresa passa por nós, atualiza o quadro e é
// repassada na hora para o candidato. A assinatura impede que alguém invente endereços de outras candidaturas.
const sig = (id, secret) => crypto.createHmac("sha256", secret).update(`app:${id}`).digest("base64url").replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toLowerCase();
export const replyAlias = (appId, secret, domain) => `r.${appId}.${sig(appId, secret)}@${domain}`;
export function parseAlias(addresses, secret, domain) {
  const list = Array.isArray(addresses) ? addresses : String(addresses || "").split(/[,;]/);
  for (const raw of list) {
    const addr = (String(raw).match(/<([^>]+)>/)?.[1] || String(raw)).trim().toLowerCase();
    const m = /^r\.(\d+)\.([a-z0-9]{10})@(.+)$/.exec(addr);
    if (!m || m[3] !== String(domain).toLowerCase()) continue;
    const id = Number(m[1]), want = sig(id, secret);
    if (m[2].length === want.length && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(want))) return id;
  }
  return null;
}

// ---------- E-mail recebido (formatos dos provedores mais comuns) ----------
// Postmark (To/From/Subject/TextBody), Mailgun (recipient/sender/subject/body-plain), SendGrid e genérico (to/from/subject/text).
export function parseInbound(b = {}) {
  const pick = (...keys) => keys.map((k) => b[k]).find((v) => typeof v === "string" && v.trim()) || "";
  const to = [pick("OriginalRecipient", "recipient", "To", "to", "envelope_to"), ...(Array.isArray(b.ToFull) ? b.ToFull.map((x) => x.Email) : [])].filter(Boolean).join(",");
  const html = pick("HtmlBody", "body-html", "html");
  const text = pick("StrippedTextReply", "stripped-text", "TextBody", "body-plain", "text") || html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return { to, from: pick("From", "from", "sender"), subject: pick("Subject", "subject"), text: text.slice(0, 20000) };
}

// ---------- O que a resposta diz ----------
// Só o novo trecho da mensagem (sem a citação do e-mail original) é analisado.
const fresh = (t) => String(t || "").split(/\n(?:On .{5,120}wrote:|-{2,} ?Original Message|From: .+\n(?:Sent|Date):|Em .{5,120}escreveu:)/i)[0].split(/\n>/)[0];
export function classifyReply(subject = "", text = "") {
  const t = `${subject}\n${fresh(text)}`.toLowerCase();
  if (/\b(auto-?reply|automatic reply|out of (the )?office|resposta autom[aá]tica|away from (the )?office)\b/.test(t)) return { status: null, kind: "auto" };
  if (/(unfortunately|regret to inform|not (been )?successful|will not be (moving|progressing)|decided (not )?to (move|proceed) (forward )?with other|not to progress|position has been filled|no longer (being )?considered|not be taking your application further)/.test(t)) return { status: "rejected", kind: "rejected" };
  if (/(offer (letter|of employment)|pleased to offer|we('d| would) like to offer|job offer)/.test(t)) return { status: "offer", kind: "offer" };
  if (/(interview|availability for a (call|chat)|schedule a (call|chat|time)|calendly\.com|book a (slot|time)|teams\.microsoft\.com|zoom\.us\/j|meet\.google\.com|trial shift|come in for a chat)/.test(t)) return { status: "interview", kind: "interview" };
  if (/(received your application|thank(s| you) for (your )?appl|under review|reviewing your (application|cv)|will be in touch|assessment|questionnaire|few questions)/.test(t)) return { status: "screening", kind: "screening" };
  return { status: "screening", kind: "reply" };
}
// Só avança no funil: um "recebemos sua candidatura" não desfaz uma entrevista marcada.
const ORDER = ["draft", "ready", "applied", "ghosted", "screening", "interview", "offer", "hired"];
export function nextStatus(current, proposed) {
  if (!proposed) return null;
  if (["hired", "withdrawn"].includes(current)) return null;
  if (proposed === "rejected") return current === "rejected" ? null : "rejected";
  if (current === "rejected") return null;
  return ORDER.indexOf(proposed) > ORDER.indexOf(current) ? proposed : null;
}

// ---------- Alertas de vagas ----------
export const token = () => crypto.randomBytes(24).toString("base64url");
export const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export function normAlert({ keywords = "", location = "" } = {}) {
  const kw = String(keywords).split(/[,\n]/).map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, 5).join(", ").slice(0, 160);
  return { keywords: kw, location: String(location || "").trim().slice(0, 60) };
}
// Escolhe as vagas novas de um alerta: ainda não enviadas, publicadas nas últimas 3 semanas (ou sem data).
export function pickNew(results, sentIds = [], now = Date.now(), max = 10) {
  const seen = new Set(sentIds);
  return results.filter((j) => !seen.has(j.id) && (!j.posted_at || now - new Date(j.posted_at) < 21 * 864e5)).slice(0, max);
}
