// Lógica sem IA, pura (sem dependências): roda no servidor Node e no navegador (versão GitHub Pages).
// ---------- Heurística local ----------
export const SKILL_DICT = [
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
export const norm = (s) => (s || "").toLowerCase();
export const hasTerm = (text, term) => {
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

export function scoreText(text, terms) {
  const t = norm(text);
  return terms.reduce((n, k) => n + (hasTerm(t, k) ? 1 : 0), 0);
}

export function heuristicTailor(profile, job) {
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

export function heuristicLetter(profile, job) {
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


export function heuristicImport(text) {
  return { summary: text.slice(0, 1500), skills: SKILL_DICT.filter((t) => hasTerm(norm(text), t)).map((name) => ({ name })) };
}

export function heuristicProposal(profile, gig) {
  return {
    subject: gig.title,
    body: `Hi,\n\nI read your brief for "${gig.title}". ${profile.summary || ""}\n\nRelevant skills: ${(profile.skills || []).slice(0, 8).map((s) => s.name || s).join(", ")}.\n\nHappy to share examples and a timeline on a quick call.\n\nBest,\n${profile.personal?.name || ""}`,
  };
}

// Vagas de exemplo: permitem testar o fluxo inteiro sem chaves nem rede.
export function demoJobs(keywords) {
  const k = keywords || "Software";
  const slug = (s) => s.toLowerCase().replace(/\W+/g, "-");
  const base = [
    ["Customer Support Specialist (Portuguese speaker)", "Fintech Dublin Ltd", "Dublin 2", "€32,000 - €36,000", "We are hiring a Portuguese-speaking Customer Support Specialist. Requirements: fluent English and Portuguese, Zendesk, CRM experience, excellent communication. Must have the right to work in Ireland (Stamp 4 or EU)."],
    [`${k} Developer`, "Cork Tech Solutions", "Cork (Hybrid)", "€55,000 - €70,000", `Join our team as a ${k} Developer. You will build REST APIs with Node.js and TypeScript, React front-end, PostgreSQL, Docker and AWS. Agile/Scrum. Visa sponsorship available via Critical Skills Employment Permit for the right candidate.`],
    ["Data Analyst", "Galway Medtech", "Galway", "€45,000", "Data Analyst with SQL, Python (pandas), Power BI and Excel. Stakeholder management and clear communication. Experience in healthcare a plus."],
    ["Barista / Front of House", "Grafton Coffee Co.", "Dublin 2", "€14.50/hour", "Experienced barista, food safety (HACCP), customer service, flexible hours. Students on Stamp 2 welcome (20h/week)."],
    ["Warehouse Operative", "Logistics Ireland", "Dublin 15", "€15/hour", "Warehouse picking/packing, manual handling certificate, forklift licence an advantage. Shift work."],
  ];
  return base.map(([title, company, location, salary, description], i) => ({
    source: "demo", external_id: `demo-${slug(k)}-${i}`, title, company, location, salary, description,
    url: "", remote: /remote|hybrid/i.test(location), posted_at: new Date(Date.now() - i * 86400000).toISOString(),
  }));
}
