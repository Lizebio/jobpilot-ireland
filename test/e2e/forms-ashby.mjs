// Ashby, com o HTML real de dois formulários (Workhuman e Wayflyer, sonda de 23/12).
// Ashby é "só preenche": a extensão preenche o que sabe, anexa o CV e destaca o resto. Quem clica em Enviar é a pessoa.
// Uso: node test/e2e/forms-ashby.mjs   (precisa do Playwright, como os outros e2e)
import { openForm, ok, done, closeAll, PROFILE, FILES } from "./forms-lib.mjs";

const WH = "https://jobs.ashbyhq.com/workhuman/4841177a-27a1-47c6-8f47-60a1a199523e/application";
const WF = "https://jobs.ashbyhq.com/wayflyer/6326ad30-84e0-43a8-860b-6b2eb720aec5/application";
const val = (page, sel) => page.evaluate((s) => document.querySelector(s)?.value ?? null, sel);
const pressed = (page, path) => page.evaluate((p) => document.querySelector(`[data-field-path="${p}"] button[aria-pressed=true]`)?.dataset.option || null, path);
const banner = (page) => page.evaluate(() => [...document.documentElement.children].map((x) => x.shadowRoot?.textContent || "").join(" "));

// 1) Fila sem respostas prontas (Ashby ainda sem lista de perguntas): preenche pelo perfil, anexa o CV, a pessoa envia.
{
  const t = await openForm({ url: WH, fixture: "ashby-workhuman.html", hello: { mode: "fill", item: { id: "ab1", fills: [], title: "AI Principal Engineer" }, files: FILES }, storage: { profile: PROFILE } });
  const filled = await t.waitEv((e) => e.ev === "filled");
  ok(t.events[0]?.type === "runner-hello", "Ashby: o runner reconhece o formulário da fila e se apresenta");
  ok(!!filled, "Ashby: o runner avisa a fila que terminou de preencher");
  const p = t.page;
  ok(await val(p, "#_systemfield_name") === "Mariana Costa", "nome completo preenchido");
  ok(await val(p, "#_systemfield_email") === PROFILE.email, "e-mail preenchido");
  ok(await val(p, "[name='2c0ab2ad-265a-4c7a-9190-b7e60c0474fc']") === PROFILE.phone, "telefone preenchido (campo sem nome legível, achado pelo rótulo)");
  ok(await p.evaluate(() => document.getElementById("_systemfield_resume").files?.[0]?.name) === FILES.cvName, "CV anexado no campo Resume");
  const fx = await t.fx();
  ok(!fx.autofill, "o CV não vai para o 'Autofill from resume' (ele reescreveria os campos)");
  ok(await val(p, "input.ashby-application-form-input-autocomplete") === "Dublin, County Dublin, Ireland", "local escolhido na lista (Dublin, Irlanda; não Dublin, Ohio)");
  ok(await pressed(p, "36be3163-8a16-4bbd-b971-e1ccc3d4bb3c") === "yes", "'eligible to work': Sim, pelo perfil (Stamp 4)");
  ok(await pressed(p, "7be648d9-f2b8-4ea7-b904-31db157c9e6a") === null, "'trabalhar 3 dias no escritório' fica para a pessoa");
  ok(await p.evaluate(() => !document.querySelector("[name='I agree']").checked), "consentimento NÃO marcado (autorização é sempre da pessoa)");
  const miss = filled?.missing || [];
  ok(miss.some((m) => /earliest date/i.test(m)) && miss.some((m) => /hear about us/i.test(m)) && miss.some((m) => /onsite/i.test(m)), `faltas listadas para a pessoa: ${JSON.stringify(miss)}`);
  ok(!miss.some((m) => /^(name|email|resume|phone number|location)$/i.test(m)), "nada que foi preenchido aparece como falta");
  ok(/Confira|Preenchemos/.test(await banner(p)), "aviso na página: preenchemos, confira e envie");
  ok(fx.submits === 0 && fx.cookies === 0, "nenhum envio e nenhum clique no aviso de cookies");
  ok(!t.events.some((e) => e.ev === "submitting"), "a extensão não pede para enviar");
  // A pessoa completa e envia: a extensão percebe e guarda a prova do "obrigado".
  await p.evaluate(() => { window.__FX_THANKS = true; });
  await p.click(".ashby-application-form-submit-button");
  const sent = await t.waitEv((e) => e.ev === "sent", 20000);
  ok(t.events.some((e) => e.ev === "submitting" && e.byUser), "o clique da pessoa em Submit é visto como envio dela");
  ok(!!sent?.proof?.text && /thank you/i.test(sent.proof.text), `prova do envio guardada: "${sent?.proof?.text || ""}"`);
  ok(t.outside.length === 0 && t.errs.length === 0, `nada saiu para a internet, sem erro na página (${t.outside.length}, ${t.errs.join(" | ")})`);
  await t.ctx.close();
}

// 2) Fila com respostas prontas (contrato: n = path do campo na API do Ashby).
{
  const fills = [
    { n: "_systemfield_name", ty: "text", v: "Mariana Costa", l: "Name", r: 1 },
    { n: "_systemfield_email", ty: "text", v: PROFILE.email, l: "Email", r: 1 },
    { n: "_systemfield_resume", ty: "file", v: "cv", l: "Resume", r: 1 },
    { n: "2c0ab2ad-265a-4c7a-9190-b7e60c0474fc", ty: "text", v: PROFILE.phone, l: "Phone Number", r: 1 },
    { n: "_systemfield_location", ty: "location", v: "Cork, Ireland", l: "Location", r: 1 },
    { n: "36be3163-8a16-4bbd-b971-e1ccc3d4bb3c", ty: "select", v: "Yes", l: "Are you eligible to work in the country where you are applying?", r: 1 },
    { n: "87dc56e8-3d0a-4533-a17c-20ad36ff2160", ty: "select", v: "Workhuman Careers Site", l: "How did you hear about us?", r: 1 },
    { n: "7be648d9-f2b8-4ea7-b904-31db157c9e6a", ty: "select", v: "No", l: "Are you able to work onsite at your local Workhuman office 3 days per week?", r: 1 },
    { n: "44967440-49f8-41ce-b3c8-e040f1a1ac49", ty: "date", v: "2027-02-01", l: "What is the earliest date you could start?", r: 1 },
    { n: "_systemfield_data_consent_ack", ty: "checkbox", v: true, l: "I agree", r: 0 },
  ];
  const t = await openForm({ url: WH, fixture: "ashby-workhuman.html", hello: { mode: "fill", item: { id: "ab2", fills, title: "AI Principal Engineer" }, files: FILES }, storage: { profile: PROFILE } });
  const filled = await t.waitEv((e) => e.ev === "filled");
  const p = t.page;
  ok(await val(p, "input.ashby-application-form-input-autocomplete") === "Cork, County Cork, Ireland", "com respostas: local Cork escolhido na lista");
  ok(await pressed(p, "7be648d9-f2b8-4ea7-b904-31db157c9e6a") === "no", "com respostas: Sim/Não do Ashby clicado (Não)");
  ok(await p.evaluate(() => document.querySelector("[data-field-path='87dc56e8-3d0a-4533-a17c-20ad36ff2160'] input:checked")?.labels?.[0]?.textContent) === "Workhuman Careers Site", "com respostas: opção única (radio) marcada pelo texto");
  ok(/2027|01\/02|02\/01|feb/i.test(await val(p, "[data-field-path='44967440-49f8-41ce-b3c8-e040f1a1ac49'] input") || ""), "com respostas: data escrita no campo de data");
  ok(await p.evaluate(() => document.querySelector("[name='I agree']").checked), "com respostas: consentimento que a pessoa confirmou no app é marcado");
  ok(filled && filled.missing.length === 0, `com respostas: nada obrigatório vazio (${JSON.stringify(filled?.missing)})`);
  ok((await t.fx()).submits === 0, "com respostas: Ashby continua sem envio automático");
  await t.ctx.close();
}

// 3) Sem fila, botão "Preencher" (page.js) no Wayflyer: rótulo "Full Name", LinkedIn obrigatório, pergunta de gênero intocada.
{
  const pending = { url: WF, at: Date.now(), title: "Account Executive", company: "Wayflyer", cv: FILES.cv, cvName: FILES.cvName, coverPdf: FILES.coverPdf, coverName: FILES.coverName };
  const t = await openForm({ url: WF, fixture: "ashby-wayflyer.html", storage: { profile: PROFILE, pending } });
  const p = t.page;
  await p.waitForFunction(() => document.querySelector("#_systemfield_name")?.value, null, { timeout: 10000 }).catch(() => {});
  ok(await val(p, "#_systemfield_name") === "Mariana Costa", "Preencher: 'Full Name' recebe o nome completo");
  ok(await val(p, "[name='1c072f2c-54c7-4117-a394-01f7b2365dc9']") === PROFILE.linkedin, "Preencher: LinkedIn");
  ok(await p.evaluate(() => document.getElementById("_systemfield_resume").files?.[0]?.name) === FILES.cvName, "Preencher: CV no campo Resume");
  ok(await p.evaluate(() => document.querySelector("#f2a0694e-78b0-44b8-9feb-375b504a81e4")?.files?.[0]?.name) === FILES.coverName, "Preencher: carta no campo Cover Letter");
  await p.waitForFunction(() => document.querySelector("[data-field-path='2dd28f75-2927-4421-bd24-c85d51fb4a66'] button[aria-pressed=true]"), null, { timeout: 5000 }).catch(() => {});
  ok(await pressed(p, "2dd28f75-2927-4421-bd24-c85d51fb4a66") === "yes", "Preencher: direito de trabalhar 'agora e no futuro' = Sim só com Stamp 4/UE");
  ok(await p.evaluate(() => !document.querySelector("[name*='356652b1'][type=radio]:checked")), "Preencher: gênero (EEO) fica em branco");
  ok(await val(p, "[name='8d03ca93-50e7-4668-b488-40c6d567c189']") === "", "Preencher: 'como soube da vaga' fica para a pessoa");
  ok(!t.events.some((e) => e.type === "runner-hello" && e.mode) && (await t.fx()).submits === 0, "Preencher: nunca envia");
  await t.ctx.close();
  // Stamp 2 e a mesma pergunta "agora e no futuro": a extensão não responde por ela.
  const t2 = await openForm({ url: WF, fixture: "ashby-wayflyer.html", storage: { profile: { ...PROFILE, visa: "stamp2" }, pending: { ...pending, at: Date.now() } } });
  await t2.page.waitForFunction(() => document.querySelector("#_systemfield_name")?.value, null, { timeout: 10000 }).catch(() => {});
  await t2.page.waitForTimeout(800);
  ok(await pressed(t2.page, "2dd28f75-2927-4421-bd24-c85d51fb4a66") === null, "Stamp 2: 'agora e no futuro' fica para a pessoa (o stamp tem prazo)");
  await t2.ctx.close();
}

await closeAll();
done();
