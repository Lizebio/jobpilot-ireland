// Leitura da vaga feita no build do feed (scripts/fetch-jobs.mjs) e guardada compacta no índice (campo "a").
// Assim o celular calcula o encaixe com a descrição INTEIRA sem baixar as descrições e sem rodar analyzeJob
// (79% do tempo do encaixe). O CV nunca sai do aparelho: o índice é o mesmo para todo mundo.
import { analyzeJob, cleanTitle, LICENCES } from "./jobtext.js";
import { TERM } from "./lexicon.js";

export const PACK_V = 1;
const SEN = { junior: "j", mid: "m", senior: "s", lead: "l" }, SEN_R = Object.fromEntries(Object.entries(SEN).map(([k, v]) => [v, k]));
const ENGLISH = /(fluent|fluency|excellent|strong|native|business|professional|outstanding|superb|advanced|exceptional)[^.\n]{0,40}\benglish\b|\benglish\b[^.\n]{0,25}(fluen|c1|c2|native|proficien)|communication skills/i;
export const needsEnglishText = (desc = "") => ENGLISH.test(desc);

// job (com descrição completa) → [v, família, termos, anos, nível, horas, visto, estudantes, idiomas, licenças, títulos, inglês]
export function packJob(job) {
  const A = analyzeJob(job);
  const terms = A.terms.filter((t) => TERM[t.id]).map((t) => `${t.id}:${Math.round(t.weight * 100) / 100}${t.required ? "!" : ""}`).join(" ");
  const langs = A.languages.map((l) => `${l.anyOf ? l.anyOf.join("/") : l.lang}:${l.req}`).join(" ");
  return [PACK_V, A.family || "", terms, A.yearsMin || 0, SEN[A.seniority] || "m", `${A.hours?.kind || ""}${A.hours?.perWeek ? ":" + A.hours.perWeek : ""}`, A.visa ?? -1, A.studentsOk ? 1 : 0, langs,
    A.licences.map((l) => l.id).join(" "), A.hasHeadings ? 1 : 0, needsEnglishText(job.description || "") ? 1 : 0];
}

// a + dados leves do índice → o mesmo formato de analyzeJob (sem as frases da descrição).
export function unpackJob(a, job = {}) {
  if (!Array.isArray(a) || a[0] !== PACK_V) return null;
  const [, family, terms, yearsMin, sen, hours, visa, studentsOk, langs, lic, hasHeadings, en] = a;
  const title = String(job.title || "");
  return {
    title, cleanTitle: cleanTitle(title), company: String(job.company || "").replace(/\s*\(.*\)\s*/, " ").trim(), family: family || null,
    sections: { req: [], resp: [], nice: [], intro: [], boiler: [], headings: hasHeadings }, hasHeadings: !!hasHeadings,
    terms: (terms ? terms.split(" ") : []).map((s) => {
      const [, id, w, req] = s.match(/^(.+):([\d.]+)(!?)$/) || [];
      const t = TERM[id]; if (!t) return null;
      return { id, label: t.label, phrase: t.phrase, kind: t.kind, base: +w, weight: +w, hits: 1, required: !!req, where: [], line: "" };
    }).filter(Boolean),
    languages: (langs ? langs.split(" ") : []).map((s) => { const [l, r] = s.split(":"); const any = l.split("/"); return any.length > 1 ? { lang: any[0], anyOf: any, req: +r } : { lang: l, req: +r }; }),
    yearsMin: yearsMin || null, yearsContext: "", seniority: SEN_R[sen] || "mid", hours: { kind: String(hours).split(":")[0] || "unknown", perWeek: +String(hours).split(":")[1] || null }, visa: visa === -1 ? null : visa,
    studentsOk: !!studentsOk, location: String(job.location || ""), remote: !!job.remote || /remote/i.test(job.location || ""),
    licences: (lic ? lic.split(" ") : []).map((id) => LICENCES.find((x) => x.id === id)).filter(Boolean).map((l) => ({ id: l.id, pt: l.pt })),
    responsibilities: [], en: !!en, packed: true,
  };
}
