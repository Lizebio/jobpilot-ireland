// Avaliação do CV (nota 0–100 com achados, correções seguras e perguntas) e o portão de qualidade do envio automático.
// Sem IA, sem dependências: roda no servidor e no navegador.
import { PT_TITLES, PT_DEGREES, IE_CERTS, IMPLIES, TERM, MARKET_SEED, FAMILY_NOUN, isPortuguese } from "./lexicon.js";
import {
  draftEnglish, indexProfile, evidenceOf, analyzeJob, familyOf, normaliseBullet, fixWords, startsWithVerb, hasNumber, hasResult, parseMonth, roleSpan,
  fixDateText, estimatePages, yearsIn, lintText, verifyClaims, findTerms, lower, words, aiStyle, humanise,
} from "./jobtext.js";
import { heuristicTailor, heuristicMatch, heuristicImport, cvEnglishOnly, roleEn, degreeEn } from "./heuristic.js";
export { letterEnglishOnly, cvEnglishOnly } from "./heuristic.js";
export { isPortuguese } from "./lexicon.js";
export { lintText, verifyClaims, estimatePages, draftEnglish, draftEnglishBullets, applyDrafts } from "./jobtext.js";

export const CATEGORIES = [
  ["essentials", "Formato irlandês e contato", 20], ["ats", "Leitura por sistemas (ATS)", 15], ["impact", "Impacto e resultados", 25],
  ["english", "Inglês e clareza", 15], ["relevance", "Palavras das vagas que você quer", 20], ["consistency", "Datas e coerência", 5],
];
const CHECKS = {
  "ess.name": ["essentials", 3], "ess.email": ["essentials", 3], "ess.phone": ["essentials", 3], "ess.location": ["essentials", 2], "ess.linkedin": ["essentials", 1],
  "ess.rtw": ["essentials", 3], "ess.personal": ["essentials", 3], "ess.length": ["essentials", 2],
  "ats.text": ["ats", 4], "ats.sections": ["ats", 3], "ats.dates": ["ats", 3], "ats.layout": ["ats", 2], "ats.titles_en": ["ats", 3], "ats.roles": ["ats", 4],
  "imp.numbers": ["impact", 6], "imp.verbs": ["impact", 5], "imp.results": ["impact", 4], "imp.length": ["impact", 3], "imp.count": ["impact", 3],
  "imp.duties": ["impact", 2], "imp.repeat": ["impact", 1], "imp.hidden": ["impact", 0],
  "eng.pt": ["english", 5], "eng.false_friends": ["english", 3], "eng.spelling": ["english", 2], "eng.uk": ["english", 1], "eng.cliche": ["english", 2],
  "eng.tense": ["english", 1], "eng.format": ["english", 1], "eng.ai_style": ["english", 4],
  "rel.targets": ["relevance", 3], "rel.market": ["relevance", 8], "rel.job": ["relevance", 8], "rel.summary": ["relevance", 4], "rel.skills": ["relevance", 3], "rel.certs": ["relevance", 2],
  "con.order": ["consistency", 1], "con.range": ["consistency", 2], "con.gaps": ["consistency", 1], "con.formats": ["consistency", 1],
};
const PEN = { blocker: 1, high: 0.5, medium: 0.25, low: 0.1, info: 0 };
const SEV_ORDER = { blocker: 0, high: 1, medium: 2, low: 3, info: 4 };
const IE_PLACE = /\b(ireland|dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|athlone|drogheda|dundalk|bray|kildare|meath|wicklow|louth|mayo|kerry|clare|tipperary|donegal|westmeath|offaly|laois|carlow|cavan|monaghan|longford|leitrim|roscommon|tralee|ennis|naas|navan|swords|maynooth|letterkenny|mullingar|tullamore|portlaoise|castlebar|clonmel|carlow)\b/i;
const TEXT = (x) => (typeof x === "string" ? x : x?.name || x?.text || "");

// Conteúdo comum aos três modos: o perfil (master), o CV gerado (tailored) ou o CV enviado (document).
function contentOf(mode, profile, cv) {
  const p = profile || {};
  if (mode === "tailored") {
    const spans = (p.experience || []).map((e) => ({ key: `${e.role}|${e.company}`, current: roleSpan(e).current }));
    return {
      personal: p.personal || {}, ireland: p.ireland || {}, targetRoles: p.targetRoles || [], headline: cv.headline || "", summary: cv.summary || "",
      skills: (cv.skills || []).map(TEXT), experience: (cv.experience || []).map((e) => ({ ...e, current: spans.find((s) => s.key === `${e.role}|${e.company}`)?.current ?? /present/i.test(e.end || ""), hidden: [] })),
      education: cv.education || [], certifications: (cv.certifications || []).map(TEXT), prefix: "cv",
      languages: (cv.languages || []).map(TEXT),
      extra: [...(cv.additional || []).map((x, k) => ({ text: x.text || "", path: `cv.additional.${k}` })), ...(cv.projects || []).map((x, k) => ({ text: x.description || "", path: `cv.projects.${k}` }))],
    };
  }
  return {
    personal: p.personal || {}, ireland: p.ireland || {}, targetRoles: p.targetRoles || [], headline: p.personal?.headline || "", summary: p.summary || "",
    skills: (p.skills || []).map(TEXT), experience: (p.experience || []).map((e) => ({ ...e, bullets: e.bullets || [], hidden: e.hidden || [], current: roleSpan(e).current })),
    education: p.education || [], certifications: (p.certifications || []).map(TEXT), prefix: "",
    languages: [], extra: [],
  };
}

// Corrige o português do CV de uma vaga guiado pela própria checagem: cada trecho que ela marca (eng.pt, ats.titles_en)
// é traduzido quando há tradução certa (cargo, formação, idioma) ou sai do CV. Repete até a checagem não achar nada.
// O perfil não muda. Devolve o CV corrigido.
const LANG_EN = { "português": "Portuguese", portugues: "Portuguese", "inglês": "English", ingles: "English", espanhol: "Spanish", "francês": "French", frances: "French", italiano: "Italian", "alemão": "German", alemao: "German" };
const LEVEL_EN = { nativo: "Native", nativa: "Native", fluente: "Fluent", "avançado": "Advanced", avancado: "Advanced", "intermediário": "Intermediate", intermediario: "Intermediate", "básico": "Basic", basico: "Basic", "língua materna": "Native" };
const langEn = (x) => {
  const t = typeof x === "string" ? x : `${x?.name || ""}${x?.level ? ` (${x.level})` : ""}`;
  const out = t.replace(/\p{L}+(?: materna)?/gu, (w) => LANG_EN[w.toLowerCase()] || LEVEL_EN[w.toLowerCase()] || w);
  if (isPortuguese(out)) return null;
  if (typeof x === "string") return out;
  return { ...x, name: LANG_EN[String(x.name || "").toLowerCase()] || x.name, level: LEVEL_EN[String(x.level || "").toLowerCase()] || x.level };
};
export function cvEnglishFix(cv, profile, job) {
  if (!cv) return cv;
  let c = cvEnglishOnly(cv);
  for (let round = 0; round < 6; round++) {
    const hits = reviewCV({ profile: profile || {}, cv: c, job }).findings.filter((f) => (f.id === "eng.pt" || f.id === "ats.titles_en") && f.path);
    if (!hits.length) break;
    const drop = new Set();
    for (const { path } of hits) {
      const k = path.replace(/^cv\./, "").split(".");
      if (k[0] === "summary") { const t = String(c.summary || "").split(/(?<=[.!?])\s+/).filter((x) => !isPortuguese(x)).join(" ").trim(); c.summary = round && isPortuguese(t) ? "" : t; }
      else if (k[0] === "personal" || k[0] === "headline") c.headline = "";
      else if (k[0] === "experience" && k[2] === "role") {
        // Cargo sem tradução segura: esse emprego sai só deste CV (nada de cargo inventado), se houver outros.
        const e = c.experience[+k[1]], d = e && draftEnglish(e.role);
        const en = e && (roleEn(e.role) || (d?.en && d.confidence >= 1 && !d.unknown.length && !/\[/.test(d.en) ? d.en : null));
        if (en) e.role = en; else if (e && c.experience.length > 1) drop.add(`e.${k[1]}`);
      }
      else if (k[0] === "experience" && k[2] === "bullets") drop.add(`b.${k[1]}.${k[3]}`);
      else if (k[0] === "education" && c.education?.[+k[1]]) c.education[+k[1]] = { ...c.education[+k[1]], degree: degreeEn(c.education[+k[1]].degree) || "" };
      else if (k[0] === "languages" && c.languages?.[+k[1]] != null) { const t = langEn(c.languages[+k[1]]); if (t) c.languages[+k[1]] = t; else drop.add(`languages.${k[1]}`); }
      else if (["skills", "certifications", "additional"].includes(k[0])) drop.add(`${k[0]}.${k[1]}`);
      else if (k[0] === "projects" && c.projects?.[+k[1]]) c.projects[+k[1]] = { ...c.projects[+k[1]], description: "" };
    }
    c.experience = (c.experience || []).map((e, i) => ({ ...e, bullets: (e.bullets || []).filter((_, j) => !drop.has(`b.${i}.${j}`)) })).filter((_, i) => !drop.has(`e.${i}`));
    for (const f of ["skills", "certifications", "additional", "languages"]) if (Array.isArray(c[f])) c[f] = c[f].filter((_, j) => !drop.has(`${f}.${j}`));
  }
  return c;
}
export function reviewCV(input = {}, opts = {}) {
  const today = opts.today || new Date();
  const mode = input.text != null ? "document" : input.cv ? "tailored" : "master";
  const profile = mode === "document" ? heuristicImport(String(input.text || "")) : input.profile || {};
  const C = contentOf(mode, mode === "document" ? profile : input.profile, input.cv);
  const P = indexProfile(mode === "tailored" ? input.profile : profile, { today });
  const findings = [];
  const ratios = {};
  const canFix = mode === "master";
  const add = (id, severity, title_pt, fix_pt, extra = {}) => {
    const f = { id, category: CHECKS[id]?.[0] || "english", severity, title_pt, detail_pt: extra.detail_pt || "", fix_pt, ...extra };
    if (!canFix) delete f.autofix;
    findings.push(f);
    return f;
  };
  const fix = (path, from, to, kind) => (from !== to ? { id: `${kind}:${path}`, path, from, to, kind } : undefined);
  const touched = new Set();
  const ran = new Set();
  const run = (id) => ran.add(id);

  // ---------- essentials ----------
  const per = C.personal;
  run("ess.name"); if (!String(per.name || "").trim()) add("ess.name", "blocker", "Falta o seu nome", "Coloque nome e sobrenome no topo.", { path: "personal.name" });
  run("ess.email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(per.email || "").trim())) add("ess.email", "blocker", "Falta um e-mail válido", "Coloque um e-mail que você lê todo dia.", { path: "personal.email" });
  else if (/(gatinh|princes|lind[oa]|sexy|baby|kitty|love|\d{4}@)/i.test(per.email)) add("ess.email", "low", "E-mail pouco profissional", "Use nome.sobrenome@… (Gmail é ok).", { path: "personal.email", excerpt: per.email });
  run("ess.phone");
  const visa = C.ireland?.visaStatus || "";
  const inIE = IE_PLACE.test(per.location || "") || ["stamp1", "stamp1g", "stamp2", "stamp4", "eu"].includes(visa);
  const phone = String(per.phone || "").trim(), digits = phone.replace(/\D/g, "");
  if (!phone) add("ess.phone", "high", "Falta o telefone", "Recrutadores na Irlanda ligam antes de mandar e-mail: coloque seu celular irlandês (+353 8X …).", { path: "personal.phone" });
  else if (/^0?8\d{8}$/.test(digits) && !phone.startsWith("+")) {
    const to = `+353 ${digits.replace(/^0/, "").replace(/^(\d{2})(\d{3})(\d{4})$/, "$1 $2 $3")}`;
    add("ess.phone", "low", "Telefone sem o código do país", "Use o formato internacional: quem liga de fora também consegue.", { path: "personal.phone", excerpt: phone, suggestion: to, autofix: fix("personal.phone", per.phone, to, "phone") });
  } else if (inIE && /^(\+?55)/.test(phone.replace(/\s/g, ""))) add("ess.phone", "high", "Telefone do Brasil num CV para a Irlanda", "Use um número irlandês (+353). Empresas raramente ligam para fora.", { path: "personal.phone", excerpt: phone });
  run("ess.location");
  const loc = String(per.location || "");
  if (!loc.trim()) add("ess.location", "medium", "Falta a cidade", "Coloque só cidade/área, por exemplo “Dublin 8” ou “Cork”. Muitos sistemas filtram por local.", { path: "personal.location" });
  else if (/\d+[a-z]?,?\s+(rua|street|st\.|road|rd\.|avenue|ave\b|apt|apartment|flat|lane)|\b(rua|apt|apartment|flat)\s*\d/i.test(loc)) {
    const to = loc.split(/,\s*/).filter((s) => !/\d+[a-z]?\s+\w|rua|street|road|avenue|apt|flat|lane/i.test(s) || /^dublin \d+$/i.test(s)).join(", ") || loc;
    add("ess.location", "low", "Endereço completo no CV", "Na Irlanda basta a cidade/área (protege sua privacidade).", { path: "personal.location", excerpt: loc, suggestion: to, autofix: fix("personal.location", loc, to, "location") });
  } else if (inIE === false && !IE_PLACE.test(loc)) add("ess.location", "medium", "Cidade fora da Irlanda", "Se você já mora na Irlanda, troque para a cidade daqui. Muitos sistemas filtram candidatos de fora.", { path: "personal.location", excerpt: loc });
  run("ess.linkedin");
  const fam0 = familyOf((C.targetRoles || [])[0] || "") || [...P.families.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const manual = ["hosp_front", "kitchen", "cleaning", "logistics", "retail", "security", "construction"].includes(fam0);
  if (!per.linkedin) add("ess.linkedin", manual ? "info" : "low", "Sem LinkedIn", "Crie ou coloque o link do seu LinkedIn (recrutadores daqui olham).", { path: "personal.linkedin" });
  else if (!/linkedin\.com\/in\//i.test(per.linkedin)) add("ess.linkedin", "low", "Link do LinkedIn estranho", "Use o link do perfil: linkedin.com/in/seu-nome.", { path: "personal.linkedin", excerpt: per.linkedin });
  run("ess.rtw");
  if (mode === "document") { if (!/stamp\s*\d|eu citizen|irish citizen|work authori[sz]ation|right to work|permission to work|eu passport/i.test(input.text)) add("ess.rtw", "medium", "O CV não diz se você pode trabalhar na Irlanda", "Coloque uma linha como “Work authorisation: Stamp 4 – full permission to work in Ireland”. O StampWise faz isso automaticamente.", {}); }
  else if (!visa) add("ess.rtw", "high", "Informe sua situação de visto", "O CV mostra a linha “Work authorisation” a partir do seu Stamp. Recrutadores descartam quando não sabem.", { path: "ireland.visaStatus" });
  else if (visa === "needs_sponsorship" || visa === "stamp3") add("ess.rtw", "info", "Sem autorização de trabalho própria", "Candidate-se a vagas que oferecem employment permit (filtro de visto).", { path: "ireland.visaStatus" });
  if (mode === "document") {
    run("ess.personal");
    const t = String(input.text || "");
    const P_DATA = [[/date of birth|d\.o\.b\.?|\bdob\b|born on|data de nascimento|nascimento|\bage\s*:|\bidade\b/i, "high", "Data de nascimento / idade"],
      [/marital status|estado civil|\bmarried\b|\bsingle\b|solteir|casad[oa]/i, "high", "Estado civil"], [/nationality|nacionalidade/i, "low", "Nacionalidade (troque pela linha de autorização de trabalho)"],
      [/\bcpf\b|\brg\b\s*[:\d]|\bppsn?\b|passport (no|number)/i, "high", "Documento pessoal (CPF/RG/PPS/passaporte)"]];
    for (const [re, sev, what] of P_DATA) { const m = t.match(re); if (m) add("ess.personal", sev, `Dado pessoal que não vai em CV na Irlanda: ${what}`, "Apague. Na Irlanda isso não vai no CV (e pode gerar descarte por regras de discriminação).", { excerpt: m[0] }); }
    if (input.hasImages) add("ess.personal", "medium", "CV com foto", "Na Irlanda o CV não leva foto.", {});
    if (/^\s*(curriculum vitae|curr[ií]culo|r[ée]sum[ée])\s*$/im.test(t)) add("ess.personal", "low", "Título “Curriculum Vitae” / “Résumé”", "Comece direto pelo seu nome.", {});
  }
  run("ess.length");
  const pages = mode === "document" ? Number(input.pages || 0) || null : estimatePages(mode === "tailored" ? input.cv : heuristicTailor(profile, null));
  if (pages && pages > 2.05) add("ess.length", "high", `CV com ${mode === "document" ? pages : "mais de 2"} páginas`, "Na Irlanda o padrão é até 2 páginas: corte empregos antigos e itens sem resultado.", {});
  else if (pages && pages < 0.6 && P.roles.length >= 2) add("ess.length", "low", "CV muito curto", "Conte mais do que você fez em cada emprego (com números).", {});

  // ---------- ats ----------
  if (mode === "document") {
    run("ats.text"); run("ats.layout");
    const t = String(input.text || "");
    if ((Number(input.pages) || 1) >= 1 && t.replace(/\s/g, "").length < 300) add("ats.text", "blocker", "PDF parece imagem ou escaneado", "Os sistemas das empresas não leem esse arquivo. Exporte o CV do Word/Google Docs em PDF (texto) ou use o CV do StampWise.", {});
    const lines = t.split(/\n/).filter((l) => l.trim());
    const cols = lines.filter((l) => (l.match(/\S\s{3,}\S/g) || []).length >= 2 || (l.match(/\|/g) || []).length >= 2).length;
    if (lines.length > 8 && cols / lines.length > 0.25) add("ats.layout", "medium", "Layout em colunas ou tabela", "Use uma coluna só: tabelas e colunas embaralham a leitura dos sistemas (ATS).", {});
  }
  run("ats.sections");
  if (!C.experience.length) add("ats.sections", "high", "Sem experiência profissional", "Adicione seus empregos (mesmo bicos, freelas e trabalho voluntário contam).", { path: "experience" });
  if (!C.education.length) add("ats.sections", "low", "Sem formação", "Adicione sua formação (curso de inglês e cursos técnicos também valem).", { path: "education" });
  run("ats.dates");
  C.experience.forEach((e, i) => { if (!parseMonth(e.start)) add("ats.dates", "medium", `Sem data de início: ${e.role || "experiência " + (i + 1)}`, "Coloque mês e ano (ex.: “Jan 2023 – Present”).", { path: `experience.${i}.start` }); });
  run("ats.titles_en");
  C.experience.forEach((e, i) => {
    const r = String(e.role || "").trim();
    if (!r || !isPortuguese(r)) return;
    const opts = PT_TITLES.find(([re]) => re.test(r))?.[1] || [];
    add("ats.titles_en", "high", `Cargo em português: “${r}”`, opts.length ? `Em inglês: ${opts.map((o) => `“${o}”`).join(" ou ")}.` : "Escreva o cargo em inglês.", { path: `experience.${i}.role`, excerpt: r, choices: opts });
  });

  // Cada emprego precisa de cargo e empresa; item com datas ou com o cabeçalho de outro emprego é erro de importação.
  run("ats.roles");
  const HEADER_IN_BULLET = /\b(19|20)\d{2}\s*(-|–|—|to|a|até)\s*((19|20)\d{2}|present|current|now|atual|o momento)\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(19|20)\d{2}\s*(-|–|—|to)\s*/i;
  C.experience.forEach((e, i) => {
    const hasBody = (e.bullets || []).length || mode !== "master";
    if (!hasBody) return;
    const label = e.role || e.company || `experiência ${i + 1}`;
    if (!String(e.role || "").trim() || /^[—–-]+$/.test(String(e.role).trim())) add("ats.roles", "blocker", `Emprego sem cargo: ${label}`, "Escreva o cargo em inglês (ex.: “Barista”, “Sales Assistant”). Sem cargo, o recrutador não entende o que você fazia.", { path: `experience.${i}.role` });
    if (!String(e.company || "").trim() || /^[—–-]+$/.test(String(e.company).trim())) add("ats.roles", "blocker", `Emprego sem empresa: ${label}`, "Escreva o nome da empresa. Se foi autônomo, use “Self-employed” ou “Freelance”.", { path: `experience.${i}.company` });
    (e.bullets || []).forEach((b, k) => {
      if (HEADER_IN_BULLET.test(String(b))) add("ats.roles", "blocker", "Item com cabeçalho de outro emprego", "Este item tem datas de emprego no meio: parece o cargo/empresa seguinte colado. Separe em outro emprego.", { path: `experience.${i}.bullets.${k}`, excerpt: String(b).slice(0, 160) });
    });
  });

  // ---------- impact + english nos itens ----------
  const B = C.experience.flatMap((e, i) => (e.bullets || []).map((b, k) => ({ b: String(b), path: `experience.${i}.bullets.${k}`, i, current: e.current })));
  const recentB = B.filter((x) => x.i <= 1);
  const enB = B.filter((x) => !isPortuguese(x.b));
  ["imp.numbers", "imp.verbs", "imp.results", "imp.length", "imp.count", "imp.duties", "imp.repeat", "eng.pt", "eng.false_friends", "eng.spelling", "eng.uk", "eng.cliche", "eng.tense", "eng.format"].forEach(run);
  if (enB.length) {
    const withNum = recentB.filter((x) => hasNumber(x.b));
    ratios["imp.numbers"] = recentB.length ? Math.min(1, withNum.length / recentB.length / 0.4) : 1;
    recentB.filter((x) => !hasNumber(x.b) && !isPortuguese(x.b)).slice(0, 3).forEach((x) => add("imp.numbers", "low", "Item sem número", "Quantos? Com que frequência? Qual resultado? Ex.: “Served 80+ customers a day”, “Cut waiting time by 20%”.", { path: x.path, excerpt: x.b }));
    const vs = enB.map((x) => { const w = lower(x.b.match(/^[A-Za-z]+/)?.[0] || ""); const s = startsWithVerb(x.b); return s ? (["assisted", "assist", "helped", "help", "supported", "support", "worked", "work", "participated", "did", "made"].includes(w) ? 0.5 : 1) : 0; });
    ratios["imp.verbs"] = Math.min(1, vs.reduce((a, b) => a + b, 0) / vs.length / 0.8);
    const resN = enB.filter((x) => hasResult(x.b)).length;
    ratios["imp.results"] = Math.min(1, resN / enB.length / 0.25);
    if (ratios["imp.results"] < 1) add("imp.results", "info", "Poucos resultados (só tarefas)", "Diga o que mudou por sua causa: mais vendas, menos reclamações, tempo economizado, prêmio, promoção.", {});
    const firsts = {};
    const withDot = enB.filter((x) => /\.$/.test(x.b.trim())).length, dots = withDot * 2 >= enB.length; // estilo da maioria
    for (const x of enB) {
      const n = normaliseBullet(x.b, { current: x.current });
      let to = n.text.replace(/\.$/, "");
      if (dots) to += ".";
      const ch = n.changed.filter((c) => c !== "period");
      if (to !== x.b.trim() && !ch.length && /\.$/.test(x.b.trim()) !== dots) ch.push("period");
      const af = canFix && ch.length ? fix(x.path, x.b, to, "bullet") : undefined;
      const cat = (k) => ch.includes(k);
      if (cat("weak_opener") || cat("gerund") || cat("pronoun")) add("imp.verbs", "medium", "Item começa sem verbo de ação", "Comece com o que você fez, no passado: “Handled…”, “Trained…”, “Reduced…”.", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      else if (!startsWithVerb(x.b) && /^(responsible for|in charge of|worked (on|with|as)|helped with|helping|involved in|participated in)\b/i.test(x.b)) add("imp.verbs", "medium", "Item começa com “Responsible for…”", "Troque por um verbo de ação com resultado: o que você fez e o que mudou?", { path: x.path, excerpt: x.b });
      if (cat("tense")) add("eng.tense", "low", "Tempo verbal de emprego antigo no presente", "Empregos que já acabaram ficam no passado.", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      if (cat("false_friend")) add("eng.false_friends", "medium", "Falso cognato", "Troca segura sugerida.", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      if (cat("spelling") || cat("grammar")) add("eng.spelling", "low", "Erro de grafia/gramática comum", "Correção sugerida.", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      if (cat("uk_spelling")) add("eng.uk", "low", "Grafia americana", "Na Irlanda usa-se a grafia britânica (organised, analysed, centre).", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      if (cat("capital") || cat("period")) add("eng.format", "low", "Formatação do item", "Itens começam com maiúscula e seguem o mesmo padrão de pontuação.", { path: x.path, excerpt: x.b, suggestion: to, autofix: af });
      if (/^(duties|tasks|responsibilities)/i.test(x.b)) add("imp.duties", "medium", "Lista de tarefas em vez de conquistas", "Troque “Duties included” por verbos de ação com resultado.", { path: x.path, excerpt: x.b });
      const nw = words(x.b).length;
      if (nw > 35) add("imp.length", "low", "Item longo demais", "Divida em dois itens de até 25 palavras.", { path: x.path, excerpt: x.b });
      else if (nw < 4) add("imp.length", "low", "Item curto demais", "Explique o que você fez e o resultado.", { path: x.path, excerpt: x.b });
      const fw = lower(n.text.match(/^[A-Za-z]+/)?.[0] || "");
      if (fw) firsts[fw] = (firsts[fw] || 0) + 1;
      for (const l of lintText(x.b, { kind: "cv", path: x.path })) if (l.id === "eng.cliche" || l.id === "eng.false_friend") add(l.id === "eng.cliche" ? "eng.cliche" : "eng.false_friends", l.severity === "info" ? "low" : l.severity, l.title_pt, l.fix_pt, { path: x.path, excerpt: l.excerpt });
    }
    for (const [v, n] of Object.entries(firsts)) if (n > 3) add("imp.repeat", "low", `“${v[0].toUpperCase() + v.slice(1)}” começa ${n} itens`, "Varie os verbos: Handled, Resolved, Managed, Delivered, Improved…", {});
  }
  if (C.experience[0] && (C.experience[0].bullets || []).length < 2) add("imp.count", "medium", "Emprego mais recente com poucos itens", "Coloque de 3 a 5 itens no emprego mais recente.", { path: "experience.0.bullets" });
  C.experience.forEach((e, i) => { if ((e.bullets || []).length > 8) add("imp.count", "low", `${(e.bullets || []).length} itens em um emprego`, "Deixe os 5–6 mais fortes; o resto vai para “Fora do CV”.", { path: `experience.${i}.bullets` }); });
  // Resultado que está escondido (fora do CV) e é mais forte que o que aparece.
  if (mode === "master") C.experience.forEach((e, i) => {
    const strong = (e.hidden || []).find((h) => hasNumber(h) && startsWithVerb(normaliseBullet(h).text) && !isPortuguese(h));
    if (strong && (e.bullets || []).some((b) => !hasNumber(b))) add("imp.hidden", "info", "Resultado forte fora do CV", "Esse resultado está só em “Fora do CV”. O CV de cada vaga já usa quando combina; considere trazer para o CV principal.", { path: `experience.${i}.hidden`, excerpt: strong });
  });
  // Português nos campos que vão para o CV.
  const ptCheck = (txt, path, sev, what) => { if (txt && isPortuguese(txt)) { add("eng.pt", sev, `${what} em português`, "Escreva em inglês: o CV vai para empresas na Irlanda.", { path, excerpt: String(txt).slice(0, 160), ...(PT_DEGREES.find(([re]) => re.test(txt)) ? { suggestion: String(txt).replace(PT_DEGREES.find(([re]) => re.test(txt))[0], PT_DEGREES.find(([re]) => re.test(txt))[1]) } : {}) }); return true; } return false; };
  ptCheck(C.summary, mode === "tailored" ? "cv.summary" : "summary", "blocker", "Resumo");
  ptCheck(C.headline, "personal.headline", "high", "Título");
  B.forEach((x) => ptCheck(x.b, x.path, "blocker", "Item de experiência"));
  // No CV gerado, qualquer português bloqueia; no perfil, o que o gerador traduz ou deixa de fora é só alerta.
  const ptSev = mode === "tailored" ? "blocker" : "high";
  C.skills.forEach((s, k) => ptCheck(s, `skills.${k}`, ptSev, "Competência"));
  C.education.forEach((e, k) => ptCheck(e.degree, `education.${k}.degree`, ptSev, "Formação"));
  C.certifications.forEach((c, k) => ptCheck(c, `certifications.${k}`, ptSev, "Certificado"));
  (C.languages || []).forEach((l, k) => ptCheck(l, `languages.${k}`, ptSev, "Idioma"));
  (C.extra || []).forEach((x) => ptCheck(x.text, x.path, "blocker", "Trecho do CV"));

  // Texto com cara de IA (resumo, título e itens). Só troca automática quando o sentido não muda.
  run("eng.ai_style");
  const aiTexts = [[C.summary, mode === "tailored" ? "cv.summary" : "summary", "Resumo"], [C.headline, "personal.headline", "Título"], ...B.map((x) => [x.b, x.path, "Item"]), ...(C.extra || []).map((x) => [x.text, x.path, "Trecho"])];
  let aiHits = 0, summaryHits = 0;
  for (const [txt, path, what] of aiTexts) {
    if (!txt || isPortuguese(txt)) continue;
    const hits = aiStyle(txt).filter((h) => h.kind !== "cliche");
    if (!hits.length) continue;
    aiHits += hits.length;
    if (what === "Resumo") summaryHits = hits.length;
    const highs = hits.filter((h) => h.severity === "high").length;
    const sev = highs >= 3 ? "high" : highs ? "medium" : "low";
    const h = humanise(txt);
    const af = h.text !== txt ? fix(path, txt, h.text, "ai_style") : undefined;
    add("eng.ai_style", sev, `${what} com cara de texto de IA`, `Troque por palavras simples e fatos: ${hits.slice(0, 4).map((x) => `“${x.excerpt}”${x.to !== undefined ? ` → “${x.to.trim() || "(apagar)"}”` : ""}`).join(", ")}.`,
      { path, excerpt: String(txt).slice(0, 160), ...(h.text !== txt ? { suggestion: h.text } : {}), autofix: af, hits: hits.map((x) => x.excerpt) });
  }
  if (summaryHits >= 3 && mode !== "tailored") {
    try {
      const comp = heuristicTailor({ ...(mode === "document" ? profile : input.profile), summary: "" }, null).summary;
      if (comp) { const f = findings.find((x) => x.id === "eng.ai_style" && /summary$/.test(x.path || "")); if (f) { f.suggestion = comp; f.detail_pt = "Sugestão montada só com fatos do seu perfil."; } }
    } catch { /* sem sugestão */ }
  }
  // Resumo, título e competências: grafia e falsos cognatos.
  const textFix = (txt, path) => {
    if (!txt || isPortuguese(txt)) return;
    const fw = fixWords(txt);
    if (fw.changes.length) {
      const kinds = new Set(fw.changes.map((c) => c.kind)), af = fix(path, txt, fw.text, "text");
      const id = kinds.has("false_friend") ? "eng.false_friends" : kinds.has("uk_spelling") && kinds.size === 1 ? "eng.uk" : "eng.spelling";
      add(id, id === "eng.false_friends" ? "medium" : "low", "Ajuste de inglês", fw.changes.map((c) => `“${c.from}” → “${c.to}”`).join(", "), { path, excerpt: txt.slice(0, 160), suggestion: fw.text, autofix: af });
    }
    for (const l of lintText(txt, { kind: "cv", path })) if (l.id === "eng.cliche" || l.id === "eng.false_friend") add(l.id === "eng.cliche" ? "eng.cliche" : "eng.false_friends", l.severity === "info" ? "low" : l.severity, l.title_pt, l.fix_pt, { path, excerpt: l.excerpt });
  };
  textFix(C.summary, mode === "tailored" ? "cv.summary" : "summary");
  textFix(C.headline, "personal.headline");
  C.skills.forEach((s, k) => textFix(s, `skills.${k}`));

  // ---------- relevance ----------
  run("rel.targets"); run("rel.summary"); run("rel.skills"); run("rel.certs");
  if (!(C.targetRoles || []).length) add("rel.targets", "medium", "Sem cargo-alvo", "Diga que vaga você quer (ex.: Customer Service, Barista). A avaliação compara com as vagas reais.", { path: "targetRoles" });
  else if (!fam0) add("rel.targets", "low", "Não reconhecemos o cargo-alvo", "Use o nome do cargo em inglês, como aparece nos anúncios.", { path: "targetRoles" });
  let market = null;
  const prompts = [];
  const declined = new Set((mode === "tailored" ? input.profile : profile)?.declined || []);
  if (mode === "tailored" && input.job) {
    run("rel.job");
    const m = heuristicMatch(input.profile, input.job, { P });
    ratios["rel.job"] = Math.min(1, (m.coverage ?? 0.5) / 0.7);
    if (m.keywords_missing.length) add("rel.job", "medium", "A vaga pede e o CV não mostra", m.keywords_missing.join(", "), { detail_pt: "Se você tem experiência real com isso, adicione no perfil e gere de novo." });
    if (m.languages_missing.length) add("rel.job", "high", `A vaga exige ${m.languages_missing.join(", ")}`, "Sem esse idioma a candidatura não deve ser enviada.", {});
  } else {
    const mk = input.market?.families ? input.market : MARKET_SEED;
    const mf = fam0 && mk?.families?.[fam0];
    if (mf) {
      run("rel.market");
      const terms = mf.terms.slice(0, 20);
      const den = terms.reduce((n, t) => n + t.df, 0);
      const have = [], missing = [];
      let num = 0;
      for (const t of terms) { const h = TERM[t.id] ? evidenceOf(P, t.id).has : 0; num += t.df * h; (h >= 0.5 ? have : missing).push({ id: t.id, label: t.label, df: t.df }); }
      ratios["rel.market"] = den ? Math.min(1, num / den / 0.6) : 1;
      market = { family: fam0, family_pt: FAMILY_NOUN[fam0], jobs: mf.n, have, missing };
      if (missing.length) add("rel.market", ratios["rel.market"] < 0.5 ? "medium" : "low", `Palavras que as vagas de ${FAMILY_NOUN[fam0]} pedem e seu perfil não mostra`, missing.slice(0, 6).map((t) => `${t.label} (${Math.round(t.df * 100)}%)`).join(", "), { detail_pt: "Só adicione o que você realmente fez." });
      for (const t of missing) {
        if (!IMPLIES[t.id] || declined.has(t.id)) continue;
        const hint = (C.experience || []).flatMap((e) => [`${e.role} ${e.company}`, ...(e.bullets || []), ...(e.hidden || [])]).find((s) => IMPLIES[t.id].test(s));
        if (hint) prompts.push({ term: t.id, label: t.label, df: t.df, question_pt: `${Math.round(t.df * 100)}% das vagas de ${FAMILY_NOUN[fam0]} pedem ${t.label}. Você tem experiência com isso? Vimos: “${hint.slice(0, 90)}”.`, evidence_hint: hint, add: { to: "knowledgeBank", text_en: t.label, tags: [lower(t.label)] } });
      }
    }
  }
  if (!String(C.summary || "").trim()) add("rel.summary", "medium", "Sem resumo", "Escreva 2–3 frases: quem você é profissionalmente, anos de experiência, 2 pontos fortes com número.", { path: "summary" });
  else if (!isPortuguese(C.summary)) {
    const n = words(C.summary).length;
    if (n < 20) add("rel.summary", "low", "Resumo curto", "Use de 30 a 80 palavras.", { path: "summary", excerpt: C.summary });
    else if (n > 110) add("rel.summary", "low", "Resumo longo", "Corte para até 80 palavras.", { path: "summary", excerpt: C.summary.slice(0, 160) });
    // "4 years of experience" no resumo e datas que somam 6: o recrutador compara e desconfia. Resumo escrito há tempos e nunca atualizado é o caso comum.
    const ny = C.summary.match(/\b(\d{1,2})\+?\s*(?:years?|yrs?)\b/i), tot = yearsIn(P, {});
    if (ny && tot.exact && P.roles.length) {
      const said = +ny[1], real = Math.floor(tot.years + 0.25);
      if (said > tot.years + 1) add("rel.summary", "medium", `O resumo diz ${said} anos de experiência, mas as datas dos seus empregos somam ${real}`, "Corrija o número ou as datas: o recrutador confere e desconfia de exagero.", { path: "summary", excerpt: ny[0] });
      else if (said <= real - 2) add("rel.summary", "low", `O resumo diz ${said} anos, e as datas dos seus empregos já somam ${real}`, `Atualize o resumo para “${real} years”, se for isso mesmo: o recrutador compara com as datas.`, { path: "summary", excerpt: ny[0] });
    }
  }
  const skillKinds = C.skills.map((s) => { const ids = [...findTerms(s).keys()]; return ids.length ? TERM[ids[0]].kind : "tool"; });
  const hard = skillKinds.filter((k) => k !== "soft" && k !== "lang").length, soft = skillKinds.filter((k) => k === "soft").length;
  if (C.skills.length && soft / C.skills.length >= 0.5) add("rel.skills", "medium", "Competências quase só comportamentais", "Troque “Communication / Teamwork” por ferramentas e técnicas: Zendesk, Excel, HACCP, caixa, estoque…", { path: "skills" });
  else if (hard < 6) add("rel.skills", hard < 3 ? "medium" : "low", `Só ${hard} competências técnicas`, "Liste de 8 a 14: sistemas, ferramentas, certificados, técnicas do seu trabalho.", { path: "skills" });
  for (const [id, label] of IE_CERTS[fam0] || []) if (!evidenceOf(P, id).has && !declined.has(id)) {
    add("rel.certs", "info", `Sem ${label}`, `Vagas de ${FAMILY_NOUN[fam0]} na Irlanda costumam pedir isso. Se você tem, adicione em Certificações; se não, é um curso curto e barato.`, {});
    prompts.push({ term: id, label, question_pt: `Você tem ${label}?`, evidence_hint: "", add: { to: "certifications", text_en: label, tags: [] } });
  }

  // ---------- consistency ----------
  ["con.order", "con.range", "con.gaps", "con.formats"].forEach(run);
  const spans = C.experience.map((e, i) => ({ i, ...roleSpan(e, today), s: parseMonth(e.start), e }));
  const dated = spans.filter((s) => s.a !== null && s.b !== null);
  if (dated.length === spans.length && spans.length > 1 && spans.some((s, k) => k > 0 && (s.b > spans[k - 1].b || (s.b === spans[k - 1].b && s.a > spans[k - 1].a))))
    add("con.order", "medium", "Experiências fora de ordem", "O padrão é do mais recente para o mais antigo.", { path: "experience", autofix: { id: "sort:experience", path: "experience", from: "", to: "", kind: "sort" } });
  const now = today.getFullYear() * 12 + today.getMonth();
  for (const s of spans) {
    const en = parseMonth(s.e.end);
    if (s.a !== null && en && en !== "present" && s.b < s.a) add("con.range", "high", `Data final antes da inicial: ${s.e.role}`, "Confira as datas.", { path: `experience.${s.i}.end`, excerpt: `${s.e.start} – ${s.e.end}` });
    if (s.a !== null && s.a > now) add("con.range", "medium", `Início no futuro: ${s.e.role}`, "Confira a data de início.", { path: `experience.${s.i}.start`, excerpt: s.e.start });
  }
  if (spans.filter((s) => s.current).length > 1) add("con.range", "info", "Mais de um emprego atual", "Se não for meio período, coloque a data de saída do anterior.", {});
  const byTime = [...dated].sort((x, y) => x.a - y.a);
  for (let k = 1; k < byTime.length; k++) {
    const prevEnd = Math.max(...byTime.slice(0, k).map((s) => s.b)), gap = byTime[k].a - prevEnd;
    if (gap > 6 && now - byTime[k].a < 120) {
      const y1 = Math.floor(prevEnd / 12), y2 = Math.floor(byTime[k].a / 12);
      const covered = (C.education || []).some((e) => { const a = parseMonth(e.start), b = parseMonth(e.end); return (a?.y && a.y <= y2 && (b === "present" || (b?.y || a.y) >= y1)) || (b?.y && b.y >= y1 && b.y <= y2); });
      if (!covered) add("con.gaps", "low", `Intervalo de ${gap} meses sem atividade (${y1}–${y2})`, "Se foi mudança para a Irlanda, curso ou pausa, explique em uma linha, por exemplo “Career break – relocated to Ireland and studied English”.", {});
    }
  }
  C.experience.forEach((e, i) => {
    for (const k of ["start", "end"]) {
      const v = String(e[k] || "").trim();
      if (!v) continue;
      let to = fixDateText(v);
      const mm = v.match(/^(\d{1,2})\/(\d{4})$/);
      if (mm && +mm[1] >= 1 && +mm[1] <= 12) to = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+mm[1] - 1]} ${mm[2]}`;
      if (to !== v) add("con.formats", "low", "Data em formato diferente", "Use “Mon YYYY” em inglês (ex.: “Feb 2021”, “Present”).", { path: `experience.${i}.${k}`, excerpt: v, suggestion: to, autofix: fix(`experience.${i}.${k}`, e[k], to, "date") });
    }
  });

  // ---------- nota ----------
  const catScore = {};
  for (const [cat, , weight] of CATEGORIES) {
    let num = 0, den = 0;
    for (const [id, [c, w]] of Object.entries(CHECKS)) {
      if (c !== cat || !w || !ran.has(id)) continue;
      let r = ratios[id] ?? 1;
      const pen = findings.filter((f) => f.id === id).reduce((n, f) => n + PEN[f.severity], 0);
      r = Math.max(0, Math.min(r, 1 - pen));
      num += w * r; den += w;
    }
    catScore[cat] = den ? (weight * num) / den : weight;
  }
  let score = Math.round(Object.values(catScore).reduce((a, b) => a + b, 0));
  const blockers = findings.filter((f) => f.severity === "blocker");
  if (summaryHits >= 3 || aiHits >= 6) score = Math.min(score, 84);
  if (blockers.length) score = Math.min(score, 49);
  findings.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || (CATEGORIES.findIndex((c) => c[0] === a.category) - CATEGORIES.findIndex((c) => c[0] === b.category)));
  const autofixes = [];
  for (const f of findings) if (f.autofix && !autofixes.some((x) => x.id === f.autofix.id)) autofixes.push(f.autofix);
  const strengths = [];
  if (recentB.length && withNumRatio(recentB) >= 0.4) strengths.push(`${recentB.filter((x) => hasNumber(x.b)).length} de ${recentB.length} itens recentes têm números`);
  if (enB.length && enB.filter((x) => startsWithVerb(x.b)).length / enB.length >= 0.7) strengths.push(`${enB.filter((x) => startsWithVerb(x.b)).length} de ${enB.length} itens começam com verbo de ação`);
  if (phone.startsWith("+353") && visa && !["needs_sponsorship", "stamp3"].includes(visa)) strengths.push("Telefone irlandês e linha de autorização de trabalho");
  if (market && market.have.length >= 5) strengths.push(`${market.have.length} das ${market.have.length + market.missing.length} palavras mais pedidas nas vagas de ${market.family_pt}`);
  const grade = score >= 85 ? "excelente" : score >= 70 ? "bom" : score >= 50 ? "ajustar" : "nao_envie";
  const out = {
    version: 1, mode, score, grade,
    grade_pt: { excelente: "Excelente", bom: "Bom", ajustar: "Precisa de ajustes", nao_envie: "Não envie ainda" }[grade],
    categories: CATEGORIES.map(([id, label_pt, max]) => ({ id, label_pt, score: Math.round(catScore[id] * 10) / 10, max, findings: findings.filter((f) => f.category === id && f.severity !== "info").length })),
    findings, strengths: strengths.slice(0, 4), autofixes, market, prompts: prompts.slice(0, 8),
  };
  if (mode !== "tailored" && !opts.noGenerated) {
    const gp = mode === "document" ? profile : input.profile;
    try { out.generated_score = reviewCV({ profile: gp, cv: heuristicTailor(gp, null) }, { ...opts, noGenerated: true }).score; } catch { out.generated_score = null; }
  }
  return out;
}
const withNumRatio = (list) => list.filter((x) => hasNumber(x.b)).length / (list.length || 1);

// Aplica correções seguras ao perfil (função pura). Correção cujo texto original mudou é ignorada.
export function applyFixes(profile, fixes = []) {
  const p = structuredClone(profile || {});
  for (const f of fixes) {
    if (!f) continue;
    if (f.kind === "sort" && f.path === "experience") {
      p.experience = [...(p.experience || [])].map((e) => ({ e, s: roleSpan(e) })).sort((x, y) => (y.s.b ?? -1) - (x.s.b ?? -1) || (y.s.a ?? -1) - (x.s.a ?? -1)).map((x) => x.e);
      continue;
    }
    const keys = String(f.path).split(".");
    let o = p;
    for (const k of keys.slice(0, -1)) { o = o?.[/^\d+$/.test(k) ? +k : k]; if (o == null) break; }
    if (o == null) continue;
    const last = /^\d+$/.test(keys.at(-1)) ? +keys.at(-1) : keys.at(-1);
    const cur = o[last];
    if (cur && typeof cur === "object" && "name" in cur) { if (cur.name === f.from) cur.name = f.to; }
    else if (cur === f.from) o[last] = f.to;
  }
  return p;
}

// ---------- Portão do envio automático ----------
const COUNTY = /\b(dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|westmeath|louth|kildare|meath|wicklow|kerry|clare|tipperary|donegal|mayo|offaly|laois|carlow|cavan|monaghan|longford|leitrim|roscommon)\b/i;
const TOWN = { athlone: "westmeath", mullingar: "westmeath", drogheda: "louth", dundalk: "louth", bray: "wicklow", naas: "kildare", maynooth: "kildare", leixlip: "kildare", navan: "meath",
  dunboyne: "meath", tralee: "kerry", killarney: "kerry", ennis: "clare", letterkenny: "donegal", castlebar: "mayo", tullamore: "offaly", portlaoise: "laois", clonmel: "tipperary",
  swords: "dublin", tallaght: "dublin", blanchardstown: "dublin", sandyford: "dublin", monkstown: "dublin", "dun laoghaire": "dublin", sallynoggin: "dublin", "liffey valley": "dublin", shannon: "clare", kilmacanogue: "wicklow" };
export function countyOf(s) {
  const t = lower(s);
  const c = t.match(COUNTY)?.[1];
  if (c) return c;
  for (const [town, county] of Object.entries(TOWN)) if (t.includes(town)) return county;
  return null;
}
export function qualityGate({ profile, job, cv, letter, answers = [] } = {}) {
  const p = profile || {};
  const P = indexProfile(p), A = analyzeJob(job || {});
  const blockers = [], warnings = [];
  const B = (code, pt) => blockers.push({ code, pt }), W = (code, pt) => warnings.push({ code, pt });
  const per = p.personal || {};
  if (!per.name || !per.email || !per.phone) B("contact", "Complete nome, e-mail e telefone no perfil.");
  const m = heuristicMatch(p, job, { A, P });
  if (m.languages_missing.length) B("language", `A vaga exige ${m.languages_missing.join(", ")} fluente.`);
  if (m.licences_missing?.length) B("licence", `A vaga exige ${m.licences_missing.join(", ")}, e isso não aparece no seu perfil. Se você tem, acrescente em Perfil.`);
  if (m.blockers.includes("visa")) B("visa", "A vaga não oferece permissão de trabalho e você precisa de uma.");
  if (m.blockers.includes("stamp2_hours")) B("stamp2_hours", "Vaga de tempo integral e você tem Stamp 2 (até 20h por semana nas aulas).");
  if (m.blockers.includes("off_field")) B("off_field", `Vaga de outra área (${FAMILY_NOUN[A.family] || A.cleanTitle || "cargo diferente"}): o envio automático fica só para vagas da sua área.`);
  if (m.seniority_gap) W("seniority", "A vaga é para um nível acima da sua experiência atual.");
  if (m.blockers.includes("english_level")) W("english_level", "A vaga pede inglês fluente e seu perfil mostra nível intermediário.");
  if (!A.remote) {
    // Vaga em várias cidades ("Cork, Ireland; Dublin, Ireland"): basta uma ser onde a pessoa procura.
    const jcs = String(A.location || "").split(/\s*(?:;|\/|\||\bor\b|\bou\b|·)\s*/i).map(countyOf).filter(Boolean);
    const mine = new Set([...(p.ireland?.counties || []).map(countyOf), countyOf(per.location)].filter(Boolean));
    if (jcs.length && mine.size && !jcs.some((c) => mine.has(c))) B("location", `A vaga é em ${A.location} e você procura em ${[...mine].join(", ")}.`);
  }
  let review = null;
  if (cv) {
    review = reviewCV({ profile: p, cv, job });
    // Bloqueia o que está no CV de fato; português que ficou fora do CV é só aviso.
    if (review.findings.some((f) => f.id === "ats.roles" && f.severity === "blocker")) B("cv_structure", review.findings.find((f) => f.id === "ats.roles" && f.severity === "blocker").title_pt + ". Corrija o perfil antes de enviar.");
    if (review.findings.some((f) => f.id === "eng.pt" || f.id === "ats.titles_en")) B("pt_text", "Há texto em português no CV.");
    // Item em português que ficou fora do CV não trava o envio nem gera aviso: o CV que sai está todo em inglês, e um
    // aviso aqui faz a pessoa achar que precisa revisar (feedback real, 28/12). A tela do perfil mostra o que ficou de fora.
    // Cabeçalho mal lido: data no cargo ("Software Developer, Acme Jan '21") ou empresa "Present". Não sai assim.
    const badHead = (cv.experience || []).find((e) => /\b(19|20)\d{2}\b|['’]\d{2}\b/.test(`${e.role || ""} ${e.company || ""}`) || /^(present|current|now|atual)$/i.test(String(e.company || "").trim()));
    if (badHead) B("cv_structure", `Cargo ou empresa lido errado do seu CV (“${String(badHead.role || "").slice(0, 40)} / ${String(badHead.company || "").slice(0, 30)}”). Corrija em Perfil › Experiência.`);
    if ((cv.experience || []).length && !(cv.experience || []).some((e) => (e.bullets || []).length)) B("cv_structure", "O CV ficou sem nenhum item de experiência.");
    // CV só com nome e resumo não sai: a empresa receberia uma folha quase em branco.
    if (!["experience", "education", "additional", "certifications", "projects"].some((k) => (cv[k] || []).length)) B("cv_structure", "O CV está quase vazio. Acrescente em Perfil pelo menos um trabalho, curso ou trabalho voluntário.");
    if (review.score < 70 || review.findings.some((f) => f.severity === "blocker")) B("cv_score", `Nota do CV para esta vaga: ${review.score}/100 (mínimo 70).`);
    if (estimatePages(cv) > 2.05) B("pages", "O CV passou de 2 páginas.");
    const vc = verifyClaims(cv, p, { job, P, allowNumbers: (cv.summary || "").match(/\d+(?= years?\b)/g) || [] });
    if (!vc.ok) B("claims", `O CV cita algo que não está no perfil: ${vc.issues.slice(0, 3).map((i) => i.token).join(", ")}.`);
  } else B("cv_score", "CV não gerado.");
  const body = letter?.body || "";
  if (body) {
    const lint = lintText(body, { kind: "letter", job });
    // O nome da própria pessoa (assinatura, "Gonçalves", "dos Reis") não é texto em português.
    const own = String(per.name || "").trim(), ptBody = own ? body.split(own).join(" ") : body;
    if (lintText(ptBody, { kind: "letter", job }).some((f) => f.id === "eng.pt") || ptBody.split(/(?<=[.!?])\s+|\n+/).some((x) => words(x).length >= 4 && isPortuguese(x))) B("pt_text", "Há texto em português na carta.");
    const high = lint.filter((f) => f.severity === "high" && f.id !== "eng.pt");
    if (high.length) B("letter_lint", `Carta com problema: ${high.map((f) => f.excerpt || f.title_pt).slice(0, 3).join(", ")}.`);
    const vc = verifyClaims(body, p, { job, P, allowNumbers: [A.hours.perWeek].filter(Boolean) });
    if (!vc.ok) B("claims", `A carta cita algo que não está no perfil: ${vc.issues.slice(0, 3).map((i) => i.token).join(", ")}.`);
    const linked = letter.meta ? letter.meta.proofs > 0 : /(You mention|is central to this role|The ad asks for|My experience covers|The ad mentions|I see the job involves|I noticed the role includes|comes up a lot in the ad|Much of the role is about)/.test(body);
    if (!linked) W("letter_generic", "A carta não liga a vaga a um fato do seu perfil.");
    if (words(body).length < 120) W("letter_short", "Carta curta: menos de 120 palavras.");
  } else B("letter_lint", "Carta não gerada.");
  for (const a of answers) {
    const val = a?.answer && typeof a.answer === "object" && !Array.isArray(a.answer) ? a.answer.answer : a?.answer;
    if (a?.required && (val == null || val === "")) { B("unanswered", `Pergunta sem resposta: “${String(a.label).slice(0, 80)}”.`); continue; }
    if (typeof val === "string" && words(val).length > 6) {
      if (isPortuguese(val)) B("pt_text", "Resposta em português.");
      const vc = verifyClaims(val, p, { job, P });
      if (!vc.ok) B("claims", `Resposta cita algo fora do perfil: ${vc.issues[0].token}.`);
    }
  }
  if ((m.coverage ?? 1) < 0.45) W("low_coverage", "O perfil cobre pouco do que a vaga pede.");
  if (m.years.need && m.years.exact && m.years.have < m.years.need) W("years", `A vaga pede ${m.years.need}+ anos; o perfil mostra ${Math.floor(m.years.have)}.`);
  if (A.languages.some((l) => l.req === 1)) W("nice_language", "A vaga valoriza outro idioma.");
  const uniq = (xs) => xs.filter((x, i) => xs.findIndex((y) => y.code === x.code) === i);
  return { ok: blockers.length === 0, score: review?.score ?? null, match_score: m.match_score, blockers: uniq(blockers), warnings: uniq(warnings), review };
}
