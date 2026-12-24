// Tipo de vaga a partir do texto: meio período e "sem experiência" (entrada, graduate, trainee, treinamento dado).
// Puro e sem dependências: roda na busca do aparelho (src/search-core.js), na tela de busca e nos testes.
// Só lê o que a vaga diz. Na dúvida, não marca.

const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const PART = /\bpart[\s-]?time\b|\bmeio periodo\b|\bmeio expediente\b/;
// "20 hours per week", "up to 25 hours a week", "16-24 hrs per week": até 30h conta como meio período ("37.5 hrs" não).
const HOURS = /(at least |minimum (?:of )?)?(?<![\d.,])(\d{1,2})(?:\s*(?:-|to|and)\s*(\d{1,2}))?(?![\d.,]\d)\s*(?:hours?|hrs?)\s*(?:per|a|each)\s*week\b/g;
const FULL_ONLY = /\bfull[\s-]?time\b/;

const ENTRY = /\b(?:entry[\s-]level|no (?:previous |prior )?experience (?:is )?(?:required|necessary|needed)|experience (?:is )?not (?:required|necessary|essential)|full training (?:is )?(?:provided|given)|training (?:will be |is )?provided|we will train|graduate (?:programme|program|role|scheme|position)|trainee|apprentice(?:ship)?|internship|intern\b)/;
const ENTRY_TITLE = /\b(?:junior|jr\.?|graduate|trainee|apprentice|intern|entry[\s-]level|assistant|crew member|team member|general operative|kitchen porter|barista|waiter|waitress|server|cleaner|housekeeping|room attendant|retail assistant|sales assistant|customer assistant|picker|packer|warehouse operative)\b/;
// "Assistant General Counsel" e afins: cargo alto com "assistant" na frente não é de entrada (QA-23).
const SENIOR = /\b(?:senior|sr\.?|lead|principal|head of|director|manager|staff engineer|architect|vp|chief|counsel|attorney|solicitor)\b/;
// "3+ years of experience", "minimum of 5 years": pede experiência de verdade.
// Também "3+ years of full-cycle B2B software sales" e "8 years post-qualification experience" (QA-23): N anos perto de
// um requisito (experience, sales, background, track record) ou depois de "at least"/"minimum".
const YEARS = /\b(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b(?:'|’)?[^.\n•;]{0,45}?\b(?:experience|sales|background|track record|in a similar|in an? [a-z-]+ role)\b|\b(?:at least|minimum(?: of)?|min\.?)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/g;

function maxYears(t) {
  let max = 0;
  for (const m of t.matchAll(YEARS)) max = Math.max(max, Number(m[1] || m[2]) || 0);
  return max;
}

function shortHours(t) {
  for (const m of t.matchAll(HOURS)) {
    if (m[1]) continue; // "at least 10 hours" é mínimo, não teto
    const hi = Number(m[3] || m[2]);
    if (hi > 0 && hi <= 30) return true;
  }
  return false;
}

/** job: { title, snippet?, description?, hours? } → { part, entry }. hours ("part" | "full") vem da própria fonte e vale mais que o texto. */
export function workType(job = {}) {
  const title = fold(job.title);
  const text = fold(`${job.title || ""} ${job.snippet || ""} ${job.description || ""}`);
  const part = job.hours === "part" ? true : job.hours === "full" ? false : PART.test(title) || PART.test(text) || (!FULL_ONLY.test(title) && shortHours(text));
  const senior = SENIOR.test(title);
  const entry = !senior && maxYears(text) < 2 && (ENTRY.test(text) || ENTRY_TITLE.test(title));
  return { part, entry };
}

export const isPartTime = (job) => workType(job).part;
export const isEntryLevel = (job) => workType(job).entry;
