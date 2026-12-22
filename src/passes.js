// Passes de acesso: pagamento único, sem renovação automática. Cada passe libera o Pro por N dias.
// PASSES no .env: "dias|preço|link do Stripe", um passe por item, separados por ponto e vírgula, ex.:
//   PASSES="7|€4,90|https://buy.stripe.com/aaa;30|€12,90|https://buy.stripe.com/bbb;90|€29,90|https://buy.stripe.com/ccc"
// PAYMENT_LINK_URL (antigo) continua valendo como um passe único de 30 dias.

export const DEFAULT_PASSES = [
  { days: 7, price: "€4,90", name: "Sprint de 7 dias", note: "Para uma semana de candidaturas intensas" },
  { days: 30, price: "€12,90", name: "Passe de 30 dias", note: "O mais escolhido", best: true },
  { days: 90, price: "€29,90", name: "Passe de 90 dias", note: "Até a vaga certa aparecer" },
];

export function parsePasses(spec = "", legacyLink = "", legacyPrice = "") {
  const out = String(spec).split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const [days, price, ...url] = s.split("|");
    const d = Math.round(Number(days));
    const def = DEFAULT_PASSES.find((p) => p.days === d) || {};
    return { ...def, days: d, price: (price || def.price || "").trim(), url: url.join("|").trim(), best: def.best || false };
  }).filter((p) => p.days > 0 && /^https:\/\//.test(p.url));
  if (!out.length && legacyLink) out.push({ ...DEFAULT_PASSES[1], price: legacyPrice || DEFAULT_PASSES[1].price, url: legacyLink, best: true });
  return out;
}

// "€12,90" -> 1290 (centavos), para reconhecer o passe pelo valor pago quando o link não trouxer a referência.
export const cents = (label) => {
  const m = String(label || "").replace(/\s/g, "").match(/(\d+)(?:[.,](\d{1,2}))?/);
  return m ? Number(m[1]) * 100 + Number((m[2] || "0").padEnd(2, "0")) : null;
};

// Referência enviada ao Stripe (client_reference_id): quem comprou e qual passe. Só letras e números.
export const passRef = (userId, days) => `u${userId}d${days}`;
export function parseRef(ref) {
  const m = /^u(\d+)d(\d+)$/.exec(String(ref || ""));
  return m ? { userId: Number(m[1]), days: Number(m[2]) } : null;
}

// Novo vencimento: soma os dias ao que ainda resta (comprar antes de acabar não perde nada).
export function extendFrom(currentExpiry, days, now = new Date()) {
  const cur = currentExpiry ? new Date(String(currentExpiry).replace(" ", "T") + (/[zZ+]/.test(String(currentExpiry)) ? "" : "Z")) : null;
  const base = cur && cur > now ? cur : now;
  return new Date(base.getTime() + days * 864e5);
}

export const sqlTime = (d) => d.toISOString().replace("T", " ").slice(0, 19);
