import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { db, one, all, run } from "./db.js";
import { providers, importFromUrl, feedInfo, feedJobs } from "./providers/index.js";
import { pickApplyEmail } from "./feed.js";
import * as ai from "./ai.js";
import { renderCV, renderLetter } from "./render.js";
import { verifyStripeSignature } from "./stripe.js";
import { parsePasses, cents, parseRef, extendFrom, sqlTime } from "./passes.js";
import { replyAlias, parseAlias, parseInbound, classifyReply, nextStatus, normAlert, pickNew, token as newToken } from "./notify.js";
import { searchFeed } from "./feed.js";
import { zipDir } from "../scripts/zip-extension.mjs";
import { cvFileToText } from "./cvfile.js";
import { heuristicFollowup } from "./heuristic.js";
import { mailEnabled, sendMail, layout as mailLayout, esc as mailEsc, appUrl, outbox, fromAddress, realMail } from "./mail.js";
import { cvPdf, pdfName } from "./pdf.js";
import { staticFiles } from "./static.js";

const app = express();
const PROD = process.env.NODE_ENV === "production";
app.set("trust proxy", 1); // atrás do proxy HTTPS da hospedagem
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (PROD) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  next();
});
app.get("/healthz", (req, res) => res.json({ ok: true }));
// "Compartilhar" do Android cai aqui só quando o service worker não está ativo (ele é quem guarda o arquivo, em
// public/sw.js). Sem ler o corpo: volta para o app, que pede para escolher o CV de novo.
app.all("/share-target", (req, res) => res.redirect(303, req.method === "POST" ? "/?inbox=fail#/start" : "/#/start"));
const GHOST_DAYS = Number(process.env.GHOST_DAYS || 21);
const FOLLOWUP_DAYS = Number(process.env.FOLLOWUP_DAYS || 7);

// ---------- Acesso pago ----------
// INVITE_CODES: códigos que liberam o cadastro (sem pagamento automático).
// PAYMENT_LINK_URL (antigo): um link de pagamento único, tratado como passe de 30 dias. Prefira PASSES (src/passes.js).
// STRIPE_WEBHOOK_SECRET: libera/revoga o acesso sozinho quando o Stripe avisa pagamento/cancelamento.
// ADMIN_EMAILS: e-mails com acesso total e ao painel de administração.
const list = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);
const INVITE_CODES = list(process.env.INVITE_CODES);
const ADMIN_EMAILS = list(process.env.ADMIN_EMAILS).map((e) => e.toLowerCase());
const PAYMENT_LINK_URL = process.env.PAYMENT_LINK_URL || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const PRICE_LABEL = process.env.PRICE_LABEL || "";
// Passes de 7/30/90 dias (pagamento único, sem renovação). Veja src/passes.js.
const PASSES = parsePasses(process.env.PASSES, PAYMENT_LINK_URL, PRICE_LABEL);
const ACCESS_CONTROL = Boolean(INVITE_CODES.length || PASSES.length || STRIPE_WEBHOOK_SECRET);
const BUY_LINK = PASSES.find((p) => p.best)?.url || PASSES[0]?.url || "";
const publicPasses = () => PASSES.map(({ days, price, name, note, best, url }) => ({ days, price, name, note, best, url }));
// Plano grátis: candidaturas completas (CV + carta + entrevista + follow-up) antes de pedir o Pro.
const FREE_CREDITS = Math.max(0, Number(process.env.FREE_CREDITS ?? 3));
const CONTACT_EMAIL = process.env.CONTACT_EMAIL || "";

// Quem já tinha conta antes de ligar a cobrança continua com acesso.
if (ACCESS_CONTROL) run("INSERT OR IGNORE INTO entitlements(email,status,source) SELECT email,'active','legacy' FROM users");

const adminListed = (email) => ADMIN_EMAILS.includes((email || "").toLowerCase());
// Admin e acesso pago valem só para conta com e-mail confirmado: quem cadastra o e-mail de outra pessoa não herda nada.
const verifiedEmail = (email) => Boolean(one("SELECT 1 FROM users WHERE email=? AND email_verified_at IS NOT NULL", (email || "").toLowerCase()));
const isAdmin = (email) => adminListed(email) && verifiedEmail(email);
const entitlement = (email) => one("SELECT * FROM entitlements WHERE email=?", (email || "").toLowerCase());
// Acesso ativo: status ativo e, se for passe, ainda dentro do prazo.
const activeEnt = (e) => e?.status === "active" && (!e.expires_at || e.expires_at > sqlTime(new Date()));
// Pro = sem cobrança configurada (uso pessoal), admin ou acesso ativo. Os demais usam o plano grátis.
const isPro = (email) => !ACCESS_CONTROL || isAdmin(email) || (activeEnt(entitlement(email)) && verifiedEmail(email));
// days: passe (soma ao prazo que ainda resta); sem days: acesso sem prazo (admin, convite, assinatura antiga).
function grant(email, source, customer = null, { days = null, paymentIntent = null } = {}) {
  const cur = entitlement(email);
  const expires = days ? sqlTime(extendFrom(activeEnt(cur) ? cur.expires_at : null, days)) : null;
  run(`INSERT INTO entitlements(email,status,source,stripe_customer,expires_at,payment_intent,pass_days) VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(email) DO UPDATE SET status='active', source=excluded.source,
       stripe_customer=COALESCE(excluded.stripe_customer, stripe_customer), expires_at=excluded.expires_at,
       payment_intent=COALESCE(excluded.payment_intent, payment_intent), pass_days=COALESCE(excluded.pass_days, pass_days), updated_at=datetime('now')`,
  email.toLowerCase(), "active", source, customer, expires, paymentIntent, days);
}
const revoke = (email, status = "canceled") => run("UPDATE entitlements SET status=?, updated_at=datetime('now') WHERE email=?", status, email.toLowerCase());

app.get("/api/config", (req, res) => res.json({
  inviteRequired: INVITE_CODES.length > 0 && !PASSES.length, paymentLink: BUY_LINK, passes: publicPasses(), priceLabel: PRICE_LABEL || (PASSES.length ? `a partir de ${PASSES.reduce((a, b) => (cents(a.price) <= cents(b.price) ? a : b)).price}` : ""), contactEmail: CONTACT_EMAIL, legalName: process.env.LEGAL_NAME || "", legalAddress: process.env.LEGAL_ADDRESS || "",
  freeCredits: FREE_CREDITS, billing: ACCESS_CONTROL, mail: mailEnabled,
}));

// Webhook do Stripe: corpo bruto para conferir a assinatura (HMAC-SHA256).
app.post("/api/stripe/webhook", express.raw({ type: "*/*", limit: "1mb" }), (req, res) => {
  if (!STRIPE_WEBHOOK_SECRET) return res.status(404).json({ error: "Stripe não configurado" });
  const payload = req.body.toString("utf8");
  if (!verifyStripeSignature(payload, req.headers["stripe-signature"], STRIPE_WEBHOOK_SECRET)) return res.status(400).json({ error: "Assinatura inválida" });
  const event = JSON.parse(payload);
  // Cada aviso vale uma vez (o Stripe reenvia quando não recebe resposta a tempo).
  if (event.id && run("INSERT OR IGNORE INTO stripe_events(id) VALUES(?)", event.id).changes === 0) return res.json({ received: true, duplicate: true });
  const o = event.data?.object || {};
  const byCustomer = (c) => c && one("SELECT email FROM entitlements WHERE stripe_customer=?", c)?.email;
  if (event.type === "checkout.session.completed") {
    const paid = o.payment_status === "paid" || o.payment_status === "no_payment_required";
    // Quem comprou: a referência do link (u<id>d<dias>) aponta a conta, mesmo que o e-mail do pagamento seja outro.
    const ref = parseRef(o.client_reference_id);
    const user = ref && one("SELECT email FROM users WHERE id=?", ref.userId);
    const email = user?.email || o.customer_details?.email || o.customer_email;
    if (email && paid) {
      if (o.mode === "subscription") grant(email, "stripe", o.customer || null); // assinatura antiga: sem prazo
      else {
        const byAmount = PASSES.find((p) => cents(p.price) === o.amount_total)?.days;
        const days = ref?.days && PASSES.some((p) => p.days === ref.days) ? ref.days : byAmount || PASSES.find((p) => p.best)?.days || 30;
        grant(email, "stripe", o.customer || null, { days, paymentIntent: o.payment_intent || null });
      }
    }
  } else if (event.type === "charge.refunded" || event.type === "charge.dispute.created") {
    // Reembolso (total ou parcial) ou contestação: o passe termina na hora.
    const pi = o.payment_intent;
    const e = pi && one("SELECT email FROM entitlements WHERE payment_intent=?", pi);
    if (e) revoke(e.email, event.type === "charge.refunded" ? "refunded" : "disputed");
  } else if (event.type === "invoice.paid") {
    const email = o.customer_email || byCustomer(o.customer);
    if (email) grant(email, "stripe", o.customer || null);
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const email = byCustomer(o.customer);
    if (email) (event.type === "customer.subscription.updated" && ["active", "trialing"].includes(o.status) ? grant(email, "stripe") : revoke(email));
  }
  console.log(`stripe: ${event.type}`);
  res.json({ received: true });
});

// JSON comum até 2 MB; upload de CV (base64) até 12 MB.
const jsonSmall = express.json({ limit: "2mb" }), jsonLarge = express.json({ limit: "12mb" });
app.use((req, res, next) => (["/api/profile/import-file", "/api/account/import-local"].includes(req.path) ? jsonLarge : jsonSmall)(req, res, next));

// Limite de tentativas de login/cadastro por IP (contra força bruta).
const attempts = new Map();
function rateLimit(req, res, next) {
  const now = Date.now(), key = req.ip;
  const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60_000);
  if (a.length >= 20) return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos." });
  a.push(now); attempts.set(key, a);
  if (attempts.size > 10_000) attempts.clear();
  next();
}
const STATUSES = ["draft", "ready", "applied", "screening", "interview", "offer", "hired", "rejected", "ghosted", "withdrawn"];
const RESPONDED = ["screening", "interview", "offer", "hired", "rejected"];

// ---------- Auth ----------
const hash = (pw, salt = crypto.randomBytes(16).toString("hex")) =>
  `${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
const verify = (pw, stored) => {
  const [salt, h] = stored.split(":");
  return crypto.timingSafeEqual(Buffer.from(h, "hex"), crypto.scryptSync(pw, salt, 64));
};
const cookie = (req, name) => (req.headers.cookie || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  run("DELETE FROM sessions WHERE expires_at < datetime('now')");
  run("INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,datetime('now','+30 days'))", token, userId);
  const secure = PROD ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure}`);
}
// Só sessão (perfil da conta, pagamento, exportar/excluir).
function session(req, res, next) {
  const s = one("SELECT u.id, u.email, u.name, u.credits_used FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at > datetime('now')", cookie(req, "sid") || "");
  if (!s) return res.status(401).json({ error: "Faça login" });
  req.uid = s.id; req.user = s;
  next();
}
// Todas as contas entram; o que o plano grátis limita é checado em cada recurso (quota()).
const auth = session;
const admin = (req, res, next) => session(req, res, () => (isAdmin(req.user.email) ? next() : res.status(403).json({ error: "Só administradores" })));
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: e.status ? e.message : "Erro interno. Tente de novo.", ...(e.upgrade ? { upgrade: true, paymentLink: BUY_LINK } : {}) });
});
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const upgradeErr = () => Object.assign(bad(`Você usou as ${FREE_CREDITS} candidaturas completas do plano grátis. Assine o Pro para continuar preparando CVs e cartas sem limite.`, 402), { upgrade: true });
function planOf(user) {
  const e = entitlement(user.email);
  const used = one("SELECT credits_used FROM users WHERE id=?", user.id)?.credits_used ?? 0;
  const pro = isPro(user.email);
  return {
    tier: pro ? "pro" : "free", status: e?.status || null, source: isAdmin(user.email) ? "admin" : e?.source || (ACCESS_CONTROL ? null : "open"),
    passUntil: pro && !isAdmin(user.email) && e?.expires_at ? e.expires_at.replace(" ", "T") + "Z" : null,
    expiredAt: !pro && e?.status === "active" && e.expires_at ? e.expires_at.replace(" ", "T") + "Z" : null,
    freeCredits: FREE_CREDITS, creditsUsed: used, creditsLeft: pro ? null : Math.max(0, FREE_CREDITS - used),
  };
}

app.post("/api/auth/register", rateLimit, wrap((req, res) => {
  const { email, password, name, invite, adminToken } = req.body || {};
  const mail = (email || "").toLowerCase().trim();
  const validInvite = INVITE_CODES.includes((invite || "").trim());
  // Sem link de pagamento, o cadastro exige código (ou e-mail já liberado/admin).
  if (INVITE_CODES.length && !PASSES.length && !validInvite && !hasAccessByEmail(mail)) throw bad("Código de acesso inválido", 403);
  if (!/^\S+@\S+\.\S+$/.test(mail) || (password || "").length < 8 || !name?.trim()) throw bad("Nome, e-mail válido e senha com 8+ caracteres");
  if (one("SELECT 1 FROM users WHERE email=?", mail)) throw bad("E-mail já cadastrado");
  const { lastInsertRowid } = run("INSERT INTO users(email,name,password_hash) VALUES(?,?,?)", mail, name.trim(), hash(password));
  run("INSERT INTO profiles(user_id,data) VALUES(?,?)", lastInsertRowid, JSON.stringify(emptyProfile(name.trim(), mail)));
  if (validInvite) grant(mail, "invite");
  startSession(res, lastInsertRowid);
  const site = appUrl() || origin(req);
  // Sem e-mail configurado não há como confirmar: a conta já nasce confirmada (e os envios ficam desligados).
  // Exceção: e-mail da lista de admin sem SMTP só nasce confirmado com o ADMIN_SETUP_TOKEN (senão quem cadastrasse
  // primeiro o e-mail do dono viraria admin).
  const adminOk = !adminListed(mail) || (process.env.ADMIN_SETUP_TOKEN && String(adminToken || "") === process.env.ADMIN_SETUP_TOKEN);
  if (!mailEnabled && adminOk) run("UPDATE users SET email_verified_at=datetime('now') WHERE id=?", lastInsertRowid);
  else sendVerify({ id: lastInsertRowid, email: mail, name: name.trim() }, site);
  sendMail({ to: mail, subject: "Bem-vindo ao StampWise", html: mailLayout(`Bem-vindo, ${name.trim().split(" ")[0]}!`,
    `<p>Sua conta está pronta. Em 3 passos você chega ao primeiro CV sob medida:</p><ol><li>Envie seu CV (ou comece do zero).</li><li>Diga seu visto e as vagas que procura.</li><li>Ligue o <b>piloto automático</b>: ele busca vagas todo dia e deixa CV e carta prontos.</li></ol>`,
    { url: site + "/#/start", label: "Montar meu perfil" }) });
  res.json({ ok: true });
}));
const origin = (req) => `${req.protocol}://${req.get("host")}`;
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");

// Recuperar senha: link com código de uso único, válido por 1 hora. A resposta é sempre igual
// (não revela se o e-mail tem conta).
app.post("/api/auth/forgot", rateLimit, wrap(async (req, res) => {
  if (!mailEnabled) throw bad("A recuperação por e-mail não está ligada neste site. Fale com o suporte.", 503);
  const u = one("SELECT id,name,email FROM users WHERE email=?", String(req.body?.email || "").toLowerCase().trim());
  if (u) {
    const token = crypto.randomBytes(24).toString("base64url");
    run("DELETE FROM password_resets WHERE user_id=? OR expires_at < datetime('now')", u.id);
    run("INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES(?,?,datetime('now','+1 hour'))", sha(token), u.id);
    await sendMail({ to: u.email, subject: "Redefinir sua senha do StampWise", html: mailLayout("Vamos criar uma senha nova",
      `<p>Oi, ${mailEsc(u.name.split(" ")[0])}. Alguém (provavelmente você) pediu para redefinir a senha. O link vale por 1 hora e só funciona uma vez.</p><p>Se não foi você, ignore este e-mail: nada muda.</p>`,
      { url: `${appUrl() || origin(req)}/#/nova-senha/${token}`, label: "Criar senha nova" }) });
  }
  res.json({ ok: true });
}));
app.post("/api/auth/reset", rateLimit, wrap((req, res) => {
  const { token = "", password = "" } = req.body || {};
  if (password.length < 8) throw bad("A senha precisa de pelo menos 8 caracteres");
  const r = one("SELECT * FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at > datetime('now')", sha(String(token)));
  if (!r) throw bad("Este link expirou ou já foi usado. Peça um novo em “Esqueceu a senha?”.", 410);
  run("UPDATE password_resets SET used_at=datetime('now') WHERE token_hash=?", r.token_hash);
  run("UPDATE users SET password_hash=? WHERE id=?", hash(password), r.user_id);
  run("DELETE FROM sessions WHERE user_id=?", r.user_id); // sai de todos os aparelhos
  startSession(res, r.user_id);
  res.json({ ok: true });
}));
if (process.env.NODE_ENV === "test") app.get("/api/test/outbox", (req, res) => res.json(outbox));

// ---------- Confirmação do e-mail da conta ----------
// Link de uso único, válido por 3 dias. Envio automático de candidaturas e alertas pedem e-mail confirmado.
function sendVerify(u, site) {
  const t = newToken();
  run("DELETE FROM email_tokens WHERE user_id=? AND kind='verify'", u.id);
  run("INSERT INTO email_tokens(token_hash,user_id,kind,expires_at) VALUES(?,?,'verify',datetime('now','+3 days'))", sha(t), u.id);
  return sendMail({ to: u.email, subject: "Confirme seu e-mail no StampWise", html: mailLayout("Confirme seu e-mail",
    `<p>Oi, ${mailEsc(String(u.name || "").split(" ")[0])}. Falta só confirmar que este e-mail é seu. Assim podemos enviar candidaturas em seu nome e avisar sobre vagas novas, só quando você pedir.</p><p>O link vale por 3 dias. Se você não criou uma conta no StampWise, ignore este e-mail.</p>`,
    { url: `${site}/api/auth/verify?t=${t}`, label: "Confirmar meu e-mail" }) });
}
app.get("/api/auth/verify", (req, res) => {
  const r = one("SELECT * FROM email_tokens WHERE token_hash=? AND kind='verify' AND expires_at > datetime('now')", sha(String(req.query.t || "")));
  if (!r) return res.status(410).send(notice("Link expirado", "Este link de confirmação expirou ou já foi usado. Entre no app e peça um novo em Conta."));
  run("UPDATE users SET email_verified_at=COALESCE(email_verified_at, datetime('now')) WHERE id=?", r.user_id);
  run("DELETE FROM email_tokens WHERE token_hash=?", r.token_hash);
  // Alertas criados antes de confirmar a conta (mesmo e-mail) ficam ativos.
  run("UPDATE job_alerts SET verified_at=COALESCE(verified_at, datetime('now')) WHERE user_id=?", r.user_id);
  res.redirect(303, "/#/account/confirmado");
});
app.post("/api/auth/resend-verify", rateLimit, session, wrap(async (req, res) => {
  if (!mailEnabled) throw bad("O envio de e-mails não está ligado neste site.", 503);
  const u = one("SELECT id,email,name,email_verified_at FROM users WHERE id=?", req.uid);
  if (u.email_verified_at) return res.json({ ok: true, already: true });
  await sendVerify(u, appUrl() || origin(req));
  res.json({ ok: true });
}));
// Página simples para quem chega por um link de e-mail (confirmar, descadastrar).
function notice(title, text, action = "") {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${mailEsc(title)} — StampWise</title>
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/styles.css"></head><body><main class="doc" style="max-width:560px;margin:40px auto;padding:36px 28px">
<p class="eyebrow">StampWise</p><h1 style="font-size:32px;margin:6px 0 12px">${mailEsc(title)}</h1><p>${text}</p>${action}<p style="margin-top:22px"><a class="btn" href="/">Abrir o StampWise</a></p></main></body></html>`;
}

// ---------- Alertas de vagas por e-mail ----------
// Opcional e seguro: confirmação por e-mail (dupla), no máximo 5 alertas por e-mail, um resumo por dia só quando há
// vaga nova, e descadastro em 1 clique em todo e-mail (com o cabeçalho List-Unsubscribe que Gmail e Outlook entendem).
const hmacSecret = (() => {
  let v = one("SELECT v FROM settings WHERE k='hmac'")?.v;
  if (!v) { v = crypto.randomBytes(32).toString("hex"); run("INSERT OR IGNORE INTO settings(k,v) VALUES('hmac',?)", v); v = one("SELECT v FROM settings WHERE k='hmac'").v; }
  return v;
})();
const alertTok = (kind, id) => `${id}.${crypto.createHmac("sha256", hmacSecret).update(`${kind}:${id}`).digest("base64url").slice(0, 22)}`;
const alertFromTok = (kind, t) => {
  const id = Number(String(t || "").split(".")[0]);
  const want = id ? alertTok(kind, id) : "";
  return id && want.length === String(t).length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(String(t))) ? one("SELECT * FROM job_alerts WHERE id=?", id) : null;
};
// A versão do navegador (GitHub Pages) também pode criar alertas: liberado só para as origens listadas.
const ALERT_ORIGINS = list(process.env.ALERT_ORIGINS || "https://lizebio.github.io");
const cors = (req, res, next) => {
  const o = req.get("origin");
  if (o && ALERT_ORIGINS.includes(o)) { res.setHeader("Access-Control-Allow-Origin", o); res.setHeader("Vary", "Origin"); res.setHeader("Access-Control-Allow-Headers", "Content-Type"); res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS"); }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
};
const userFromCookie = (req) => one("SELECT u.id, u.email, u.email_verified_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at > datetime('now')", cookie(req, "sid") || "");
async function sendAlertConfirm(a, site) {
  return sendMail({ to: a.email, subject: "Confirme seu alerta de vagas", html: mailLayout("Confirme seu alerta de vagas",
    `<p>Você pediu para receber por e-mail as vagas novas de <b>${mailEsc(a.keywords)}</b>${a.location ? ` em <b>${mailEsc(a.location)}</b>` : " na Irlanda"}.</p><p>Confirme para começar. Mandamos no máximo um e-mail por dia, só quando houver vaga nova, e todo e-mail tem um link para parar. Se não foi você, ignore: sem confirmação, nada é enviado.</p>`,
    { url: `${site}/api/alerts/confirm?t=${alertTok("confirm", a.id)}`, label: "Confirmar alerta" }) });
}
app.options("/api/alerts", cors);
app.post("/api/alerts", cors, rateLimit, wrap(async (req, res) => {
  if (!mailEnabled) throw bad("Os alertas por e-mail não estão ligados neste site.", 503);
  const me = userFromCookie(req);
  const email = cleanEmail(req.body?.email || me?.email);
  if (!EMAIL_RE.test(email) || RESERVED_TLD.test(email) && realMail) throw bad("Informe um e-mail válido");
  const { keywords, location } = normAlert(req.body || {});
  if (!keywords) throw bad("Diga que vagas você quer receber (ex.: barista, customer service)");
  if (one("SELECT COUNT(*) n FROM job_alerts WHERE email=? AND unsub_at IS NULL", email).n >= 5 && !one("SELECT 1 FROM job_alerts WHERE email=? AND keywords=? AND location=?", email, keywords, location)) throw bad("Limite de 5 alertas por e-mail. Apague um para criar outro.");
  const mine = me && me.email === email;
  run(`INSERT INTO job_alerts(user_id,email,keywords,location) VALUES(?,?,?,?)
       ON CONFLICT(email,keywords,location) DO UPDATE SET unsub_at=NULL, user_id=COALESCE(excluded.user_id, user_id)`, mine ? me.id : null, email, keywords, location);
  const a = one("SELECT * FROM job_alerts WHERE email=? AND keywords=? AND location=?", email, keywords, location);
  // O dono da conta com e-mail confirmado não precisa confirmar de novo.
  if (mine && me.email_verified_at) run("UPDATE job_alerts SET verified_at=COALESCE(verified_at, datetime('now')) WHERE id=?", a.id);
  else if (!a.verified_at) await sendAlertConfirm(a, appUrl() || origin(req));
  const fresh = one("SELECT * FROM job_alerts WHERE id=?", a.id);
  res.json({ ok: true, id: a.id, confirmed: !!fresh.verified_at, pending: !fresh.verified_at });
}));
app.get("/api/alerts/confirm", (req, res) => {
  const a = alertFromTok("confirm", req.query.t);
  if (!a) return res.status(410).send(notice("Link inválido", "Este link de confirmação não é válido. Crie o alerta de novo no StampWise."));
  run("UPDATE job_alerts SET verified_at=COALESCE(verified_at, datetime('now')), unsub_at=NULL WHERE id=?", a.id);
  res.send(notice("Alerta confirmado", `Você vai receber as vagas novas de <b>${mailEsc(a.keywords)}</b>${a.location ? ` em <b>${mailEsc(a.location)}</b>` : ""}, no máximo uma vez por dia. Para parar, use o link no fim de qualquer e-mail.`));
});
// Descadastro: a página pede um clique (robôs que abrem links não descadastram ninguém); o POST é o "1 clique" do Gmail.
app.get("/api/alerts/unsubscribe", (req, res) => {
  const a = alertFromTok("unsub", req.query.t);
  if (!a) return res.status(410).send(notice("Link inválido", "Este link não é válido."));
  res.send(notice("Parar este alerta?", `Alerta de <b>${mailEsc(a.keywords)}</b>${a.location ? ` em ${mailEsc(a.location)}` : ""} para ${mailEsc(a.email)}.`,
    `<form method="post"><button class="btn primary">Parar de receber</button></form>`));
});
app.post("/api/alerts/unsubscribe", express.urlencoded({ extended: false }), (req, res) => {
  const a = alertFromTok("unsub", req.query.t);
  if (!a) return res.status(410).send(notice("Link inválido", "Este link não é válido."));
  run("UPDATE job_alerts SET unsub_at=datetime('now') WHERE id=?", a.id);
  res.send(notice("Pronto, alerta desligado", "Você não vai mais receber este alerta. Os outros alertas (se houver) continuam."));
});
app.get("/api/alerts/mine", auth, (req, res) => {
  const u = one("SELECT email FROM users WHERE id=?", req.uid);
  res.json(all("SELECT id,email,keywords,location,verified_at,last_sent_at,created_at FROM job_alerts WHERE (user_id=? OR email=?) AND unsub_at IS NULL ORDER BY id DESC", req.uid, u.email));
});
app.delete("/api/alerts/:id", auth, wrap((req, res) => {
  const u = one("SELECT email FROM users WHERE id=?", req.uid);
  const r = run("UPDATE job_alerts SET unsub_at=datetime('now') WHERE id=? AND (user_id=? OR email=?)", req.params.id, req.uid, u.email);
  if (!r.changes) throw bad("Alerta não encontrado", 404);
  res.json({ ok: true });
}));
// Uma vez por dia (por alerta): só vagas novas, até 10 por e-mail.
async function alertsTick({ force = false } = {}) {
  if (!mailEnabled) return 0;
  const due = all(`SELECT * FROM job_alerts WHERE verified_at IS NOT NULL AND unsub_at IS NULL
                   AND (last_sent_at IS NULL OR last_sent_at < datetime('now', ?)) ORDER BY last_sent_at LIMIT 200`, force ? "+1 minute" : "-20 hours");
  if (!due.length) return 0;
  const jobs = await feedJobs().catch(() => []);
  if (!jobs.length) return 0;
  const site = appUrl();
  let n = 0;
  for (const a of due) {
    const sentIds = JSON.parse(a.sent_ids || "[]");
    const fresh = pickNew(searchFeed(jobs, { keywords: a.keywords, location: a.location, limit: 60 }), sentIds);
    run("UPDATE job_alerts SET last_sent_at=datetime('now') WHERE id=?", a.id);
    if (!fresh.length) continue;
    const unsub = `${site || ""}/api/alerts/unsubscribe?t=${alertTok("unsub", a.id)}`;
    const li = (j) => `<li style="margin-bottom:10px"><a href="${mailEsc(j.url)}" style="color:#1d5439;font-weight:700">${mailEsc(j.title)}</a><br><span style="font-size:13px">${mailEsc(j.company)} · ${mailEsc(j.location || "Ireland")}</span></li>`;
    const ok = await sendMail({
      to: a.email, subject: `${fresh.length} vaga${fresh.length > 1 ? "s" : ""} nova${fresh.length > 1 ? "s" : ""}: ${a.keywords}${a.location ? ` em ${a.location}` : ""}`.slice(0, 120),
      headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      html: mailLayout(`Vagas novas de ${a.keywords}`, `<ul style="padding-left:18px">${fresh.map(li).join("")}</ul>
        <p>No StampWise, cada vaga vira um CV e uma carta sob medida em segundos.</p>
        <p style="font-size:12px;color:#6b675b">Você recebe este alerta porque pediu e confirmou. <a href="${mailEsc(unsub)}" style="color:#6b675b">Parar este alerta</a>.</p>`,
      site ? { url: `${site}/#/search`, label: "Abrir no StampWise" } : null),
    });
    if (ok) { run("UPDATE job_alerts SET sent_ids=? WHERE id=?", JSON.stringify([...fresh.map((j) => j.id), ...sentIds].slice(0, 500)), a.id); n++; }
  }
  return n;
}
if (process.env.NODE_ENV === "test") app.post("/api/test/alerts-tick", wrap(async (req, res) => res.json({ sent: await alertsTick({ force: true }) })));

// ---------- Respostas das empresas ----------
// Com INBOUND_DOMAIN e INBOUND_SECRET, cada candidatura enviada por e-mail leva um endereço de resposta próprio.
// O provedor de e-mail (Postmark, Mailgun, SendGrid…) entrega a resposta em /api/inbound/email/<INBOUND_SECRET>:
// o quadro é atualizado (entrevista, recusa…) e a mensagem é repassada na hora para o e-mail do candidato.
const INBOUND_DOMAIN = (process.env.INBOUND_DOMAIN || "").toLowerCase();
const INBOUND_SECRET = process.env.INBOUND_SECRET || "";
const inboundOn = () => Boolean(INBOUND_DOMAIN && INBOUND_SECRET && mailEnabled);
const STATUS_PT = { screening: "em análise", interview: "entrevista", offer: "proposta", rejected: "não seguiu" };
app.post("/api/inbound/email/:secret", express.urlencoded({ extended: true, limit: "5mb" }), express.json({ limit: "5mb" }), wrap(async (req, res) => {
  if (!inboundOn() || req.params.secret.length !== INBOUND_SECRET.length || !crypto.timingSafeEqual(Buffer.from(req.params.secret), Buffer.from(INBOUND_SECRET))) return res.status(404).end();
  const m = parseInbound(req.body || {});
  const appId = parseAlias(m.to, hmacSecret, INBOUND_DOMAIN);
  const a = appId && one(`SELECT a.*, j.title, j.company, u.email AS user_email, u.name AS user_name FROM applications a
                          JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.user_id WHERE a.id=?`, appId);
  if (!a) return res.json({ ok: true, ignored: true }); // 200: o provedor não reenvia
  const c = classifyReply(m.subject, m.text);
  const to = nextStatus(a.status, c.status);
  if (c.kind !== "auto") {
    run("UPDATE applications SET reply_count=reply_count+1, responded_at=COALESCE(responded_at, datetime('now')), updated_at=datetime('now') WHERE id=?", a.id);
    if (to) run("UPDATE applications SET status=? WHERE id=?", to, a.id);
  }
  logEvent(a.id, "reply", `Resposta de ${String(m.from).slice(0, 120)}: “${String(m.subject).slice(0, 120)}”${to ? ` → ${STATUS_PT[to] || to}` : ""}`);
  const senderAddr = (String(m.from).match(/<([^>]+)>/)?.[1] || String(m.from)).trim();
  await sendMail({
    to: a.user_email, replyTo: EMAIL_RE.test(senderAddr.toLowerCase()) ? senderAddr : undefined,
    subject: `${c.kind === "interview" ? "[Entrevista] " : c.kind === "rejected" ? "" : ""}${m.subject || `Resposta sobre ${a.title}`}`.slice(0, 200),
    html: mailLayout(c.kind === "interview" ? "Pedido de entrevista!" : c.kind === "offer" ? "Uma proposta chegou!" : "A empresa respondeu",
      `<p><b>${mailEsc(a.company || "A empresa")}</b> respondeu sobre <b>${mailEsc(a.title)}</b>${to ? ` (no quadro: ${STATUS_PT[to] || to})` : ""}. Responda direto a este e-mail: a resposta vai para quem escreveu.</p>
       <div style="border-left:3px solid #d8d0bd;padding:4px 0 4px 14px;margin:16px 0;white-space:pre-wrap;font-size:14px">${mailEsc(m.text.slice(0, 6000))}</div>`,
      appUrl() ? { url: `${appUrl()}/#/pipeline`, label: "Ver no quadro" } : null),
  });
  res.json({ ok: true, application: a.id, status: to || a.status, kind: c.kind });
}));
// Link de vaga: só http(s). "javascript:", "data:" e outros esquemas viram null; sem esquema ganha https://.
const cleanJobUrl = (u) => { const s = String(u || "").trim(); if (!s) return null; if (/^https?:\/\//i.test(s)) return s; return /^[a-z][a-z0-9+.-]*:/i.test(s) ? null : "https://" + s; };
const hasAccessByEmail = (mail) => adminListed(mail) || activeEnt(entitlement(mail));
app.post("/api/auth/login", rateLimit, wrap((req, res) => {
  const { email, password } = req.body || {};
  const u = one("SELECT * FROM users WHERE email=?", (email || "").toLowerCase().trim());
  if (!u || !verify(password || "", u.password_hash)) throw bad("E-mail ou senha incorretos", 401);
  startSession(res, u.id);
  res.json({ ok: true });
}));
app.post("/api/auth/logout", (req, res) => {
  run("DELETE FROM sessions WHERE token=?", cookie(req, "sid") || "");
  res.setHeader("Set-Cookie", "sid=; Path=/; Max-Age=0");
  res.json({ ok: true });
});
// Visitante sem login: responde 204 em vez de 401 (sem erro vermelho no console de quem só abriu o site).
app.get("/api/me", (req, res, next) => {
  if (req.query.soft === undefined || cookie(req, "sid")) return next();
  res.status(204).end();
}, session, (req, res) => {
  const e = entitlement(req.user.email);
  res.json({
    ...req.user, aiEnabled: ai.aiEnabled, ghostDays: GHOST_DAYS, followupDays: FOLLOWUP_DAYS,
    hasAccess: true, pro: isPro(req.user.email), isAdmin: isAdmin(req.user.email), plan: planOf(req.user), entitlement: e ? { status: e.status, source: e.source } : null,
    paymentLink: BUY_LINK, passes: publicPasses(), priceLabel: PRICE_LABEL, billing: ACCESS_CONTROL, mail: mailEnabled,
    emailVerified: Boolean(one("SELECT email_verified_at FROM users WHERE id=?", req.uid)?.email_verified_at), replyTracking: inboundOn(),
    newJobs: newJobsCount(req.uid),
  });
});
const newJobsCount = (uid) => one(`SELECT COUNT(*) n FROM jobs j WHERE j.user_id=? AND j.kind='job' AND j.created_at > COALESCE((SELECT jobs_seen_at FROM users WHERE id=?), '')
  AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id=j.id)`, uid, uid).n;
app.post("/api/jobs/seen", session, (req, res) => { run("UPDATE users SET jobs_seen_at=datetime('now') WHERE id=?", req.uid); res.json({ ok: true }); });

// ---------- Conta (GDPR: exportar e excluir) ----------
app.post("/api/account/password", session, rateLimit, wrap((req, res) => {
  const { current, password } = req.body || {};
  const u = one("SELECT password_hash FROM users WHERE id=?", req.uid);
  if (!verify(current || "", u.password_hash)) throw bad("Senha atual incorreta", 403);
  if ((password || "").length < 8) throw bad("A nova senha precisa de 8+ caracteres");
  run("UPDATE users SET password_hash=? WHERE id=?", hash(password), req.uid);
  run("DELETE FROM sessions WHERE user_id=? AND token<>?", req.uid, cookie(req, "sid") || "");
  res.json({ ok: true });
}));
app.get("/api/account/export", session, (req, res) => {
  const apps = all("SELECT * FROM applications WHERE user_id=?", req.uid);
  const data = {
    exported_at: new Date().toISOString(),
    account: one("SELECT email,name,created_at,email_verified_at FROM users WHERE id=?", req.uid),
    profile: getProfile(req.uid),
    jobs: all("SELECT * FROM jobs WHERE user_id=?", req.uid),
    applications: apps,
    events: apps.length ? all(`SELECT * FROM events WHERE application_id IN (${apps.map(() => "?").join(",")})`, ...apps.map((a) => a.id)) : [],
    job_alerts: all("SELECT email,keywords,location,verified_at,unsub_at,last_sent_at,created_at FROM job_alerts WHERE user_id=? OR email=(SELECT email FROM users WHERE id=?)", req.uid, req.uid),
  };
  res.setHeader("Content-Disposition", `attachment; filename="stampwise-dados-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(data);
});
// Traz os dados da versão gratuita do navegador (backup JSON do GitHub Pages) para a conta.
app.post("/api/account/import-local", session, wrap((req, res) => {
  const d = req.body?.data;
  if (!d?.profile || !Array.isArray(d.jobs) || !Array.isArray(d.applications)) throw bad("Arquivo de backup inválido");
  const cur = getProfile(req.uid);
  const empty = !cur.experience?.length && !cur.skills?.length;
  if (empty) run("UPDATE profiles SET data=?, updated_at=datetime('now') WHERE user_id=?", JSON.stringify({ ...d.profile, personal: { ...d.profile.personal, email: d.profile.personal?.email || req.user.email } }), req.uid);
  const jobIds = new Map(); let jobs = 0, apps = 0;
  for (const j of d.jobs.slice(0, 2000)) {
    const saved = saveJob(req.uid, j.kind === "freelance" ? "freelance" : "job", { ...j, source: "import", external_id: j.external_id || `import-${j.id}` }, getProfile(req.uid));
    jobIds.set(j.id, saved.id); jobs++;
  }
  for (const a of d.applications.slice(0, 2000)) {
    const jobId = jobIds.get(a.job_id);
    if (!jobId || one("SELECT 1 FROM applications WHERE job_id=?", jobId)) continue;
    const st = STATUSES.includes(a.status) ? a.status : "ready";
    const sql = (v) => (v ? new Date(v).toISOString().replace("T", " ").slice(0, 19) : null);
    const { lastInsertRowid } = run(`INSERT INTO applications(user_id,job_id,status,cv_data,cover_letter,notes,ai_mode,prep,applied_at,responded_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, req.uid, jobId, st, a.cv_data ? JSON.stringify(a.cv_data) : null, a.cover_letter ? JSON.stringify(a.cover_letter) : null,
      a.notes || "", a.ai_mode || null, a.prep ? JSON.stringify(a.prep) : null, sql(a.applied_at), sql(a.responded_at));
    for (const ev of (d.events || []).filter((e) => e.application_id === a.id)) logEvent(lastInsertRowid, ev.type, ev.detail);
    apps++;
  }
  res.json({ ok: true, profile: empty, jobs, applications: apps });
}));
app.delete("/api/account", session, wrap((req, res) => {
  const u = one("SELECT password_hash, email FROM users WHERE id=?", req.uid);
  if (!verify(req.body?.password || "", u.password_hash)) throw bad("Senha incorreta", 403);
  run("DELETE FROM job_alerts WHERE user_id=? OR email=?", req.uid, u.email);
  run("DELETE FROM users WHERE id=?", req.uid); // cascata: sessões, perfil, vagas, candidaturas, eventos
  res.setHeader("Set-Cookie", "sid=; Path=/; Max-Age=0");
  res.json({ ok: true });
}));

// ---------- Administração ----------
app.get("/api/admin/users", admin, (req, res) => {
  const users = all(`SELECT u.id, u.email, u.name, u.created_at, u.credits_used,
    (SELECT COUNT(*) FROM applications a WHERE a.user_id=u.id AND a.applied_at IS NOT NULL) AS applied,
    (SELECT COUNT(*) FROM applications a WHERE a.user_id=u.id) AS prepared,
    (SELECT MAX(s.expires_at) FROM sessions s WHERE s.user_id=u.id) AS last_session
    FROM users u ORDER BY u.created_at DESC`);
  const ents = Object.fromEntries(all("SELECT * FROM entitlements").map((e) => [e.email, e]));
  const pending = all("SELECT * FROM entitlements WHERE email NOT IN (SELECT email FROM users)");
  res.json({
    accessControl: ACCESS_CONTROL,
    users: users.map((u) => ({ ...u, isAdmin: isAdmin(u.email), access: isPro(u.email), entitlement: ents[u.email] || null })),
    pendingEntitlements: pending, freeCredits: FREE_CREDITS,
    totals: { users: users.length, active: users.filter((u) => isPro(u.email)).length, applied: users.reduce((n, u) => n + u.applied, 0),
      prepared: users.reduce((n, u) => n + u.prepared, 0), freeOut: users.filter((u) => !isPro(u.email) && u.credits_used >= FREE_CREDITS).length },
  });
});
app.post("/api/admin/grant", admin, wrap((req, res) => {
  const email = (req.body?.email || "").toLowerCase().trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw bad("E-mail inválido");
  const days = Math.round(Number(req.body?.days) || 0);
  grant(email, "manual", null, days > 0 ? { days } : {}); res.json({ ok: true });
}));
app.post("/api/admin/revoke", admin, wrap((req, res) => {
  const email = (req.body?.email || "").toLowerCase().trim();
  if (!entitlement(email)) run("INSERT INTO entitlements(email,status,source) VALUES(?, 'canceled', 'manual')", email); else revoke(email);
  res.json({ ok: true });
}));
app.post("/api/admin/reset-password", admin, wrap((req, res) => {
  const email = (req.body?.email || "").toLowerCase().trim();
  const u = one("SELECT id FROM users WHERE email=?", email);
  if (!u) throw bad("Usuário não encontrado", 404);
  const temp = crypto.randomBytes(6).toString("base64url");
  run("UPDATE users SET password_hash=? WHERE id=?", hash(temp), u.id);
  run("DELETE FROM sessions WHERE user_id=?", u.id);
  res.json({ ok: true, tempPassword: temp });
}));

// ---------- Perfil mestre ----------
function emptyProfile(name = "", email = "") {
  return {
    personal: { name, headline: "", email, phone: "", location: "Dublin, Ireland", linkedin: "", github: "", website: "" },
    ireland: { visaStatus: "", availableFrom: "", counties: ["Dublin"], remoteOk: true },
    targetRoles: [], summary: "", skills: [], experience: [], education: [], projects: [],
    certifications: [], languages: [{ name: "English", level: "" }, { name: "Portuguese", level: "Native" }],
    knowledgeBank: [],
  };
}
const getProfile = (uid) => JSON.parse(one("SELECT data FROM profiles WHERE user_id=?", uid).data);

app.get("/api/profile", auth, (req, res) => res.json(getProfile(req.uid)));
app.put("/api/profile", auth, (req, res) => {
  run("UPDATE profiles SET data=?, updated_at=datetime('now') WHERE user_id=?", JSON.stringify(req.body), req.uid);
  res.json({ ok: true });
});
async function importText(uid, raw) {
  const text = (raw || "").trim();
  if (text.length < 50) throw bad("Não encontrei texto suficiente no CV. Cole o texto completo.");
  const { profile, mode } = await ai.importCVText(text);
  const cur = getProfile(uid);
  const keep = (v, fallback) => (v === undefined || v === "" || (Array.isArray(v) && !v.length) ? fallback : v);
  const merged = { ...cur };
  const hints = profile.hints || null;
  for (const k of Object.keys(profile)) if (k !== "personal" && k !== "hints" && k !== "_rawText") merged[k] = k === "ireland" ? { ...cur.ireland, ...profile.ireland } : keep(profile[k], cur[k]);
  merged.personal = { ...cur.personal };
  for (const [k, v] of Object.entries(profile.personal || {})) merged.personal[k] = keep(v, cur.personal[k]);
  merged.experience = (merged.experience || []).map((e) => ({ hidden: [], tech: [], bullets: [], ...e }));
  return { profile: merged, mode, chars: text.length, hints };
}
app.post("/api/profile/import", auth, wrap(async (req, res) => res.json(await importText(req.uid, req.body?.text))));
app.post("/api/profile/import-file", auth, wrap(async (req, res) => {
  const { filename = "", data = "" } = req.body || {};
  const buf = Buffer.from(String(data), "base64");
  if (!buf.length) throw bad("Arquivo vazio");
  if (buf.length > 8 * 1024 * 1024) throw bad("Arquivo maior que 8 MB");
  let text;
  try { text = await cvFileToText(buf, filename); }
  catch (e) { if (e.status) throw e; throw bad("Não consegui ler este PDF (pode ser imagem escaneada). Cole o texto do CV."); }
  res.json(await importText(req.uid, text));
}));

// ---------- Vagas ----------
const jobRow = (j) => j && (({ apply_meta, ...x }) => ({ ...x, remote: !!x.remote, match_data: x.match_data ? JSON.parse(x.match_data) : null, apply: apply_meta ? JSON.parse(apply_meta) : null }))(j);

function saveJob(uid, kind, j, profile) {
  const m = ai.heuristicMatch(profile, j);
  const visa = ai.detectVisa(j.description || "");
  run(`INSERT INTO jobs(user_id,kind,source,external_id,title,company,location,url,apply_email,description,salary,remote,visa_sponsorship,posted_at,match_score,match_data,apply_meta)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id,source,external_id) DO UPDATE SET title=excluded.title, description=excluded.description, salary=excluded.salary, apply_meta=COALESCE(excluded.apply_meta, jobs.apply_meta)`,
    uid, kind, j.source, j.external_id || crypto.randomUUID(), j.title || "Sem título", j.company || null, j.location || null, cleanJobUrl(j.url),
    j.apply_email || pickApplyEmail(j.description || "", j.url) || null,
    j.description || "", j.salary || null, j.remote ? 1 : 0, visa, j.posted_at || null, m.match_score, JSON.stringify({ ...m, mode: "heuristic" }),
    j.apply ? JSON.stringify(j.apply) : null);
  return one("SELECT * FROM jobs WHERE user_id=? AND source=? AND external_id=?", uid, j.source, j.external_id);
}

app.get("/api/feed-info", wrap(async (req, res) => res.json((await feedInfo()) || {})));
app.get("/api/sources", auth, (req, res) =>
  res.json(providers.map((p) => ({ id: p.id, label: p.label, kind: p.kind, enabled: p.enabled() }))));

app.post("/api/search", auth, wrap(async (req, res) => {
  const { keywords = "", location = "", kind = "job", sources } = req.body || {};
  if (!keywords.trim()) throw bad("Informe palavras-chave");
  const profile = getProfile(req.uid);
  const chosen = providers.filter((p) => p.kind === kind && p.enabled() && (!sources?.length || sources.includes(p.id)));
  const results = await Promise.allSettled(chosen.map((p) => p.search({ keywords, location })));
  const errors = [];
  const saved = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") { console.error(`busca ${chosen[i].id}:`, r.reason?.message); return errors.push(`Não conseguimos consultar ${chosen[i].label} agora. Mostramos os resultados dos outros sites.`); }
    for (const j of r.value) saved.push(saveJob(req.uid, kind, j, profile));
  });
  const withApp = saved.map((j) => ({ ...jobRow(j), application: one("SELECT id,status FROM applications WHERE job_id=?", j.id) || null }));
  withApp.sort((a, b) => (b.match_score || 0) - (a.match_score || 0));
  res.json({ jobs: withApp, errors });
}));

app.get("/api/jobs", auth, (req, res) => {
  const kind = req.query.kind || "job";
  const rows = all(`SELECT j.*, a.id AS app_id, a.status AS app_status FROM jobs j LEFT JOIN applications a ON a.job_id=j.id
                    WHERE j.user_id=? AND j.kind=? ORDER BY j.match_score DESC, j.created_at DESC LIMIT 500`, req.uid, kind);
  res.json(rows.map((r) => ({ ...jobRow(r), application: r.app_id ? { id: r.app_id, status: r.app_status } : null })));
});
app.get("/api/jobs/:id", auth, (req, res) => {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!j) return res.status(404).json({ error: "Vaga não encontrada" });
  res.json({ ...jobRow(j), application: one("SELECT * FROM applications WHERE job_id=?", j.id) || null });
});
app.post("/api/jobs", auth, wrap(async (req, res) => {
  const b = req.body || {};
  let j;
  if (b.url && !b.description) j = await importFromUrl(b.url);
  else {
    if (!b.title || !b.description) throw bad("Título e descrição são obrigatórios");
    j = { ...b, source: b.source === "extension" ? "extension" : "manual", external_id: crypto.randomUUID() }; // a origem não vem do cliente (só "capturada pela extensão")
  }
  const saved = saveJob(req.uid, b.kind || "job", j, getProfile(req.uid));
  res.json(jobRow(saved));
}));
app.delete("/api/jobs/:id", auth, (req, res) => {
  run("DELETE FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  res.json({ ok: true });
});
app.post("/api/jobs/:id/analyze", auth, wrap(async (req, res) => {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!j) throw bad("Vaga não encontrada");
  const m = await ai.analyzeMatch(getProfile(req.uid), j);
  const visa = m.visa_sponsorship === "yes" ? 1 : m.visa_sponsorship === "no" ? 0 : j.visa_sponsorship;
  run("UPDATE jobs SET match_score=?, match_data=?, visa_sponsorship=? WHERE id=?", Math.round(m.match_score), JSON.stringify(m), visa, j.id);
  res.json(m);
}));

// ---------- Candidaturas ----------
const logEvent = (appId, type, detail = null) => run("INSERT INTO events(application_id,type,detail) VALUES(?,?,?)", appId, type, detail);

// Plano grátis: cada candidatura completa NOVA consome 1 crédito. Regerar uma que já existe não consome.
function needsCredit(user, jobId) {
  if (isPro(user.email)) return false;
  return !one("SELECT 1 FROM applications WHERE job_id=? AND cover_letter IS NOT NULL", jobId);
}
async function prepare(user, jobId) {
  const uid = user.id;
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", jobId, uid);
  if (!j) throw bad("Vaga não encontrada");
  // Reserva o crédito antes de gerar (atômico) e devolve se der erro.
  const charge = needsCredit(user, j.id);
  if (charge && !run("UPDATE users SET credits_used=credits_used+1 WHERE id=? AND credits_used < ?", uid, FREE_CREDITS).changes) throw upgradeErr();
  try { return await generate(uid, j); }
  catch (e) { if (charge) run("UPDATE users SET credits_used=MAX(0,credits_used-1) WHERE id=?", uid); throw e; }
}
async function generate(uid, j) {
  const profile = getProfile(uid);
  const { cv, mode } = j.kind === "freelance" ? { cv: null, mode: null } : await ai.tailorCV(profile, j);
  const letter = j.kind === "freelance" ? await ai.freelanceProposal(profile, j) : await ai.coverLetter(profile, j, cv);
  let a = one("SELECT * FROM applications WHERE job_id=?", j.id);
  if (!a) {
    const { lastInsertRowid } = run("INSERT INTO applications(user_id,job_id,status) VALUES(?,?,'ready')", uid, j.id);
    a = { id: lastInsertRowid, status: "ready" };
  }
  // CV com português não fica "Pronta para enviar" (QA-12); gerado de novo sem bloqueio, volta a pronta.
  run("UPDATE applications SET cv_data=?, cover_letter=?, ai_mode=?, status=CASE WHEN status IN ('draft','ready') THEN ? ELSE status END, updated_at=datetime('now') WHERE id=?",
    cv ? JSON.stringify(cv) : null, JSON.stringify({ subject: letter.subject, body: letter.body }), letter.mode, cv?.needs_fix || cv?.cv_empty ? "draft" : "ready", a.id);
  if (cv) run("UPDATE jobs SET match_score=? WHERE id=?", Math.round(cv.match_score), j.id);
  logEvent(a.id, "prepared", `CV e carta gerados (${letter.mode === "ai" ? "IA" : "heurístico"})`);
  return appDetail(uid, a.id);
}

function appDetail(uid, id) {
  const a = one("SELECT * FROM applications WHERE id=? AND user_id=?", id, uid);
  if (!a) return null;
  return {
    ...a, cv_data: a.cv_data ? JSON.parse(a.cv_data) : null, cover_letter: a.cover_letter ? JSON.parse(a.cover_letter) : null,
    prep: a.prep ? JSON.parse(a.prep) : null, auto: a.auto ? JSON.parse(a.auto) : null,
    followup_due: followupDue(a),
    job: jobRow(one("SELECT * FROM jobs WHERE id=?", a.job_id)),
    events: all("SELECT * FROM events WHERE application_id=? ORDER BY created_at DESC, id DESC", a.id),
  };
}
// Follow-up sugerido: aplicada há FOLLOWUP_DAYS+ dias, sem resposta e sem follow-up enviado.
function followupDue(a) {
  if (a.status !== "applied" || !a.applied_at) return false;
  if (Date.now() - new Date(a.applied_at.replace(" ", "T") + "Z") < FOLLOWUP_DAYS * 864e5) return false;
  return !one("SELECT 1 FROM events WHERE application_id=? AND type='followup_sent'", a.id);
}

// ---------- Envio automático por e-mail ----------
// Para vagas que pedem "mande seu CV para fulano@empresa": envia do nosso SMTP como
// "Nome via StampWise", com Responder-para no e-mail da pessoa, a carta no corpo e o CV em PDF anexado.
// Travas: só para e-mails de recrutamento, nunca repete, 1 por empresa a cada 30 dias e limite diário.
const AUTOSEND_MAX = Number(process.env.AUTOSEND_MAX || 30);
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const BLOCKED_USER = /^(no-?reply|do-?not-?reply|privacy|gdpr|dpo|data-?protection|unsubscribe|abuse|postmaster|mailer-daemon|webmaster|billing|invoices?|accounts?|sales|press|media|legal|marketing|newsletter)$/;
const RESERVED_TLD = /\.(example|test|invalid|localhost|local)$/;
const cleanEmail = (e) => String(e || "").trim().replace(/^mailto:/i, "").replace(/[.,;:)\]]+$/, "").toLowerCase();
function sendCheck(uid, d) {
  const no = (code, reason) => ({ ok: false, code, reason });
  if (!d) return no("missing", "Candidatura não encontrada");
  if (!mailEnabled) return no("nomail", "O envio por e-mail não está ligado neste site.");
  if (d.job?.kind === "freelance") return no("freelance", "Propostas freelance são enviadas dentro da plataforma do gig.");
  if (d.sent_to || d.events?.some((e) => e.type === "emailed")) return no("sent", `Já enviada para ${d.sent_to || "a empresa"}.`);
  if (!["draft", "ready"].includes(d.status)) return no("status", "Esta candidatura já saiu da fase de envio.");
  if (!d.cv_data || !d.cover_letter) return no("notready", "Prepare o CV e a carta primeiro.");
  // Só vaga que veio de uma fonte (busca, feed, link do anúncio) sai pelo nosso SMTP. Vaga digitada ou colada à mão,
  // ou trazida de um backup, tem o e-mail escrito pela própria pessoa: sairia para qualquer endereço, em nome do site.
  if (["manual", "import", "extension"].includes(d.job?.source)) return no("manual", "Vaga adicionada à mão: o envio por e-mail daqui é só para vagas da busca. Use “Abrir e-mail com a carta” para mandar do seu e-mail.");
  const to = cleanEmail(d.job?.apply_email);
  if (!to || !EMAIL_RE.test(to)) return no("noemail", "Esta vaga não tem e-mail para candidatura: o envio é pelo site da empresa (1 clique).");
  if (BLOCKED_USER.test(to.split("@")[0]) || (realMail && RESERVED_TLD.test(to))) return no("bademail", `O e-mail da vaga (${to}) não parece ser de recrutamento. Envie pelo site da empresa.`);
  const user = one("SELECT email FROM users WHERE id=?", uid), p = getProfile(uid).personal || {};
  if ([user?.email, p.email].some((e) => e && cleanEmail(e) === to)) return no("self", "O e-mail da vaga é o seu próprio e-mail.");
  if (!p.name || !(p.email || user?.email) || !p.phone) return no("profile", "Complete nome, e-mail e telefone no perfil antes de enviar.");
  if (!one("SELECT email_verified_at FROM users WHERE id=?", uid)?.email_verified_at) return no("verify", "Confirme seu e-mail (link enviado na criação da conta) antes de enviar candidaturas por e-mail.");
  if (p.email && (/@example\.(com|org|net)$/i.test(p.email) || RESERVED_TLD.test(p.email.toLowerCase()))) return no("profile", "O perfil ainda está com o e-mail de exemplo. Coloque o seu e-mail de verdade antes de enviar.");
  const company = (d.job?.company || "").trim().toLowerCase();
  const dup = one(`SELECT 1 FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? AND a.id<>? AND a.sent_to IS NOT NULL
                   AND a.applied_at >= datetime('now','-30 days') AND (a.sent_to=? OR (?<>'' AND lower(trim(j.company))=?))`, uid, d.id, to, company, company);
  if (dup) return no("dup", "Você já enviou uma candidatura para esta empresa nos últimos 30 dias.");
  const today = one(`SELECT COUNT(*) n FROM events e JOIN applications a ON a.id=e.application_id WHERE a.user_id=? AND e.type='emailed' AND e.created_at >= datetime('now','-1 day')`, uid).n;
  // Mesmo endereço recebendo de muitas contas no mesmo dia: segura (a reputação do domínio do site é de todos).
  const toAll = one(`SELECT COUNT(*) n FROM applications WHERE sent_to=? AND applied_at >= datetime('now','-1 day')`, to).n;
  if (toAll >= Number(process.env.PER_RECIPIENT_MAX || 15)) return no("cap", "Este e-mail de recrutamento já recebeu muitas candidaturas pelo StampWise hoje. Tente amanhã ou envie pelo seu e-mail.");
  if (today >= AUTOSEND_MAX) return no("cap", `Limite de ${AUTOSEND_MAX} envios por dia atingido (protege sua reputação). Continua amanhã.`);
  return { ok: true, to };
}
async function sendApplication(uid, appId, { auto = false } = {}) {
  const d = appDetail(uid, appId);
  const chk = sendCheck(uid, d);
  if (!chk.ok) throw Object.assign(bad(chk.reason), { code: chk.code });
  // Reserva antes de enviar: dois cliques (ou piloto + clique) nunca mandam duas vezes.
  if (!run("UPDATE applications SET sent_to=? WHERE id=? AND sent_to IS NULL", chk.to, d.id).changes) throw bad("Já enviada.");
  const profile = getProfile(uid), p = profile.personal || {};
  const own = p.email || one("SELECT email FROM users WHERE id=?", uid).email;
  // Respostas: pelo endereço próprio da candidatura (atualiza o quadro e repassa ao candidato) ou direto para o candidato.
  const replyTo = inboundOn() ? replyAlias(d.id, hmacSecret, INBOUND_DOMAIN) : own;
  const letter = d.cover_letter;
  const subject = (letter.subject || `Application: ${d.job.title} – ${p.name}`).slice(0, 200);
  const body = String(letter.body || "");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1d1d1b">${body.split(/\n{2,}/).map((para) => `<p>${mailEsc(para).replace(/\n/g, "<br>")}</p>`).join("")}</div>`;
  let ok = false;
  try {
    const pdf = await cvPdf(d.cv_data, profile);
    ok = await sendMail({
      to: chk.to, subject, html, text: body, replyTo, bcc: own, // cópia para o candidato guardar
      from: `"${String(p.name).replace(/["\\\r\n]/g, "")} via StampWise" <${fromAddress()}>`,
      attachments: [{ filename: pdfName(p.name), content: pdf, contentType: "application/pdf" }],
    });
  } catch (e) { console.error("envio:", e.message); }
  if (!ok) { run("UPDATE applications SET sent_to=NULL WHERE id=?", d.id); throw bad("Não deu para enviar o e-mail agora. Tente de novo mais tarde.", 502); }
  run("UPDATE applications SET status='applied', applied_at=COALESCE(applied_at, datetime('now')), updated_at=datetime('now') WHERE id=?", d.id);
  logEvent(d.id, "emailed", `Enviada por e-mail para ${chk.to}${auto ? " (piloto automático)" : ""}`);
  return appDetail(uid, d.id);
}
app.post("/api/applications/:id/send", auth, wrap(async (req, res) => res.json(await sendApplication(req.uid, req.params.id))));

app.post("/api/jobs/:id/prepare", auth, wrap(async (req, res) => res.json(await prepare(req.user, req.params.id))));

// Só acompanhar: a pessoa já se candidatou por fora (grátis e ilimitado).
app.post("/api/jobs/:id/track", auth, wrap((req, res) => {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!j) throw bad("Vaga não encontrada");
  let a = one("SELECT * FROM applications WHERE job_id=?", j.id);
  if (!a) {
    const { lastInsertRowid } = run("INSERT INTO applications(user_id,job_id,status,applied_at) VALUES(?,?,'applied',datetime('now'))", req.uid, j.id);
    logEvent(lastInsertRowid, "status", "Candidatura registrada (enviada por fora)");
    a = { id: lastInsertRowid };
  }
  res.json(appDetail(req.uid, a.id));
}));

// Fila em lote: prepara CV+carta para várias vagas (3 em paralelo).
app.post("/api/jobs/prepare-batch", auth, wrap(async (req, res) => {
  const ids = (req.body?.ids || []).slice(0, 50);
  const out = [];
  const queue = [...ids];
  // No plano grátis, um por vez (para o limite de créditos valer exatamente).
  const workers = isPro(req.user.email) ? 3 : 1;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length) {
      const id = queue.shift();
      try { out.push({ id, ok: true, application: await prepare(req.user, id) }); }
      catch (e) { out.push({ id, ok: false, error: e.message, upgrade: !!e.upgrade }); }
    }
  }));
  res.json(out);
}));

function autoGhost(uid) {
  const stale = all(`SELECT id FROM applications WHERE user_id=? AND status='applied' AND applied_at < datetime('now', ?)`, uid, `-${GHOST_DAYS} days`);
  for (const { id } of stale) {
    run("UPDATE applications SET status='ghosted', updated_at=datetime('now') WHERE id=?", id);
    logEvent(id, "status", `Sem resposta após ${GHOST_DAYS} dias → ghosted`);
  }
}

app.get("/api/applications", auth, (req, res) => {
  autoGhost(req.uid);
  const rows = all(`SELECT a.id,a.status,a.applied_at,a.responded_at,a.updated_at,a.notes,a.ai_mode,
                    COALESCE(json_extract(a.cv_data,'$.needs_fix'),0) AS cv_pt, COALESCE(json_extract(a.cv_data,'$.cv_empty'),0) AS cv_empty,
                    j.id AS job_id,j.title,j.company,j.location,j.url,j.source,j.kind,j.match_score,j.salary
                    FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? ORDER BY a.updated_at DESC`, req.uid);
  res.json(rows.map(({ cv_pt, cv_empty, ...r }) => ({ ...r, cv_blocked: Boolean(cv_pt || cv_empty), cv_block: cv_pt ? "pt" : cv_empty ? "empty" : null, followup_due: followupDue(r) })));
});
// Entrevista e follow-up: Pro, ou candidaturas completas feitas no teste grátis.
const proFeatureAllowed = (user, d) => isPro(user.email) || Boolean(d.cover_letter);
app.post("/api/applications/:id/followup", auth, wrap((req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d) throw bad("Candidatura não encontrada", 404);
  if (req.body?.sent) {
    logEvent(d.id, "followup_sent", "Follow-up enviado");
    run("UPDATE applications SET updated_at=datetime('now') WHERE id=?", d.id);
    return res.json(appDetail(req.uid, d.id));
  }
  if (!proFeatureAllowed(req.user, d)) throw upgradeErr();
  res.json(heuristicFollowup(getProfile(req.uid), d.job));
}));
app.post("/api/applications/:id/interview-prep", auth, wrap(async (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d) throw bad("Candidatura não encontrada", 404);
  if (!proFeatureAllowed(req.user, d)) throw upgradeErr();
  const prep = await ai.interviewPrep(getProfile(req.uid), d.job);
  run("UPDATE applications SET prep=? WHERE id=?", JSON.stringify(prep), d.id);
  logEvent(d.id, "prep", "Preparação para entrevista gerada");
  res.json(prep);
}));
app.get("/api/applications/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  d ? res.json({ ...d, send: sendCheck(req.uid, d) }) : res.status(404).json({ error: "Não encontrada" });
});
app.patch("/api/applications/:id", auth, wrap((req, res) => {
  const a = one("SELECT * FROM applications WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!a) throw bad("Candidatura não encontrada");
  const { status, notes, cv_data, cover_letter, auto, iv } = req.body || {};
  // Envio automático pela extensão: guarda a prova (página de confirmação) com a candidatura.
  if (auto && typeof auto === "object") {
    const clean = { st: String(auto.st || "").slice(0, 20), at: auto.at || null, url: String(auto.proof?.url || "").slice(0, 500), text: String(auto.proof?.text || "").slice(0, 400), answers: Number(auto.answers) || 0, byUser: !!auto.byUser };
    run("UPDATE applications SET auto=? WHERE id=?", JSON.stringify(clean), a.id);
    if (clean.st === "sent") logEvent(a.id, "auto_sent", clean.url ? `Enviada pelo StampWise · confirmação: ${clean.url}` : "Enviada pelo StampWise");
  }
  if (status && status !== a.status) {
    if (!STATUSES.includes(status)) throw bad("Status inválido");
    run("UPDATE applications SET status=? WHERE id=?", status, a.id);
    if (status === "applied" && !a.applied_at) run("UPDATE applications SET applied_at=datetime('now') WHERE id=?", a.id);
    if (RESPONDED.includes(status) && !a.responded_at) run("UPDATE applications SET responded_at=datetime('now') WHERE id=?", a.id);
    logEvent(a.id, "status", `${a.status} → ${status}`);
  }
  if (notes !== undefined) run("UPDATE applications SET notes=? WHERE id=?", notes, a.id);
  // Entrevista e oferta (public/entrevista.js): guardado junto da preparação, em prep.iv.
  if (iv && typeof iv === "object" && JSON.stringify(iv).length < 60000) run("UPDATE applications SET prep=? WHERE id=?", JSON.stringify({ ...(a.prep ? JSON.parse(a.prep) : {}), iv }), a.id);
  if (cv_data) run("UPDATE applications SET cv_data=? WHERE id=?", JSON.stringify(cv_data), a.id);
  if (cover_letter) run("UPDATE applications SET cover_letter=? WHERE id=?", JSON.stringify(cover_letter), a.id);
  run("UPDATE applications SET updated_at=datetime('now') WHERE id=?", a.id);
  res.json(appDetail(req.uid, a.id));
}));
app.delete("/api/applications/:id", auth, (req, res) => {
  run("DELETE FROM applications WHERE id=? AND user_id=?", req.params.id, req.uid);
  res.json({ ok: true });
});

// ---------- Estatísticas ----------
app.get("/api/stats", auth, (req, res) => {
  autoGhost(req.uid);
  const u = req.uid;
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  all("SELECT status, COUNT(*) n FROM applications WHERE user_id=? GROUP BY status", u).forEach((r) => (byStatus[r.status] = r.n));
  const applied = one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at IS NOT NULL", u).n;
  const responded = one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at IS NOT NULL AND responded_at IS NOT NULL", u).n;
  const interviews = byStatus.interview + byStatus.offer + byStatus.hired;
  const weekly = all(`SELECT strftime('%Y-%W', applied_at) wk, MIN(date(applied_at,'weekday 1','-7 days')) start, COUNT(*) n
                      FROM applications WHERE user_id=? AND applied_at >= datetime('now','-56 days') GROUP BY wk ORDER BY wk`, u);
  const bySource = all(`SELECT j.source, COUNT(*) applied, SUM(a.responded_at IS NOT NULL) responded
                        FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? AND a.applied_at IS NOT NULL GROUP BY j.source`, u);
  const avgResp = one(`SELECT AVG(julianday(responded_at)-julianday(applied_at)) d FROM applications WHERE user_id=? AND responded_at IS NOT NULL AND applied_at IS NOT NULL`, u).d;
  const scoreBands = all(`SELECT CASE WHEN j.match_score>=70 THEN 'alto (70+)' WHEN j.match_score>=40 THEN 'médio (40-69)' ELSE 'baixo (<40)' END band,
                          COUNT(*) applied, SUM(a.responded_at IS NOT NULL) responded
                          FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? AND a.applied_at IS NOT NULL GROUP BY band`, u);
  res.json({
    jobsSaved: one("SELECT COUNT(*) n FROM jobs WHERE user_id=? AND kind='job'", u).n,
    gigsSaved: one("SELECT COUNT(*) n FROM jobs WHERE user_id=? AND kind='freelance'", u).n,
    applied, responded, interviews, offers: byStatus.offer + byStatus.hired, hired: byStatus.hired,
    appliedThisWeek: one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at >= datetime('now','-7 days')", u).n,
    responseRate: applied ? Math.round((responded / applied) * 100) : 0,
    interviewRate: applied ? Math.round((interviews / applied) * 100) : 0,
    avgDaysToResponse: avgResp ? Math.round(avgResp * 10) / 10 : null,
    byStatus, weekly, bySource, scoreBands,
    // Garantia: só candidaturas reais (sem vagas de exemplo) enviadas nos últimos GUARANTEE_DAYS dias.
    guarantee: one(`SELECT COUNT(*) applied, COALESCE(SUM(a.responded_at IS NOT NULL),0) responded FROM applications a JOIN jobs j ON j.id=a.job_id
                    WHERE a.user_id=? AND a.applied_at >= datetime('now','-30 days') AND j.source != 'demo'`, u),
  });
});

// ---------- CV / carta para imprimir (PDF pelo navegador) ----------
// CV em PDF de verdade (download com 1 clique, o mesmo arquivo que vai anexado no e-mail).
app.get("/cv/:id.pdf", auth, wrap(async (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d?.cv_data) return res.status(404).send("CV não gerado");
  const p = getProfile(req.uid);
  res.type("application/pdf").set("Content-Disposition", `${req.query.dl ? "attachment" : "inline"}; filename="${pdfName(p.personal?.name)}"`).send(await cvPdf(d.cv_data, p));
}));
app.get("/cv/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d?.cv_data) return res.status(404).send("CV não gerado");
  res.type("html").send(renderCV(d.cv_data, getProfile(req.uid), req.query.template));
});
app.get("/letter/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d?.cover_letter) return res.status(404).send("Carta não gerada");
  res.type("html").send(renderLetter(d.cover_letter, getProfile(req.uid), d.job));
});

// ---------- Piloto automático ----------
// Todo dia: busca as vagas dos cargos escolhidos em todas as fontes, guarda as novas e, se ligado,
// prepara CV + carta para as de maior encaixe. Depois manda um resumo por e-mail (se houver SMTP).
// Com "enviar sozinho" ligado (consentimento explícito), também envia por e-mail as candidaturas
// de vagas que pedem CV por e-mail. As que são pelo site da empresa ficam prontas para 1 clique.
const AUTOPILOT_HOURS = Number(process.env.AUTOPILOT_HOURS || 24);
const AUTOPILOT_MAX = Number(process.env.AUTOPILOT_MAX_PREPARE || 5);
function autopilotOf(uid) {
  const r = one("SELECT * FROM autopilot WHERE user_id=?", uid);
  const p = getProfile(uid);
  const roles = r?.roles ? JSON.parse(r.roles) : (p.targetRoles || []).slice(0, 3);
  return {
    enabled: !!r?.enabled, roles, location: r?.location ?? (p.ireland?.counties?.[0] || "Dublin"),
    minScore: r?.min_score ?? 65, autoPrepare: r ? !!r.auto_prepare : true, emailDigest: r ? !!r.email_digest : true,
    autoSend: mailEnabled && !!r?.auto_send, canSend: mailEnabled, sendMax: AUTOSEND_MAX,
    lastRun: r?.last_run || null, lastSummary: r?.last_summary ? JSON.parse(r.last_summary) : null,
    everyHours: AUTOPILOT_HOURS, maxPerRun: AUTOPILOT_MAX, mail: mailEnabled,
  };
}
app.get("/api/autopilot", auth, (req, res) => res.json(autopilotOf(req.uid)));
app.put("/api/autopilot", auth, wrap((req, res) => {
  const cur = autopilotOf(req.uid), b = req.body || {};
  const roles = Array.isArray(b.roles) ? b.roles.map((x) => String(x).trim()).filter(Boolean).slice(0, 5) : cur.roles;
  const next = {
    enabled: b.enabled ?? cur.enabled, roles, location: String(b.location ?? cur.location).slice(0, 60),
    minScore: Math.min(100, Math.max(0, Number(b.minScore ?? cur.minScore) || 0)), autoPrepare: b.autoPrepare ?? cur.autoPrepare, emailDigest: b.emailDigest ?? cur.emailDigest,
    autoSend: mailEnabled && Boolean(b.autoSend ?? cur.autoSend),
  };
  if (next.enabled && !next.roles.length) throw bad("Diga pelo menos um cargo para o piloto buscar");
  run(`INSERT INTO autopilot(user_id,enabled,roles,location,min_score,auto_prepare,email_digest,auto_send) VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled, roles=excluded.roles, location=excluded.location,
       min_score=excluded.min_score, auto_prepare=excluded.auto_prepare, email_digest=excluded.email_digest, auto_send=excluded.auto_send`,
    req.uid, next.enabled ? 1 : 0, JSON.stringify(next.roles), next.location, next.minScore, next.autoPrepare ? 1 : 0, next.emailDigest ? 1 : 0, next.autoSend ? 1 : 0);
  res.json(autopilotOf(req.uid));
}));
const running = new Set();
app.post("/api/autopilot/run", auth, wrap(async (req, res) => {
  if (running.has(req.uid)) throw bad("O piloto já está rodando. Aguarde um instante.", 409);
  res.json(await runAutopilot(req.user, { manual: true }));
}));

async function runAutopilot(user, { manual = false } = {}) {
  const uid = user.id;
  running.add(uid);
  try {
    const cfg = autopilotOf(uid);
    if (!cfg.roles.length) throw bad("Diga pelo menos um cargo para o piloto buscar");
    const profile = getProfile(uid);
    const chosen = providers.filter((p) => p.kind === "job" && p.enabled());
    const before = new Set(all("SELECT id FROM jobs WHERE user_id=?", uid).map((r) => r.id));
    const errors = new Set();
    let found = 0;
    for (const role of cfg.roles) {
      const results = await Promise.allSettled(chosen.map((p) => p.search({ keywords: role, location: cfg.location })));
      results.forEach((r, i) => {
        if (r.status === "rejected") return errors.add(chosen[i].label);
        for (const j of r.value) { saveJob(uid, "job", j, profile); found++; }
      });
    }
    const fresh = all(`SELECT j.* FROM jobs j WHERE j.user_id=? AND j.kind='job' AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id=j.id)
                       ORDER BY j.match_score DESC`, uid).filter((j) => !before.has(j.id));
    const good = fresh.filter((j) => (j.match_score || 0) >= cfg.minScore);
    const prepared = [];
    let needsPro = false;
    if (cfg.autoPrepare) {
      for (const j of good.slice(0, AUTOPILOT_MAX)) {
        try { await prepare(user, j.id); prepared.push({ id: j.id, title: j.title, company: j.company, score: j.match_score }); }
        catch (e) { if (e.upgrade) { needsPro = true; break; } console.error("piloto: preparar", e.message); }
      }
    }
    // Envia sozinho as prontas com bom encaixe (as que têm e-mail de recrutamento).
    const sent = [], sendSkipped = {};
    let needsClick = 0;
    if (cfg.autoSend) {
      const ready = all(`SELECT a.id, j.id AS job_id, j.title, j.company, j.match_score FROM applications a JOIN jobs j ON j.id=a.job_id
                         WHERE a.user_id=? AND a.status IN ('draft','ready') AND a.sent_to IS NULL AND j.kind='job' AND a.cover_letter IS NOT NULL
                         AND COALESCE(j.match_score,0) >= ? ORDER BY j.match_score DESC`, uid, cfg.minScore);
      for (const r of ready) {
        const chk = sendCheck(uid, appDetail(uid, r.id));
        if (!chk.ok) { sendSkipped[chk.code] = (sendSkipped[chk.code] || 0) + 1; if (chk.code === "cap") break; continue; }
        try { await sendApplication(uid, r.id, { auto: true }); sent.push({ id: r.job_id, appId: r.id, title: r.title, company: r.company, score: r.match_score, to: chk.to }); }
        catch (e) { sendSkipped.error = (sendSkipped.error || 0) + 1; console.error("piloto: enviar", e.message); }
      }
      needsClick = (sendSkipped.noemail || 0) + (sendSkipped.bademail || 0);
    }
    autoGhost(uid);
    const followups = all("SELECT * FROM applications WHERE user_id=? AND status='applied'", uid).filter(followupDue).length;
    const summary = {
      at: new Date().toISOString(), manual, searched: cfg.roles, found, newJobs: fresh.length, goodMatches: good.length,
      prepared, sent, needsClick, sendSkipped, needsPro, followups, errors: [...errors],
      top: good.slice(0, 5).map((j) => ({ id: j.id, title: j.title, company: j.company, score: j.match_score })),
    };
    run(`INSERT INTO autopilot(user_id,last_run,last_summary) VALUES(?,datetime('now'),?)
         ON CONFLICT(user_id) DO UPDATE SET last_run=excluded.last_run, last_summary=excluded.last_summary`, uid, JSON.stringify(summary));
    if (cfg.emailDigest && !manual) await digest(user, summary);
    return { ...autopilotOf(uid), lastSummary: summary };
  } finally { running.delete(uid); }
}

async function digest(user, s) {
  const sent = s.sent || [];
  if (!mailEnabled || (!s.prepared.length && !sent.length && !s.goodMatches && !s.followups)) return;
  const site = appUrl();
  if (!site) return console.error("[mail] defina APP_URL para os links do resumo diário");
  const li = (x) => `<li><b>${mailEsc(x.title)}</b>${x.company ? ` · ${mailEsc(x.company)}` : ""} <span style="color:#1d5439">(${x.score}% de encaixe)</span></li>`;
  const parts = [];
  if (sent.length) parts.push(`<p><b>${sent.length} candidatura(s) enviadas automaticamente</b> por e-mail, com CV em PDF e carta sob medida. As respostas chegam direto no seu e-mail:</p><ul>${sent.map(li).join("")}</ul>`);
  const waiting = s.prepared.filter((p) => !sent.some((x) => x.id === p.id));
  if (waiting.length) parts.push(`<p><b>${waiting.length} candidatura(s) prontas</b>${s.needsClick ? " que são pelo site da empresa: é só abrir e enviar (1 clique)" : ", com CV e carta sob medida"}:</p><ul>${waiting.map(li).join("")}</ul>`);
  const others = s.top.filter((t) => !s.prepared.some((p) => p.id === t.id) && !sent.some((p) => p.id === t.id));
  if (others.length) parts.push(`<p>Outras vagas com bom encaixe:</p><ul>${others.map(li).join("")}</ul>`);
  if (s.needsPro) parts.push(`<p>Havia mais vagas boas, mas as candidaturas grátis acabaram. Com o Pro, o piloto prepara todas.</p>`);
  if (s.followups) parts.push(`<p>${s.followups} candidatura(s) sem resposta há mais de ${FOLLOWUP_DAYS} dias: a mensagem de follow-up já está escrita.</p>`);
  const subject = sent.length ? `${sent.length} candidatura(s) enviadas hoje pelo piloto`
    : waiting.length ? `${waiting.length} candidatura(s) prontas para enviar hoje` : `${s.goodMatches} vaga(s) nova(s) com bom encaixe`;
  const toPipe = sent.length || waiting.length;
  await sendMail({ to: user.email, subject,
    html: mailLayout(`Bom dia, ${user.name.split(" ")[0]}!`, parts.join("") + `<p style="font-size:13px;color:#6b675b">Para mudar ou desligar, abra o Piloto automático no app.</p>`,
      { url: `${site}/#/${toPipe ? "pipeline" : "search"}`, label: toPipe ? "Abrir candidaturas" : "Ver as vagas" }) });
}

// Agenda: a cada AUTOPILOT_TICK_MIN minutos, roda para quem está na hora (poucos por vez).
const TICK = Number(process.env.AUTOPILOT_TICK_MIN || 10) * 60e3;
async function autopilotTick() {
  const due = all(`SELECT u.id,u.email,u.name FROM autopilot a JOIN users u ON u.id=a.user_id WHERE a.enabled=1
                   AND (a.last_run IS NULL OR a.last_run < datetime('now', ?)) ORDER BY a.last_run LIMIT 10`, `-${AUTOPILOT_HOURS} hours`);
  for (const u of due) {
    if (running.has(u.id)) continue;
    try { await runAutopilot(u); } catch (e) { console.error(`piloto (usuário ${u.id}):`, e.message); }
  }
}
if (TICK > 0) setInterval(() => autopilotTick().catch((e) => console.error("piloto:", e)), TICK).unref();
if (TICK > 0) setInterval(() => alertsTick().catch((e) => console.error("alertas:", e)), TICK).unref();

// Extensão do navegador empacotada na hora (sempre igual à pasta extension/).
let extZip = null;
app.get("/stampwise-extension.zip", (req, res) => {
  extZip ||= zipDir(path.resolve("extension"));
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", 'attachment; filename="stampwise-extension.zip"');
  res.send(extZip);
});
// Arquivos do app: public/ mais os módulos de src/ que o navegador também usa (na versão do GitHub Pages eles são
// copiados para junto do app). Com brotli/gzip, ETag e o service worker versionado (src/static.js).
const readVendor = (f) => import("node:fs/promises").then((m) => m.readFile(f));
const BROWSER_MODULES = ["rank.js", "places.js", "jobpack.js", "oneclick.js", "review.js", "answers.js", "heuristic.js", "jobtext.js", "lexicon.js", "cvread.js", "firstrun.js", "feed.js", "search-core.js", "worktype.js", "interview.js"];
// Leitores que rodam no navegador (PDF e foto do CV): o arquivo é lido no aparelho e só o texto vai ao servidor.
// Os mesmos arquivos que scripts/build-pages.sh copia para o site estático.
const VENDOR = {
  "unpdf/": "node_modules/unpdf/dist/",
  "ocr/tesseract.esm.min.js": "node_modules/tesseract.js/dist/tesseract.esm.min.js",
  "ocr/worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  "ocr/lang/eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "ocr/lang/por.traineddata.gz": "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz",
};
for (const core of ["relaxedsimd-lstm", "simd-lstm", "lstm"]) VENDOR[`ocr/tesseract-core-${core}.wasm.js`] = `node_modules/tesseract.js-core/tesseract-core-${core}.wasm.js`;
app.get(/^\/vendor\/(.+)$/, async (req, res, next) => {
  const rel = req.params[0];
  let file = VENDOR[rel];
  if (!file && rel.startsWith("unpdf/") && /^[\w.-]+\.mjs$/.test(rel.slice(6))) file = VENDOR["unpdf/"] + rel.slice(6);
  if (!file) return next();
  let body;
  try { body = await readVendor(path.resolve(file)); } catch { return next(); }
  if (rel === "unpdf/index.mjs") body = Buffer.from(String(body).replaceAll('import("unpdf/pdfjs")', 'import("./pdfjs.mjs")').replaceAll('import("#pdfjs-decoders")', 'import("./pdfjs-decoders.mjs")'));
  res.type(rel.endsWith(".gz") ? "application/octet-stream" : "text/javascript");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(body);
});
app.use(staticFiles({ root: "public", modules: Object.fromEntries(BROWSER_MODULES.map((f) => [f, path.resolve("src", f)])) }));
app.use(express.static(path.resolve("public")));
const PORT = Number(process.env.PORT || 3000);
// Sem SMTP não há como provar que o e-mail é de quem cadastrou: a conta nasce confirmada.
if (!mailEnabled && ADMIN_EMAILS.length) console.warn(process.env.ADMIN_SETUP_TOKEN ? "Aviso: ADMIN_EMAILS sem SMTP_URL: a conta de admin só é confirmada no cadastro com o ADMIN_SETUP_TOKEN." : "Aviso: ADMIN_EMAILS sem SMTP_URL e sem ADMIN_SETUP_TOKEN: ninguém vira admin até ligar o SMTP (ou definir ADMIN_SETUP_TOKEN).");
app.listen(PORT, () => console.log(`StampWise IE em http://localhost:${PORT}  (IA: ${ai.aiEnabled ? "Claude" : "modo heurístico"})`));
