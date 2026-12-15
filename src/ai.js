// Motor de IA: adapta o CV mestre a uma vaga, escreve carta, analisa match
// e importa um CV em texto. Usa a Claude API quando há credencial;
// caso contrário cai num modo heurístico local (o app continua funcional).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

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

async function structured(schema, user, effort = "medium") {
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system: SYSTEM,
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new Error("O modelo recusou esta solicitação.");
  if (res.stop_reason === "max_tokens") throw new Error("Resposta truncada (max_tokens).");
  if (!res.parsed_output) throw new Error("Resposta da IA em formato inválido.");
  return res.parsed_output;
}

// ---------- Heurística local ----------
const SKILL_DICT = [
  "javascript","typescript","react","angular","vue","node","node.js","express","next.js","python","django","flask","fastapi",
  "java","spring","kotlin","c#",".net","go","golang","rust","php","laravel","ruby","rails","swift","ios","android","flutter",
  "sql","postgresql","mysql","mongodb","redis","elasticsearch","graphql","rest","api","microservices","kafka","rabbitmq",
  "aws","azure","gcp","docker","kubernetes","terraform","ci/cd","jenkins","github actions","linux","git","devops",
  "machine learning","data analysis","power bi","tableau","excel","pandas","spark","airflow","dbt","snowflake","etl",
  "figma","ux","ui","seo","google analytics","salesforce","hubspot","sap","jira","agile","scrum","kanban",
  "customer service","customer support","sales","account management","b2b","crm","zendesk","bookkeeping","payroll",
  "accounting","sage","xero","quickbooks","project management","prince2","pmp","stakeholder management","leadership",
  "barista","hospitality","food safety","haccp","manual handling","forklift","warehouse","logistics","retail",
  "cleaning","healthcare assistant","qqi","nursing","care","childcare","garda vetting","safe pass","driving licence",
  "english","portuguese","spanish","french","german","italian","communication","teamwork","problem solving",
  "testing","qa","selenium","cypress","jest","security","networking","cisco","itil","service desk","helpdesk",
];
const norm = (s) => (s || "").toLowerCase();
const hasTerm = (text, term) => {
  const esc = term.replace(/[.*+?^${}()|[\]\\/#]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, "i").test(text);
};

function profileTerms(p) {
  const bag = new Set();
  (p.skills || []).forEach((s) => bag.add(norm(s.name || s)));
  (p.experience || []).forEach((e) => (e.tech || []).forEach((t) => bag.add(norm(t))));
  (p.projects || []).forEach((pr) => (pr.tech || []).forEach((t) => bag.add(norm(t))));
  (p.knowledgeBank || []).forEach((k) => (k.tags || []).forEach((t) => bag.add(norm(t))));
  const corpus = norm(JSON.stringify(p));
  SKILL_DICT.forEach((t) => hasTerm(corpus, t) && bag.add(t));
  bag.delete("");
  return bag;
}

function jobTerms(job) {
  const text = norm(`${job.title} ${job.description}`);
  return new Set(SKILL_DICT.filter((t) => hasTerm(text, t)));
}

export function detectVisa(text) {
  const t = norm(text);
  if (/(no|not|unable to|cannot|can't) (offer |provide )?(visa )?sponsor/.test(t) || /must (already )?have (the )?(right|permission) to work/.test(t) || /stamp 4 (required|only)/.test(t)) return 0;
  if (/visa sponsorship (is )?(available|provided|offered)|will sponsor|critical skills employment permit|work permit (support|provided|sponsorship)/.test(t)) return 1;
  return null;
}

export function heuristicMatch(profile, job) {
  const pt = profileTerms(profile);
  const jt = jobTerms(job);
  const jobText = norm(`${job.title} ${job.description}`);
  const matched = [...jt].filter((t) => pt.has(t) || [...pt].some((x) => x.length > 2 && hasTerm(t, x)));
  const missing = [...jt].filter((t) => !matched.includes(t));
  // Título: sobreposição com cargos-alvo / cargos anteriores
  const roles = [...(profile.targetRoles || []), ...(profile.experience || []).map((e) => e.role)].map(norm);
  const titleHit = roles.some((r) => r && r.split(/\s+/).filter((w) => w.length > 3).some((w) => hasTerm(norm(job.title), w)));
  const base = jt.size ? matched.length / jt.size : 0.4;
  let score = Math.round(base * 80 + (titleHit ? 20 : 0));
  if (!jt.size && titleHit) score = 70;
  const v = detectVisa(jobText);
  const needsSponsor = profile.ireland?.visaStatus === "needs_sponsorship";
  if (needsSponsor && v === 0) score = Math.min(score, 15);
  return {
    match_score: Math.max(0, Math.min(100, score)),
    keywords_matched: matched,
    keywords_missing: missing,
    visa_sponsorship: v === 1 ? "yes" : v === 0 ? "no" : "unknown",
    seniority: /senior|lead|principal|head of/i.test(job.title) ? "senior" : /junior|graduate|entry|intern/i.test(job.title) ? "junior" : "mid",
    summary: `${matched.length} de ${jt.size} competências detectadas na vaga aparecem no seu perfil.`,
  };
}

function scoreText(text, terms) {
  const t = norm(text);
  return terms.reduce((n, k) => n + (hasTerm(t, k) ? 1 : 0), 0);
}

function heuristicTailor(profile, job) {
  const m = heuristicMatch(profile, job);
  const terms = [...m.keywords_matched];
  const p = profile;
  const bankHits = (p.knowledgeBank || [])
    .map((k) => ({ k, s: scoreText(`${k.text} ${(k.tags || []).join(" ")}`, terms) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.k.text);

  const experience = (p.experience || []).map((e, i) => {
    const pool = [...(e.bullets || []), ...(e.hidden || [])];
    const ranked = pool.map((b, idx) => ({ b, s: scoreText(b, terms) * 10 - idx })).sort((a, b) => b.s - a.s);
    return {
      company: e.company || "", role: e.role || "", location: e.location || "", start: e.start || "", end: e.end || "Present",
      bullets: ranked.slice(0, i === 0 ? 6 : 4).map((x) => x.b),
    };
  });
  if (bankHits.length && experience[0]) experience[0].bullets.push(...bankHits.slice(0, 2));

  const allSkills = (p.skills || []).map((s) => s.name || s);
  const skills = [...allSkills].sort((a, b) => scoreText(b, terms) - scoreText(a, terms));
  const projects = (p.projects || [])
    .map((pr) => ({ pr, s: scoreText(`${pr.description} ${(pr.tech || []).join(" ")}`, terms) }))
    .sort((a, b) => b.s - a.s).slice(0, 3)
    .map(({ pr }) => ({ name: pr.name || "", description: pr.description || "", link: pr.link || "" }));

  return {
    headline: job.title || p.personal?.headline || "",
    summary: p.summary || "",
    skills: skills.slice(0, 16),
    experience,
    projects,
    education: (p.education || []).map((e) => ({ school: e.school || "", degree: e.degree || "", start: e.start || "", end: e.end || "" })),
    certifications: p.certifications || [],
    languages: (p.languages || []).map((l) => (typeof l === "string" ? l : l.level ? `${l.name} (${l.level})` : l.name)).filter(Boolean),
    keywords_matched: m.keywords_matched,
    keywords_missing: m.keywords_missing,
    match_score: m.match_score,
    advice: [
      "Modo heurístico (sem IA): bullets reordenados por relevância. Configure ANTHROPIC_API_KEY para reescrita completa.",
      ...(m.keywords_missing.length ? [`A vaga cita: ${m.keywords_missing.join(", ")}. Se você tem experiência real com isso, adicione ao Banco de Conhecimento.`] : []),
    ],
  };
}

function heuristicLetter(profile, job) {
  const name = profile.personal?.name || "";
  const top = (profile.experience || [])[0];
  return {
    subject: `Application: ${job.title}${job.company ? " - " + job.company : ""}`,
    body: `Dear Hiring Manager,

I am writing to apply for the ${job.title} position${job.company ? " at " + job.company : ""}. ${top ? `In my most recent role as ${top.role} at ${top.company}, I ${(top.bullets?.[0] || "delivered results for the team").replace(/^[A-Z]/, (c) => c.toLowerCase()).replace(/\.$/, "")}.` : ""}

${profile.summary || ""}

I am based in ${profile.personal?.location || "Ireland"}${profile.ireland?.visaStatus && profile.ireland.visaStatus !== "needs_sponsorship" ? " and have full permission to work in Ireland" : ""}, and I would welcome the opportunity to discuss how I can contribute to your team.

Kind regards,
${name}`,
  };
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
  if (!client) {
    return {
      mode: "heuristic",
      profile: { summary: text.slice(0, 1500), skills: SKILL_DICT.filter((t) => hasTerm(norm(text), t)).map((name) => ({ name })) },
    };
  }
  const out = await structured(ProfileOut, `Extract this CV into the structured master profile. Copy facts faithfully; use "" for unknown fields.\n<cv>\n${text.slice(0, 60000)}\n</cv>`, "low");
  out.skills = out.skills.map((name) => ({ name }));
  return { mode: "ai", profile: out };
}

export async function freelanceProposal(profile, gig) {
  if (!client) {
    return {
      mode: "heuristic",
      subject: gig.title,
      body: `Hi,\n\nI read your brief for "${gig.title}". ${profile.summary || ""}\n\nRelevant skills: ${(profile.skills || []).slice(0, 8).map((s) => s.name || s).join(", ")}.\n\nHappy to share examples and a timeline on a quick call.\n\nBest,\n${profile.personal?.name || ""}`,
    };
  }
  const out = await structured(LetterOut, `${profileBlock(profile)}\n${jobBlock(gig)}\nWrite a freelance proposal in the gig's language (max 180 words): restate the client's problem in one line, show 2 relevant proofs from the profile, propose a first step and ask one sharp question. Subject = short title.`, "low");
  return { ...out, mode: "ai" };
}
