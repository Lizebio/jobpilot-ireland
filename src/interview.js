// Depois do envio: entrevista, e-mails e oferta. Sem IA, sem fatos novos.
// - interviewKit: perguntas prováveis (área da vaga + a própria vaga + as de sempre na Irlanda), cada uma com um
//   rascunho em inglês montado só com o que está no perfil. O que o perfil não diz fica como lacuna "[...]" para a
//   pessoa completar. Nenhum número entra se não estiver no perfil.
// - dayChecklist: o que fazer no dia (presencial, vídeo, telefone).
// - emailsFor: confirmar, agradecer, cobrar retorno, pedir a oferta por escrito, aceitar e recusar.
// - checkOffer: valor por hora contra o salário mínimo, horas contra o stamp, contrato escrito, férias, payslip.
// Roda no navegador (cópia em _site/) e no Node (testes).
import { heuristicMatch, hasTerm, norm } from "./heuristic.js";
import { analyzeJob, familyOf, enRole, draftEnglish, hashStr, normaliseText, startsWithVerb, cleanTitle } from "./jobtext.js";
import { isPortuguese } from "./lexicon.js";

// ---------- Regras da Irlanda (com fonte e data de conferência) ----------
// Valores mudam: cada um tem fonte oficial e a data em que foi conferido. Atualize aqui e nos testes.
export const IE = {
  minWage: { hourly: 14.15, year: 2026, checked: "2026-12-24", source: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/pay-and-employment/pay-inc-minimum-wage/" },
  stamp2: { term: 20, holiday: 40, source: "https://www.irishimmigration.ie/my-situation-has-changed-since-i-arrived-in-ireland/stamps/" },
  maxWeek: 48,
  contract: { coreDays: 5, fullMonths: 1, source: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/contracts-of-employment/employment-contracts/" },
  leave: { weeks: 4, publicHolidays: 10, source: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/leave-and-holidays/holiday-leave/" },
  probationMonths: 6,
  pps: "https://www.gov.ie/en/service/12e6d5-get-a-personal-public-service-pps-number/",
};
// Stamp 2: 40h por semana de 1º de junho a 30 de setembro e de 15 de dezembro a 15 de janeiro.
export function stamp2Holiday(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate();
  return (m >= 6 && m <= 9) || (m === 12 && day >= 15) || (m === 1 && day <= 15);
}
const VISA_LINE = {
  irish: "Yes, I'm an Irish citizen.",
  eu: "Yes, I'm an EU citizen, so I don't need a permit or sponsorship.",
  stamp4: "Yes, I hold Stamp 4, so I can work in any job without a permit.",
  stamp1g: "Yes, I hold Stamp 1G, which lets me work full-time without sponsorship.",
  stamp2: `Yes, I'm on Stamp 2. I can work up to ${IE.stamp2.term} hours a week during term, and up to ${IE.stamp2.holiday} hours a week from June to September and from 15 December to 15 January.`,
  stamp3: "[Stamp 3 não permite trabalhar. Confira sua situação antes da entrevista.]",
  stamp1: "I'm on Stamp 1 with an employment permit. [complete: o que muda se trocar de empregador]",
  needs_sponsorship: "I would need an employment permit to take this role. [complete: se o cargo está na Critical Skills Occupations List, diga]",
};

// ---------- Fatos do perfil ----------
const textOf = (b) => (typeof b === "string" ? b : b?.text || "");
// Todos os pontos de experiência do perfil (inclusive os que ficam fora do CV), em inglês quando dá.
export function factsOf(profile) {
  const out = [];
  (profile?.experience || []).forEach((e, i) => {
    const role = roleEn(e.role), company = String(e.company || "").replace(/\s*\(.*\)\s*$/, "").trim();
    const current = /present|current|now|atual|hoje/i.test(String(e.end || "")) || !e.end;
    for (const kind of ["bullets", "achievements", "hidden"]) (e?.[kind] || []).forEach((b) => {
      let t = textOf(b).replace(/^[\s•·▪●◦*\-–]+/, "").trim();
      if (!t) return;
      let pt = false;
      if (isPortuguese(t)) { const d = draftEnglish(t); if (d.en) t = d.en; else pt = true; }
      out.push({ text: t.replace(/[.;]+$/, ""), role, company, current, exp: i, pt });
    });
  });
  return out;
}
// Cargo em inglês: "Atendente / Barista" → "Barista"; "Vendedora" → "Sales Assistant". Sem equivalente: como está.
export function roleEn(r) {
  const s = String(r || "").trim();
  const parts = s.split(/\s*[/|]\s*/).filter(Boolean);
  return enRole(s) || parts.find((x) => !isPortuguese(x) && !enRole(x)) || parts.map((x) => enRole(x)).find(Boolean) || s;
}
// "Led onboarding..." → "I led onboarding...". "Promoted to..." → "I was promoted to...".
export function firstPerson(t) {
  const s = String(t || "").trim();
  if (!s) return "";
  if (/^(i|we|my)\b/i.test(s)) return s.charAt(0).toUpperCase() + s.slice(1);
  if (/^(promoted|awarded|selected|recognised|recognized|nominated|chosen|asked|trusted|given|invited|rehired)\b/i.test(s)) return `I was ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  if (/^responsible for\b/i.test(s)) return `I was ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  if (startsWithVerb(s)) return `I ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  // Sem verbo ("Customer service and stock"): vira responsabilidade, sem acrescentar fato.
  return /^[A-Z][a-z]/.test(s) && !/^[A-Z]{2}/.test(s) ? `I was responsible for ${s.charAt(0).toLowerCase()}${s.slice(1)}` : `I was responsible for ${s}`;
}
const GERUND = { cutting: "cut", reducing: "reduced", saving: "saved", increasing: "increased", improving: "improved", raising: "raised", lowering: "lowered",
  bringing: "brought", achieving: "achieved", growing: "grew", keeping: "kept", boosting: "boosted", halving: "halved", doubling: "doubled", generating: "generated", winning: "won" };
// Separa ação e resultado: "X, cutting Y" → { action: "X", result: "That cut Y." }. Resultado só com número ou palavra de resultado.
export function splitResult(t) {
  const s = String(t || "").trim().replace(/[.;]+$/, "");
  let m = s.match(/^(.*?),?\s+(?:and\s+)?(cutting|reducing|saving|increasing|improving|raising|lowering|bringing|achieving|growing|keeping|boosting|halving|doubling|generating|winning)\s+(.+)$/i);
  if (m && m[1].length > 8) return { action: m[1], result: `That ${GERUND[m[2].toLowerCase()]} ${m[3]}.` };
  m = s.match(/^(.*?),?\s+(?:with|achieving|reaching)\s+(\d[\d.,]*\s*%?.*)$/i);
  if (m && m[1].length > 8 && /\d/.test(m[2])) return { action: m[1], result: `The result was ${m[2]}.` };
  m = s.match(/^(.*?),?\s+(?:leading to|resulting in|which (?:cut|reduced|saved|increased|improved|led to))\s+(.+)$/i);
  if (m && m[1].length > 8) return { action: m[1], result: `That led to ${m[2]}.` };
  return { action: s, result: "" };
}

// ---------- STAR ----------
const TOPIC = {
  customer: /\b(customer|client|guest|patient|resident|caller|ticket|complain|escalat|csat|satisfaction|feedback|review|refund)/i,
  pressure: /\b(busy|peak|rush|black friday|christmas|volume|deadline|launch|\d+\+?\s*(tickets|customers|covers|orders|calls|guests|rooms|tables|coffees|deliveries|pallets)|per (day|shift|hour|week)|\/(day|shift|hour)|a day)\b/i,
  team: /\b(team|colleague|trained|training|coach|mentor|new (hires|staff|starters)|cover(ed)? shifts?|together|cross-functional)/i,
  improve: /\b(improv|reduc|cut|sav(ed|ing)|automat|built|created|introduc|streamlin|redesign|set up|launched|fixed|new process|organis|organiz)/i,
  lead: /\b(led|lead|supervis|managed (a |the )?team|team lead|shift lead|coordinat|trained \d|coach|mentor|in charge)/i,
  quality: /\b(hygiene|haccp|food safety|safety|clean|standard|quality|audit|complian|accura|check|stock count|cash|till)/i,
  sales: /\b(sales|sold|upsell|target|revenue|conversion|basket|kpi|quota|pipeline|deal|commission)/i,
  data: /\b(sql|excel|dashboard|report|analys|data|power bi|tableau|python|metric|forecast)/i,
  tech: /\b(built|develop|deploy|designed|architect|migrat|api|service|tests?|bug|incident|performance|latency|scal|release|code)/i,
  care: /\b(care|resident|patient|elderly|child|safeguard|personal care|medication|dignity|support(ed)? (people|residents|clients|families))/i,
};
const pickFact = (facts, used, test) => {
  const score = (f) => (test(f.text) ? 10 : 0) + (/\d/.test(f.text) ? 3 : 0) + (f.pt ? -6 : 0) + (f.exp === 0 ? 1 : 0);
  return facts.filter((f) => !used.has(f.text) && test(f.text)).sort((a, b) => score(b) - score(a))[0] || null;
};
// Um STAR a partir de um ponto real do perfil. O que falta fica como lacuna.
export function starFrom(f) {
  if (!f) return null;
  const { action, result } = splitResult(f.text);
  const where = f.company ? `${f.role ? `As ${/^[aeiou]/i.test(f.role) ? "an" : "a"} ${f.role} at ${f.company}` : `At ${f.company}`}` : f.role ? `As ${/^[aeiou]/i.test(f.role) ? "an" : "a"} ${f.role}` : "In a previous job";
  const s = `${where}, [complete: o que estava acontecendo? Ex.: um dia muito cheio, um cliente insatisfeito, um problema que se repetia].`;
  const t = "[complete: qual era a sua responsabilidade nisso?]";
  const a = `${firstPerson(action)}.`;
  const r = result || "[complete: o que mudou depois? Um número, se tiver (tempo, clientes, nota). Sem número, diga o que melhorou.]";
  return { from: [f.role, f.company].filter(Boolean).join(", "), fact: f.text, pt: f.pt, s, t, a, r, draft: `${s} ${t} ${a} ${r}`.replace(/\s+/g, " ").trim() };
}

// Sem exemplo no perfil: o esqueleto STAR para a pessoa preencher com um caso real.
const STAR_EMPTY = "[Situação: onde e quando foi] [Tarefa: o que cabia a você] I [Ação: o que você fez, passo a passo]. [Resultado: o que mudou; um número, se tiver]";
// ---------- Perguntas por área ----------
const AV = { id: "availability", en: "What is your availability? Can you work weekends, evenings and bank holidays?", why: "Em hotelaria e varejo é das primeiras perguntas.", tip: "Diga os dias e horários exatos. Se tem Stamp 2, diga o limite de horas sem rodeio." };
const BANKS = {
  hospitality: [
    { id: "unhappy", en: "How would you handle a customer who is unhappy with their order?", why: "Testa calma e bom senso com cliente.", tip: "Ouvir, pedir desculpas, resolver (refazer, trocar) e chamar o gerente se passar do seu limite.", topic: "customer" },
    { id: "busy", en: "Tell me about a time you worked a really busy shift. How did you keep up?", why: "Hotelaria vive de pico.", tip: "Mostre como você organizou as tarefas e ajudou a equipe.", topic: "pressure" },
    { id: "team", en: "How do you work with the rest of the team when it gets busy?", why: "Querem alguém que ajuda sem ser chamado.", tip: "Exemplo real de quando cobriu alguém ou dividiu tarefas.", topic: "team" },
    { id: "service", en: "What does good customer service mean to you?", why: "Pergunta de valores, comum em cafés e hotéis.", tip: "Uma frase sua e um exemplo curto. Evite frase pronta.", topic: "customer" },
    AV,
  ],
  kitchen: [
    { id: "hygiene", en: "How do you keep food safe and the kitchen clean during service?", why: "Segurança alimentar é obrigatória (HACCP).", tip: "Fale de etiquetas, temperatura, limpar enquanto trabalha. Cite HACCP só se você fez o curso.", topic: "quality" },
    { id: "busy", en: "Tell me about a busy service and how you kept up.", why: "Querem saber se você aguenta o ritmo.", tip: "Quantos pratos ou mesas, se você souber. Como você se organizou.", topic: "pressure" },
    { id: "chef", en: "How do you take instructions from the head chef when things are hectic?", why: "Cozinha é hierarquia.", tip: "Ouvir, repetir o pedido (“yes, chef”), perguntar se não entendeu.", topic: "team" },
    AV,
  ],
  retail: [
    { id: "refund", en: "How would you deal with a customer who wants a refund you can't give?", why: "Testa como você diz “não” com educação.", tip: "Explicar a regra, oferecer o que dá (troca, crédito) e chamar o gerente se preciso.", topic: "customer" },
    { id: "sale", en: "Tell me about a time you helped a customer find exactly what they needed.", why: "Mostra atendimento e venda.", tip: "Exemplo real. Se vendeu algo a mais, diga.", topic: "sales" },
    { id: "quiet", en: "What do you do when the shop is quiet?", why: "Querem iniciativa.", tip: "Repor, organizar, limpar, aprender o produto. Um exemplo seu.", topic: "improve" },
    AV,
  ],
  cleaning: [
    { id: "standard", en: "How do you make sure a room or area meets the standard?", why: "Qualidade é o trabalho.", tip: "Sua rotina passo a passo e como você confere no fim.", topic: "quality" },
    { id: "time", en: "How do you organise your time when you have a lot of rooms or areas to finish?", why: "Querem ritmo com qualidade.", tip: "Quantos quartos por turno, se você souber. Ordem que segue.", topic: "pressure" },
    { id: "found", en: "What would you do if you found something broken, or a guest's belongings?", why: "Testa honestidade.", tip: "Avisar o supervisor na hora e seguir a regra da empresa (achados e perdidos)." },
    AV,
  ],
  care: [
    { id: "whycare", en: "Why do you want to work in care?", why: "Primeira pergunta quase sempre.", tip: "Motivo real e curto. Se cuidou de alguém da família, pode contar." },
    { id: "distress", en: "Tell me about a time you supported someone who was upset or distressed.", why: "Mostra empatia na prática.", tip: "O que você fez, o que disse e como a pessoa ficou.", topic: "care" },
    { id: "safeguard", en: "What would you do if you were worried about someone's safety?", why: "Safeguarding é obrigatório (HIQA, Children First).", tip: "Não investigar sozinho: registrar o que viu e avisar na hora a pessoa responsável (designated person)." },
    { id: "dignity", en: "How do you protect a person's dignity during personal care?", why: "Pergunta clássica em care.", tip: "Pedir licença, explicar o que vai fazer, porta fechada, cobrir a pessoa, deixar ela fazer o que consegue.", topic: "care" },
  ],
  hands: [
    { id: "safety", en: "How do you make sure you work safely?", why: "Segurança vem primeiro em armazém e obra.", tip: "Equipamento de proteção, seguir o treinamento, avisar riscos. Cite o Safe Pass ou o curso só se você tem.", topic: "quality" },
    { id: "target", en: "Tell me about a time you had to hit a target or finish on a deadline.", why: "Trabalho medido por produtividade.", tip: "Número real, se tiver (pedidos, entregas, paletes).", topic: "pressure" },
    { id: "physical", en: "Are you comfortable with physical work and early starts?", why: "Querem saber se você aguenta a rotina.", tip: "Responda direto e diga os horários que pode." },
  ],
  client: [
    { id: "difficult", en: "Tell me about a time you dealt with a difficult customer.", why: "A pergunta mais comum em atendimento.", tip: "Mostre o que você fez, não o que o cliente fez.", topic: "customer" },
    { id: "volume", en: "How do you handle a lot of requests at the same time?", why: "Volume é o dia a dia.", tip: "Como você prioriza (urgência, SLA) e um número do seu dia, se tiver.", topic: "pressure" },
    { id: "improve", en: "Tell me about a time you improved something for your customers or your team.", why: "Diferencia quem só cumpre tarefa.", tip: "O problema, o que você mudou e o resultado.", topic: "improve" },
    { id: "explain", en: "How would you explain something technical to a customer who isn't technical?", why: "Comunicação simples.", tip: "Exemplo real: palavras simples, um passo de cada vez, conferir se entendeu.", topic: "customer" },
  ],
  sales: [
    { id: "proud", en: "Tell me about a target or deal you're proud of.", why: "Vendas é número.", tip: "Só números reais do seu CV.", topic: "sales" },
    { id: "rejection", en: "How do you deal with rejection?", why: "Testa resiliência.", tip: "Um caso real e o que você aprendeu." },
    { id: "prepare", en: "How do you prepare for a first call with a new client?", why: "Mostra método.", tip: "Pesquisa, perguntas, próximo passo combinado.", topic: "customer" },
  ],
  office: [
    { id: "priorities", en: "How do you prioritise when several people need something from you?", why: "Escritório é muita demanda ao mesmo tempo.", tip: "Prazo, impacto, combinar com quem pediu. Um exemplo.", topic: "pressure" },
    { id: "mistake_fix", en: "Tell me about a time you spotted and fixed an error.", why: "Atenção a detalhe.", tip: "Como você viu, o que corrigiu e o que mudou para não repetir.", topic: "quality" },
    { id: "tools", en: "Which tools do you use every day?", why: "Confere o que está no CV.", tip: "Cite só o que você usa de verdade e para quê." },
  ],
  analytic: [
    { id: "analysis", en: "Tell me about an analysis you did that changed a decision.", why: "Querem impacto, não só relatório.", tip: "A pergunta, os dados, o que você recomendou e o que a empresa fez.", topic: "data" },
    { id: "check", en: "How do you make sure your numbers are right?", why: "Erro de número custa caro.", tip: "Conferências que você faz (totais, amostra, outra fonte).", topic: "quality" },
    { id: "process", en: "Tell me about a process you improved.", why: "Operações e finanças vivem de processo.", tip: "Antes, depois e o número, se tiver.", topic: "improve" },
  ],
  tech: [
    { id: "project", en: "Tell me about a project you're proud of. What was your part in it?", why: "Querem o seu papel, não o do time.", tip: "Use “I” para o que você fez. Decisões e por quê.", topic: "tech" },
    { id: "incident", en: "Tell me about a hard bug or incident. How did you solve it?", why: "Mostra como você pensa sob pressão.", tip: "Sintoma, como achou a causa, a correção e o que mudou depois.", topic: "tech" },
    { id: "disagree", en: "Tell me about a time you disagreed with a technical decision.", why: "Trabalho em equipe.", tip: "Como você argumentou com dados e aceitou a decisão final.", topic: "team" },
  ],
};
const GROUP = { hosp_front: "hospitality", kitchen: "kitchen", retail: "retail", cleaning: "cleaning", care: "care", childcare: "care", logistics: "hands", construction: "hands", security: "hands",
  cs: "client", support: "client", sales: "sales", office: "office", hr: "office", legal: "office", marketing: "office", data: "analytic", ops: "analytic", finance: "analytic", tech: "tech" };
export const GROUP_PT = { hospitality: "hotelaria e cafés", kitchen: "cozinha", retail: "loja e varejo", cleaning: "limpeza e housekeeping", care: "cuidados", hands: "armazém, obra e segurança",
  client: "atendimento ao cliente", sales: "vendas", office: "escritório", analytic: "dados, operações e finanças", tech: "tecnologia" };
export const groupOf = (job) => GROUP[analyzeJob(job || {}).family || familyOf(job?.title)] || "client";

const sentences = (s, n) => String(s || "").split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, n).join(" ");
const companyName = (job) => String(job?.company || "").replace(/\s*\(.*\)\s*$/, "").trim();

// Kit completo para uma vaga: { group, sections: [{ id, title, items: [{ id, en, why, tip, star?, draft }] }], ask, gaps }
export function interviewKit(profile = {}, job = {}, { today = new Date() } = {}) {
  const facts = factsOf(profile), used = new Set();
  const use = (test) => { const f = pickFact(facts, used, test); if (f) used.add(f.text); return f; };
  const group = groupOf(job), co = companyName(job), title = cleanTitle(job.title || "") || "this role";
  const A = analyzeJob(job);
  const m = heuristicMatch(profile, job, { A });
  const visa = profile?.ireland?.visaStatus || "";
  const last = (profile?.experience || [])[0];
  const lastRole = last ? roleEn(last.role) : "";
  const item = (q, topic) => {
    const f = topic ? use(TOPIC[topic] ? (t) => TOPIC[topic].test(t) : topic) : null;
    const star = starFrom(f);
    return { id: q.id, en: q.en, why: q.why, tip: q.tip, ...(star ? { star, draft: star.draft } : { draft: q.draft || (topic ? STAR_EMPTY : "") }) };
  };

  // 1. Abertura
  const summary = isPortuguese(profile?.summary || "") ? "" : sentences(profile?.summary, 2);
  const about = [summary || "[complete: quem você é profissionalmente em 1 ou 2 frases, em inglês]",
    last ? `Most recently I ${/present|current|atual/i.test(String(last.end || "")) || !last.end ? "have been working" : "worked"} as ${/^[aeiou]/i.test(lastRole) ? "an" : "a"} ${lastRole}${last.company ? ` at ${last.company.replace(/\s*\(.*\)\s*$/, "")}` : ""}.` : "",
    `[complete: por que esta vaga${co ? ` na ${co}` : ""} e o que você quer fazer a seguir]`].filter(Boolean).join(" ");
  const opening = [
    { id: "about", en: "Tell me about yourself.", why: "Abre quase toda entrevista na Irlanda.", tip: "Até 90 segundos: o que você faz, uma conquista ligada à vaga e por que esta empresa. Não conte a vida toda.", draft: about },
    { id: "why", en: co ? `Why do you want to work at ${co}?` : `Why are you interested in this ${title} role?`, why: "Testa se você pesquisou a empresa.",
      tip: "Cite uma coisa concreta: um produto, uma loja que você visitou, algo do site ou de uma notícia. Ligue a algo que você já fez.",
      draft: `[complete: uma coisa concreta sobre ${co || "a empresa"}]. ${last ? `It connects with my work as ${/^[aeiou]/i.test(lastRole) ? "an" : "a"} ${lastRole}, where [complete: o que você fazia que tem a ver].` : "[complete: o que você já fez que tem a ver]"}` },
  ];

  // 2. Área da vaga
  // Quem tem menos exemplos possíveis escolhe primeiro (assim o "dia cheio" não fica sem o ponto dos 200 clientes por dia).
  const cands = (q) => (q.topic ? facts.filter((f) => TOPIC[q.topic].test(f.text)).length : 99);
  const order = BANKS[group].map((q, i) => [q, i]).sort(([a], [b]) => cands(a) - cands(b));
  const area = [];
  for (const [q, i] of order) area[i] = q.id === "availability" ? { ...q, draft: availabilityDraft(visa, A, today) } : item(q, q.topic);

  // 3. Da própria vaga: o que você tem (com exemplo) e o que falta (com honestidade)
  const jobQs = [];
  for (const k of (m.keywords_matched || []).slice(0, 3)) {
    const f = use((t) => hasTerm(norm(t), k));
    if (!f) continue;
    const star = starFrom(f);
    jobQs.push({ id: `has:${k}`, en: `Can you give me an example of your experience with ${k}?`, why: `A vaga pede ${k} e está no seu perfil.`, tip: "Conte um caso só, com começo, meio e fim.", star, draft: star.draft });
  }
  for (const k of (m.required_missing?.length ? m.required_missing : m.keywords_missing || []).slice(0, 2)) {
    jobQs.push({ id: `gap:${k}`, en: `This role involves ${k}. How would you get up to speed?`, why: `A vaga cita ${k} e isso não aparece no seu perfil.`,
      tip: "Seja honesto. Diga o que já fez de parecido e como vai aprender nas primeiras semanas. Não diga que sabe se não sabe.",
      draft: `I haven't used ${k} in a job yet. [complete: algo parecido que você já fez]. In my first weeks I would [complete: como você vai aprender: curso, colega, prática].` });
  }

  // 4. Comportamentais de sempre
  const behaviour = [];
  if (!area.some((q) => q.id === "team") && !jobQs.length) behaviour.push(item({ id: "teamwork", en: "Tell me about a time you worked as part of a team.", why: "Pergunta comportamental clássica.", tip: "O seu papel no time, não o do time." }, "team"));
  behaviour.push({ id: "mistake", en: "Tell me about a mistake you made at work and what you learned.", why: "Testa honestidade e maturidade.",
    tip: "Escolha um erro real e pequeno, já resolvido. Foque no que você mudou depois. Não invente e não diga que nunca errou.",
    draft: "[complete: um erro real e pequeno]. I [complete: o que fez para corrigir]. Since then I [complete: o que mudou na sua forma de trabalhar]." });

  // 5. Irlanda
  const ie = [
    { id: "rtw", en: "Do you have the right to work in Ireland?", why: "O empregador é obrigado a conferir.", tip: "Responda direto. Leve o cartão IRP se for presencial.", draft: VISA_LINE[visa] || "[complete: seu status: Stamp 1G, Stamp 2, Stamp 4, cidadão UE...]" },
    { id: "start", en: "When could you start? What is your notice period?", why: "Recrutadores irlandeses sempre perguntam.", tip: "Data concreta. Ex.: “I can start immediately” ou “I have two weeks' notice”.",
      draft: startDraft(profile?.ireland?.availableFrom) },
    { id: "salary", en: "What are your salary expectations?", why: "Comum já na primeira conversa.",
      tip: `${job.salary ? `O anúncio diz ${job.salary}. ` : ""}Dê uma faixa (por hora em hotelaria e varejo, por ano bruto em escritório). O mínimo legal em ${IE.minWage.year} é €${IE.minWage.hourly.toFixed(2).replace(".", ",")} por hora.`,
      draft: job.salary ? `Based on the advert, I understand the range is ${job.salary}, and that works for me. [complete: ajuste se precisar]` : "[complete: sua faixa em euros, por hora ou por ano]" },
  ];
  if (!area.some((q) => q.id === "availability") && (visa === "stamp2" || A.hours?.kind === "part_time")) ie.push({ ...AV, draft: availabilityDraft(visa, A, today) });

  const sections = [
    { id: "opening", title: "Para abrir", items: opening },
    { id: "area", title: `Comuns em ${GROUP_PT[group]}`, items: area },
    ...(jobQs.length ? [{ id: "job", title: "Desta vaga", items: jobQs }] : []),
    { id: "behaviour", title: "Comportamentais", items: behaviour },
    { id: "ireland", title: "Visto, início e salário", items: ie },
  ];
  const ask = [
    "What would a typical day or shift look like in this role?",
    "What does success look like in the first three months?",
    group === "hospitality" || group === "retail" || group === "kitchen" || group === "cleaning" ? "How are the rotas organised, and how much notice do you give for shifts?" : "How is the team structured, and who would I work with most closely?",
    "What are the next steps in the process?",
  ];
  return { group, area: GROUP_PT[group], company: co, title, sections, ask, gaps: sections.reduce((n, s) => n + s.items.reduce((k, q) => k + gapCount(q.draft), 0), 0) };
}
function availabilityDraft(visa, A, today) {
  if (visa === "stamp2") {
    const full = A?.hours?.kind === "full_time" || (A?.hours?.perWeek || 0) > IE.stamp2.term;
    return `${VISA_LINE.stamp2} ${full ? "[atenção: a vaga parece de tempo integral. Diga com clareza quantas horas você pode.] " : ""}${stamp2Holiday(today) ? "Right now I'm in a holiday period, so I can do more hours until it ends. " : ""}[complete: dias e horários em que você pode]`;
  }
  return "I'm available [complete: dias e horários]. [complete: fins de semana e feriados: sim ou não]";
}
function startDraft(av) {
  const s = String(av || "").trim();
  if (!s) return "[complete: quando você pode começar]";
  if (/immediat|imediat|agora|now/i.test(s)) return "I can start immediately.";
  if (isPortuguese(s)) return "[complete: quando você pode começar, em inglês]";
  return `I can start ${/^\d|^(on|from|in)\b/i.test(s) ? "" : "from "}${s}.`;
}
export const gapCount = (s) => (String(s || "").match(/\[[^\]]+\]/g) || []).length;

// ---------- Checklist do dia ----------
export function dayChecklist(kind = "in_person", group = "client") {
  const common = [
    "Reler a vaga e o CV que você mandou para ela",
    "Ensaiar em voz alta o “Tell me about yourself” (até 90 segundos)",
    "Ter 2 perguntas prontas para fazer no final",
    "Saber o nome de quem vai te entrevistar",
  ];
  const by = {
    in_person: ["Ver o caminho na véspera e sair com 20 minutos de folga", "Levar o CV impresso e o cartão IRP ou passaporte", "Chegar 10 minutos antes, não mais",
      ...(["hospitality", "kitchen", "retail", "cleaning"].includes(group) ? ["Se for turno de experiência (trial shift): perguntar antes quanto tempo dura e se é pago. Trabalho feito deve ser pago"] : [])],
    video: ["Testar o link, a câmera e o microfone 15 minutos antes", "Lugar quieto, luz na frente do rosto, fone de ouvido", "Conferir o horário: Irlanda (Dublin) pode ter fuso diferente do seu calendário", "Celular no silencioso"],
    phone: ["Celular carregado e num lugar quieto", "CV e a vaga abertos na sua frente", "Atender dizendo seu nome", "Ter caneta para anotar o próximo passo"],
  };
  return [...common, ...(by[kind] || by.in_person)];
}

// ---------- E-mails ----------
// O fato do perfil que mais tem a ver com a vaga (termos da vaga), de preferência com número. null se não há.
export function bestFact(profile, job) {
  const terms = (analyzeJob(job || {}).terms || []).slice(0, 15).map((t) => t.label);
  const fam = analyzeJob(job || {}).family;
  const score = (f) => terms.filter((k) => hasTerm(norm(f.text), k)).length * 3 + (/\d/.test(f.text) ? 2 : 0) + (fam && TOPIC[{ hosp_front: "customer", retail: "sales", kitchen: "quality", cleaning: "quality", care: "care", tech: "tech", data: "data" }[fam] || "customer"]?.test(f.text) ? 1 : 0);
  const list = factsOf(profile).filter((x) => !x.pt && /\d/.test(x.text));
  return list.sort((a, b) => score(b) - score(a))[0] || null;
}
const pick = (seed, arr) => arr[hashStr(String(seed)) % arr.length];
const signOff = (p) => ["Kind regards,", p?.personal?.name || "[seu nome]", p?.personal?.phone || ""].filter(Boolean).join("\n");
const fmtDate = (d) => { if (!d) return ""; const x = new Date(d); return isNaN(x) ? "" : x.toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long" }); };
// "Sarah Byrne" → "Dear Sarah,"; "Ms. Byrne" → "Dear Ms Byrne,"; vazio → "Dear Hiring Team,".
export function greeting(who) {
  const w = String(who || "").trim().replace(/\s+/g, " ").split(" ");
  if (!w[0]) return "Dear Hiring Team,";
  if (/^(mr|ms|mrs|miss|dr|prof)\.?$/i.test(w[0])) return `Dear ${w[0].replace(/\.$/, "").replace(/^./, (c) => c.toUpperCase())}${w.length > 1 ? ` ${w.at(-1)}` : ""},`;
  return `Dear ${w[0]},`;
}
// iv: { who, when (ISO), kind }. Devolve [{ id, label, subject, body }] já em inglês natural, sem travessão nem clichê.
export function emailsFor(profile = {}, job = {}, iv = {}, { status = "", today = new Date() } = {}) {
  const co = companyName(job), title = cleanTitle(job.title || "") || "the role", seed = `${title}|${co}|${profile?.personal?.name || ""}`;
  const hi = greeting(iv.who);
  const at = co ? ` at ${co}` : "";
  const when = fmtDate(iv.when);
  const f = bestFact(profile, job);
  const proof = f ? `${firstPerson(f.text).replace(/^I /, "").replace(/^I was /, "was ")}` : "";
  const mk = (id, label, subject, lines) => ({ id, label, subject: normaliseText(subject), body: normaliseText(lines.filter((l) => l !== null).join("\n\n"), { dash: true }) });
  const out = [];
  out.push(mk("confirm", "Confirmar a entrevista", `Re: ${title} interview`, [hi,
    `Thank you for the invitation. I'm happy to confirm ${when ? `${when}${iv.when && /T\d/.test(iv.when) ? ` at ${new Date(iv.when).toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit" })}` : ""}` : "[dia e hora]"} for the ${title} interview.`,
    iv.kind === "video" ? "Could you let me know which platform you'll use, or send the link?" : iv.kind === "phone" ? "Could you confirm which number you'll call me on?" : "Could you let me know the address and who I should ask for when I arrive?",
    signOff(profile)]));
  out.push(mk("thanks", "Agradecer (até 24h depois)", pick(seed, [`Thank you, ${title} interview`, `${title} interview: thank you`, `Thanks for your time today`]), [hi,
    pick(seed + "t", [`Thank you for speaking with me ${when ? `on ${when}` : "today"} about the ${title} role${at}.`, `Thanks for taking the time to meet me ${when ? `on ${when}` : "today"} to talk about the ${title} position${at}.`]),
    "[complete: uma coisa da conversa que você gostou, ex.: como a equipe trabalha ou um projeto que citaram.]",
    proof ? `It made me even keener on the role. ${f.current ? "In my current role" : "In a previous role"} I ${proof.charAt(0).toLowerCase()}${proof.slice(1)}, and I'd like to bring the same to your team.` : "It made me even keener on the role.",
    "If you need anything else from me, such as references, just let me know.",
    signOff(profile)]));
  out.push(mk("chase", "Cobrar retorno (1 semana depois)", `${title}: next steps`, [hi,
    pick(seed + "c", [`I'm writing to follow up on my interview for the ${title} role${when ? ` on ${when}` : ""}.`, `I wanted to check in after my interview for the ${title} position${when ? ` on ${when}` : ""}.`]),
    "I'm still very interested in the role and would be glad to hear about the next steps when you have an update.",
    "Thanks again for your time.", signOff(profile)]));
  if (["offer", "hired"].includes(status) || iv.offer) {
    out.push(mk("written", "Pedir a oferta por escrito", `${title} offer`, [hi,
      `Thank you very much for the offer for the ${title} role${at}. I'm really pleased.`,
      "Before I confirm, could you send me the offer in writing? It would help to see the hourly rate or salary, the weekly hours, the start date, the type of contract and the probation period.",
      signOff(profile)]));
    out.push(mk("accept", "Aceitar a oferta", `${title} offer: acceptance`, [hi,
      `Thank you for the offer. I'm happy to accept the ${title} role${at}${iv.offer?.start ? `, starting on ${fmtDate(iv.offer.start)}` : ""}.`,
      "Please let me know what you need from me before my first day, such as my PPS number, bank details or documents.",
      "I'm looking forward to joining the team.", signOff(profile)]));
  }
  out.push(mk("decline", "Recusar com educação", `${title}`, [hi,
    `Thank you for your time and for considering me for the ${title} role${at}.`,
    "After some thought, I've decided not to go ahead. [opcional: o motivo, em uma frase]",
    `I hope we can stay in touch, and I wish you and the team all the best.`, signOff(profile)]));
  return out;
}

// Follow-up da candidatura (sem resposta depois de uma semana). Variado por vaga, sem "I hope this email finds you well".
export function applicationFollowUp(profile = {}, job = {}, app = {}) {
  const co = companyName(job), title = cleanTitle(job.title || "") || "the role", seed = `${title}|${co}|fu`;
  const at = co ? ` at ${co}` : "";
  const d = app.applied_at ? new Date(String(app.applied_at).replace(" ", "T")) : null;
  const on = d && !isNaN(d) ? ` on ${d.toLocaleDateString("en-IE", { day: "numeric", month: "long" })}` : "";
  const f = bestFact(profile, job);
  const proof = f ? firstPerson(f.text).replace(/^I /, "") : "";
  const body = [
    "Dear Hiring Team,",
    pick(seed, [`I applied for the ${title} role${at}${on} and wanted to check whether there is any update.`, `I'm following up on my application for the ${title} position${at}, which I sent${on || " recently"}.`, `I sent my application for the ${title} role${at}${on}, and I'd like to check how the process is going.`]),
    proof ? `I'm still very interested in the role. ${f.current ? "In my current job" : "In a previous job"} I ${proof.charAt(0).toLowerCase()}${proof.slice(1)}, and I'd be glad to bring that experience to your team.` : "I'm still very interested in the role.",
    "I'm happy to send any further information or to have a short call at a time that suits you.",
    signOff(profile),
  ].join("\n\n");
  return { subject: normaliseText(pick(seed + "s", [`${title} application`, `Following up: ${title} application`, `My application for ${title}`])), body: normaliseText(body) };
}

// ---------- Oferta ----------
// "€14.50 per hour", "€32,000 a year", "€600 per week" → { amount, unit }. null se não achar.
export function parsePay(text) {
  const s = String(text || "").toLowerCase().replace(/\s+/g, " ");
  const m = s.match(/€\s?(\d{1,3}(?:[,.]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(k\b)?(?:\s*(?:-|to|–)\s*€?\s?(\d{1,3}(?:[,.]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(k\b)?)?\s*(?:per|an?|\/|p\.?)?\s*(hour|hr|h\b|year|annum|yr|a\.?\s?|week|wk|month|mth)?/);
  if (!m) return null;
  const num = (x, k) => { if (!x) return null; let v = /[,.]\d{3}$/.test(x) ? Number(x.replace(/[,.]/g, "")) : Number(x.replace(",", ".")); return k ? v * 1000 : v; };
  const amount = num(m[1], m[2]), max = num(m[3], m[4] || m[2]);
  let unit = /^h/.test(m[5] || "") ? "hour" : /^(year|annum|yr|a)/.test(m[5] || "") ? "year" : /^w/.test(m[5] || "") ? "week" : /^m/.test(m[5] || "") ? "month" : null;
  if (!unit) unit = amount >= 10000 ? "year" : amount < 60 ? "hour" : null;
  return unit ? { amount, ...(max && max > amount ? { max } : {}), unit } : null;
}
export function hourlyOf({ amount, unit }, hours) {
  const a = Number(amount);
  if (!(a > 0)) return null;
  if (unit === "hour") return a;
  const h = Number(hours);
  if (!(h > 0)) return null;
  return unit === "week" ? a / h : unit === "month" ? (a * 12) / 52 / h : unit === "year" ? a / 52 / h : null;
}
const eur = (n) => `€${n.toFixed(2).replace(".", ",")}`;
// o: { amount, unit: hour|week|month|year, hours, contract: permanent|fixed|casual|unknown, written: yes|no|unknown, start }
// Devolve { hourly, items: [{ id, ok: true|false|null, title, detail, source? }] }. ok=null: falta informação.
export function checkOffer(o = {}, { visa = "", job = null, group = "", today = new Date() } = {}) {
  const items = [], hours = Number(o.hours) || null;
  const hourly = hourlyOf({ amount: o.amount, unit: o.unit || "hour" }, hours);
  const MW = IE.minWage, newYear = today.getFullYear() > MW.year || (today.getMonth() === 11 && today.getDate() >= 1);
  const mwNote = newYear ? ` Esse é o valor de ${MW.year}. Em 1º de janeiro ele costuma mudar: confira na fonte.` : "";
  if (hourly == null) items.push({ id: "pay", ok: null, title: "Pagamento", detail: o.amount ? "Informe as horas por semana para comparar com o mínimo." : `Informe o valor oferecido. O mínimo legal é ${eur(MW.hourly)} por hora.${mwNote}`, source: MW.source });
  else if (hourly + 0.005 < MW.hourly) items.push({ id: "pay", ok: false, title: "Abaixo do salário mínimo", detail: `A oferta dá ${eur(hourly)} por hora. O mínimo legal é ${eur(MW.hourly)}. Pergunte antes de aceitar.${mwNote}`, source: MW.source });
  else items.push({ id: "pay", ok: true, title: "Acima do salário mínimo", detail: `${eur(hourly)} por hora. O mínimo legal é ${eur(MW.hourly)}.${mwNote}`, source: MW.source });
  const ad = parsePay(job?.salary) || null;
  if (ad && hourly != null) {
    const adH = hourlyOf(ad, hours);
    if (adH && hourly + 0.01 < adH) items.push({ id: "advert", ok: false, title: "Menos do que o anúncio", detail: `O anúncio dizia ${job.salary}. A oferta dá ${eur(hourly)} por hora. Vale perguntar por quê.` });
  }
  if (visa === "stamp2") {
    const hol = stamp2Holiday(today);
    if (!hours) items.push({ id: "stamp", ok: null, title: "Horas e Stamp 2", detail: `Stamp 2: até ${IE.stamp2.term}h por semana nas aulas e ${IE.stamp2.holiday}h de junho a setembro e de 15/12 a 15/1. Informe as horas.`, source: IE.stamp2.source });
    else if (hours > IE.stamp2.holiday || (hours > IE.stamp2.term && !hol)) items.push({ id: "stamp", ok: false, title: "Mais horas do que o Stamp 2 permite", detail: `${hours}h por semana. Nas aulas o limite é ${IE.stamp2.term}h${hours <= IE.stamp2.holiday ? `; ${IE.stamp2.holiday}h só nas férias` : ""}. Combine por escrito as horas fora das férias.`, source: IE.stamp2.source });
    else if (hours > IE.stamp2.term) items.push({ id: "stamp", ok: null, title: "Horas de férias", detail: `${hours}h por semana só vale nas férias (até ${IE.stamp2.holiday}h). Quando as aulas voltarem, o limite é ${IE.stamp2.term}h.`, source: IE.stamp2.source });
    else items.push({ id: "stamp", ok: true, title: "Horas dentro do Stamp 2", detail: `${hours}h por semana, dentro do limite de ${IE.stamp2.term}h nas aulas.`, source: IE.stamp2.source });
  } else if (visa === "stamp3") items.push({ id: "stamp", ok: false, title: "Stamp 3 não permite trabalhar", detail: "Confira sua situação com a imigração antes de aceitar.", source: IE.stamp2.source });
  else if (visa === "needs_sponsorship" || visa === "stamp1") items.push({ id: "stamp", ok: null, title: "Permissão de trabalho", detail: "Você precisa de employment permit para este empregador. Pergunte se a empresa vai pedir e só comece com a permissão aprovada.", source: IE.stamp2.source });
  else if (["stamp1g", "stamp4", "eu", "irish"].includes(visa)) items.push({ id: "stamp", ok: true, title: "Seu visto permite", detail: "Seu status permite trabalhar em tempo integral sem patrocínio." });
  if (hours && hours > IE.maxWeek) items.push({ id: "maxweek", ok: false, title: `Mais de ${IE.maxWeek}h por semana`, detail: `A lei limita a média a ${IE.maxWeek}h por semana. Pergunte como as horas são contadas.` });
  items.push({ id: "written", ok: o.written === "yes" ? true : o.written === "no" ? false : null, title: "Contrato por escrito",
    detail: `Por lei, você recebe por escrito os termos principais (salário, horas, contrato) em até ${IE.contract.coreDays} dias depois de começar e o resto em até ${IE.contract.fullMonths} mês. Peça antes de começar.`, source: IE.contract.source });
  if (o.contract === "casual") items.push({ id: "casual", ok: null, title: "Horas variáveis", detail: "Pergunte por escrito o mínimo de horas por semana e com quanta antecedência sai a escala." });
  if (o.contract === "fixed") items.push({ id: "fixed", ok: null, title: "Contrato temporário", detail: "Confira a data de fim e se pode virar permanente." });
  items.push({ id: "leave", ok: null, title: "Férias e feriados", detail: `Tempo integral: ${IE.leave.weeks} semanas de férias por ano (ou 8% das horas trabalhadas) e ${IE.leave.publicHolidays} feriados públicos.`, source: IE.leave.source });
  items.push({ id: "payslip", ok: null, title: "Payslip e PPS", detail: "Você recebe um payslip com o bruto e os descontos. Tenha seu PPS para não pagar imposto de emergência.", source: IE.pps });
  items.push({ id: "probation", ok: null, title: "Período de experiência", detail: `Normalmente até ${IE.probationMonths} meses. Pergunte quanto tempo é.` });
  if (group === "hospitality" || group === "kitchen") items.push({ id: "tips", ok: null, title: "Gorjetas", detail: "A empresa deve mostrar por escrito como divide as gorjetas. Pergunte." });
  return { hourly, items, bad: items.filter((x) => x.ok === false).length };
}
