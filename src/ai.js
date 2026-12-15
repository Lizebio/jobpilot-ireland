// Motor de IA: adapta o CV mestre a uma vaga, escreve carta, analisa match
// e importa um CV em texto. Usa a Claude API quando há credencial;
// caso contrário cai num modo heurístico local (o app continua funcional).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicInterviewPrep } from "./heuristic.js";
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
The knowledge bank holds real things the candidate knows/did that never made it onto a CV: surface the relevant ones into bullets, skills or projects when they fit the job.`;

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

export async function tailorCV(profile, job) {
  if (!client) return { cv: heuristicTailor(profile, job), mode: "heuristic" };
  const cv = await structured(TailoredCV, `${profileBlock(profile)}\n${jobBlock(job)}
Write the tailored CV for THIS job, in English. Pick the most relevant experience bullets (also from each experience's "hidden" list and the knowledge bank), rewrite them to mirror the job's language where truthful, order skills by relevance, keep it within 2 pages. "advice" must be in Brazilian Portuguese: concrete tips for this application (gaps, what to emphasise in interview).`);
  return { cv, mode: "ai" };
}

export async function coverLetter(profile, job, cv) {
  if (!client) return { ...heuristicLetter(profile, job), mode: "heuristic" };
  const out = await structured(LetterOut, `${profileBlock(profile)}\n${jobBlock(job)}\n<tailored_cv>${JSON.stringify(cv)}</tailored_cv>
Write a concise cover letter in English (max 250 words, Irish business tone, no clichés like "I am passionate"), referencing 2-3 concrete facts from the profile that match the job. State work-permission status only if the candidate has one (visa status: ${profile.ireland?.visaStatus || "unknown"}).`);
  return { ...out, mode: "ai" };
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
