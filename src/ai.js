// Motor de IA: adapta o CV mestre a uma vaga, escreve carta, analisa match
// e importa um CV em texto. Usa a Claude API quando há credencial;
// caso contrário cai num modo heurístico local (o app continua funcional).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicInterviewPrep } from "./heuristic.js";
import { analyzeJob, indexProfile, lintText, verifyClaims, estimatePages, normaliseText, humanise, aiStyle } from "./jobtext.js";
import { isPortuguese } from "./lexicon.js";
import { reviewCV } from "./review.js";
import { answerQuestion, classifyQuestion } from "./answers.js";
export { heuristicMatch, detectVisa } from "./heuristic.js";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
export const aiEnabled = Boolean(
  process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE,
);
const client = aiEnabled ? new Anthropic() : null;

// ---------- Schemas ----------
const ExperienceOut = z.object({
  company: z.string(),
  role: z.string(),
  location: z.string(),
  start: z.string(),
  end: z.string(),
  bullets: z.array(z.string()),
});
export const TailoredCV = z.object({
  headline: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(ExperienceOut),
  projects: z.array(z.object({ name: z.string(), description: z.string(), link: z.string() })),
  education: z.array(z.object({ school: z.string(), degree: z.string(), start: z.string(), end: z.string() })),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
  additional: z.array(z.object({ title: z.string(), text: z.string() })),
  keywords_matched: z.array(z.string()),
  keywords_missing: z.array(z.string()),
  match_score: z.number(),
  advice: z.array(z.string()),
});
const MatchOut = z.object({
  match_score: z.number(),
  keywords_matched: z.array(z.string()),
  keywords_missing: z.array(z.string()),
  visa_sponsorship: z.enum(["yes", "no", "unknown"]),
  seniority: z.string(),
  summary: z.string(),
});
const LetterOut = z.object({ subject: z.string(), body: z.string() });
const ProfileOut = z.object({
  personal: z.object({
    name: z.string(), headline: z.string(), email: z.string(), phone: z.string(),
    location: z.string(), linkedin: z.string(), github: z.string(), website: z.string(),
  }),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(z.object({
    company: z.string(), role: z.string(), location: z.string(), start: z.string(), end: z.string(),
    bullets: z.array(z.string()), tech: z.array(z.string()),
  })),
  education: z.array(z.object({ school: z.string(), degree: z.string(), start: z.string(), end: z.string() })),
  projects: z.array(z.object({ name: z.string(), description: z.string(), link: z.string(), tech: z.array(z.string()) })),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
});

const SYSTEM = `You are an expert CV writer and recruiter for the Irish job market (Dublin, Cork, Galway, Limerick and remote-from-Ireland roles).
Irish CV conventions: 2 pages max, no photo, no date of birth, no marital status, no PPSN; reverse-chronological; Irish/UK English spelling ("organise", "optimise"); achievement-oriented bullets with numbers where the source gives them; ATS-friendly plain structure.
HARD RULE - honesty: you may select, reorder, merge and reword ONLY facts present in the candidate's master profile and knowledge bank. Never invent employers, titles, dates, degrees, certifications, metrics or skills. If the job asks for something the candidate lacks, list it in keywords_missing and give advice; do not add it to the CV.
The knowledge bank holds real things the candidate knows/did that never made it onto a CV: surface the relevant ones into skills, projects or "additional" (volunteering / other experience) when they fit the job. Never put a knowledge-bank item under an employer it did not happen at.
Numbers: use only numbers that appear in the profile; never round up, never add a percentage the profile does not give.
Style: bullets start with a past-tense action verb (present tense only for the current job), no "I", no "Responsible for", 8-25 words, one idea each. Everything you write goes to Irish employers: English only, translate any Portuguese text from the profile faithfully (job titles to their usual Irish/UK equivalent, e.g. "Atendente" -> "Customer Service Assistant", "Vendedor" -> "Sales Assistant").
Banned phrases (clichés recruiters skip): "I am passionate about", "rock star", "ninja", "perfect candidate", "team player", "hard-working", "go-getter", "think outside the box", "results-driven", "dynamic", "leverage", "spearheaded", "orchestrated", "fostered", "honed", "adept", "seamlessly", "robust", "cutting-edge", "synergy", "To whom it may concern".`;

const aiError = (msg) => Object.assign(new Error(msg), { status: 502 });

async function structured(schema, user, effort = "medium") {
  let res;
  try {
    res = await callClaude(schema, user, effort);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw aiError("A IA está com muita demanda agora. Tente de novo em 1 minuto.");
    if (e instanceof Anthropic.AuthenticationError) throw aiError("Chave da IA inválida no servidor (ANTHROPIC_API_KEY).");
    if (e instanceof Anthropic.APIError) throw aiError(`A IA não respondeu (${e.status ?? "rede"}). Tente de novo.`);
    throw e;
  }
  if (res.stop_reason === "refusal") throw aiError("A IA recusou esta solicitação.");
  if (res.stop_reason === "max_tokens") throw aiError("Resposta da IA incompleta. Tente de novo.");
  if (!res.parsed_output) throw aiError("Resposta da IA em formato inválido. Tente de novo.");
  return res.parsed_output;
}

function callClaude(schema, user, effort) {
  return client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system: SYSTEM,
    messages: [{ role: "user", content: user }],
  });
}

// ---------- API pública ----------
const jobBlock = (job) => `<job>
Title: ${job.title}
Company: ${job.company || "-"}
Location: ${job.location || "-"}
Salary: ${job.salary || "-"}
Description:
${(job.description || "").slice(0, 20000)}
</job>`;
const profileBlock = (p) => `<master_profile>\n${JSON.stringify(p, null, 1)}\n</master_profile>`;

export async function analyzeMatch(profile, job) {
  if (!client) return { ...heuristicMatch(profile, job), mode: "heuristic" };
  const out = await structured(MatchOut, `${profileBlock(profile)}\n${jobBlock(job)}\nScore how well this candidate fits the job (0-100), considering skills, seniority, location and Irish work-permission requirements (candidate visa status: ${profile.ireland?.visaStatus || "unknown"}). Summary in Brazilian Portuguese, max 2 sentences.`, "low");
  return { ...out, mode: "ai" };
}

// Leitura da vaga feita pelo motor local: dá à IA o que realmente pesa (requisitos x boilerplate).
function jobHints(job) {
  const A = analyzeJob(job || {});
  const req = A.terms.filter((t) => t.required).map((t) => t.label), other = A.terms.filter((t) => !t.required && t.weight >= 0.5).map((t) => t.label);
  return `<job_analysis>
Role family: ${A.family || "unknown"}; seniority: ${A.seniority}; years asked: ${A.yearsMin ?? "not stated"}
Required: ${req.join(", ") || "-"}
Also mentioned: ${other.slice(0, 12).join(", ") || "-"}
Languages required: ${A.languages.filter((l) => l.req === 2).map((l) => l.lang || l.anyOf?.join("/")).join(", ") || "-"}
</job_analysis>`;
}
// Texto vindo do modelo: sem travessão, sem caracteres invisíveis e com as trocas seguras de “palavra de IA”.
const clean = (t) => humanise(normaliseText(t)).text;
const cleanLetter = (body) => String(body || "").split(/\n{2,}/).map((para) => para.split("\n").map((l) => clean(l)).join("\n")).join("\n\n");
const STYLE_RULES = "Write like a person, in plain Irish/UK English: no em dashes, no buzzwords (leverage, spearhead, seamless, results-oriented, passionate, dynamic, proven track record), no sentences ending in \", ensuring…\" or \", driving…\".";
// Confere a saída da IA: nada inventado, nada em português, no máximo 2 páginas. Itens com problema saem.
export function checkAICV(cv, profile, job) {
  const P = indexProfile(profile);
  const problems = [];
  cv.headline = clean(cv.headline || "");
  cv.summary = clean(cv.summary || "");
  for (const e of cv.experience || []) e.bullets = (e.bullets || []).map(clean);
  for (const a of cv.additional || []) a.text = clean(a.text || "");
  if (aiStyle(cv.summary).filter((h) => h.kind !== "cliche" && h.severity === "high").length >= 2) problems.push("summary");
  const bad = (txt) => isPortuguese(txt) || !verifyClaims(String(txt), profile, { job, P }).ok;
  for (const e of cv.experience || []) {
    const before = e.bullets.length;
    e.bullets = e.bullets.filter((b) => !bad(b));
    if (e.bullets.length < before) problems.push(`${before - e.bullets.length} item(ns) removido(s) em ${e.role}`);
  }
  cv.additional = (cv.additional || []).filter((a) => !bad(a.text));
  if (cv.summary && bad(cv.summary)) problems.push("summary");
  if (estimatePages(cv) > 2.05) problems.push("pages");
  return problems;
}

export async function tailorCV(profile, job) {
  const base = heuristicTailor(profile, job);
  if (!client) return { cv: base, mode: "heuristic" };
  const cv = await structured(TailoredCV, `${profileBlock(profile)}\n${jobBlock(job)}\n${jobHints(job)}
Write the tailored CV for THIS job, in English. Pick the most relevant experience bullets (also from each experience's "hidden" list), rewrite them to mirror the job's language where truthful, order skills by relevance (required ones first, only skills the profile proves), keep it within 2 pages. Older or unrelated jobs get 1-2 bullets. ${STYLE_RULES} "advice" must be in Brazilian Portuguese: concrete tips for this application (gaps, what to emphasise in interview).`);
  const problems = checkAICV(cv, profile, job);
  // Resumo inventado ou CV longo demais: usa o do motor local (sempre verificável).
  if (problems.includes("summary")) cv.summary = base.summary;
  if (problems.includes("pages") || !(cv.experience || []).some((e) => e.bullets.length)) return { cv: base, mode: "heuristic", fallback: problems };
  return { cv: { ...cv, coverage: base.coverage, prompts: base.prompts, blockers: base.blockers, family: base.family, layout: base.layout, sections: base.sections, archetype: base.archetype, pt_bullets: base.pt_bullets }, mode: "ai", checks: problems };
}

export async function coverLetter(profile, job, cv) {
  if (!client) return { ...heuristicLetter(profile, job), mode: "heuristic" };
  const out = await structured(LetterOut, `${profileBlock(profile)}\n${jobBlock(job)}\n<tailored_cv>${JSON.stringify(cv)}</tailored_cv>
Write a concise cover letter in English (150-250 words, plain Irish business tone): "Dear Hiring Manager," then one line on the role and what you do now; one paragraph linking the job's top 1-2 requirements to concrete facts (with their real numbers) from the profile; one short paragraph with languages, work permission and availability; a one-line close; "Kind regards," and the name. Don't repeat the CV, don't flatter the company, no clichés. ${STYLE_RULES} State work-permission status only if the candidate has one (visa status: ${profile.ireland?.visaStatus || "unknown"}). Subject: "Application: <job title> – <candidate name>".`);
  out.body = cleanLetter(out.body);
  out.subject = normaliseText(out.subject || "", { dash: false });
  // Carta com fato inventado, português ou clichê forte: usa a carta do motor local.
  const lint = lintText(out.body, { kind: "letter", job });
  const claims = verifyClaims(out.body, profile, { job });
  if (!claims.ok || lint.some((f) => f.severity === "high")) return { ...heuristicLetter(profile, job), mode: "heuristic", fallback: [...claims.issues.map((i) => i.token), ...lint.filter((f) => f.severity === "high").map((f) => f.excerpt || f.id)] };
  return { ...out, meta: { proofs: 1, detail: true, words: out.body.split(/\s+/).filter(Boolean).length }, mode: "ai" };
}

export async function importCVText(text) {
  if (!client) return { mode: "heuristic", profile: heuristicImport(text) };
  const out = await structured(ProfileOut, `Extract this CV into the structured master profile. Copy facts faithfully; use "" for unknown fields.\n<cv>\n${text.slice(0, 60000)}\n</cv>`, "low");
  out.skills = out.skills.map((name) => ({ name }));
  return { mode: "ai", profile: out };
}

export async function freelanceProposal(profile, gig) {
  if (!client) return { ...heuristicProposal(profile, gig), mode: "heuristic" };
  const out = await structured(LetterOut, `${profileBlock(profile)}\n${jobBlock(gig)}\nWrite a freelance proposal in the gig's language (max 180 words): restate the client's problem in one line, show 2 relevant proofs from the profile, propose a first step and ask one sharp question. Subject = short title.`, "low");
  return { ...out, mode: "ai" };
}

const PrepOut = z.object({
  questions: z.array(z.object({ question: z.string(), why: z.string(), answer_tips: z.string() })),
  questions_to_ask: z.array(z.string()),
  tips: z.array(z.string()),
});
export async function interviewPrep(profile, job) {
  if (!client) return { ...heuristicInterviewPrep(profile, job), mode: "heuristic" };
  const out = await structured(PrepOut, `${profileBlock(profile)}\n${jobBlock(job)}
Prepare this candidate for the interview for THIS job in Ireland. Give 8-10 likely questions (in English, as the interviewer would ask them), mixing competency/behavioural, technical for the role, motivation and Irish-specific ones (right to work given visa status "${profile.ireland?.visaStatus || "unknown"}", notice period, salary in EUR). For each: "why" (why they ask it) and "answer_tips" with a concrete STAR outline built ONLY from real facts in the profile/knowledge bank. "why", "answer_tips" and "tips" in Brazilian Portuguese; "questions_to_ask" (3-4 smart questions for the candidate to ask) in English.`);
  return { ...out, mode: "ai" };
}

// ---------- Avaliação do CV com IA (opcional): a nota é sempre do motor local; a IA só sugere reescritas verificadas ----------
const RewritesOut = z.object({ rewrites: z.array(z.object({ path: z.string(), text: z.string() })), summary_pt: z.string() });
export async function reviewCVSmart(input, opts = {}) {
  const review = reviewCV(input, opts);
  if (!client || !input.profile) return { ...review, ai: false };
  const weak = review.findings.filter((f) => f.path && /^experience\.\d+\.bullets\.\d+$/.test(f.path) && /^(imp|eng)\./.test(f.id)).slice(0, 8);
  if (!weak.length) return { ...review, ai: false };
  const list = weak.map((f) => `${f.path}: ${f.excerpt}`).join("\n");
  let out;
  try {
    out = await structured(RewritesOut, `${profileBlock(input.profile)}\n<weak_bullets>\n${list}\n</weak_bullets>
Rewrite each weak bullet for an Irish CV: action verb first, keep the same facts, use only numbers already in the profile (if none, don't add any), 8-25 words, English. ${STYLE_RULES} Return one rewrite per path. summary_pt: 1-2 frases em português do Brasil dizendo o que mais melhora este CV.`, "low");
  } catch { return { ...review, ai: false }; }
  const P = indexProfile(input.profile);
  for (const r of out.rewrites) {
    const f = weak.find((x) => x.path === r.path);
    r.text = clean(r.text);
    if (!f || isPortuguese(r.text) || !verifyClaims(r.text, input.profile, { P }).ok || aiStyle(r.text).some((h) => h.severity === "high")) continue;
    f.suggestion = r.text;
    f.ai = true;
    f.autofix = { id: `ai:${r.path}`, path: r.path, from: f.excerpt, to: r.text, kind: "ai_rewrite" };
  }
  return { ...review, ai: true, ai_summary_pt: out.summary_pt };
}

// ---------- Respostas de formulário com IA (só quando o motor local não sabe; sempre verificadas) ----------
export async function answerQuestionSmart(question, profile, job, letter) {
  const local = answerQuestion(question, profile, job, letter);
  if (local || !client) return local;
  const q = typeof question === "string" ? { label: question } : question;
  const cls = classifyQuestion(q.label, q);
  if (cls.owner === "form" || ["metrics", "cover_letter"].includes(cls.kind)) return null;
  const options = (q.options || []).map((o) => (typeof o === "string" ? o : o.label));
  const schema = z.object({ answer: options.length ? z.enum([...options, "UNKNOWN"]) : z.string(), grounded: z.boolean() });
  let out;
  try {
    out = await structured(schema, `${profileBlock(profile)}\n${jobBlock(job)}
Answer this application-form question for the candidate, in English, in at most 3 sentences, using ONLY facts from the profile. ${STYLE_RULES} If the profile does not clearly answer it, answer "UNKNOWN" and grounded=false.
Question: ${q.label}${options.length ? `\nOptions: ${options.join(" | ")}` : ""}`, "low");
  } catch { return null; }
  if (!out.grounded || out.answer === "UNKNOWN" || !out.answer) return null;
  if (!options.length) out.answer = clean(out.answer);
  if (!options.length && (isPortuguese(out.answer) || !verifyClaims(out.answer, profile, { job }).ok || lintText(out.answer, { kind: "answer" }).some((f) => f.severity === "high"))) return null;
  return { answer: out.answer, source: "cv", confidence: "medium", kind: cls.kind, ai: true };
}
