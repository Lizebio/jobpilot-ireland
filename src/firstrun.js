// Primeira vez: do CV importado a "tudo pronto", com o mínimo de perguntas.
// Puro e sem dependências (Node, navegador e worker da busca). Recebe o perfil do importador e o índice do feed
// (feed/index.json, que também funciona sem internet) e devolve: cargos e termos de busca em inglês pela demanda real,
// condado e vizinhos, pista de visto (só pista: a pessoa confirma), respostas sugeridas, a confiança de cada campo,
// as perguntas que faltam (em ordem de quantas vagas cada uma libera) e o primeiro lote de vagas.
// As contas de "pronta / falta resposta" usam OC.laneOf, a mesma regra do Modo Turbo: os números batem com ele.
import { familyOf, enRole, cleanTitle, indexProfile, yearsIn, lower, analyzeJob } from "./jobtext.js";
import { FAMILIES, FAMILY_NOUN, isPortuguese } from "./lexicon.js";
import { suggestAnswers, laneOf, NEED_LABEL, VISA_DEFAULTS } from "./oneclick.js";
import { inIreland } from "./feed.js";
import { heuristicMatch } from "./heuristic.js";

const nrm = (s) => lower(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const DAY = 864e5;
const MAX_SCORED = 600; // teto de vagas com nota calculada (as melhores pela família, lugar e frescor)
// Leitura de cada vaga guardada pelo objeto: no worker o feed é o mesmo entre chamadas (ex.: depois de "aceita os vizinhos?").
const analyzed = new WeakMap();
const analysisOf = (j) => { let A = analyzed.get(j); if (!A) { A = analyzeJob({ ...j, description: j.snippet || "" }); analyzed.set(j, A); } return A; };

// ---------- Lugar ----------
// Cidade, bairro ou condado (como aparecem no feed e nos CVs) → condado.
const TOWN = {
  dublin: "Dublin", "north wall": "Dublin", sandyford: "Dublin", tallaght: "Dublin", swords: "Dublin", blanchardstown: "Dublin", "dublin airport": "Dublin", "dun laoghaire": "Dublin",
  clondalkin: "Dublin", lucan: "Dublin", balbriggan: "Dublin", santry: "Dublin", dundrum: "Dublin", "liffey valley": "Dublin", "grafton street": "Dublin",
  cork: "Cork", "little island": "Cork", ballincollig: "Cork", carrigtwohill: "Cork", carrigtohill: "Cork", mallow: "Cork", midleton: "Cork", cobh: "Cork", ringaskiddy: "Cork", bandon: "Cork",
  fermoy: "Cork", youghal: "Cork", watergrasshill: "Cork", douglas: "Cork", mahon: "Cork",
  galway: "Galway", oranmore: "Galway", tuam: "Galway", limerick: "Limerick", shannon: "Clare", ennis: "Clare", waterford: "Waterford", dungarvan: "Waterford", tramore: "Waterford",
  kilkenny: "Kilkenny", wexford: "Wexford", sligo: "Sligo", athlone: "Westmeath", mullingar: "Westmeath", moate: "Westmeath", drogheda: "Louth", dundalk: "Louth", bray: "Wicklow", wicklow: "Wicklow",
  naas: "Kildare", newbridge: "Kildare", leixlip: "Kildare", maynooth: "Kildare", kildare: "Kildare", celbridge: "Kildare", navan: "Meath", clonee: "Meath", dunboyne: "Meath", meath: "Meath",
  ashbourne: "Meath", ratoath: "Meath", trim: "Meath", tralee: "Kerry", killarney: "Kerry", kerry: "Kerry", carlow: "Carlow", tullamore: "Offaly", portlaoise: "Laois", "port laoise": "Laois",
  letterkenny: "Donegal", castlebar: "Mayo", westport: "Mayo", ballina: "Mayo", clonmel: "Tipperary", cashel: "Tipperary", nenagh: "Tipperary", thurles: "Tipperary", tipperary: "Tipperary",
  longford: "Longford", cavan: "Cavan", bailieborough: "Cavan", monaghan: "Monaghan", roscommon: "Roscommon", leitrim: "Leitrim", louth: "Louth", laois: "Laois", offaly: "Offaly",
  donegal: "Donegal", mayo: "Mayo", clare: "Clare", westmeath: "Westmeath",
};
// Condados onde dá para ir e voltar no dia (cidade principal a até cerca de 1h15 de ônibus ou carro).
export const NEAR = {
  Cork: ["Kerry", "Waterford", "Limerick"], Dublin: ["Kildare", "Meath", "Wicklow", "Louth"], Galway: ["Clare", "Mayo", "Roscommon"], Limerick: ["Clare", "Tipperary", "Cork"],
  Waterford: ["Kilkenny", "Wexford", "Tipperary"], Kilkenny: ["Waterford", "Carlow", "Laois", "Tipperary"], Kildare: ["Dublin", "Meath", "Wicklow", "Laois"], Meath: ["Dublin", "Kildare", "Louth", "Westmeath"],
  Wicklow: ["Dublin", "Wexford", "Kildare"], Louth: ["Meath", "Dublin", "Monaghan"], Clare: ["Limerick", "Galway"], Kerry: ["Cork", "Limerick"], Sligo: ["Leitrim", "Mayo", "Roscommon"],
  Westmeath: ["Longford", "Offaly", "Meath"], Wexford: ["Waterford", "Wicklow", "Carlow"], Tipperary: ["Limerick", "Kilkenny", "Waterford"], Mayo: ["Galway", "Sligo"], Donegal: ["Sligo", "Leitrim"],
  Carlow: ["Kilkenny", "Kildare", "Laois", "Wexford"], Laois: ["Kildare", "Offaly", "Kilkenny"], Offaly: ["Westmeath", "Laois", "Kildare"], Longford: ["Westmeath", "Roscommon"],
  Roscommon: ["Galway", "Westmeath", "Sligo"], Cavan: ["Meath", "Monaghan"], Monaghan: ["Louth", "Cavan"], Leitrim: ["Sligo", "Roscommon"],
};
// Condados de um local do feed. "Ireland" ou "Remote - Ireland" sem cidade → "*" (vale em qualquer condado, com peso menor).
export function countiesOf(loc = "") {
  const t = nrm(loc), out = new Set();
  for (const seg of t.split(/\s*[,;/|()]\s*|\s+-\s+/)) {
    const s = seg.replace(/^(county|co\.?)\s+/, "").replace(/\s+\d+$/, "").trim();
    if (TOWN[s]) out.add(TOWN[s]);
  }
  if (!out.size && /\b(ireland|remote|anywhere)\b/.test(t) && inIreland(loc)) out.add("*");
  return out;
}

// ---------- Cargos ----------
// Tipo de trabalho de cada família: cargos vizinhos só valem dentro do mesmo tipo.
const ARCH = { hosp_front: "hands", kitchen: "hands", cleaning: "hands", logistics: "hands", retail: "hands", security: "hands", construction: "hands", care: "care", childcare: "care",
  cs: "client", support: "client", sales: "client", data: "analytic", finance: "analytic", ops: "analytic", tech: "tech", office: "office", hr: "office", legal: "office", marketing: "office" };
const HANDS = new Set(["hosp_front", "kitchen", "cleaning", "logistics", "retail", "security", "construction", "care", "childcare"]);
// Famílias que pedem formação ou experiência própria: nunca entram só por serem vizinhas.
const NO_DRIFT = new Set(["sales", "tech", "data", "legal", "finance"]);
const SENIOR = /\b(manager|lead|supervisor|chef de partie|sous chef)\b/;
// "Manager" que é cargo de execução, não de chefia (Customer Success Manager, Account Manager).
const IC_MANAGER = /^(?!.*\b(senior|sr|lead|head|director|group|regional|team|operations)\b)(?!manager\b).*\b(account|customer success|success|relationship|client|partner|community|social media|office|case|key account|technical account) manager\b/;
const SENIOR_IC = /\b(senior|sr|staff|expert)\b/;
const TOP = /\b(director|head|principal|vp|vice president|chief|head chef|general manager)\b/;
// Prova curta para mostrar: só o trecho do visto, não a frase inteira do CV.
const shortEvidence = (e) => { const s = String(e || ""); return s.length <= 40 ? s : s.match(/stamp\s*(4|1\s*g|2a?|3|1)\b|(eu|eea|irish|european) (citizen(ship)?|passport)|cidadania \w+|passaporte \w+|estudante de ingl[eê]s|english (language )?(student|course)/i)?.[0] || s.slice(0, 40) + "…"; };
const JUNIOR = /\b(intern|internship|graduate|early career|entry level|trainee|apprentice|junior|placement|summer)\b/;
const GENERIC = /^(senior|junior|assistant|associate|specialist|operative|officer|executive|staff|worker|member|team|general)$/;

// Cargos do CV (o mais recente pesa mais), em inglês, com a família.
function cvRoles(profile) {
  const out = [];
  (profile.experience || []).forEach((e, i) => {
    for (const part of String(e.role || "").split(/\s*[/|]\s*|\s+e\s+|\s+and\s+/)) {
      const r = part.trim();
      if (!r) continue;
      const en = isPortuguese(r) ? enRole(r) : r;
      const fam = familyOf(en || "") || familyOf(r);
      if (fam) out.push({ title: en || r, fam, w: 1 - Math.min(i, 3) * 0.15 });
    }
  });
  for (const t of profile.targetRoles || []) { const fam = familyOf(t); if (fam) out.push({ title: t, fam, w: 1 }); }
  return out;
}
function familyWeights(roles) {
  const W = new Map();
  for (const r of roles) W.set(r.fam, Math.max(W.get(r.fam) || 0, r.w));
  for (const [fam, w] of [...W]) {
    for (const n of FAMILIES.find(([id]) => id === fam)?.[2] || []) {
      if (W.has(n) || NO_DRIFT.has(n) || ARCH[n] !== ARCH[fam]) continue;
      W.set(n, 0.6 * w);
    }
  }
  return W;
}
// Título do feed → termo de busca curto ("30hr Sales Assistant, Brown Thomas" → "Sales Assistant").
const shortTitle = (t) => cleanTitle(t).replace(/\s+-\s+.*$/, "").replace(/,.*$/, "").replace(/\([^)]*\)/g, "").replace(/^\d+\s*(hrs?|hours?)\s+/i, "")
  .replace(/\b(senior|junior|sr\.?|jr\.?|part[- ]time|full[- ]time|matchday|weekend|evening|night|seasonal|christmas|temporary|relief|\d+)\b/gi, "").replace(/\s+/g, " ").trim();

// ---------- Visto: só pista, com a prova ----------
const VISA_OPTIONS = [
  ["stamp2", "Stamp 2 (estudante)", "Até 20h por semana nas aulas e 40h nas férias"], ["stamp1g", "Stamp 1G (graduado)", "Pode trabalhar em tempo integral"],
  ["stamp4", "Stamp 4", "Pode trabalhar em qualquer emprego"], ["eu", "Cidadão europeu (UE/EEE)", "Ex.: passaporte italiano ou português"],
  ["irish", "Cidadão irlandês", ""], ["stamp1", "Stamp 1 (com employment permit)", "Vinculado a um empregador"],
  ["stamp3", "Stamp 3 (dependente)", "Não permite trabalhar"], ["needs_sponsorship", "Preciso de sponsorship", "Procuro empresa que pague o permit"],
];
export function visaHint(profile = {}, rawText = "", hints = {}) {
  const given = hints?.visa || profile.hints?.visa || profile._hints?.visa;
  if (given?.value) { const ev = given.evidence ? shortEvidence(given.evidence) : null; return { value: given.value, conf: given.conf ?? 0.8, why: ev ? `O seu CV diz "${ev}"` : "Do seu CV", evidence: ev }; }
  const t = nrm(`${rawText} ${profile.summary || ""} ${profile.personal?.headline || ""}`);
  const m = (re) => t.match(re)?.[0]?.trim() || "";
  let e;
  if ((e = m(/stamp\s*(4|1\s*g|2a?|3|1)\b/))) {
    const v = /4/.test(e) ? "stamp4" : /1\s*g/.test(e) ? "stamp1g" : /2/.test(e) ? "stamp2" : /3/.test(e) ? "stamp3" : "stamp1";
    return { value: v, conf: 0.8, why: `O seu CV diz "${e}"`, evidence: e };
  }
  if ((e = m(/\b(eu|eea|irish|european) (citizen(ship)?|passport)|cidadania (europeia|italiana|portuguesa|espanhola|irlandesa)|passaporte (europeu|italiano|portugues|espanhol)|dupla cidadania/)))
    return { value: /irish|irlandesa/.test(e) ? "irish" : "eu", conf: 0.7, why: `O seu CV menciona "${e}"`, evidence: e };
  if ((e = m(/critical skills|general employment permit|employment permit/))) return { value: "stamp1", conf: 0.5, why: `O seu CV menciona "${e}"`, evidence: e };
  const uni = (profile.education || []).find((x) => /\b(dublin|cork|galway|limerick|maynooth|trinity|ucd|dcu|griffith|dbs|ncirl|atu|mtu|setu|ireland)\b/i.test(`${x.school || ""} ${x.degree || ""}`)
    && /\b(msc|master|mba|ma|postgrad|higher diploma|pg ?dip)\b/i.test(x.degree || ""));
  if (uni) return { value: "stamp1g", conf: 0.4, why: `Você fez ${uni.degree} na Irlanda`, evidence: uni.degree };
  if ((e = m(/estudante de ingles|curso de ingles|escola de ingles|english (language )?(student|course)|language school|studying english|intercambi[oa]/)))
    return { value: "stamp2", conf: 0.45, why: `O seu CV diz "${e}"`, evidence: e };
  // Legado: perfis antigos têm o visto gravado pelo importador como se fosse certo.
  if (profile.ireland?.visaStatus) return { value: profile.ireland.visaStatus, conf: 0.6, why: "Do seu perfil", evidence: null };
  return { value: null, conf: 0, why: "O CV não diz qual é o seu visto", evidence: null };
}

// ---------- Perguntas ----------
const YN = [{ value: true, label: "Sim" }, { value: false, label: "Não" }];
const opts = (xs) => xs.map(([value, label, hint]) => ({ value, label, ...(hint ? { hint } : {}) }));
const Q = {
  notice: { kind: "choice", label: "Quando você pode começar?", options: opts([["immediately", "Já"], ["1 week", "1 semana"], ["2 weeks", "2 semanas"], ["1 month", "1 mês"], ["2 months", "2 meses"], ["3 months", "3 meses"]]), writes: ["notice"] },
  salary: { kind: "salary", label: "Quanto você quer ganhar?", help: "Só vai quando o formulário exige.", writes: ["salary_hour", "salary_year"] },
  shifts_ok: { kind: "yesno", label: "Topa turnos, fins de semana ou noites?", writes: ["shifts_ok"] },
  relocate: { kind: "yesno", label: "Topa mudar de cidade pela vaga?", writes: ["relocate"] },
  onsite_ok: { kind: "yesno", label: "Topa trabalhar no escritório (presencial ou híbrido)?", writes: ["onsite_ok"] },
  remote_pref: { kind: "choice", label: "Que modelo de trabalho você prefere?", options: opts([["remote", "Remoto"], ["hybrid", "Híbrido"], ["onsite", "Presencial"]]), writes: ["remote_pref"] },
  job_travel: { kind: "yesno", label: "Topa viajar a trabalho?", writes: ["job_travel"] },
  job_conditions: { kind: "yesno", label: "Aceita condições que a vaga avisa (comissão, contrato temporário)?", writes: ["job_conditions"] },
  internship: { kind: "yesno", label: "Aceita estágio?", writes: ["internship"] },
  driving: { kind: "yesno", label: "Tem carteira de motorista válida na Irlanda?", writes: ["driving"] },
  age_18: { kind: "yesno", label: "Tem 18 anos ou mais?", writes: ["age_18"] },
  background_check: { kind: "yesno", label: "Aceita checagem de antecedentes?", writes: ["background_check"] },
  postal_code: { kind: "text", label: "Qual é o seu Eircode?", help: "Ex.: T12 X1Y2", writes: ["postal_code"] },
  ai_usage: { kind: "choice", label: "Usa ferramentas de IA no trabalho?", options: opts([["regular", "Uso sempre"], ["some", "Uso às vezes"], ["none", "Não uso"]]), writes: ["ai_usage"] },
  how_heard: { kind: "choice", label: "Como você costuma achar vagas?", options: opts([["job_board", "Site de vagas"], ["company_site", "Site da empresa"], ["linkedin", "LinkedIn"], ["friend", "Indicação"]]), writes: ["how_heard"] },
  degree: { kind: "choice", label: "Qual é a sua formação mais alta?", options: opts([["none", "Sem formação formal"], ["secondary", "Ensino médio"], ["vocational", "Técnico / QQI"], ["bachelor", "Graduação"], ["master", "Mestrado / pós"], ["phd", "Doutorado"]]), writes: ["degree"] },
  profile_education: { kind: "link", label: "Falta a sua formação no perfil (escola e curso)", help: "Algumas vagas pedem.", writes: [] },
  // Autorizações: sempre por último, sempre sem marcar.
  consent_privacy: { kind: "consent", label: "Posso aceitar o aviso de privacidade da empresa e confirmar que suas informações são verdadeiras?", help: "Quase todo formulário exige.", writes: ["consent_privacy"] },
  declarations: { kind: "consent", label: "Você não tem parentes na empresa, não ocupa cargo público e não tem cláusula de não concorrência?", help: "Se algum for verdade, responda Não: essas vagas vão esperar você.", writes: ["declarations"] },
  consent_demographic: { kind: "consent", label: "Posso enviar as respostas de diversidade como “prefiro não informar”?", help: "Algumas empresas exigem esta caixa.", writes: ["consent_demographic"] },
  consent_recording: { kind: "consent", label: "Aceita que entrevistas sejam gravadas ou transcritas, quando a empresa perguntar?", help: "Não = responde “não consinto”.", writes: ["consent_recording"] },
  criminal: { kind: "consent", label: "Você não tem condenação criminal?", help: "Se preferir, responda vaga a vaga.", options: opts([["no", "Não tenho condenações"], ["ask", "Prefiro responder vaga a vaga"]]), writes: ["criminal"] },
};
// Valor de teste para simular "respondido" ao contar quantas vagas cada pergunta libera (nunca é gravado).
const ANSWERED = { work: { visa: "x", work_auth: true, sponsor_now: false, sponsor_future: false }, salary: { salary_year: 1 }, notice: { notice: "x" }, start_date: { notice: "x" },
  consent_privacy: { consent_privacy: true }, consent_demographic: { consent_demographic: true }, consent_recording: { consent_recording: true }, declarations: { declarations: true }, criminal: { criminal: "no" } };
const asAnswered = (k) => ANSWERED[k] || { [k]: true };
const isAuth = (k) => Q[k]?.kind === "consent";
const qKey = (need) => (need === "start_date" ? "notice" : need === "work" ? "visa" : need);

function question(key, extra = {}) {
  const base = key === "visa"
    ? { kind: "visa", label: "Qual é o seu visto?", help: "Muda quais vagas aparecem e o que vai no CV.", options: opts(VISA_OPTIONS), writes: ["visa", "work_auth", "sponsor_now", "sponsor_future"] }
    : Q[key] || { kind: "yesno", label: NEED_LABEL[key] || key, writes: [key] };
  return { key, kind: base.kind, label: base.label, help: base.help || "", options: base.options || (base.kind === "yesno" || base.kind === "consent" ? YN : null),
    prefill: null, evidence: null, unlocks: 0, appearsIn: 0, readyAfter: 0, writes: base.writes, ...extra };
}

// ---------- Campos de contato ----------
function contactFields(profile, raw) {
  const p = profile.personal || {};
  const name = p.name || "", email = p.email || "", phone = p.phone || "";
  const capsName = Boolean(name && raw && name !== name.toUpperCase() && raw.includes(name.toUpperCase()));
  const f = (value, conf, why) => ({ value, conf, why, source: value ? "cv" : "none", confirm: conf < 0.7 });
  const ie = /^\s*(\+353|00353|0[89]\d)/.test(phone);
  return {
    name: name ? f(name, capsName ? 0.6 : 0.95, capsName ? "No CV o nome está em maiúsculas: confira acentos e preposições" : "Do seu CV") : f("", 0, "O CV não traz o nome"),
    email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? f(email, 0.98, "Do seu CV") : f(email, 0, "O CV não traz um e-mail válido"),
    phone: !phone ? f("", 0, "O CV não traz telefone") : ie ? f(phone, 0.95, "Do seu CV") : f(phone, 0.5, "Telefone de fora da Irlanda: recrutadores preferem um número +353"),
  };
}

// ---------- Principal ----------
// ctx: { rawText, answers, hints, server, now, limit, accept: { near } }. Contrato da saída no fim do arquivo.
export function firstRun(profile = {}, feedIndex = null, ctx = {}) {
  profile = profile || {};
  const now = ctx.now ?? Date.now();
  const raw = String(ctx.rawText || "");
  const answers0 = { ...(profile.answers || {}), ...(ctx.answers || {}) };
  const allJobs = feedIndex?.jobs || [];
  const auto = feedIndex?.auto || null;
  const server = Boolean(ctx.server);

  // Lugar.
  const fromLoc = [...countiesOf(profile.personal?.location || "")].find((c) => c !== "*");
  // Sem endereço no CV: o local do emprego mais recente na Irlanda (pouca certeza: vai para "Confira").
  const recent = (profile.experience || []).map((e) => ({ loc: e.location || "", c: [...countiesOf(e.location || "")].find((x) => x !== "*") })).find((x) => x.c);
  const county = profile.ireland?.counties?.find((c) => c && c !== "Remote") || fromLoc || recent?.c || null;
  const countyFromJob = Boolean(county && !profile.ireland?.counties?.length && !fromLoc);
  const near = county ? NEAR[county] || [] : [];
  const acceptNear = Boolean(ctx.accept?.near);

  // Cargos.
  const roles = cvRoles(profile);
  const W = familyWeights(roles);
  const handsProfile = roles.some((r) => HANDS.has(r.fam));
  const yrs = yearsIn(indexProfile(profile), {}).years || 0;
  const cvRoleText = (profile.experience || []).map((e) => e.role).join(" ");
  const lead = yrs >= 3 && /manager|supervisor|lead|head|gerente|coordenador|chefe|encarregad/i.test(cvRoleText);
  const senior = lead || /\b(senior|sr|s[eê]nior|staff|principal)\b/i.test(cvRoleText);
  const roleWords = new Set(roles.flatMap((r) => nrm(r.title).split(/[^a-z]+/)).filter((w) => w.length > 3 && !GENERIC.test(w)));

  // Visto (pista) e respostas sugeridas. A pista nunca entra nas respostas: vira a 1ª pergunta, pré-selecionada.
  const hint = answers0.visa ? { value: answers0.visa, conf: 1, why: "Você confirmou", evidence: null } : visaHint(profile, raw, ctx.hints);
  const sugg = suggestAnswers({ ...profile, ireland: { ...(profile.ireland || {}), visaStatus: answers0.visa || "" } }, answers0);
  sugg.items.forEach((i) => { i.conf = /visto/i.test(i.why) ? 1 : 0.8; });
  const firstYear = Math.min(9999, ...[...(profile.experience || []), ...(profile.education || [])].map((e) => +(String(e.start || e.end || "").match(/(19|20)\d{2}/)?.[0] || 9999)));
  const add = (key, value, why, conf) => { sugg.values[key] = value; sugg.items.push({ key, value, why, needs: [key], conf }); };
  if (answers0.age_18 === undefined && firstYear <= new Date(now).getFullYear() - 3) add("age_18", true, `Você trabalha ou estuda desde ${firstYear}`, 0.95);
  const eir = raw.match(/\b([AC-FHKNPRTV-Y]\d{2}|D6W)\s?[0-9AC-FHKNPRTV-Y]{4}\b/);
  if (!answers0.postal_code && eir) add("postal_code", eir[0].toUpperCase(), "Do endereço no seu CV", 0.9);
  const assumed = { ...answers0, ...sugg.values };

  // Vagas candidatas: família do título × lugar × nível; nota de encaixe pelo resumo da vaga.
  const placeW = (cs, j) => {
    if (!county) return cs.size ? 0.7 : 0.5;
    if (cs.has(county)) return 1;
    if ([...cs].some((c) => near.includes(c))) return acceptNear ? 0.95 : handsProfile ? 0.45 : 0.6;
    if (cs.has("*") || j.remote) return handsProfile ? 0.2 : 0.8;
    return 0;
  };
  const scoringProfile = { ...profile, ireland: { ...(profile.ireland || {}), visaStatus: answers0.visa || hint.value || "" } };
  const P = indexProfile(scoringProfile);
  const cand = [];
  for (const j of allJobs) {
    if (!inIreland(j.location || "") && !(j.remote && /ireland|emea|europe/i.test(j.location || ""))) continue;
    const ct = cleanTitle(j.title), fam = familyOf(ct);
    const fw0 = fam ? W.get(fam) || 0 : 0;
    if (!fw0) continue;
    const tl = nrm(ct);
    // Não sobe de nível sozinho: chefia só para quem já chefiou; "Senior/Staff" só para quem já é sênior.
    // Exceção: "Customer Success Manager", "Account Manager" (cargos de execução) para quem tem 3 anos ou mais.
    if (!lead && (TOP.test(tl) || (SENIOR.test(tl) && !(yrs >= 3 && IC_MANAGER.test(tl))))) continue;
    if (!senior && SENIOR_IC.test(tl)) continue;
    if (JUNIOR.test(tl) && yrs >= 5) continue; // nem desce
    const cs = countiesOf(j.location || "");
    const pw = placeW(cs, j);
    if (pw < 0.4) continue;
    const fit = [...roleWords].some((w) => tl.includes(w)) ? 1 : 0.8;
    const age = j.posted_at ? Math.max(0, (now - Date.parse(j.posted_at)) / DAY) : 30;
    cand.push({ j, fam, fw: fw0 * fit, pw, age, pre: fw0 * fit * pw * (0.5 + 0.5 * Math.exp(-age / 21)), local: Boolean(county && cs.has(county)), nearby: Boolean(county && !cs.has(county) && [...cs].some((c) => near.includes(c))) });
  }
  if (cand.length > MAX_SCORED) cand.sort((a, b) => b.pre - a.pre).length = MAX_SCORED;
  for (const c of cand) c.m = heuristicMatch(scoringProfile, { ...c.j, description: c.j.snippet || "" }, { P, A: analysisOf(c.j), thin: true });
  const good = cand.filter((c) => c.m.match_score >= 50 && !c.m.blockers.includes("language"));

  // Situação de envio de cada vaga: OC.laneOf (a regra do Turbo), contando que a extensão está instalada.
  const lane = (c, A) => (c.j.mm ? { ok: false, needs: [] } : laneOf(c.j, { answers: A, ext: true, server, auto }));
  const inLane = (c) => { const l = lane(c, {}); return l.ok || l.needs?.length > 0; }; // sai pelo StampWise (formulário ou e-mail no servidor)
  const sendable = good.filter(inLane);
  const missing = (A, c) => lane(c, A).needs || [];
  const readyCount = (A) => sendable.filter((c) => lane(c, A).ok).length;
  const visaAns = hint.value ? { visa: hint.value, ...(VISA_DEFAULTS[hint.value] || {}) } : ANSWERED.work;
  const withVisa = { ...assumed, ...(answers0.visa ? {} : visaAns) };

  // Demanda real por família → termos de busca em inglês.
  const demand = new Map();
  for (const c of good) {
    const d = demand.get(c.fam) || { n: 0, forms: 0, titles: new Map() };
    d.n++; if (inLane(c)) d.forms++;
    const k = shortTitle(c.j.title);
    if (k && familyOf(k) && (k.length <= 40 && /\s/.test(k) || /^(barista|cashier|chef|cook|cleaner|driver|receptionist|housekeeper|bartender|butcher|baker|porter|nanny|carer|accountant|bookkeeper|developer)$/i.test(k))) d.titles.set(k, (d.titles.get(k) || 0) + 1);
    demand.set(c.fam, d);
  }
  const roleList = [...W].map(([fam, w]) => {
    const d = demand.get(fam) || { n: 0, forms: 0, titles: new Map() };
    const cvTitles = [...new Set(roles.filter((r) => r.fam === fam).map((r) => r.title))];
    const feedTitles = [...d.titles].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
    return { family: fam, label: FAMILY_NOUN[fam] || fam, source: cvTitles.length ? "cv" : "vizinha", cvTitles, feedTitles, jobs: d.n, forms: d.forms, conf: cvTitles.length ? 0.9 : 0.6, w };
  }).filter((r) => r.jobs > 0 || r.source === "cv").sort((a, b) => b.w * Math.log1p(b.jobs + 1) - a.w * Math.log1p(a.jobs + 1));
  const seen = new Set();
  const terms = roleList.flatMap((r) => [...r.cvTitles, ...r.feedTitles.slice(0, r.source === "cv" ? 2 : 1)])
    .filter((t) => { const k = lower(t).replace(/s$/, ""); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  roleList.forEach((r) => delete r.w);

  // Escassez: pouco trabalho de mão na massa no condado.
  const localN = good.filter((c) => c.local).length, nearN = good.filter((c) => c.nearby).length;
  const nearLabel = near.length > 1 ? `${near.slice(0, -1).join(", ")} e ${near.at(-1)}` : near.join("");
  let scarcity = null;
  if (county && handsProfile && !acceptNear && localN < 10) {
    scarcity = { county, local: localN, nearby: nearN, fresh14: good.filter((c) => c.age <= 14).length, nearCounties: near, threshold: 10,
      message: `Em ${county} achamos ${localN} ${localN === 1 ? "vaga" : "vagas"} para você hoje.${nearN ? ` Em ${nearLabel} há mais ${nearN}.` : ""}`,
      question: nearN ? question("near", { kind: "yesno", label: `Aceita trabalhar em ${nearLabel}?`, help: "Dá para ir e voltar no dia.", options: YN, writes: ["counties"], appearsIn: nearN }) : null };
  }

  // Perguntas: 1) visto; 2) "aceita os vizinhos?" se houver escassez; 3) guloso das outras (contando que as autorizações virão);
  // 4) autorizações, guloso entre elas. Pergunta que nenhuma vaga pede não entra.
  const questions = [];
  let A = { ...assumed };
  const needKeys = new Set(sendable.flatMap((c) => missing(A, c)));
  if (!answers0.visa) {
    const before = readyCount(A);
    A = { ...A, ...visaAns };
    questions.push(question("visa", { prefill: hint.value, evidence: hint.evidence ? hint.why : null, unlocks: readyCount(A) - before,
      appearsIn: sendable.filter((c) => (c.j.need || []).includes("work")).length, readyAfter: readyCount(A) }));
  }
  needKeys.delete("work");
  if (scarcity?.question) questions.push(scarcity.question);
  const allAuth = Object.assign({}, ...[...needKeys].filter(isAuth).map(asAnswered));
  const greedy = (pool, extra) => {
    const left = new Set(pool);
    while (left.size) {
      let best = null, bg = -1, bt = -1;
      const base = { ...A, ...extra }, baseN = readyCount(base);
      for (const k of left) {
        const g = readyCount({ ...base, ...asAnswered(k) }) - baseN;
        const t = sendable.filter((c) => missing(A, c).includes(k)).length;
        if (g > bg || (g === bg && t > bt)) { best = k; bg = g; bt = t; }
      }
      left.delete(best);
      if (bt <= 0) continue;
      const before = readyCount(A);
      A = { ...A, ...asAnswered(best) };
      const key = qKey(best);
      const q = questions.find((x) => x.key === key);
      if (q) { q.unlocks += readyCount(A) - before; q.readyAfter = readyCount(A); continue; }
      const extraQ = key === "salary" ? { unit: handsProfile ? "hour" : "year", options: [{ value: "hour", label: "Por hora (€)" }, { value: "year", label: "Por ano (€ bruto)" }] } : {};
      questions.push(question(key, { unlocks: readyCount(A) - before, appearsIn: bt, readyAfter: readyCount(A), ...extraQ }));
    }
  };
  greedy([...needKeys].filter((k) => !isAuth(k)), allAuth);
  const readyAfterQuestions = readyCount(A);
  greedy([...needKeys].filter(isAuth), {});
  // Sem cargo nenhum no CV: pergunta o que a pessoa procura, com as áreas que mais têm vaga no lugar dela.
  if (!roles.length) {
    const byFam = new Map();
    for (const j of allJobs) { const f = familyOf(cleanTitle(j.title)); if (f && (!county || countiesOf(j.location).has(county))) byFam.set(f, (byFam.get(f) || 0) + 1); }
    const options = [...byFam].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, n]) => ({ value: f, label: FAMILY_NOUN[f] || f, hint: `${n} vagas` }));
    questions.splice(answers0.visa ? 0 : 1, 0, question("roles", { kind: "roles", label: "Que tipo de vaga você procura?", help: "Pode escolher mais de uma.", options, writes: ["targetRoles"] }));
  }

  // Primeiro lote: encaixe × facilidade de envio × frescor × lugar.
  const firstBatch = good.map((c) => {
    const l = lane(c, withVisa), out = !l.ok && !l.needs?.length;
    const way = l.ok ? "ready" : !out ? "needs" : l.lane === "assist" ? "assist" : c.j.apply_email ? "email" : "site";
    const ease = { ready: 1, needs: 0.8, assist: 0.7, email: 0.75, site: 0.45 }[way];
    const rank = (c.m.match_score / 100) * ease * (0.5 + 0.5 * Math.exp(-c.age / 21)) * c.pw * (0.85 + 0.15 * c.fw);
    return { id: c.j.id, title: c.j.title, company: c.j.company, location: c.j.location, score: c.m.match_score, rank: Math.round(rank * 1000) / 1000,
      ageDays: Math.round(c.age), lane: way, via: l.ok ? l.lane : null, needs: l.needs || [], why: out ? l.why || "" : "", oneclick: !out, local: c.local };
  }).sort((a, b) => b.rank - a.rank).slice(0, ctx.limit || 10);

  const english = (profile.languages || []).find((l) => /^(english|ingl[eê]s)/i.test(l.name || ""));
  const F = (value, conf, why, source) => ({ value, conf, why, source, confirm: conf < 0.7 });
  const fields = {
    roles: F(terms, terms.length ? (roleList.some((r) => r.source === "cv") ? 0.9 : 0.6) : 0, terms.length ? "Dos cargos do seu CV e das vagas que mais aparecem para eles" : "O CV não deixa claro o cargo", terms.length ? "feed" : "none"),
    county: countyFromJob ? F(county, 0.5, `Do local do seu emprego mais recente (${recent.loc}): confira onde você mora`, "deduced")
      : F(county, county ? (profile.ireland?.counties?.length ? 0.9 : 0.75) : 0, county ? `Do seu endereço no CV (${profile.personal?.location || county})` : "O CV não diz onde você mora", county ? "cv" : "none"),
    near: F(near, near.length ? 0.6 : 0, near.length ? "Condados onde dá para ir e voltar no dia" : "", near.length ? "deduced" : "none"),
    visa: { ...F(hint.value, hint.conf, hint.why, answers0.visa ? "cv" : hint.value ? "deduced" : "none"), confirm: !answers0.visa, evidence: hint.evidence },
    english: F(english?.level || null, english ? 0.8 : 0, english ? "Do seu CV" : "O CV não diz o seu nível de inglês", english ? "cv" : "none"),
    ...contactFields(profile, raw),
  };

  const stats = {
    found: good.length, local: localN, nearby: nearN, fresh14: good.filter((c) => c.age <= 14).length,
    oneclick: sendable.length, ready: readyCount(assumed), needs: sendable.length - readyCount(assumed),
    // Preenchidas para você (SmartRecruiters): a extensão preenche, a pessoa clica em Enviar. Fora do "1 clique".
    assist: good.filter((c) => lane(c, {}).lane === "assist").length,
    readyAfterVisa: readyCount(withVisa), readyAfterQuestions, readyAfterAll: readyCount(A),
    byQuestion: Object.fromEntries(questions.map((q) => [q.key, q.unlocks])),
  };
  return { version: 1, feedUpdatedAt: feedIndex?.updated_at || null, fields, roles: roleList, terms, suggestions: sugg, questions, scarcity, firstBatch, stats };
}

/* FirstRunPlan (resumo; contrato completo com o papel ux):
   fields.{roles,county,near,visa,english,name,email,phone}: { value, conf 0..1, why, source, confirm }  (visa.confirm fica true até a pessoa responder)
   roles[]: { family, label, source "cv"|"vizinha", cvTitles, feedTitles, jobs, forms, conf }
   questions[]: { key, kind visa|choice|yesno|salary|text|consent|roles|link, label, help, options, prefill, evidence, unlocks, appearsIn, readyAfter, writes, unit? }
   scarcity: null | { county, local, nearby, fresh14, nearCounties, threshold, message, question }
   firstBatch[]: { id, title, company, location, score, rank, ageDays, lane ready|needs|email|site, via, needs, why, oneclick, local }
   stats: { found, local, nearby, fresh14, oneclick, ready, needs, assist, readyAfterVisa, readyAfterQuestions, readyAfterAll, byQuestion } */
