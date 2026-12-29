// E-mails automáticos (recuperar senha, boas-vindas, resumo diário do piloto automático).
// SMTP_URL: smtp://usuario:senha@servidor:587 (ex.: Brevo, Resend, Mailgun, Gmail com senha de app).
// MAIL_FROM: remetente, ex.: "StampWise <ola@seudominio.ie>". APP_URL: endereço público do site.
// Sem SMTP_URL, nada é enviado e o app mostra as alternativas (falar com o suporte).
// SMTP_URL=log: não envia, só guarda na memória e no log (testes e desenvolvimento).
import nodemailer from "nodemailer";

const URL_ = process.env.SMTP_URL || "";
export const mailEnabled = Boolean(URL_);
export const outbox = [];
const transport = URL_ && URL_ !== "log" ? nodemailer.createTransport(URL_) : null;
const FROM = process.env.MAIL_FROM || "StampWise <no-reply@stampwise.local>";
export const appUrl = () => (process.env.APP_URL || "").replace(/\/$/, "");

const escH = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Modelo simples, bonito em qualquer cliente de e-mail (tabelas e estilos em linha).
export function layout(title, bodyHtml, cta) {
  return `<!doctype html><html><body style="margin:0;background:#123826;padding:28px 12px;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#f4f1ea;border-radius:22px">
<tr><td style="padding:30px 32px 8px"><span style="display:inline-block;background:#123826;color:#e9b949;border-radius:4px;padding:5px 8px;font-weight:700;border:2px dotted #f4f1ea;outline:2px solid #123826">✓</span>
<b style="font-size:18px;color:#17160f;margin-left:8px">Stamp<span style="color:#1d5439">Wise</span></b> <span style="font-size:11px;letter-spacing:2px;color:#6b675b">IRELAND</span></td></tr>
<tr><td style="padding:10px 32px 0"><h1 style="font-family:Helvetica,Arial,sans-serif;font-weight:700;letter-spacing:-0.5px;font-size:26px;line-height:1.15;color:#17160f;margin:8px 0 14px">${escH(title)}</h1>
<div style="font-size:15px;line-height:1.6;color:#4f4c43">${bodyHtml}</div>
${cta ? `<p style="margin:26px 0 8px"><a href="${escH(cta.url)}" style="background:#1d5439;color:#f4f1ea;text-decoration:none;padding:13px 22px;border-radius:12px;font-weight:700;display:inline-block">${escH(cta.label)}</a></p>` : ""}
</td></tr><tr><td style="padding:22px 32px 28px;font-size:12px;color:#6b675b">Você recebe este e-mail porque tem uma conta no StampWise.</td></tr>
</table></td></tr></table></body></html>`;
}
export const esc = escH;

// Só endereço de remetente (sem nome), para montar "Nome via StampWise <endereço>".
export const fromAddress = () => (FROM.match(/<([^>]+)>/)?.[1] || FROM).trim();
export const realMail = Boolean(transport);

export async function sendMail({ to, subject, html, text, from, replyTo, attachments, bcc, headers }) {
  if (!mailEnabled) return false;
  const msg = { from: from || FROM, to, subject, html, text: text || html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() };
  if (replyTo) msg.replyTo = replyTo;
  if (bcc && bcc !== to) msg.bcc = bcc;
  if (headers) msg.headers = headers;
  if (attachments?.length) msg.attachments = attachments;
  if (!transport) {
    // Na memória guarda só nome e tamanho do anexo (não o arquivo).
    outbox.push({ ...msg, attachments: attachments?.map((a) => ({ filename: a.filename, size: a.content?.length || 0 })) });
    if (outbox.length > 200) outbox.shift(); console.log(`[mail] para ${String(to).replace(/^(.).*@/, "$1…@")}: ${subject}`); return true; // sem o endereço inteiro no log
  }
  try { await transport.sendMail(msg); return true; } catch (e) { console.error("[mail] falhou:", e.message); return false; }
}
