// Salário só quando o anúncio diz. Lê a descrição e devolve a faixa em euros, ou null.
// Nada de estimativa: se o texto não traz um valor claro de pagamento, não mostra nada.
// Puro e sem dependências (Node no build do feed, navegador e worker).

const NUM = String.raw`\d{1,3}(?:[,.\s]\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?\s?[kK]?`;
const CUR = String.raw`(?:€|eur\b|euro?s?\b)`;
// "€30,000 - €35,000", "€30k-35k", "€14.50 per hour", "30,000 - 35,000 EUR", "EUR 40,000"
const RANGE = new RegExp(String.raw`(?:${CUR}\s?(${NUM})(?:\s?(?:-|–|—|to|and)\s?${CUR}?\s?(${NUM}))?|(${NUM})(?:\s?(?:-|–|—|to)\s?(${NUM}))?\s?${CUR})`, "gi");
const HOUR = /^\s*(?:\+\s*)?(?:gross\s+)?(?:per|an?|p\/?|\/)\s?(?:hour|hr|h)\b|^\s*(?:ph|p\.h\.?|hourly)\b/i;
const YEAR = /^\s*(?:\+\s*)?(?:gross\s+)?(?:per|an?|p\/?|\/)\s?(?:annum|year|yr|a)\b|^\s*(?:pa|p\.a\.?|annually|annual|base)\b/i;
const DAY = /^\s*(?:per|a|\/)\s?day\b|^\s*daily\b/i;
const MONTH = /^\s*(?:gross\s+)?(?:per|a|\/)\s?month\b|^\s*(?:gross\s+)?monthly\b|^\s*pcm\b/i;
const PAYLEAD = /\b(salary|pay|rate of pay|wage|compensation|remuneration|base)\b[^.\n€]{0,25}$/i;
const PAYWORD = /\b(salary|salaries|pay|paid|wage|compensation|remuneration|rate|base|ote|per hour|per annum|hourly|package|earn|earning|range|doe)\b/i;
// Dinheiro que não é salário: faturamento, investimento, bônus, vale, ajuda de custo...
const NOTPAY = /\b(revenue|turnover|funding|raised|invest\w*|valuation|million|billion|bn|mn|budget|bonus|signing|sign-on|referral|voucher|allowance|relocation|discount|stipend|worth|portfolio|assets|aum|deals?|contracts? worth|fee|fees|spend|sales of|grant|prize|reimburs\w*|subsid\w*|cycle to work|tax saver|pension contribution|in sales)\b/i;

const val = (s) => {
  let t = String(s).replace(/\s/g, "");
  const k = /k$/i.test(t);
  if (k) t = t.slice(0, -1);
  if (/[,.]\d{3}(?:[.,]\d{1,2})?$/.test(t) || /[,.]\d{3}[,.]/.test(t)) t = t.replace(/[,.](?=\d{3}(?:\D|$))/g, "");
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? (k ? n * 1000 : n) : NaN;
};
const LIMIT = { hour: [11, 150], day: [80, 1500], month: [1200, 30000], year: [18000, 400000] };
const br = (n, unit) => (unit === "hour" ? n.toFixed(n % 1 ? 2 : 0).replace(".", ",") : Math.round(n).toLocaleString("de-DE"));
const UNIT_PT = { hour: "por hora", day: "por dia", month: "por mês", year: "por ano" };

// text → { min, max, unit: "hour"|"day"|"month"|"year", ote, text } | null
export function extractSalary(text = "") {
  const t = String(text || "").replace(/\u00a0/g, " ");
  if (!/€|eur/i.test(t)) return null;
  const found = [];
  for (const m of t.matchAll(RANGE)) {
    const a = val(m[1] ?? m[3]), b = m[2] ?? m[4] ? val(m[2] ?? m[4]) : a;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const before = t.slice(Math.max(0, m.index - 90), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
    // Mesma frase só: o contexto para no ponto final ou na quebra de linha.
    const sb = before.split(/[.\n•]\s/).pop() || "", near = sb + " " + m[0] + " " + (after.split(/[.\n•]\s/)[0] || "");
    if (/^\s?(?:m|bn|mn|million|billion)\b/i.test(after)) continue;
    // "Salary: €42,108 + allowance" vale; "€3,000 annual bonus" ou "faturamento de €7 bilhões" não.
    if (!PAYLEAD.test(sb) && NOTPAY.test(sb.slice(-45) + " " + m[0] + " " + after.slice(0, 25))) continue;
    let unit = HOUR.test(after) ? "hour" : DAY.test(after) ? "day" : MONTH.test(after) ? "month" : YEAR.test(after) ? "year" : null;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (!unit) {
      // Sem unidade escrita: só vale com palavra de pagamento por perto. "Salary: €14.94" é por hora; "€42,000" é por ano.
      if (!PAYWORD.test(near)) continue;
      unit = hi <= 60 ? "hour" : "year";
    }
    const [min, max] = LIMIT[unit];
    if (lo < min || hi > max || hi > lo * 2.5) continue;
    found.push({ min: lo, max: hi, unit, ote: /\b(ote|on target)\b/i.test(near), at: m.index });
  }
  if (!found.length) return null;
  // Mais de uma faixa (ex.: vários cargos no mesmo anúncio): fica a primeira com palavra de pagamento por perto.
  const s = found[0];
  const range = s.min === s.max ? `€${br(s.min, s.unit)}` : `€${br(s.min, s.unit)}–${br(s.max, s.unit)}`;
  return { min: s.min, max: s.max, unit: s.unit, ote: s.ote, text: `${range} ${UNIT_PT[s.unit]}${s.ote ? " (com comissão)" : ""}` };
}
