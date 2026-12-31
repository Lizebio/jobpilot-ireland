// Envio em 1 clique: lê as perguntas do formulário de candidatura (API pública do Greenhouse),
// diz se a vaga pode ser enviada sem a pessoa tocar no site da empresa e monta as respostas.
//
// Puro (sem dependências): roda no robô diário (scripts/fetch-jobs.mjs), no servidor e no navegador.
// Regra de ouro: nenhuma resposta é inventada. Toda resposta vem do perfil, das "Respostas prontas"
// que a pessoa salvou, do CV/carta dela, ou é "prefiro não informar" (diversidade). Se faltar algo,
// a vaga não entra no 1 clique e a pessoa vê exatamente o que falta.

export const norm = (s = "") => String(s).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|’/g, "'")
  .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

// Origem de cada chave: P = perfil, S = respostas prontas, C = consentimento, E = diversidade, L = texto do CV/carta.
// A ordem importa (vale a primeira). Cuidado com a polaridade: "pode trabalhar sem sponsorship?" = autorização (Sim);
// "vai precisar de sponsorship?" = sponsorship (Não para quem já pode trabalhar).
export const RULES = [
  [/^(legal )?first name|what is your legal first name|^given name/, "first_name", "P"],
  [/^(legal )?last name|surname|family name/, "last_name", "P"],
  [/preferred (first )?name|^nickname/, "preferred_name", "P"],
  [/^full name$|^name$/, "full_name", "P"],
  [/^e-?mail( address)?$/, "email", "P"],
  [/^phone|phone number|mobile/, "phone", "P"],
  [/^resume|^cv\b|resume\/cv/, "resume", "P"],
  [/^cover letter/, "cover_letter", "P"],
  [/linkedin/, "linkedin", "P"],
  [/^(website|portfolio|github)|professional profile|personal website/, "website", "P"],
  [/pronoun/, "pronouns", "E"],
  [/^by agreeing here|certify|true and correct|true and complete/, "certify_true", "C"],
  [/accommodat|not the best solution for you/, "accommodation", "S"],
  // Achados da reunião de 31/12 (202 formulários Greenhouse do feed): perguntas comuns que paravam o envio.
  [/eu passport or work permit|which (stamp|permit) do you (hold|have)/, "work_auth_type", "S"],
  [/data protection|information notice|application consent|by submitting (your|my) application/, "consent_privacy", "C"],
  [/background check/, "background_check", "S"],
  [/^[a-z0-9&\/. ]{2,40} employment history$/, "prev_employed_here", "S"],
  [/keep my (cv|data|details)|contact me (in case|about) (of )?(new|future)/, "marketing", "S"],
  [/^job location$/, "onsite_ok", "S"],
  [/level of postgraduate|postgraduate study/, "postgrad", "P"],
  [/see this role advertised|where did you (see|find)/, "how_heard", "S"],
  [/how (actively|often) do you use ai/, "ai_usage", "S"],
  [/please state your current right to work|if you currently hold a visa/, "work_auth_type", "S"],
  [/export control|us person|(belarus|cuba|iran|north korea|syria|crimea)/, "export_control", "S"],
  [/^(are|do) you (currently |now |presently )?(legally )?(authori[sz]ed|authorised|eligible|have (the )?(legal )?(unrestricted )?right)|^(do you have|do you currently have) (legal )?work authori[sz]ation|^work authori[sz]ation$/, "work_auth", "S"],
  [/sponsor|immigration permission|employment permit|work permit|visa to (remain|work)|sponsored visa|require the support of .* to maintain/, "needs_sponsorship", "S"],
  [/(source of|status of|type of|current|confirm your) (your )?(right to work|visa|work authori[sz]ation|immigration)|visa status|what type do you hold|right to work status/, "work_auth_type", "S"],
  [/until when is your (current )?visa valid/, "visa_expiry", "S"],
  [/(authori[sz]ed|authorised|eligible|legally|right) to work|unrestricted right to work|eligible to work/, "work_auth", "S"],
  [/countries .*anticipate working|country .*(intend|anticipate) to work|from where do you intend to work/, "work_country", "S"],
  [/in what cities are you available|which .*hubs? is within|which office location/, "work_city", "S"],
  [/country (where you currently reside|of residence|in which you are located)|current country|country you reside|your country of residence|choose the country in which you are located/, "country_residence", "P"],
  [/postal code|post ?code|zip code|eircode/, "postal_code", "P"],
  // Rótulos curtos de fato do perfil (iam para "resposta escrita" e travavam o envio): "City", "Country", "Native language".
  [/^(city|town|city\/town|town\/city|city or town|current city)$/, "city", "P"],
  [/^(country|country of residence|current country of residence)$/, "country_residence", "P"],
  [/native language|mother tongue|first language/, "native_language", "P"],
  [/working eligibility status|eligibility status in ireland|work eligibility in ireland/, "work_auth_type", "S"],
  [/^location( \(city\))?$|current location|where (do you|are you) currently (live|based)|where do you currently live|precise location|town or (area|city)|which town or city|city, timezone|your city and country/, "city", "P"],
  [/(currently|are you) (based|located|living|residing) in|do you live in|based\/living in|located in (greece|spain|ireland)|currently based in the country|commutable distance|within a commutable|confirm you'?re based in/, "based_in_ireland", "S"],
  [/move out of the state\/country|plan to move|relocat/, "relocate", "S"],
  [/time ?zone/, "timezone", "S"],
  [/able to travel|willing to travel/, "job_travel", "S"],
  [/remote location.*work remotely|plan to work remotely/, "remote_pref", "S"],
  [/hybrid|in-office|in office|office (location|first|environment)|days (per|a) week|from our office|commute to our office|working days|attendance|available to work from/, "onsite_ok", "S"],
  [/weekends|nights|holidays|open availability/, "shifts_ok", "S"],
  [/commission|self[- ]employed|fixed-term|maternity cover|travel to customer|1-year fixed/, "job_conditions", "S"],
  [/full[- ]time for \d+ weeks|availability for the internship|cohort|length of internship|second cohort/, "internship", "S"],
  [/^if (you answered|yes|you selected|applicable)|\(n\/a if not applicable\)|if not applicable, type/, "conditional_followup", "S"],
  [/non-compete|non-solicitation|post-employment restriction|contractual obligations|employment agreements/, "restrictive_covenants", "S"],
  [/(current|previous|most recent).{0,20}(employer|company)|^current company|^most recent employer|name of your current|where have you most recently worked/, "current_employer", "P"],
  [/(current|previous|most recent).{0,20}(job )?title|^current title/, "current_title", "P"],
  [/currently still employed/, "currently_employed", "P"],
  [/(ever|previously|past|currently).{0,40}(employed|worked|working|work for|consulted|engaged).{0,40}(by|for|at|with)|have you (ever )?worked (at|for) [a-z0-9&. ]+ (before|in the past)|have you ever worked at|been employed(, or otherwise engaged,)? by/, "prev_employed_here", "P"],
  [/relative|family members|close relative|personal relationships at/, "relatives", "S"],
  [/government official|government entity|u\.s\. government/, "gov_official", "S"],
  [/referred (by|to this position)|were you referred/, "referred", "S"],
  [/outside business|side business/, "outside_business", "S"],
  [/offer deadline|recruiting-process deadline|another recruitment process|other (interview|recruitment) process/, "other_deadlines", "S"],
  [/how did you (hear|learn|initially hear)|where did you hear|where have you seen|how did you find/, "how_heard", "S"],
  [/salary|compensation|pay expectation/, "salary", "S"],
  [/notice period/, "notice", "S"],
  [/start(ing)? date|available to start|when can you start/, "start_date", "S"],
  [/\b18\b|legal age/, "age_18", "S"],
  [/background check/, "background_check", "S"],
  [/driv(ing|er'?s) licen[cs]e|access to a (car|vehicle)|\bhave (a )?car\b/, "driving", "S"],
  [/criminal conviction|convicted/, "criminal", "S"],
  [/how should we communicate/, "comm_pref", "S"],
  [/whatsapp|email me about future|future job opp|keep your details on file|talent pool|talent community/, "marketing", "S"],
  [/^school\b|college\/university|university do you attend|most recently attended school|^college or university|^university$|university do you currently attend/, "school", "P"],
  [/field of study|^major|discipline/, "field_of_study", "P"],
  [/^education history$/, "education_history", "P"],
  [/^degree( type)?$|(most advanced|highest) (degree|level of education)|bachelor'?s degree or international|completed a bachelor/, "degree", "P"],
  [/graduat/, "graduation", "P"],
  [/currently (enrolled|pursuing)|enrolled in a (school|degree)/, "student_status", "P"],
  [/languages? you speak|fluent (in|to a professional level)|proficien(t|cy) in .*(english|polish|french|german|spanish|italian|dutch|portuguese)|language skills|speak any of the following languages|native level/, "languages", "P"],
  [/\brecord(ing|ed|s)?\b(?! on (diversity|equal))|brighthire|notetaker|transcri/, "consent_recording", "C"],
  [/privacy|personal data|data transfer|gdpr|processed in accordance|candidate data/, "consent_privacy", "C"],
  [/best describes how you use ai/, "ai_usage", "S"],
  [/\bai\b.*(tools|usage|interview)|use ai|attestation|guidelines for using ai/, "ai_ack", "C"],
  [/^before submitting|acknowledge|confirm receipt|please review the points|by checking this box|i confirm i have read|policy/, "generic_ack", "C"],
  [/gender|\bsex\b|sexual orientation|transgender|ethnic|\brace\b|hispanic|latino|veteran|disab|neurodiver|nationality as|equal opportunity/, "eeo", "E"],
  [/^(do|have) you (have|hold|led|independently|actively|specialize)|comfortable with\??$|hands-on .* experience|how many years|rank your (fluency|proficiency)|how experienced are you|proficiency in a professional|years? (of )?(experience|industry)|\d\+? years|experience (with|in|working|building|leading|selling|creating)|proficiency level|are you proficient|comfortable working in|have you been selling/, "screening", "L"],
  [/why|what excites|interests you|tell us|describe|share an example|summari[sz]e|elaborate|please (share|provide|enter|list)|what (is|are) (your|the)|which|how do you|who are your|can you (tell|share)|what territories|what type of engineering|preference|let us know/, "free_text", "L"],
];

export function classifyLabel(label) {
  const l = norm(label);
  for (const [re, key, tier] of RULES) if (re.test(l)) return { key, tier };
  return { key: null, tier: "U" };
}

// Lugares de fora: "pode trabalhar no Reino Unido?", "mora em Toronto?" → a vaga não é para quem está na Irlanda.
const FOREIGN = /\b(uk|united kingdom|england|london|united states|u\.s\.|usa|canada|toronto|gta|australia|india|singapore|germany|berlin|france|paris|netherlands|amsterdam|spain|madrid|barcelona|poland|portugal|lisbon|greece|athens|italy|sweden|denmark|switzerland|austria|belgium|brazil|mexico|japan)\b/;
const IRISH = /ireland|irish|dublin|cork|galway|limerick|eire|éire/;
const foreignOnly = (label) => FOREIGN.test(norm(label)) && !IRISH.test(norm(label));

// ---------- Respostas prontas: chaves, rótulos e padrões ----------
// Quem pode trabalhar e quem precisa de sponsorship, por situação de visto (ponto de partida; a pessoa confirma).
export const VISA_DEFAULTS = {
  irish: { work_auth: true, sponsor_now: false, sponsor_future: false },
  eu: { work_auth: true, sponsor_now: false, sponsor_future: false },
  stamp4: { work_auth: true, sponsor_now: false, sponsor_future: false },
  stamp1g: { work_auth: true, sponsor_now: false, sponsor_future: true },
  // Stamp 2: meio período (20h nas aulas, 40h nas férias) sem patrocínio. Vaga de tempo integral já fica fora (stamp2_hours).
  stamp2: { work_auth: true, sponsor_now: false, sponsor_future: true },
  stamp1: { work_auth: true, sponsor_now: true, sponsor_future: true },
  stamp3: { work_auth: false, sponsor_now: true, sponsor_future: true },
  needs_sponsorship: { work_auth: false, sponsor_now: true, sponsor_future: true },
};
const VISA_NAME = { irish: "Irish citizen", eu: "EU citizen", stamp4: "Stamp 4", stamp1g: "Stamp 1G", stamp2: "Stamp 2", stamp1: "Stamp 1", stamp3: "Stamp 3", needs_sponsorship: "Requires sponsorship" };

// Chave → resposta pronta que ela usa (para dizer "Falta: …" e liberar vagas parecidas).
export const NEED_LABEL = {
  work: "Direito de trabalhar e sponsorship", salary: "Pretensão salarial", notice: "Aviso prévio", start_date: "Quando pode começar",
  how_heard: "Como soube da vaga", relocate: "Mudar de cidade", onsite_ok: "Trabalhar no escritório", shifts_ok: "Fins de semana e noites",
  remote_pref: "Trabalho remoto", job_travel: "Viagens a trabalho", job_conditions: "Condições especiais da vaga (comissão, contrato temporário)",
  declarations: "Declarações (parentes na empresa, cargo público, cláusula de não concorrência…)", consent_privacy: "Autorizar os avisos de privacidade",
  consent_recording: "Gravação de entrevista", criminal: "Antecedentes criminais", driving: "Carteira de motorista", age_18: "Maior de 18 anos",
  background_check: "Checagem de antecedentes", degree: "Escolaridade", languages: "Idiomas", ai_usage: "Uso de IA no trabalho",
  marketing: "Receber novidades da empresa", postal_code: "Eircode (código postal)", internship: "Disponibilidade para estágio", texts: "Respostas escritas",
  consent_demographic: "Autorizar o uso das respostas de diversidade (vão como “prefiro não informar”)",
  profile_education: "Formação no perfil (escola e curso)",
};
// Qual resposta pronta cada chave do formulário usa (null = vem do perfil ou é automática).
const NEED_OF = {
  work_auth: "work", needs_sponsorship: "work", work_auth_type: "work", visa_expiry: "work", export_control: "declarations",
  postal_code: "postal_code", based_in_ireland: null, country_residence: null, native_language: null, work_country: null, work_city: null, timezone: null, conditional_followup: null,
  relocate: "relocate", remote_pref: "remote_pref", onsite_ok: "onsite_ok", shifts_ok: "shifts_ok", job_travel: "job_travel", job_conditions: "job_conditions",
  internship: "internship", restrictive_covenants: "declarations", relatives: "declarations", gov_official: "declarations", referred: null,
  outside_business: "declarations", other_deadlines: "declarations", accommodation: null, how_heard: "how_heard", salary: "salary", notice: "notice",
  start_date: "start_date", age_18: "age_18", background_check: "background_check", driving: "driving", criminal: "criminal", comm_pref: null,
  marketing: null, consent_privacy: "consent_privacy", certify_true: "consent_privacy", generic_ack: "consent_privacy", ai_ack: "consent_privacy",
  consent_recording: "consent_recording", ai_usage: "ai_usage", eeo: null, degree: "degree", edu_degree: "degree", languages: "languages",
  consent_demographic: "consent_demographic", school: null,
};
export const needOf = (key) => NEED_OF[key] ?? null;

// ---------- Escolaridade a partir do perfil ----------
// Nível de um curso pelo nome ("MSc Business Analytics" → master). Nunca adivinha: sem pista clara, null.
const LEVEL_RANK = { secondary: 1, vocational: 2, bachelor: 3, master: 4, phd: 5 };
export function educationLevel(text = "") {
  const t = norm(text);
  if (!t) return null;
  if (/\bph\.? ?d\b|doctor of philosophy|doutorado|\bdphil\b/.test(t)) return "phd";
  if (/\bm\.? ?sc\b|\bmsc\b|master|\bm\.?a\.?\b|\bmba\b|\bm\.?eng\b|\bllm\b|postgrad|post-grad|\bpg ?dip|higher diploma|mestrado|p[oó]s-?gradua|especializa[çc][ãa]o|\bmba\b/.test(t)) return "master";
  if (/\bb\.? ?sc\b|\bbsc\b|bachelor|\bb\.?a\.?\b|\bb\.?eng\b|\bbcomm?\b|\bbba\b|\bllb\b|honours|\bhons\b|licenciatura|bacharel|gradua[çc][ãa]o|tecn[oó]logo|undergrad|degree in/.test(t)) return "bachelor";
  if (/leaving cert|junior cert|high school|secondary|ensino m[ée]dio|a-?levels?\b|col[ée]gio/.test(t)) return "secondary";
  if (/diploma|certificate|\bqqi\b|level [56]\b|t[ée]cnico|associate|\bhnd\b|\bhnc\b|vocational/.test(t)) return "vocational";
  return null;
}
// O curso de maior nível do perfil (é dele que saem escola e grau nos formulários).
export function topEducation(profile = {}) {
  let best = null, rank = -1;
  for (const e of profile.education || []) {
    const lvl = educationLevel(`${e.degree || ""} ${e.title || ""}`);
    const r = lvl ? LEVEL_RANK[lvl] : 0;
    if (r > rank) { best = { ...e, level: lvl }; rank = r; }
  }
  return best;
}
// Graus do Greenhouse (iguais em todas as empresas: GET /v1/boards/<board>/education/degrees).
export const GH_DEGREES = ["Associate's Degree", "Bachelor's Degree", "Doctor of Medicine (M.D.)", "Doctor of Philosophy (Ph.D.)", "Engineer's Degree", "High School", "Juris Doctor (J.D.)", "Master of Business Administration (M.B.A.)", "Master's Degree", "Other"];

// ---------- Respostas sugeridas ----------
// Pontos de partida que a pessoa confirma (um toque). Consentimentos e declarações NUNCA são sugeridos.
export const SUGGEST_NEVER = ["consent_privacy", "consent_recording", "consent_demographic", "declarations", "criminal", "marketing"];
// Padrões sensatos das respostas prontas (a pessoa revisa uma vez). Sem consentimentos.
export function defaultAnswers(profile = {}) {
  const visa = profile.ireland?.visaStatus || "";
  const v = VISA_DEFAULTS[visa] || {};
  const lvl = topEducation(profile)?.level;
  const from = String(profile.ireland?.availableFrom || "");
  const notice = /immediat|imediat|now|já/i.test(from) ? "immediately" : /1 ?month|um m[eê]s|4 weeks/i.test(from) ? "1 month" : /2 ?weeks|duas semanas/i.test(from) ? "2 weeks" : "";
  const out = { visa, ...v, how_heard: "job_board", relocate: false, onsite_ok: true, remote_pref: "hybrid", eeo: "decline" };
  if (notice) out.notice = notice;
  if (lvl) out.degree = lvl;
  return out;
}
// Por que cada sugestão (para a tela "Confirmar todas").
const SUGGEST_WHY = {
  visa: "Do seu perfil", work_auth: "Pelo seu visto", sponsor_now: "Pelo seu visto", sponsor_future: "Pelo seu visto",
  how_heard: "Você achou a vaga num site de vagas (o StampWise)", relocate: "Padrão: não mudar de cidade", onsite_ok: "Padrão: aceita escritório ou híbrido",
  remote_pref: "Padrão: híbrido", notice: "Da sua disponibilidade no perfil", degree: "Do curso mais alto da sua formação",
};
// suggestAnswers(profile, answers) → { values, items: [{ key, value, why, needs }] }
// Só o que a pessoa ainda não respondeu; "needs" = necessidades (NEED_LABEL) que a sugestão resolve.
export function suggestAnswers(profile = {}, answers = {}) {
  const d = defaultAnswers(profile);
  const values = {}, items = [];
  for (const [key, value] of Object.entries(d)) {
    if (SUGGEST_NEVER.includes(key) || key === "eeo" || value === "" || value == null) continue;
    const cur = answers[key];
    if (cur !== undefined && cur !== "" && cur !== null) continue;
    values[key] = value;
    const needs = [...new Set([...(NEED_LABEL[key] ? [key] : []), ...Object.entries(NEED_FIELDS_OF).filter(([, f]) => f.includes(key)).map(([n]) => n)])];
    items.push({ key, value, why: SUGGEST_WHY[key] || "", needs });
  }
  return { values, items };
}
// Necessidade → campos das respostas prontas que a satisfazem.
export const NEED_FIELDS_OF = { work: ["visa", "work_auth", "sponsor_now", "sponsor_future"], salary: ["salary_year", "salary_hour"], start_date: ["notice", "start_date"] };

// Tem resposta pronta para esta necessidade?
export function hasAnswer(need, A = {}) {
  switch (need) {
    case "work": return typeof A.work_auth === "boolean" && typeof A.sponsor_now === "boolean" && typeof A.sponsor_future === "boolean" && Boolean(A.visa);
    case "salary": return Number(A.salary_year) > 0 || Number(A.salary_hour) > 0;
    case "notice": return Boolean(A.notice);
    case "start_date": return Boolean(A.notice || A.start_date);
    case "how_heard": return Boolean(A.how_heard);
    case "declarations": return A.declarations === true;
    case "consent_privacy": return A.consent_privacy === true;
    case "consent_demographic": return A.consent_demographic === true;
    case "consent_recording": return typeof A.consent_recording === "boolean";
    case "criminal": return A.criminal === "no";
    case "degree": return Boolean(A.degree);
    case "languages": return true; // vem do perfil
    case "texts": return true;
    default: return typeof A[need] === "boolean" || Boolean(A[need]);
  }
}

// ---------- Leitura do formulário (Greenhouse, API pública ?questions=true) ----------
// Especificação compacta: q = [{ l: rótulo, r: obrigatória, k: chave, t: origem, f: [{ n: nome do campo, ty: tipo, o: [opções] }] }]
export function ghSpec(job, { board, id } = {}) {
  const q = [];
  const add = (label, required, fields, eeo = false) => {
    const { key, tier } = eeo ? { key: "eeo", tier: "E" } : classifyLabel(label);
    q.push({ l: String(label || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300), r: required ? 1 : 0, k: key, t: tier,
      f: (fields || []).filter((f) => f.type !== "input_hidden").map((f) => ({ n: f.name, ty: f.type, o: (f.values || []).map((v) => String(v.label ?? v).trim()).slice(0, 300) })) });
  };
  for (const x of job.questions || []) add(x.label, x.required, x.fields);
  for (const x of job.location_questions || []) if (x.fields?.some((f) => f.type !== "input_hidden")) add("Location", x.required, x.fields);
  for (const c of job.compliance || []) for (const x of c.questions || []) add(x.label, x.required, x.fields, true);
  const dq = job.demographic_questions;
  for (const x of dq?.questions || []) {
    add(x.label, x.required, [{ name: `demographic_${x.id}`, type: x.type, values: x.answer_options }], true);
    const dec = (x.answer_options || []).find((o) => o.decline_to_answer);
    if (dec) q[q.length - 1].dec = String(dec.label).trim();
  }
  // GDPR: uma caixa por consentimento pedido (nome do campo na página: gdpr_<tipo>_given).
  for (const x of job.data_compliance || []) {
    const f = [["requires_consent", "gdpr_consent_given"], ["requires_processing_consent", "gdpr_processing_consent_given"], ["requires_retention_consent", "gdpr_retention_consent_given"]]
      .filter(([k]) => x[k]).map(([, n]) => ({ n, ty: "checkbox", o: [] }));
    if (f.length) q.push({ l: "GDPR consent", r: 1, k: "consent_privacy", t: "C", f });
  }
  // Caixa "autorizo o uso das minhas respostas de diversidade": obrigatória na página quando a vaga tem as perguntas demográficas
  // (MongoDB, Datadog, Twilio…). A API não lista como pergunta; vem em data_compliance. Chave própria, desligada até a pessoa ligar.
  if (dq?.questions?.length && (job.data_compliance || []).some((x) => x.demographic_data_consent_applies)) {
    q.push({ l: "Demographic data consent", r: 1, k: "consent_demographic", t: "C", f: [{ n: "gdpr_demographic_data_consent_given", ty: "checkbox", o: [] }] });
  }
  // Escolaridade (school--0 / degree--0 na página). "education_required" = escola e grau obrigatórios.
  if (/^education_(required|optional)$/.test(job.education || "")) {
    const r = job.education === "education_required" ? 1 : 0;
    q.push({ l: "School", r, k: "school", t: "P", f: [{ n: "school--0", ty: "edu_school", o: [] }] });
    q.push({ l: "Degree", r, k: "edu_degree", t: "P", f: [{ n: "degree--0", ty: "multi_value_single_select", o: GH_DEGREES }] });
  }
  // Só interessa o que é obrigatório ou que o perfil preenche bem (LinkedIn, site, carta...).
  return {
    v: 1, ats: "greenhouse",
    url: board && id ? `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(board)}&token=${encodeURIComponent(id)}` : null,
    q: q.filter((x) => x.r || x.t === "P"),
  };
}

// ---------- Classificação (no robô diário, sem conhecer a pessoa) ----------
// oc: "form" (sai em 1 clique pela extensão) | "assist" (SmartRecruiters e Ashby: preenchida, a pessoa envia) | null; need: respostas prontas que a vaga usa; mm: a vaga pede algo de fora da Irlanda.
// ---------- Leitura do formulário (Workable, apply.workable.com/api/v1/jobs/<shortcode>/form) ----------
// Mesmo formato do ghSpec. Campos do sistema têm id fixo (firstname, resume…); perguntas da empresa são QA_<n> / CA_<n>.
// O nome do campo (n) é o "name"/"data-ui" do campo na página.
const WK_SYS = {
  firstname: ["First name", "first_name"], lastname: ["Last name", "last_name"], email: ["Email", "email"], phone: ["Phone", "phone"],
  address: ["Address", "city"], headline: ["Headline", "current_title"], summary: ["Summary", "profile_summary"],
  resume: ["Resume", "resume"], cover_letter: ["Cover letter", "cover_letter"],
};
export function wkSpec(form, { account, shortcode } = {}) {
  const q = [];
  const clean = (l) => String(l || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  for (const sec of Array.isArray(form) ? form : []) for (const f of sec.fields || []) {
    const r = f.required ? 1 : 0;
    if (f.id === "privacy_policy") { q.push({ l: "Privacy policy", r, k: "consent_privacy", t: "C", f: [{ n: "privacy_policy", ty: "checkbox", o: [] }] }); continue; }
    // Grupos (formação/experiência em blocos) e foto: o StampWise não monta; se forem obrigatórios, a vaga fica manual.
    if (f.type === "group" || f.id === "avatar") { if (r) q.push({ l: clean(f.label) || f.id, r, k: null, t: "X", f: [{ n: f.id, ty: f.type === "group" ? "group" : "input_file", o: [] }] }); continue; }
    const sys = WK_SYS[f.id];
    const single = f.type === "boolean" || f.type === "dropdown" || (f.type === "multiple" && f.singleOption);
    const ty = f.type === "file" ? "input_file" : f.type === "paragraph" ? "textarea" : single ? "multi_value_single_select" : f.type === "multiple" ? "multi_value_multi_select" : "input_text";
    const o = f.type === "boolean" ? ["Yes", "No"] : (f.options || f.choices || []).map((c) => String(c?.value ?? c?.body ?? c?.label ?? c).trim()).filter(Boolean).slice(0, 300);
    const label = clean(f.label) || sys?.[0] || f.id;
    const { key, tier } = sys ? { key: sys[1], tier: "P" } : classifyLabel(label);
    q.push({ l: label, r, k: key, t: tier, f: [{ n: f.id, ty, o, ...(f.type === "boolean" ? { b: 1 } : {}) }] });
  }
  return {
    v: 1, ats: "workable",
    url: account && shortcode ? `https://apply.workable.com/${encodeURIComponent(account)}/j/${encodeURIComponent(shortcode)}/apply/` : null,
    q: q.filter((x) => x.r || x.t === "P"),
  };
}
// Chave da vaga na fila (a mesma vaga nunca vai duas vezes): gh:<board>:<id> ou wk:<conta>:<shortcode>.
export function queueKey(job) {
  const u = String(job.url || job.apply_url || "");
  let m = u.match(/apply\.workable\.com\/([^/?#]+)\/j\/([A-Z0-9]+)/i);
  if (m) return `wk:${m[1].toLowerCase()}:${m[2].toUpperCase()}`;
  m = u.match(/greenhouse\.io\/(?:embed\/job_app\?for=|)([^/?&#]+)(?:\/jobs\/|&token=)(\d+)/);
  if (m) return `gh:${m[1].toLowerCase()}:${m[2]}`;
  m = u.match(/jobs\.smartrecruiters\.com\/([^/?#]+)\/(\d+)/i);
  if (m) return `sr:${m[1].toLowerCase()}:${m[2]}`;
  m = u.match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i);
  return m ? `ab:${m[1].toLowerCase()}:${m[2].toLowerCase()}` : null;
}
// SmartRecruiters: o link da vaga com ?oga=true abre direto o formulário (o mesmo applyUrl da API pública).
// Ashby: o formulário fica em <link da vaga>/application. Modo "preenchida para você": a pessoa clica em Enviar.
export const ashbyApplyUrl = (url = "") => { const m = String(url).match(/^https:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i); return m ? `https://jobs.ashbyhq.com/${m[1]}/${m[2]}/application` : null; };
export const assistUrl = (url = "") => srApplyUrl(url) || ashbyApplyUrl(url);
export const srApplyUrl = (url = "") => /^https:\/\/jobs\.smartrecruiters\.com\//.test(url) ? url.replace(/[?#].*$/, "") + "?oga=true" : null;

export function classifySpec(spec) {
  const need = new Set(), unm = [];
  let mm = false, llm = 0;
  for (const q of spec.q || []) {
    if (!q.r) continue;
    const f = q.f[0] || {};
    const opts = q.f.flatMap((x) => x.o || []);
    if (q.k === "resume" || q.k === "cover_letter") continue;
    if (!q.k) {
      if (/^(textarea|input_text)$/.test(f.ty || "")) { llm++; need.add("texts"); continue; }
      if (opts.length === 2 && opts.every((o) => /^(yes|no)\b/i.test(o))) { llm++; need.add("texts"); continue; }
      unm.push(q.l.slice(0, 140)); continue;
    }
    if (q.t === "L") { llm++; need.add("texts"); continue; }
    if (["work_auth", "based_in_ireland"].includes(q.k) && foreignOnly(q.l)) mm = true;
    if (q.k === "city" && opts.length && !opts.some((o) => IRISH.test(norm(o)) || /other|not listed/i.test(o))) mm = true;
    if (opts.length && q.t !== "L") {
      // Teste de viabilidade: existe alguma opção que algum perfil irlandês possa escolher?
      const cx = { workedHere: false, languages: ["english"], city: "Dublin", native: "English", employed: true };
      if (pickOption(q.k, opts, PROBE, q.l, cx) == null && pickOption(q.k, opts, PROBE_ALT, q.l, { ...cx, workedHere: true }) == null) { unm.push(q.l.slice(0, 140)); continue; }
    }
    const n = needOf(q.k);
    if (n) need.add(n);
  }
  const oc = unm.length || mm ? null : "form";
  return { oc, lvl: oc ? (llm ? "llm" : "panel") : "manual", need: [...need].sort(), llm, unm, mm };
}
const PROBE = { visa: "stamp4", work_auth: true, sponsor_now: false, sponsor_future: false, notice: "1 month", how_heard: "job_board", relocate: false, onsite_ok: true, shifts_ok: true, job_travel: true, job_conditions: true, remote_pref: "hybrid", declarations: true, consent_privacy: true, consent_recording: true, criminal: "no", driving: true, age_18: true, background_check: true, degree: "bachelor", ai_usage: "regular", internship: true, salary_year: 40000 };
const PROBE_ALT = { ...PROBE, salary_year: 80000, consent_recording: false, onsite_ok: false, driving: false, job_conditions: false, relocate: true };

// ---------- Escolha de opção (listas suspensas, rádios, caixas) ----------
const YES = /^(yes|y\b|sim|i agree|agree|i acknowledge|acknowledge|confirm(ed)?|i('| ha)ve read|i consent|i understand|i accept|accept)/i;
const NO = /^(no\b|n\/a|none|not applicable|i have not|no,|no -|i do not|i (don'?t|do not) consent)/i;
const DECLINE = /(don'?t|do not|prefer not|decline|not) (wish|to (answer|disclose|say|self[- ]identify))|prefer not|decline|not to disclose|rather not/i;
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOTICE_RE = { immediately: /immediate|now|0 (weeks?|days?)|none/i, "1 week": /1 week|one week|7 days/i, "2 weeks": /2 weeks|two weeks|14 days/i, "1 month": /1 month|one month|4 weeks|30 days/i, "2 months": /2 months|two months|8 weeks|60 days/i, "3 months": /3 months|three months|12 weeks|90 days/i };
const DEGREE_RE = { none: /none|no (formal|degree)|other/i, secondary: /secondary|high school|leaving cert|a-?level/i, vocational: /vocational|diploma|certificate|qqi|level [56]/i, bachelor: /bachelor|undergrad|ba\b|bsc|level [78]/i, master: /master|msc|ma\b|mba|postgrad|level 9/i, phd: /phd|doctor|level 10/i };

export function pickOption(key, options, A = {}, label = "", ctx = {}) {
  const L = options.map((o) => String(o.label ?? o).trim()).filter(Boolean);
  const find = (re) => L.find((x) => re.test(x)) ?? null;
  const yes = () => find(YES), no = () => find(NO) ?? find(/^no/i);
  const yn = (b) => (b === true ? yes() : b === false ? no() : null);
  const lab = norm(label);
  switch (key) {
    case "eeo": case "pronouns": return (ctx.dec && L.includes(ctx.dec) ? ctx.dec : null) ?? find(DECLINE);
    case "consent_privacy": case "certify_true": case "generic_ack": case "ai_ack":
      if (!A.consent_privacy) return null;
      return find(/(^yes|agree|acknowledge|confirm|consent to|i('| ha)ve read|^i understand|^i accept)/i) ?? (L.length === 1 ? L[0] : null);
    case "consent_recording":
      if (typeof A.consent_recording !== "boolean") return null;
      return A.consent_recording ? find(/^(yes|i consent|i agree)/i) ?? yes() : find(/(do not|don'?t) consent|^no/i);
    case "work_auth":
      if (foreignOnly(label)) return typeof A.work_abroad === "boolean" ? yn(A.work_abroad) : null;
      if (typeof A.work_auth !== "boolean") return null;
      if (A.visa === "stamp2" && /full[- ]time|40 hours|without restriction|unrestricted/.test(lab)) return no();
      return A.work_auth ? find(/^(yes|i am (currently )?(legally )?authori[sz]ed|i am authorised|citizen)/i) ?? yes() : no();
    case "needs_sponsorship": {
      const future = /future|at any (point|time)|now or|later|eventually|going forward/.test(lab);
      const need = future ? A.sponsor_future || A.sponsor_now : A.sponsor_now;
      if (typeof need !== "boolean") return null;
      return need ? find(/ireland/i) ?? yes() : no();
    }
    case "work_auth_type": {
      const name = VISA_NAME[A.visa];
      if (!name) return null;
      const stamp = { eu: /eu|eea|british|swiss/i, irish: /irish|eu|eea|british/i, stamp4: /stamp ?4/i, stamp1g: /stamp ?1g/i }[A.visa];
      const hit = (stamp && find(stamp)) || (["irish", "eu", "stamp4"].includes(A.visa) ? find(/without any restrictions|no restrictions?\b/i) : null)
        || (A.sponsor_now === false ? find(/valid work permit and (don'?t|do not) require/i) : A.sponsor_now === true ? find(/require (a )?sponsorship|require support/i) : null);
      if (hit) return hit;
      return find(new RegExp(esc(name), "i")) ?? (A.visa === "eu" || A.visa === "irish" ? find(/eu|eea|european|citizen/i) : null)
        ?? (["irish", "eu", "stamp4"].includes(A.visa) ? find(/citizen or (have )?permanent|permanent (right|resident)|unlimited right|no restriction|any employer|^yes/i) : find(/temporary|valid visa|restricted|limited/i));
    }
    case "based_in_ireland": {
      if (foreignOnly(label)) return no();
      const cities = ["dublin", "cork", "galway", "limerick", "waterford", "kilkenny", "athlone", "sligo", "dundalk", "drogheda"].filter((c) => lab.includes(c));
      if (!cities.length) return yes();
      if (!ctx.city) return null;
      return cities.some((c) => norm(ctx.city).includes(c)) ? yes() : no();
    }
    case "country_residence": case "work_country": return find(/^(republic of )?ireland\b|dublin, ireland|^ie$/i) ?? find(/emea - other|^other|not listed/i);
    case "work_city": return find(/dublin/i) ?? find(/^other|not listed/i);
    case "city": return find(/^(republic of )?ireland$|dublin/i) ?? find(/emea - other|^other|not listed/i);
    case "timezone": return find(/gmt|utc ?\+?0|dublin|london|greenwich|europe|emea/i);
    case "export_control": case "relatives": case "gov_official": case "restrictive_covenants": case "outside_business": case "other_deadlines":
      return A.declarations ? find(/^no\b|^n\/a|i have not|not a (current|relative)|^none|i do not/i) : null;
    case "referred": return find(/^no\b|^n\/a|^none/i);
    case "prev_employed_here": return ctx.workedHere === true ? yes() : ctx.workedHere === false ? find(/^no\b|^n\/a|i have not|^none|never/i) : null;
    case "criminal": return A.criminal === "no" ? no() : null;
    case "accommodation": return find(/^no\b|n\/a|^none/i);
    case "marketing": return A.marketing ? yes() : no();
    case "comm_pref": return find(/^e-?mail/i);
    case "native_language": return ctx.native ? find(new RegExp("^" + esc(ctx.native) + "\\b", "i")) : null;
    case "currently_employed": return yn(typeof ctx.employed === "boolean" ? ctx.employed : null);
    case "postgrad": return /master|phd|doctor/.test(A.degree || "") ? find(/completed/i) : A.student ? find(/in progress/i) : A.degree ? find(/^n\/a|none|not applicable/i) : null;
    case "onsite_ok": if (/^job location$/.test(lab)) return A.onsite_ok ? find(/^able to work at/i) : A.relocate ? find(/able to relocate/i) : null;
    // fallthrough
    case "shifts_ok": case "job_travel": case "job_conditions": case "age_18": case "background_check": case "internship":
      return yn(A[key]) ?? (A[key] === true && L.length === 1 ? L[0] : null);
    case "driving": return yn(A.driving);
    case "relocate": return find(/have no plans|not planning/i) ?? yn(A.relocate);
    case "remote_pref": return !A.remote_pref ? null : A.remote_pref === "remote" ? yes() : no();
    case "how_heard": {
      if (!A.how_heard) return null;
      // "Site de vagas" genérico primeiro; nunca um site com nome (Indeed, IrishJobs) por onde a pessoa não passou.
      const want = { job_board: /job ?board|job site|online job|jobs? (website|portal)|^website$/i, company_site: /career(s)? (page|site|website|portal)|company website|website/i, linkedin: /linkedin/i, friend: /friend|referral|word of mouth/i }[A.how_heard] || /^other/i;
      return find(want) ?? find(/job ?board|career(s)? (page|site|portal)|company website|website/i) ?? find(/^other/i);
    }
    case "notice": return A.notice ? find(NOTICE_RE[A.notice] || new RegExp(esc(A.notice), "i")) : null;
    case "start_date": return A.notice ? find(NOTICE_RE[A.notice] || /immediate/i) ?? find(/asap|as soon as possible|immediate/i) : null;
    case "degree":
      if (!A.degree) return null;
      if (yes() && no()) return ["bachelor", "master", "phd"].includes(A.degree) ? yes() : no();
      return find(DEGREE_RE[A.degree] || /other/i) ?? find(/^other/i);
    case "edu_degree": {
      // Grau do Greenhouse pelo nível confirmado nas respostas prontas; MBA só se o curso do perfil for MBA.
      const lvl = A.degree;
      if (!lvl || lvl === "none") return null;
      if (lvl === "master" && /\bmba\b|business administration/i.test(ctx.eduText || "") && !/\bmsc\b|science/i.test(ctx.eduText || "")) return find(/m\.?b\.?a/i) ?? find(/^master'?s/i);
      const want = { phd: /ph\.?d|doctor of philosophy/i, master: /^master'?s/i, bachelor: /^bachelor/i, secondary: /^high school|secondary/i, vocational: /^associate/i }[lvl];
      return (want && find(want)) ?? (lvl === "master" ? find(/^master/i) : null) ?? (lvl === "vocational" ? find(/^other$/i) : null);
    }
    case "school": return find(/not listed|^other/i);
    case "field_of_study": return find(/not listed|^other/i);
    case "student_status": return yn(Boolean(A.student));
    case "languages": {
      const langs = (ctx.languages || ["English"]).map((x) => norm(x));
      if (yes() && no()) {
        const named = ["english", "german", "french", "dutch", "spanish", "italian", "portuguese", "polish", "irish", "swedish", "danish", "norwegian", "finnish"].filter((x) => lab.includes(x));
        return named.length ? (named.every((x) => langs.some((y) => y.startsWith(x))) ? yes() : no()) : null;
      }
      return L.find((x) => langs.some((y) => norm(x).startsWith(y))) ?? find(/^none|not fluent|i am not/i);
    }
    case "ai_usage": return A.ai_usage === "regular" ? find(/regularly use/i) ?? find(/experiment/i) : A.ai_usage === "some" ? find(/experiment|occasional|sometimes/i) : A.ai_usage === "none" ? find(/(do not|don'?t|never) use|^no/i) : null;
    case "conditional_followup": return find(/^(n\/a|none|no\b|not applicable)/i);
    case "salary": {
      // Faixas numéricas: escolhe a que contém a pretensão anual.
      const want = Number(A.salary_year) || 0;
      if (!want) return null;
      for (const o of L) {
        const nums = (o.replace(/[,.](?=\d{3})/g, "").match(/\d+(\.\d+)?\s*k?/gi) || []).map((x) => parseFloat(x) * (/k/i.test(x) ? 1000 : 1));
        if (nums.length === 2 && want >= nums[0] && want <= nums[1]) return o;
      }
      return null;
    }
    default: return null;
  }
}

// ---------- Resposta de cada campo (no navegador da pessoa, na hora de enviar) ----------
// ctx = { profile, answers (respostas prontas), job: { company, title }, letter, texts: { [rótulo]: resposta salva }, answerQuestion? }
// Devolve { fills: [{ n, ty, v, l, k, src }], missing: [{ need, l }], skipped: n }
// Pergunta sim/não sem opções (campo de texto ou lista que só mostra as opções depois de aberta).
const YN_KEYS = ["work_auth", "needs_sponsorship", "based_in_ireland", "relocate", "onsite_ok", "driving", "age_18", "criminal", "relatives", "gov_official", "restrictive_covenants", "outside_business", "export_control", "prev_employed_here", "background_check", "shifts_ok"];
function ynOf(k, l, A, workedHere) {
  if (!YN_KEYS.includes(k)) return null;
  return k === "work_auth" ? (foreignOnly(l) ? A.work_abroad : A.work_auth) : k === "needs_sponsorship" ? (/future|now or/.test(norm(l)) ? A.sponsor_future || A.sponsor_now : A.sponsor_now) : k === "based_in_ireland" ? !foreignOnly(l)
          : k === "criminal" ? (A.criminal === "no" ? false : null) : k === "prev_employed_here" ? workedHere
          : ["relatives", "gov_official", "restrictive_covenants", "outside_business", "export_control"].includes(k) ? (A.declarations ? false : null) : A[k];
}

// O que vem do perfil e das respostas prontas para responder um formulário (usado pela lista oficial de perguntas e pelo
// kit dos formulários sem lista, como SmartRecruiters).
function specCtx(ctx = {}) {
  const P = ctx.profile || {}, A = ctx.answers || {}, per = P.personal || P;
  const [first, ...rest] = String(per.name || "").trim().split(/\s+/);
  const exp = P.experience || [];
  const langs = (P.languages || []).map((l) => (typeof l === "string" ? l : l.name)).filter(Boolean);
  const company = norm(ctx.job?.company || "").replace(/\(.*\)|\b(inc|ltd|limited|plc|group)\b/g, "").trim();
  const workedHere = company ? exp.some((e) => norm(e.company).includes(company.split(" ")[0])) : false;
  const loc = String(per.location || "").trim();
  const city = loc.split(",")[0].replace(/\s+\d+$/, "").trim() || "Dublin";
  const edu = topEducation(P) || (P.education || [])[0] || {};
  const eduText = `${edu.degree || ""} ${edu.school || ""}`;
  const salaryText = A.salary_year ? `€${Number(A.salary_year).toLocaleString("en-IE")} per year` : A.salary_hour ? `€${A.salary_hour} per hour` : "";
  const NOTICE_TXT = { immediately: "Immediately available", "1 week": "1 week", "2 weeks": "2 weeks", "1 month": "1 month", "2 months": "2 months", "3 months": "3 months" };
  const text = {
    first_name: first, last_name: rest.join(" "), preferred_name: first, full_name: per.name, email: per.email, phone: per.phone,
    linkedin: per.linkedin, website: per.website || per.github, city: loc || "Dublin, Ireland", postal_code: A.postal_code || "",
    country_residence: "Ireland", referred: "No", accommodation: "No", current_employer: exp[0]?.company, current_title: exp[0]?.role,
    school: edu.school, field_of_study: edu.degree, graduation: edu.end, salary: salaryText, notice: NOTICE_TXT[A.notice] || "",
    start_date: A.start_date || (A.notice === "immediately" ? "Immediately" : A.notice ? `After ${A.notice} notice` : ""),
    work_auth_type: VISA_NAME[A.visa] || "", timezone: "GMT (Dublin)", conditional_followup: "N/A", how_heard: { job_board: "Job board", company_site: "Company website", linkedin: "LinkedIn", friend: "Friend" }[A.how_heard] || "",
    languages: langs.join(", "), native_language: (P.languages || []).filter((l) => typeof l === "object" && /native|nativ|materna|bilingual/i.test(l.level || "")).map((l) => (/portugu/i.test(l.name) ? "Portuguese" : /espanhol/i.test(l.name) ? "Spanish" : l.name))[0] || "", degree: edu.degree, profile_summary: String(P.summary || per.summary || "").trim(), visa_expiry: A.visa_expiry || "", pronouns: "Prefer not to say", eeo: "Prefer not to say",
  };
  const employed = exp.length ? !exp[0].end || /present|current|atual|hoje|now/i.test(String(exp[0].end)) : false;
  return { P, A, per, edu, langs, workedHere, city, eduText, text, employed };
}

// ---------- Kit para formulários sem a lista oficial de perguntas (SmartRecruiters, Workday, sites de várias páginas) ----------
// O app monta o kit (só dados, vai para a extensão ou para o favorito); na página, kitAnswer responde cada pergunta que
// aparece, com a mesma regra da lista oficial. Nunca responde consentimento, diversidade nem texto livre: esses ficam para a
// pessoa. Sem empresa da vaga, "já trabalhou aqui?" fica em branco (não dá para saber).
// ---------- Pacote de respostas abertas ("Why do you want to join us?", "Tell us about yourself"…) ----------
// Texto em inglês montado só com fatos do perfil (cargos, empresas, anos, idiomas, cidade, habilidades) e da vaga.
// A pessoa pode trocar cada um em Meu perfil › Respostas prontas ({empresa} e {cargo} viram os da vaga).
export const OPEN_KINDS = [
  ["conflict", /conflict|disagree|difficult (colleague|coworker|co-worker|manager|supervisor|person)/],
  ["customer", /(difficult|angry|unhappy|upset|challenging) (customer|client|guest)|customer (service|complaint)|(excellent|great|good) (customer|guest) (service|experience)/],
  ["pressure", /pressure|stress|busy (period|shift|time)|tight deadline|multitask|prioriti[sz]e/],
  ["challenge", /challenge|problem you (solved|faced)|difficult (situation|task)|overcame|mistake|fail(ed|ure)/],
  ["team", /team ?work|work(ing)? (in|as part of|with) a team|collaborat/],
  ["weak", /weakness|area(s)? (of|for) (improvement|development)|improve on/],
  ["achieve", /achievement|accomplish|proud/],
  ["goals", /goal|five years|5 years|career (plan|aspiration)|where do you see/],
  ["leave", /why (are you|did you) (leave|leaving|looking)|reason for leaving/],
  ["words", /(three|3) words/],
  ["hobby", /hobb|interests outside|free time|outside (of )?work/],
  ["why", /\bwhy\b.*\b(join|work|us|company|team|apply|applying|interested|role|position|job|this)\b|what (attracts|excites|interests|motivates) you|interest(s|ed)? you (about|in)|motivat/],
  ["about", /tell (us|me) (a bit |a little |more )?about (yourself|you)|introduce yourself|about yourself|describe yourself|summari[sz]e (yourself|your background)/],
  ["fit", /strength|good fit|right (fit|person|candidate)|why should we|what (makes|would make) you|suitable|qualif(y|ies|ications)|stand out/],
  ["exp", /(relevant|previous|past|your) (work )?experience|experience (in|with|working)/],
  ["other", /anything else|additional (information|comments|details)|is there anything|other information|comments\??$/],
];
export const OPEN_KEYS = { why: "open_why", about: "open_about", fit: "open_fit", exp: "open_exp", other: "open_other" };
// Perguntas de situação ("conte uma vez em que…"): resposta pela forma de agir, nunca uma história inventada.
const OPEN_FIXED = {
  conflict: "When I disagree with someone at work, I stay calm, listen to understand their point of view and focus on the facts and on what is best for the team and the customer. If we still can't agree, I involve my manager early so the issue is solved quickly and respectfully.",
  customer: "I listen carefully, stay polite and calm, and make sure the customer feels heard. I apologise for the inconvenience, explain clearly what I can do, solve it or bring in my manager when needed, and follow up so the customer leaves satisfied.",
  pressure: "I keep calm under pressure by organising my tasks by priority, focusing on one thing at a time and communicating with my team so nothing is missed. Busy periods don't change the quality of my work or how I treat people.",
  challenge: "When I face a problem, I first make sure I understand it, ask for information or help when needed, and then act step by step. I also learn from it so the same problem doesn't happen again.",
  team: "I enjoy working in a team. I'm reliable, I communicate clearly, I help colleagues when they are busy and I'm open to feedback. I believe a good team makes the work better for everyone, including the customer.",
  weak: "Sometimes I spend more time than needed making sure a task is perfect. I've been improving this by prioritising better and checking with my manager what level of detail is needed.",
  achieve: "I'm proud of building my career in a new country and a new language, learning quickly and earning the trust of my managers and colleagues.",
  goals: "I want to grow with a company where I can keep learning, take on more responsibility over time and build a long-term career in Ireland.",
  leave: "I'm looking for a new opportunity where I can grow, learn and contribute more, and this role is a good match for my experience and goals.",
  words: "Reliable, hard-working and friendly.",
  hobby: "Outside work I enjoy spending time with friends, exploring Ireland and learning new things.",
};
const PT_RE = /[ãõçáéíóúâêô]|\b(atendimento|vendas|cliente|gest[aã]o|trabalho|equipe|comunica[cç][aã]o)\b/i;
export function openKind(label) {
  const l = norm(label);
  for (const [k, re] of OPEN_KINDS) if (re.test(l)) return k;
  return null;
}
export function openPack({ profile = {}, answers = {}, job = null } = {}) {
  const P = profile || {}, per = P.personal || P, exp = (P.experience || []).filter((e) => e?.role);
  const en = (x) => x && !PT_RE.test(String(x)) ? String(x).trim() : "";
  const last = exp[0] || {}, role = en(last.role), co = en(last.company);
  const yrs = (() => { const ys = exp.flatMap((e) => [parseInt(e.start), parseInt(e.end) || new Date().getFullYear()]).filter((n) => n > 1950); return ys.length ? Math.max(1, Math.max(...ys) - Math.min(...ys)) : 0; })();
  const skills = (P.skills || []).map((x) => en(typeof x === "string" ? x : x?.name)).filter(Boolean).slice(0, 3);
  const langs = (P.languages || []).map((l) => en(typeof l === "string" ? l : l?.name)).filter(Boolean);
  const city = String(per.location || "Dublin").split(",")[0].replace(/\s+\d+$/, "").trim() || "Dublin";
  const jt = job?.title ? String(job.title).trim() : "this role", jc = job?.company ? String(job.company).trim() : "your company";
  const was = role ? `my experience as ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}${co ? ` at ${co}` : ""}` : "my work experience";
  const sk = skills.length ? ` My strongest skills are ${skills.length > 1 ? skills.slice(0, -1).join(", ") + " and " + skills.at(-1) : skills[0]}.` : "";
  const lg = langs.length > 1 ? ` I speak ${langs.slice(0, -1).join(", ")} and ${langs.at(-1)}.` : "";
  const def = {
    why: `I'm applying for the ${jt} position at ${jc} because it builds on ${was}, and I want to keep growing my career in ${city}. I'm reliable, quick to learn and I enjoy working with a team, and I'd be glad to contribute to ${jc}.`,
    about: `I'm ${role ? `${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}` : "a motivated professional"}${yrs ? ` with ${yrs} year${yrs > 1 ? "s" : ""} of work experience` : ""}, based in ${city}.${sk}${lg} I'm reliable, quick to learn and comfortable working in a team.`,
    fit: `${was[0].toUpperCase() + was.slice(1)} gave me a good base for the ${jt} position.${sk} I'm reliable, quick to learn and I work well with others.`,
    exp: exp.length ? `${exp.slice(0, 3).map((e) => [en(e.role), en(e.company)].filter(Boolean).join(" at ")).filter(Boolean).join("; ")}.${yrs ? ` In total, ${yrs} year${yrs > 1 ? "s" : ""} of work experience.` : ""} The details are in my CV.` : "",
    other: "Thank you for considering my application. I'm available for an interview at your convenience.",
    ...OPEN_FIXED,
  };
  // Reserva para qualquer outra pergunta aberta obrigatória: honesta (não inventa fato) e oferece detalhar na entrevista.
  def.gen = `${def.about} I'd be happy to give more details about this at interview.`;
  const out = {};
  for (const k of Object.keys(def)) {
    const own = String(answers?.[OPEN_KEYS[k]] || "").trim();
    const v = own ? own.replace(/\{empresa\}/gi, jc).replace(/\{cargo\}/gi, jt) : def[k];
    if (v) out[k] = v;
  }
  return out;
}

export function answerKit({ profile = {}, answers = {}, job = null } = {}) {
  const { langs, workedHere, city, eduText, text, employed } = specCtx({ profile, answers, job: job || {} });
  const { texts = {}, ...A } = answers;
  const t = Object.fromEntries(Object.entries(text).filter(([k, v]) => v && !["first_name", "last_name", "preferred_name", "full_name", "email", "phone"].includes(k)));
  return { v: 1, A, texts, t, o: openPack({ profile, answers, job }), cx: { workedHere: job?.company ? workedHere : null, languages: langs.length ? langs : ["English"], city, eduText, native: text.native_language || null, employed } };
}
export function kitAnswer(kit, label, { options = [], required = false } = {}) {
  if (!kit || !label) return null;
  const l = norm(label);
  const saved = kit.texts?.[l];
  if (saved && (!options.length || options.includes(saved))) return { v: saved, k: "saved" };
  const { key, tier } = classifyLabel(label);
  // Pergunta aberta ("Why do you want to join us?"): o pacote de respostas, só em campo de texto.
  if (!options.length && (tier === "L" || !key) && kit.o) {
    // Reserva só para pergunta de verdade (termina em "?" ou começa com why/what/how/describe…), nunca para um campo de dado.
    const asks = tier === "L" || /\?\s*\*?$/.test(String(label).trim()) || /^(why|what|how|describe|tell|explain|share|please (describe|tell|explain|share))\b/.test(l);
    const k = openKind(label) || (required && asks ? "gen" : null);
    if (k && kit.o[k]) return { v: kit.o[k], k: "open_" + k };
  }
  if (!key || ["C", "E", "L"].includes(tier) || ["resume", "cover_letter", "conditional_followup"].includes(key)) return null;
  if (/^if (you|yes|applicable)\b/.test(l) && !required) return null; // "Se precisar de visto, conte qual": só para quem precisa
  if (options.length) {
    const v = pickOption(key, options, kit.A || {}, label, { ...kit.cx, workedHere: kit.cx?.workedHere ?? undefined });
    return v == null || (key === "prev_employed_here" && kit.cx?.workedHere == null) ? null : { v, k: key };
  }
  if (kit.t?.[key]) return { v: kit.t[key], k: key };
  const b = key === "prev_employed_here" && kit.cx?.workedHere == null ? null : ynOf(key, label, kit.A || {}, kit.cx?.workedHere);
  return typeof b === "boolean" ? { v: b ? "Yes" : "No", k: key } : null;
}

export function resolveSpec(spec, ctx = {}) {
  const { P, A, edu, langs, workedHere, city, eduText, text, employed } = specCtx(ctx);
  const fills = [], missing = [];
  let skipped = 0;
  const miss = (q, need) => missing.push({ need: need || needOf(q.k) || "texts", l: q.l });
  for (const q of spec.q || []) {
    for (const f of q.f.length ? q.f : [{ n: null, ty: "input_text", o: [] }]) {
      const opts = f.o || [];
      // Arquivos (o campo de texto alternativo ao arquivo fica em branco)
      if ((q.k === "resume" || q.k === "cover_letter") && f.ty !== "input_file" && (q.k === "resume" || q.f.some((x) => x.ty === "input_file"))) continue;
      if (f.ty === "input_file") {
        if (q.k === "resume" || /resume|cv/i.test(q.l)) fills.push({ n: f.n, ty: "file", v: "cv", l: q.l, k: "resume", src: "cv", r: q.r ? 1 : 0 });
        else if (q.k === "cover_letter" || /cover/i.test(q.l)) fills.push({ n: f.n, ty: "file", v: "letter", l: q.l, k: "cover_letter", src: "letter", r: q.r ? 1 : 0 });
        else if (q.r) miss(q, "texts");
        continue;
      }
      if (f.ty === "textarea" && q.k === "cover_letter") { if (ctx.letter) fills.push({ n: f.n, ty: "textarea", v: ctx.letter, l: q.l, k: q.k, src: "letter", r: q.r ? 1 : 0 }); continue; }
      // Escola do Greenhouse: busca na lista deles pelo nome que está no perfil (nunca inventa; "Other" só se a lista oferecer).
      if (f.ty === "edu_school") {
        if (edu.school) fills.push({ n: f.n, ty: "school", v: String(edu.school), l: q.l, k: q.k, src: "profile", r: q.r ? 1 : 0 });
        else if (q.r) miss(q, "profile_education"); else skipped++;
        continue;
      }
      let v = null, src = "answers";
      if ((q.k === "pronouns" || q.k === "eeo") && !opts.length) { fills.push({ n: f.n, ty: "text", v: "Prefer not to say", l: q.l, k: q.k, src: "eeo", r: q.r ? 1 : 0 }); continue; }
      if (q.t === "L" || !q.k) {
        const saved = ctx.texts?.[norm(q.l)];
        const r = saved ? { answer: saved, source: "saved" } : ctx.answerQuestion?.({ label: q.l, type: f.ty, options: opts }, P, ctx.job, ctx.letter);
        if (r?.answer && (!opts.length || opts.includes(r.answer))) { v = r.answer; src = r.source || "cv"; }
        else if (!opts.length && /^(textarea|input_text)$/.test(f.ty || "textarea") && (openKind(q.l) || (q.r && q.t === "L"))) { const o = openPack({ profile: P, answers: A, job: ctx.job })[openKind(q.l) || "gen"]; if (o) { v = o; src = "pack"; } }
      } else if (opts.length) {
        v = pickOption(q.k, opts, A, q.l, { workedHere, languages: langs, dec: q.dec, city, eduText, native: text.native_language || null, employed });
        src = q.t === "E" ? "eeo" : q.t === "P" ? "profile" : "answers";
      } else if (q.k in text) {
        v = text[q.k]; src = q.t === "P" ? "profile" : "answers";
      } else if (q.t === "C" && f.ty === "checkbox") {
        v = (q.k === "consent_demographic" ? A.consent_demographic === true : q.k === "consent_recording" ? A.consent_recording === true : A.consent_privacy === true) ? true : null;
      } else if (["work_auth", "needs_sponsorship", "based_in_ireland", "relocate", "onsite_ok", "driving", "age_18", "criminal", "relatives", "gov_official", "restrictive_covenants", "outside_business", "export_control", "prev_employed_here", "background_check", "shifts_ok"].includes(q.k)) {
        // pergunta sim/não em texto livre
        const b = ynOf(q.k, q.l, A, workedHere);
        v = typeof b === "boolean" ? (b ? "Yes" : "No") : null;
      }
      if (v == null || v === "") { if (q.r) miss(q); else skipped++; continue; }
      const multi = /multi_select/.test(f.ty || "");
      fills.push({ n: f.n, ty: opts.length ? (multi ? "multi" : "select") : f.ty === "checkbox" ? "checkbox" : f.ty === "textarea" ? "textarea" : q.k === "city" && q.l === "Location" ? "location" : "text", v: multi && typeof v === "string" ? [v] : v, l: q.l, k: q.k, src, r: q.r ? 1 : 0 });
    }
  }
  return { fills, missing, skipped };
}

// Situação da vaga para o Turbo (a partir do índice do feed, antes de baixar o formulário).
// Devolve { ok, why, needs: [chaves que faltam] }.
// auto = index.auto do feed ({ greenhouse: true, workable: true }): chave de desligar por plataforma, sem nova versão do app.
const ASSIST_ATS = ["smartrecruiters", "ashby"];
export function laneOf(job, { answers = {}, ext = false, server = false, auto = null, assistSend = [] } = {}) {
  if (job.apply_email && server) return { ok: true, lane: "email" };
  // Mesmas regras do Turbo (laneJob em public/app.js): vaga para quem é de fora fica de fora; Workable só com o feed ligando.
  if (job.mm) return { ok: false, why: "A vaga pede alguém de fora da Irlanda ou outro idioma" };
  // Preenchida para você (SmartRecruiters e Ashby): a extensão preenche e a pessoa confere e clica em Enviar.
  // Não é "1 clique": ok fica false, para não entrar nas contas de envio automático.
  if (job.oc === "assist") {
    if (!ASSIST_ATS.includes(job.ats) || auto?.[job.ats] !== true) return { ok: false, why: "O formulário desta empresa ainda não foi analisado", needs: [] };
    // Extensão 1.8+: SmartRecruiters e Ashby também saem em 1 clique. Sem a lista oficial de perguntas, a extensão responde
    // na página com o kit de respostas e percorre as páginas; o que só a pessoa sabe faz a vaga parar e chamar a pessoa.
    if (assistSend.includes(job.ats)) return ext ? { ok: true, lane: "form", via: "assist_send" } : { ok: false, why: "Instale a extensão do StampWise para enviar sozinho", needs: [] };
    return { ok: false, lane: "assist", why: ext ? "Preenchida para você: você confere e clica em Enviar" : "Instale a extensão do StampWise: ela preenche e você clica em Enviar", needs: [] };
  }
  if (job.oc === "form" && auto && job.ats && auto[job.ats] === false) return { ok: false, why: "O envio automático nesta plataforma está pausado. Use “Abrir e preencher”.", needs: [] };
  if (job.oc === "form" && job.ats !== "greenhouse" && !(job.ats === "workable" && auto?.workable === true)) return { ok: false, why: "Formulário que o StampWise ainda não envia sozinho" };
  if (job.oc !== "form") return { ok: false, why: job.mm ? "A vaga pede alguém de fora da Irlanda" : job.ats === "lever" ? "O site da vaga exige captcha" : job.ats === "smartrecruiters" ? "O formulário desta empresa ainda não foi analisado" : ["greenhouse", "workable"].includes(job.ats) ? "Pergunta própria da empresa que só você pode responder" : "Candidatura no site da empresa" };
  if (!ext) return { ok: false, why: "Instale a extensão do StampWise para enviar sozinho", needs: [] };
  const needs = (job.need || []).filter((k) => !hasAnswer(k, answers));
  return needs.length ? { ok: false, why: `Falta: ${needs.map((k) => NEED_LABEL[k] || k).join(", ")}`, needs } : { ok: true, lane: "form" };
}
