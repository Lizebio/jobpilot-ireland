// Envio em 1 clique: classificação e respostas em formulários reais do Greenhouse (amostra de 22/12/2026).
// Regra testada em todos: nenhuma resposta sai de um padrão cego. Sem resposta pronta, a pergunta fica "faltando".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ghSpec, classifySpec, resolveSpec, laneOf, hasAnswer, pickOption, classifyLabel, VISA_DEFAULTS, wkSpec, queueKey, suggestAnswers, defaultAnswers, SUGGEST_NEVER, educationLevel, topEducation, GH_DEGREES } from "../src/oneclick.js";
import { SAMPLE_PROFILE } from "../public/sample-profile.js";

const FORMS = JSON.parse(fs.readFileSync(new URL("./fixtures/greenhouse-forms.json", import.meta.url)));
const specs = Object.entries(FORMS).map(([id, j]) => { const [, board, jid] = id.match(/^gh-(.+)-(\d+)$/); return { id, board, spec: ghSpec(j, { board, id: jid }), title: j.title }; });
const FULL = { notice: "1 month", salary_year: 45000, how_heard: "job_board", declarations: true, consent_privacy: true, consent_demographic: true, consent_recording: false, criminal: "no", degree: "bachelor", driving: false, age_18: true, background_check: true, shifts_ok: true, job_travel: true, job_conditions: false, relocate: false, onsite_ok: true, remote_pref: "hybrid", ai_usage: "some", internship: false, postal_code: "D08 X1Y2" };
const persona = (visa) => ({ visa, ...VISA_DEFAULTS[visa], ...FULL });
const profile = structuredClone(SAMPLE_PROFILE);
const ctx = (answers, company = "Acme") => ({ profile, answers, job: { company, title: "Role" }, letter: "Dear Hiring Team,\n…" });
const find = (label) => specs.flatMap((s) => s.spec.q.map((q) => ({ ...q, s }))).find((q) => label.test(q.l) && q.f[0]?.o?.length);

test("formulário: URL do formulário puro e perguntas com nome do campo", () => {
  const s = specs[0].spec;
  assert.match(s.url, /^https:\/\/job-boards\.greenhouse\.io\/embed\/job_app\?for=.+&token=\d+$/);
  assert.ok(s.q.some((q) => q.k === "first_name" && q.f[0].n === "first_name"));
  assert.ok(s.q.some((q) => q.k === "resume" && q.f.some((f) => f.ty === "input_file")));
});

test("classificação: a maioria dos formulários reais sai em 1 clique; vagas para fora da Irlanda ficam de fora", () => {
  const c = specs.map((s) => classifySpec(s.spec));
  assert.ok(c.filter((x) => x.oc === "form").length >= specs.length * 0.75, "pelo menos 3/4 da amostra");
  for (const x of c) if (x.mm) assert.equal(x.oc, null);
  assert.ok(c.every((x) => x.need.every((k) => typeof k === "string")));
});

test("polaridade: autorização x sponsorship, por situação de visto", () => {
  const sp = find(/(now or in the future|in the future).*sponsor|sponsor.*(now or in the future|future)/i);
  assert.ok(sp, "amostra tem pergunta de sponsorship futuro");
  const opts = sp.f[0].o;
  assert.match(pickOption("needs_sponsorship", opts, persona("stamp4"), sp.l), /^no/i);
  assert.match(pickOption("needs_sponsorship", opts, persona("eu"), sp.l), /^no/i);
  assert.match(pickOption("needs_sponsorship", opts, persona("stamp1g"), sp.l), /^yes/i, "Stamp 1G vai precisar no futuro");
  assert.match(pickOption("needs_sponsorship", opts, persona("stamp2"), sp.l), /^yes/i);
  const au = find(/^(are|do) you .*(authori[sz]ed|eligible|right) to work/i);
  assert.match(pickOption("work_auth", au.f[0].o, persona("stamp4"), au.l), /^yes|authori/i);
  assert.equal(pickOption("work_auth", ["Yes", "No"], persona("stamp2"), "Are you authorised to work full-time in Ireland?"), "No");
  assert.equal(pickOption("work_auth", ["Yes", "No"], persona("eu"), "Are you legally authorized to work in the United Kingdom?"), null, "fora da Irlanda: só com resposta da pessoa");
  assert.equal(pickOption("work_auth", ["Yes", "No"], { ...persona("eu"), work_abroad: false }, "Are you legally authorized to work in the United Kingdom?"), "No");
});

test("sem respostas prontas nada é preenchido por padrão: fica faltando", () => {
  for (const { spec } of specs) {
    const r = resolveSpec(spec, ctx({}));
    for (const f of r.fills) assert.ok(["profile", "cv", "letter", "eeo", "pack"].includes(f.src) || f.k === "country_residence" || f.k === "referred" || f.k === "accommodation" || f.k === "conditional_followup" || f.k === "based_in_ireland" || f.k === "city" || f.k === "timezone" || f.k === "work_country" || f.k === "work_city" || f.k === "comm_pref" || f.k === "marketing",
      `${f.k} (${f.l}) não pode vir de padrão: ${f.v}`);
  }
  const withWork = specs.find((s) => s.spec.q.some((q) => q.r && q.k === "needs_sponsorship"));
  assert.ok(resolveSpec(withWork.spec, ctx({})).missing.some((m) => m.need === "work"));
});

test("consentimentos: desligados = faltando; ligados = aceita; gravação desligada = 'não consinto'", () => {
  const priv = specs.find((s) => s.spec.q.some((q) => q.r && q.k === "consent_privacy"));
  assert.ok(resolveSpec(priv.spec, ctx(persona("stamp4"))).fills.some((f) => f.k === "consent_privacy"));
  assert.ok(resolveSpec(priv.spec, ctx({ ...persona("stamp4"), consent_privacy: false })).missing.some((m) => m.need === "consent_privacy"));
  const rec = find(/record|brighthire|notetaker/i);
  if (rec) assert.match(pickOption("consent_recording", rec.f[0].o, persona("stamp4"), rec.l) || "", /not|no/i);
  assert.equal(pickOption("marketing", ["Yes", "No"], { marketing: false }), "No");
});

test("diversidade: sempre 'prefiro não informar'", () => {
  const eeo = specs.flatMap((s) => s.spec.q).filter((q) => q.k === "eeo" && q.f[0]?.o?.length);
  assert.ok(eeo.length);
  for (const q of eeo) assert.match(pickOption("eeo", q.f[0].o, {}, q.l, { dec: q.dec }) || "", /decline|wish|prefer|not/i, q.l);
});

test("já trabalhou na empresa: vem do histórico do perfil", () => {
  const q = find(/(employed by|worked (at|for)).*stripe|stripe.*(employed|worked)/i) || find(/have you (ever )?(been employed|worked)/i);
  const spec = { q: [{ ...q, r: 1 }] };
  const no = resolveSpec(spec, ctx(persona("stamp4"), "Stripe")).fills[0];
  assert.match(no.v, /^no/i);
  const p2 = structuredClone(profile); p2.experience = [{ company: "Stripe", role: "Support" }, ...p2.experience];
  const yes = resolveSpec(spec, { ...ctx(persona("stamp4"), "Stripe"), profile: p2 }).fills[0];
  assert.match(yes.v, /^yes/i);
});

test("cidade específica: 'perto de Dublin?' só é sim para quem mora em Dublin", () => {
  assert.equal(pickOption("based_in_ireland", ["Yes", "No"], {}, "Are you based within a commutable distance of Dublin?", { city: "Dublin 8" }), "Yes");
  assert.equal(pickOption("based_in_ireland", ["Yes", "No"], {}, "Are you based within a commutable distance of Dublin?", { city: "Cork" }), "No");
  assert.equal(pickOption("based_in_ireland", ["Yes", "No"], {}, "Are you currently located in Toronto?", { city: "Dublin" }), "No");
});

test("respostas completas: CV anexado, nenhum texto inventado, só opções que existem", () => {
  let ok = 0;
  for (const { spec } of specs) {
    const r = resolveSpec(spec, ctx(persona("stamp4")));
    for (const f of r.fills) {
      const q = spec.q.find((x) => x.f.some((y) => y.n === f.n));
      const opts = q.f.find((y) => y.n === f.n)?.o || [];
      if (f.ty === "select") assert.ok(opts.includes(f.v), `${f.v} não é opção de ${q.l}`);
      if (f.ty === "multi") assert.ok(f.v.every((x) => opts.includes(x)));
    }
    if (spec.q.some((q) => q.r && q.k === "resume")) assert.ok(r.fills.some((f) => f.ty === "file" && f.v === "cv"));
    if (r.missing.every((m) => m.need === "texts")) ok++;
  }
  // A amostra foi escolhida pelas perguntas difíceis; o que sobra são respostas escritas (CV/carta ou a pessoa).
  assert.ok(ok >= specs.length * 0.8, `${ok} de ${specs.length} completos, fora as respostas escritas`);
});

test("faixa salarial: escolhe a faixa que contém a pretensão; sem pretensão, faltando", () => {
  const opts = ["€65,000 - €70,000", "€70,001 - €75,000", "€75,001 - €80,000"];
  assert.equal(pickOption("salary", opts, { salary_year: 72000 }), "€70,001 - €75,000");
  assert.equal(pickOption("salary", opts, {}), null);
});

test("vaga no Turbo: precisa da extensão e de todas as respostas prontas que ela usa", () => {
  const job = { oc: "form", ats: "greenhouse", need: ["work", "consent_privacy", "how_heard"] };
  assert.equal(laneOf(job, { answers: persona("stamp4"), ext: true }).ok, true);
  assert.equal(laneOf(job, { answers: persona("stamp4"), ext: false }).ok, false);
  const r = laneOf(job, { answers: { ...persona("stamp4"), consent_privacy: false }, ext: true });
  assert.equal(r.ok, false); assert.deepEqual(r.needs, ["consent_privacy"]);
  assert.equal(laneOf({ oc: null, ats: "smartrecruiters" }, { ext: true }).ok, false);
  assert.equal(laneOf({ apply_email: "jobs@x.ie" }, { server: true }).lane, "email");
  assert.equal(hasAnswer("work", {}), false);
  assert.equal(classifyLabel("Will you now or in the future require visa sponsorship?").key, "needs_sponsorship");
  assert.equal(classifyLabel("Are you legally eligible to work in Ireland without sponsorship?").key, "work_auth");
});

// ---------- 1.2.0: escolaridade, consentimento de diversidade, sugestões, Workable ----------
const base = Object.values(FORMS)[0];
test("escolaridade do Greenhouse: escola do perfil (nunca inventada) e grau pelo nível confirmado", () => {
  const spec = ghSpec({ ...base, education: "education_required" }, { board: "stripe", id: "1" });
  const school = spec.q.find((q) => q.k === "school"), degree = spec.q.find((q) => q.k === "edu_degree");
  assert.equal(school.f[0].n, "school--0"); assert.equal(school.r, 1);
  assert.deepEqual(degree.f[0].o, GH_DEGREES);
  assert.equal(classifySpec(spec).oc, "form"); assert.ok(classifySpec(spec).need.includes("degree"));
  const r = resolveSpec(spec, ctx({ ...persona("stamp1g"), degree: "master" }));
  assert.deepEqual(r.fills.find((f) => f.n === "school--0"), { n: "school--0", ty: "school", v: "Dublin Business School", l: "School", k: "school", src: "profile", r: 1 });
  assert.equal(r.fills.find((f) => f.n === "degree--0").v, "Master's Degree");
  const noEdu = { ...profile, education: [] };
  const r2 = resolveSpec(spec, { ...ctx(persona("stamp1g")), profile: noEdu });
  assert.ok(r2.missing.some((m) => m.need === "profile_education"), "sem formação no perfil: fica faltando");
  assert.ok(!r2.fills.some((f) => f.k === "school"));
  assert.equal(resolveSpec(spec, ctx({ ...persona("stamp1g"), degree: undefined })).missing.find((m) => m.l === "Degree")?.need, "degree");
  assert.equal(pickOption("edu_degree", GH_DEGREES, { degree: "bachelor" }), "Bachelor's Degree");
  assert.equal(pickOption("edu_degree", GH_DEGREES, { degree: "master" }, "", { eduText: "MBA Dublin Business School" }), "Master of Business Administration (M.B.A.)");
  assert.equal(pickOption("edu_degree", GH_DEGREES, { degree: "phd" }), "Doctor of Philosophy (Ph.D.)");
  assert.equal(pickOption("edu_degree", GH_DEGREES, { degree: "secondary" }), "High School");
  assert.equal(pickOption("edu_degree", GH_DEGREES, { degree: "none" }), null);
  assert.equal(educationLevel("Leaving Certificate"), "secondary"); assert.equal(educationLevel("QQI Level 6 Healthcare"), "vocational");
  assert.equal(topEducation(profile).level, "master");
  const opt = ghSpec({ ...base, education: "education_optional" });
  assert.equal(opt.q.find((q) => q.k === "school").r, 0);
  assert.equal(resolveSpec(opt, ctx(persona("stamp1g"))).fills.find((f) => f.k === "school").r, 0, "opcional: não segura o envio se falhar");
});

test("consentimento de dados de diversidade: chave própria, desligado até a pessoa ligar", () => {
  const dem = specs.find((s) => s.spec.q.some((q) => q.k === "consent_demographic"));
  assert.ok(dem, "MongoDB/Datadog/Twilio pedem");
  const q = dem.spec.q.find((x) => x.k === "consent_demographic");
  assert.equal(q.f[0].n, "gdpr_demographic_data_consent_given"); assert.equal(q.r, 1);
  assert.ok(classifySpec(dem.spec).need.includes("consent_demographic"));
  const off = resolveSpec(dem.spec, ctx({ ...persona("stamp4"), consent_demographic: undefined }));
  assert.ok(off.missing.some((m) => m.need === "consent_demographic"));
  assert.ok(!off.fills.some((f) => f.k === "consent_demographic"));
  const on = resolveSpec(dem.spec, ctx({ ...persona("stamp4"), consent_demographic: true }));
  assert.deepEqual(on.fills.filter((f) => f.k === "consent_demographic").map((f) => [f.n, f.v]), [["gdpr_demographic_data_consent_given", true]]);
  const g = ghSpec({ ...base, data_compliance: [{ type: "gdpr", requires_consent: true, requires_retention_consent: true, demographic_data_consent_applies: true }], demographic_questions: { questions: [{ id: 1, label: "Gender", required: false, type: "multi_value_single_select", answer_options: [{ label: "I don't wish to answer", decline_to_answer: true }] }] } });
  assert.deepEqual(g.q.find((x) => x.k === "consent_privacy").f.map((f) => f.n), ["gdpr_consent_given", "gdpr_retention_consent_given"], "o GDPR comum continua separado, uma caixa por consentimento");
  assert.deepEqual(resolveSpec(g, ctx({ ...persona("stamp4"), consent_demographic: false })).missing.map((m) => m.need).filter((n) => /consent/.test(n)), ["consent_demographic"]);
  assert.equal(hasAnswer("consent_demographic", { consent_privacy: true }), false, "o consentimento de privacidade não liga o de diversidade");
});

test("sugestões: só o que vem do perfil/visto, com motivo; consentimentos nunca são sugeridos", () => {
  const sug = suggestAnswers(profile, {});
  for (const k of SUGGEST_NEVER) { assert.ok(!(k in sug.values), k); assert.ok(!sug.items.some((i) => i.key === k), k); }
  assert.ok(!("eeo" in sug.values));
  assert.equal(sug.values.visa, profile.ireland?.visa || profile.visa || sug.values.visa);
  assert.equal(sug.values.degree, "master");
  for (const i of sug.items) { assert.ok(i.why.length > 3, i.key); assert.ok(Array.isArray(i.needs) && i.needs.length, i.key); }
  assert.ok(sug.items.find((i) => i.key === "sponsor_future").needs.includes("work"));
  const d = defaultAnswers(profile);
  for (const k of SUGGEST_NEVER) assert.ok(!(k in d), `padrão sem ${k}`);
  const answered = suggestAnswers(profile, { visa: "stamp4", how_heard: "linkedin" });
  assert.ok(!("visa" in answered.values) && !("how_heard" in answered.values), "não sugere por cima do que a pessoa já respondeu");
});

test("Workable: formulários reais viram a mesma especificação; foto, grupos e anexos extras obrigatórios ficam manuais", () => {
  const WK = JSON.parse(fs.readFileSync(new URL("./fixtures/workable/forms.json", import.meta.url)));
  const all = Object.entries(WK).map(([id, f]) => { const [, acc, sc] = id.match(/^wk-(.+)-([A-Z0-9]{10})$/); return { id, spec: wkSpec(f, { account: acc, shortcode: sc }) }; });
  const by = Object.fromEntries(all.map((x) => [x.id, x.spec]));
  const y = by["wk-yugo-0CDA6985AD"];
  assert.equal(y.url, "https://apply.workable.com/yugo/j/0CDA6985AD/apply/");
  assert.deepEqual(y.q.find((q) => q.k === "first_name").f[0], { n: "firstname", ty: "input_text", o: [] });
  assert.deepEqual(y.q.find((q) => q.k === "work_auth").f[0].o, ["Yes", "No"]);
  assert.equal(y.q.find((q) => q.k === "resume").f[0].ty, "input_file");
  assert.equal(classifySpec(by["wk-calor-careers-7E5F2535AC"]).oc, null, "foto obrigatória");
  assert.equal(classifySpec(by["wk-sky-handling-partner-9EBF675046"]).oc, null, "passaporte e carteira de motorista obrigatórios");
  const pp = by["wk-kepak-E2FB6E5CC5"].q.find((q) => q.f[0].n === "privacy_policy");
  assert.deepEqual([pp.k, pp.t, pp.f[0].ty], ["consent_privacy", "C", "checkbox"]);
  const gender = by["wk-davy-A93F1C1EFD"].q.find((q) => /gender/i.test(q.l));
  assert.equal(gender.k, "eeo", "pergunta de gênero não é de gravação");
  assert.ok(all.filter((x) => classifySpec(x.spec).oc === "form").length >= 12);
  let ok = 0;
  for (const { spec } of all) {
    const r = resolveSpec(spec, ctx({ ...persona("stamp1g"), consent_privacy: true }));
    for (const f of r.fills) {
      const o = spec.q.flatMap((q) => q.f).find((x) => x.n === f.n)?.o || [];
      if (f.ty === "select") assert.ok(o.includes(f.v), `${f.v} não é opção`);
    }
    if (classifySpec(spec).oc && r.missing.every((m) => m.need === "texts")) ok++;
  }
  assert.ok(ok >= 8, `${ok} prontos fora as respostas escritas`);
  assert.equal(queueKey({ url: "https://apply.workable.com/yugo/j/0cda6985ad/" }), "wk:yugo:0CDA6985AD");
  assert.equal(queueKey({ url: "https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=123" }), "gh:stripe:123");
  assert.equal(queueKey({ url: "https://boards.greenhouse.io/stripe/jobs/123" }), "gh:stripe:123");
});

test("chave de desligar por plataforma (index.auto do feed)", () => {
  const job = { oc: "form", ats: "workable", need: [] };
  assert.equal(laneOf(job, { ext: true, auto: { greenhouse: true, workable: true } }).ok, true);
  const off = laneOf(job, { ext: true, auto: { greenhouse: true, workable: false } });
  assert.equal(off.ok, false); assert.match(off.why, /pausado/);
  assert.equal(laneOf({ ...job, ats: "greenhouse" }, { ext: true, auto: { greenhouse: true } }).ok, true);
});

test("rótulos curtos de fatos do perfil vão para o perfil, não para resposta escrita", async () => {
  const { RULES } = await import("../src/oneclick.js");
  const key = (l) => RULES.find(([re]) => re.test(l.toLowerCase()))?.[1];
  assert.equal(key("City"), "city");
  assert.equal(key("Country"), "country_residence");
  assert.equal(key("Native language"), "native_language");
  assert.equal(key("Working eligibility status in Ireland"), "work_auth_type");
});

test("reunião 31/12: perguntas comuns do Greenhouse que paravam o envio", async () => {
  const { classifyLabel: c, pickOption: p } = await import("../src/oneclick.js");
  assert.equal(c("InterSystems Employment History").key, "prev_employed_here");
  assert.equal(p("prev_employed_here", ["I have never worked at InterSystems", "I have worked at InterSystems"], {}, "InterSystems Employment History", { workedHere: false }), "I have never worked at InterSystems");
  assert.equal(p("native_language", ["Arabic", "English", "Portuguese"], {}, "What is your native language", { native: "Portuguese" }), "Portuguese");
  assert.equal(p("native_language", ["Arabic", "English"], {}, "What is your native language", {}), null);
  assert.equal(p("work_auth_type", ["I have an EU/British/EEA/Swiss passport", "I have a Stamp 4 work permit"], { visa: "stamp4" }, "Do you have an EU passport or work permit for Ireland?"), "I have a Stamp 4 work permit");
  assert.equal(c("Data Protection Information Notice").key, "consent_privacy");
  assert.equal(p("consent_privacy", ["Acknowledge/Opt-in"], {}), null, "sem autorização da pessoa, nunca");
  assert.equal(p("consent_privacy", ["Acknowledge/Opt-in"], { consent_privacy: true }), "Acknowledge/Opt-in");
  assert.equal(p("marketing", ["I consent to be contacted about future roles", "I don't consent to be contacted about future roles"], { marketing: false }, "Keep my CV on file"), "I don't consent to be contacted about future roles");
  assert.equal(p("currently_employed", ["Yes", "No"], {}, "", { employed: true }), "Yes");
  assert.equal(p("postgrad", ["Masters completed", "Masters in progress", "N/A"], { degree: "bachelor" }), "N/A");
});
