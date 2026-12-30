// "Corrigir tudo e enviar" (feedback real, 28/12): um CV e uma carta guardados com português em qualquer lugar
// (cargo, item, resumo, título, competência, formação, idioma, certificado, projeto) saem em inglês sem travar o envio.
// Nada é inventado: o que não tem tradução certa sai do CV desta vaga; o perfil não muda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { qualityGate, cvEnglishFix, letterEnglishOnly } from "../src/review.js";

const profile = {
  personal: { name: "Ana Lima", email: "ana@example.com", phone: "0851112233", location: "Dublin" },
  ireland: { visaStatus: "stamp4", counties: ["Dublin"] },
  skills: [{ name: "SQL" }, { name: "Power BI" }, { name: "Atendimento ao cliente" }],
  experience: [
    { role: "Analista de Dados Pleno", company: "Grupo Sol", start: "2022", end: "Present", bullets: ["Created advanced SQL queries and ETL packages", "Fiz um vitrinismo maravilhoso para a loja"], hidden: [] },
    { role: "Ajudante de serviços gerais da empresa", company: "Central Fone", start: "2020", end: "2022", bullets: ["Organizava a sala de reuniões da equipe"], hidden: [] },
    { role: "MIS Assistant", company: "Tel Uno", start: "2018", end: "2020", bullets: ["Prepared weekly reports for management"], hidden: [] },
  ],
  education: [{ degree: "Bacharelado em Administração", school: "Universidade Federal", start: "2014", end: "2018" }],
  languages: [{ name: "Português", level: "Nativo" }, { name: "Inglês", level: "Avançado" }],
};
const job = { title: "Data Analyst", company: "Acme", location: "Dublin", description: "Data Analyst in Dublin. SQL, Power BI, dashboards and reports for management." };
// O que estava guardado no aparelho, feito por uma versão antiga: português em todo campo.
const stored = {
  headline: "Analista de dados com experiência em relatórios",
  summary: "Data analyst with SQL and Power BI. Tenho muita experiência com atendimento ao cliente e trabalho em equipe.",
  experience: profile.experience.map((e) => ({ ...e })),
  skills: ["SQL", "Power BI", "Atendimento ao cliente", "Trabalho em equipe"],
  education: [{ degree: "Bacharelado em Administração", school: "Universidade Federal", start: "2014", end: "2018" }],
  languages: ["Português (Nativo)", "Inglês (Avançado)"],
  certifications: ["Curso de Excel avançado para análise de dados"],
  projects: [{ name: "Painel", description: "Criei um painel de vendas para a empresa", tech: [] }],
  additional: [],
};
const letter = { subject: "Application: Data Analyst", body: "Dear Hiring Manager,\n\nI'd like to be considered for the Data Analyst role at Acme. Tenho muita experiência com atendimento ao cliente e gosto de trabalhar em equipe. I built Power BI dashboards for management.\n\nKind regards,\nAna Lima" };

test("CV e carta guardados com português: a correção deixa tudo em inglês e nada trava", () => {
  const before = qualityGate({ profile, job, cv: stored, letter });
  assert.ok(before.blockers.some((b) => b.code === "pt_text"), "o caso de teste começa travado");
  const cv = cvEnglishFix(stored, profile, job);
  const L = { ...letter, body: letterEnglishOnly(letter.body) };
  const after = qualityGate({ profile, job, cv, letter: L });
  assert.deepEqual(after.blockers.filter((b) => ["pt_text", "cv_structure"].includes(b.code)), []);
  // Traduzido quando há tradução certa; sai o que não tem.
  assert.equal(cv.experience[0].role, "Mid-Level Data Analyst");
  assert.deepEqual(cv.experience[0].bullets, ["Created advanced SQL queries and ETL packages"]);
  assert.ok(!cv.experience.some((e) => /Ajudante/.test(e.role)), "cargo sem tradução segura: esse emprego sai só deste CV");
  assert.ok(cv.experience.some((e) => e.role === "MIS Assistant"));
  assert.deepEqual(cv.languages, ["Portuguese (Native)", "English (Advanced)"]);
  assert.deepEqual(cv.skills, ["SQL", "Power BI"]);
  assert.equal(cv.summary, "Data analyst with SQL and Power BI.");
  assert.ok(!/Tenho/.test(L.body) && /Power BI dashboards/.test(L.body) && /Kind regards,\nAna Lima$/.test(L.body));
  // O perfil não muda.
  assert.equal(profile.experience[0].role, "Analista de Dados Pleno");
});

// Feedback real (30/12): nome brasileiro com "dos", "da", "e" ou acento ("Gonçalves") na assinatura da carta era lido
// como português. "Corrigir tudo" nunca conseguia tirar e dizia "Não deu para tirar todo o português sozinho".
test("nome brasileiro na assinatura não é português: a carta gerada passa direto", async () => {
  const { heuristicTailor, heuristicLetter } = await import("../src/heuristic.js");
  for (const name of ["Rafael Moreira dos Anjos Filho", "João Pedro Gonçalves da Silva", "Maria das Graças de Souza e Silva", "Antônio Conceição Araújo"]) {
    const p = { ...profile, personal: { ...profile.personal, name } };
    const t = heuristicTailor(p, job), cv = t.cv || t;
    const l = heuristicLetter(p, job), L = { ...l, body: letterEnglishOnly(l.body) };
    assert.ok(L.body.endsWith(name), `assinatura mantida (${name})`);
    const g = qualityGate({ profile: p, job, cv: cvEnglishFix(cv, p, job), letter: L });
    assert.deepEqual(g.blockers.filter((b) => b.code === "pt_text"), [], name);
  }
});

test("detector: nome próprio com da/dos/e não é português; frase e cargo em português continuam sendo", async () => {
  const { isPortuguese } = await import("../src/lexicon.js");
  for (const s of ["Rafael Moreira dos Anjos Filho", "Maria da Silva dos Santos", "Banco do Brasil", "Universidade de São Paulo"]) assert.equal(isPortuguese(s), false, s);
  for (const s of ["Gerente de Vendas", "Atendente de loja", "Trabalhei com atendimento ao cliente e vendas", "Técnico em Administração de Empresas"]) assert.equal(isPortuguese(s), true, s);
});
