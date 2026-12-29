// Greenhouse novo (job-boards, "remix"), com o HTML real de dois formulários da sonda de 23/12 (Twilio e Stripe).
// Confere o runner contra a marcação de verdade: listas react-select, grupos de caixas "question_X[]", "Acknowledge",
// gênero com id numérico, país do telefone, local com sugestões, escola e diploma, e a prova do envio.
// Uso: node test/e2e/forms-greenhouse.mjs   (precisa do Playwright, como os outros e2e)
import { openForm, ok, done, closeAll, PROFILE, FILES } from "./forms-lib.mjs";

const TW = "https://job-boards.greenhouse.io/embed/job_app?for=twilio&token=8112239";
const ST = "https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=8468513";
const COUNTRIES = ["Brazil", "India", "Ireland", "Poland", "Portugal", "Spain", "United Kingdom", "United States"];
// Opções das listas (o HTML da sonda tem as listas fechadas). Aspas curvas e espaço duro de propósito: o site real usa.
const TW_CHOICES = {
  country: { list: COUNTRIES },
  question_68465463: { list: ["Citizen / EU national", "Permanent residence (Stamp 4)", "Work permit or visa", "Other"] },
  353: { list: ["Female", "Male", "Non\u00a0binary", "I don’t wish to answer"] },
};
const tw = (o = {}) => [
  { n: "first_name", ty: "text", v: "Mariana", l: "First Name", r: 1 },
  { n: "last_name", ty: "text", v: "Costa", l: "Last Name", r: 1 },
  { n: "preferred_name", ty: "text", v: "Mariana", l: "Preferred First Name", r: 1 },
  { n: "email", ty: "text", v: PROFILE.email, l: "Email", r: 1 },
  { n: "phone", ty: "text", v: PROFILE.phone, l: "Phone", r: 1 },
  { n: "candidate-location", ty: "location", v: "Dublin 8, Ireland", l: "Location", r: 1, k: "city" },
  { n: "resume", ty: "file", v: "cv", l: "Resume/CV", r: 1, k: "resume" },
  { n: "cover_letter", ty: "file", v: "letter", l: "Cover Letter", r: 0, k: "cover_letter" },
  { n: "question_68465460", ty: "text", v: PROFILE.linkedin, l: "LinkedIn Profile", r: 0 },
  { n: "question_68465461[]", ty: "multi", v: ["LinkedIn"], l: "How did you hear about Twilio?", r: 1 },
  { n: "question_68465462", ty: "select", v: "Yes", l: "Are you legally authorized to work in the country in which this role is located?", r: 1 },
  ...(o.noSource ? [] : [{ n: "question_68465463", ty: "select", v: "Permanent residence (Stamp 4)", l: "What is the source of your right to work where this role is listed?", r: 1 }]),
  { n: "question_68465464[]", ty: "multi", v: ["Acknowledge"], l: "Privacy notice", r: 1 },
  { n: "question_68465465[]", ty: "multi", v: ["Acknowledge"], l: "AI guidelines", r: 1 },
  { n: "353", ty: "select", v: "I don't wish to answer", l: "Voluntary Self-Identification of Gender", r: 1, k: "eeo" },
  { n: "gdpr_demographic_data_consent_given", ty: "checkbox", v: true, l: "Demographic data consent", r: 1, k: "consent_demographic" },
];
const hello = (fills) => ({ mode: "fill", item: { id: "gh1", fills, title: "Sales Development Representative 2" }, files: FILES });
const picks = async (t) => Object.fromEntries((await t.fx()).picks);
const banner = (page) => page.evaluate(() => [...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" "));

// 1) Twilio, conferida pela pessoa: tudo preenchido, nada enviado.
{
  const t = await openForm({ url: TW, fixture: "gh-twilio.html", choices: TW_CHOICES, hello: hello(tw()), onFilled: { go: "review", rel: true } });
  const filled = await t.waitEv((e) => e.ev === "filled", 45000);
  const p = t.page, pk = await picks(t);
  ok(!!filled, "Twilio: o runner preenche o formulário real e avisa a fila");
  ok(await p.evaluate(() => ["first_name", "last_name", "preferred_name", "email", "phone"].every((id) => document.getElementById(id).value)), "nome, sobrenome, nome preferido, e-mail e telefone");
  ok(pk.country === "Ireland", `país do telefone pelo código +353 (${pk.country})`);
  ok(pk["candidate-location"] === "Dublin, County Dublin, Ireland", `local: Dublin da Irlanda, não de Ohio (${pk["candidate-location"]})`);
  ok(await p.evaluate(() => document.getElementById("resume").files?.[0]?.name) === FILES.cvName && await p.evaluate(() => document.getElementById("cover_letter").files?.[0]?.name) === FILES.coverName, "CV e carta anexados nos campos certos");
  ok(await p.evaluate(() => [...document.querySelectorAll("[name='question_68465461[]']:checked")].map((x) => x.labels[0].textContent).join()) === "LinkedIn", "grupo de caixas 'question_X[]': só a opção pedida");
  ok(await p.evaluate(() => document.querySelector("[name='question_68465464[]']").checked && document.querySelector("[name='question_68465465[]']").checked), "as duas caixas 'Acknowledge' marcadas (respostas confirmadas no app)");
  ok(pk.question_68465462 === "Yes" && pk.question_68465463 === "Permanent residence (Stamp 4)", "listas Sim/Não e de opção longa escolhidas");
  ok(pk["353"] === "I don’t wish to answer", `gênero: "I don't" do app acha "I don’t" (aspas curvas) do site (${pk["353"]})`);
  ok(filled?.missing?.length === 0, `nada obrigatório vazio (${JSON.stringify(filled?.missing)})`);
  ok((await t.fx()).submits === 0 && !t.events.some((e) => e.ev === "submitting"), "conferida pela pessoa: nenhum envio");
  ok(/Confira/.test(await banner(p)), "aviso: confira e clique em Submit");
  ok(t.outside.length === 0 && t.errs.length === 0, `nada saiu para a internet, sem erro na página (${t.outside.join(" ")} ${t.errs.join(" | ")})`);
  await t.ctx.close();
}

// 2) Twilio, automática: confere, envia e guarda a prova do "obrigado".
{
  const t = await openForm({ url: TW, fixture: "gh-twilio.html", choices: TW_CHOICES, thanks: true, hello: hello(tw()), onFilled: { go: "submit" } });
  const sent = await t.waitEv((e) => e.ev === "sent", 60000);
  const i = t.events.findIndex((e) => e.ev === "submitting");
  ok(i > 0 && t.events.findIndex((e) => e.ev === "filled") < i, "pede licença à fila ('submitting') antes de clicar");
  ok((await t.fx()).submits === 1, "exatamente 1 envio");
  ok(!!sent && /thank you/i.test(sent.proof?.text || "") && /confirmation/.test(sent.proof?.url || ""), `prova: texto e endereço da confirmação (${sent?.proof?.url})`);
  await t.ctx.close();
}

// 3) Twilio sem a resposta de uma obrigatória: não envia, diz o que falta.
{
  const t = await openForm({ url: TW, fixture: "gh-twilio.html", choices: TW_CHOICES, hello: hello(tw({ noSource: true })), onFilled: { go: null } });
  const filled = await t.waitEv((e) => e.ev === "filled", 45000);
  ok(filled?.missing?.some((m) => /source of your right to work/i.test(m)), `falta listada: ${JSON.stringify(filled?.missing)}`);
  await t.page.waitForTimeout(300);
  ok((await t.fx()).submits === 0 && /Falta/.test(await banner(t.page)), "sem a resposta: não envia e mostra o que falta");
  await t.ctx.close();
}

// 4) Stripe: escola pela lista (com "Other" se não houver), diploma com aspas curvas, grupo de países, Sim/Não.
{
  const choices = {
    country: { list: COUNTRIES },
    "school--0": { list: ["Trinity College Dublin", "University College Dublin", "Universidade de São Paulo", "Other"] },
    "degree--0": { list: ["High School", "Associate’s Degree", "Bachelor’s Degree", "Master’s Degree", "Other"] },
    question_71541867: { list: COUNTRIES },
  };
  const fills = [
    { n: "first_name", ty: "text", v: "Mariana", l: "First Name", r: 1 }, { n: "last_name", ty: "text", v: "Costa", l: "Last Name", r: 1 },
    { n: "email", ty: "text", v: PROFILE.email, l: "Email", r: 1 }, { n: "phone", ty: "text", v: "+55 11 91234 5678", l: "Phone", r: 1 },
    { n: "candidate-location", ty: "location", v: "Cork, Ireland", l: "Location", r: 1 },
    { n: "resume", ty: "file", v: "cv", l: "Resume/CV", r: 1 },
    { n: "school--0", ty: "school", v: "Universidade de Sao Paulo (USP)", l: "School", r: 1 },
    { n: "degree--0", ty: "select", v: "Bachelor's Degree", l: "Degree", r: 1 },
    { n: "question_71541865", ty: "text", v: "Acme Foods", l: "Who is your current or previous employer?", r: 1 },
    { n: "question_71541866", ty: "text", v: "Customer Success Specialist", l: "What is your current or previous job title?", r: 1 },
    { n: "question_71541867", ty: "select", v: "Ireland", l: "Please select the country where you currently reside.", r: 1 },
    { n: "question_71541868[]", ty: "multi", v: ["Ireland"], l: "Please select the country or countries", r: 1 },
    { n: "question_71541869", ty: "select", v: "Yes", l: "Are you authorized to work", r: 1 },
    { n: "question_71541870", ty: "select", v: "No", l: "Will you require Stripe to sponsor you", r: 1 },
    { n: "question_71541871", ty: "select", v: "No", l: "Remote", r: 1 },
    { n: "question_71541872", ty: "select", v: "No", l: "Employed by Stripe", r: 1 },
    { n: "question_71541873", ty: "select", v: "No", l: "WhatsApp", r: 1 },
    { n: "question_71711331", ty: "select", v: "Yes", l: "BrightHire", r: 1 },
  ];
  const t = await openForm({ url: ST, fixture: "gh-stripe.html", choices, hello: hello(fills), onFilled: { go: "review", rel: true } });
  const filled = await t.waitEv((e) => e.ev === "filled", 60000);
  const pk = await picks(t);
  ok(pk.country === "Brazil", `Stripe: telefone +55 = país Brasil (${pk.country})`);
  ok(pk["school--0"] === "Universidade de São Paulo", `escola: "Sao Paulo (USP)" acha "São Paulo" na lista (${pk["school--0"]})`);
  ok(pk["degree--0"] === "Bachelor’s Degree", `diploma com aspas curvas (${pk["degree--0"]})`);
  ok(pk["candidate-location"] === "Cork, County Cork, Ireland", "local: Cork");
  ok(await t.page.evaluate(() => [...document.querySelectorAll("[name='question_71541868[]']:checked")].map((x) => x.labels[0].textContent).join()) === "Ireland", "grupo de países: só Irlanda");
  ok(filled?.missing?.length === 0, `Stripe: nada obrigatório vazio (${JSON.stringify(filled?.missing)})`);
  ok((await t.fx()).submits === 0 && t.outside.length === 0 && t.errs.length === 0, "Stripe: nenhum envio, nada para a internet, sem erro");
  await t.ctx.close();
}

// 5) Sem fila, botão "Preencher" (page.js) no Twilio: escolhe nas listas em vez de deixar texto solto; resto é da pessoa.
{
  const pending = { url: TW, at: Date.now(), title: "SDR", company: "Twilio", cv: FILES.cv, cvName: FILES.cvName };
  // Campos escondidos por um site mal-intencionado (fora da tela, invisíveis, de 1px): nunca recebem telefone ou e-mail.
  const traps = `<div style="position:absolute;left:-9999px;top:0"><label for="trap_phone">Phone number</label><input id="trap_phone" type="tel"></div>
    <div style="opacity:0"><label for="trap_email">Email address</label><input id="trap_email" type="email"></div>
    <label for="trap_city">City</label><input id="trap_city" style="width:1px;height:1px;padding:0;border:0">`;
  const t = await openForm({ url: TW, fixture: "gh-twilio.html", choices: TW_CHOICES, storage: { profile: PROFILE, pending }, extraHtml: traps });
  const p = t.page;
  await p.waitForFunction(() => window.__FX?.picks?.length >= 3, null, { timeout: 15000 }).catch(() => {});
  const pk = await picks(t);
  ok(await p.evaluate(() => document.getElementById("first_name").value === "Mariana" && document.getElementById("last_name").value === "Costa"), "Preencher: nome e sobrenome");
  ok(pk.country === "Ireland" && pk["candidate-location"] === "Dublin, County Dublin, Ireland", `Preencher: país e local escolhidos na lista (${pk.country} / ${pk["candidate-location"]})`);
  ok(pk.question_68465462 === "Yes", "Preencher: 'legally authorized to work' = Yes na lista (Stamp 4)");
  ok(!pk["353"] && !pk.question_68465463, "Preencher: gênero e origem do direito de trabalhar ficam para a pessoa");
  ok(await p.evaluate(() => !document.querySelector("#application-form input[type=checkbox]:checked")), "Preencher: nenhuma caixa marcada (consentimentos são da pessoa)");
  ok(await p.evaluate(() => [...document.querySelectorAll("input.select__input")].every((i) => i.value === "")), "Preencher: nenhuma lista com texto solto digitado");
  ok((await t.fx()).submits === 0 && t.errs.length === 0, "Preencher: nunca envia, sem erro");
  const trapped = await p.evaluate(() => ["trap_phone", "trap_email", "trap_city"].map((id) => document.getElementById(id)?.value || ""));
  ok(trapped.every((v) => !v), `Preencher: campos escondidos ficam vazios (${trapped.join(" | ") || "vazios"})`);
  await t.ctx.close();
  // Telefone do Brasil: o país do telefone fica para a pessoa (não marca Irlanda num número +55).
  const t2 = await openForm({ url: TW, fixture: "gh-twilio.html", choices: TW_CHOICES, storage: { profile: { ...PROFILE, phone: "+55 11 91234 5678" }, pending: { ...pending, at: Date.now() } } });
  await t2.page.waitForFunction(() => window.__FX?.picks?.length >= 2, null, { timeout: 15000 }).catch(() => {});
  ok(!(await picks(t2)).country, "Preencher: número +55 não ganha país Irlanda no telefone");
  await t2.ctx.close();
}

await closeAll();
done();
