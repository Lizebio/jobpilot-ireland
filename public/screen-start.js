// Tela do StampWise: primeira vez (ler o CV, perguntas, tela Pronto). Carregada sob demanda pelo app.js (screen("start")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  $, ACCEPT, EXT, FR, KIND_PT, LOCAL, MOBILE, PLACES, PREFS, ROLE_SUGGESTIONS, VISA, YN, api, app, billing, brandLockup, busy, cvEngine, esc, firstName, frActs, frError, frNext, frPlan, frShell, frStep, frStepsHtml, getPath, goAuth, homePlaces, icon, laneJob, loadSample, local, mark, offField, onboardKey, oneClick, openApplication, pickFiles, pl, profileEmpty, profileScore, rankReady, readCvText, refreshMe, renderLanding, resetFR, route, saveProfile, showUpgrade, state, toast, turboScan, wstepKey,
} from "./app.js";

async function viewStart(step = "1") {
  document.body.classList.remove("is-landing");
  localStorage.setItem(wstepKey(), step);
  state.profile = await api("/api/profile");
  const p = state.profile;
  const prog = `<div class="prog">${[1, 2, 3].map((n) => `<i class="${n <= +step ? "on" : ""}"></i>`).join("")}</div>`;
  const top = `<div class="row mb-26"><a class="brand p-0" href="#/dashboard">${brandLockup()}</a><span class="spacer"></span><a href="#/dashboard" class="btn ghost sm">Pular por agora</a></div>`;
  if (step === "1") {
    app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 1 de 3</span><h1>Vamos montar seu perfil mestre.</h1>
      <p class="sub">É daqui que saem todos os currículos sob medida. Escolha o jeito mais fácil para você:</p>
      <div class="choices">
        <label class="choice rec"><span class="ic">${icon("upload", "lg")}</span><b>Enviar meu CV</b><span>PDF, Word, foto ou .txt. Toque aqui ou arraste o arquivo para qualquer lugar da página.</span><input type="file" id="wfile" accept="${esc(ACCEPT)}" hidden></label>
        <button class="choice" id="wpaste"><span class="ic">${icon("paste", "lg")}</span><b>Colar o texto do CV</b><span>Copie do Word ou Google Docs e cole aqui.</span></button>
        <button class="choice" id="wzero"><span class="ic">${icon("edit", "lg")}</span><b>Começar do zero</b><span>Sem CV? Sem problema: respondemos juntos.</span></button>
        <button class="choice" id="wsample"><span class="ic">${icon("eye", "lg")}</span><b>Só quero ver como funciona</b><span>Usamos um perfil de exemplo (dá para trocar depois).</span></button>
      </div><div id="wpastebox" hidden><textarea id="wtext" rows="10" placeholder="Cole aqui o texto completo do seu CV…"></textarea>
        <div class="row mt-12"><button class="btn primary lg" id="wimport">Ler meu CV ${icon("arrow")}</button></div></div></div>`;
    const done = async (r) => { state.profile = r.profile; await saveProfile(); toast("CV lido. Confira o perfil depois."); location.hash = "#/start/2"; };
    $("#wfile").onchange = () => pickFiles($("#wfile").files);
    if (state.openPaste) { state.openPaste = false; $("#wpastebox").hidden = false; $("#wtext").focus(); }
    $("#wpaste").onclick = () => { $("#wpastebox").hidden = false; $("#wtext").focus(); };
    $("#wimport").onclick = (e) => busy(e.target, async () => done(await api("/api/profile/import", { method: "POST", body: { text: $("#wtext").value } })));
    $("#wzero").onclick = () => (location.hash = "#/start/2");
    $("#wsample").onclick = (e) => busy(e.currentTarget.querySelector("b"), async () => { await loadSample(false); location.hash = "#/start/3"; });
    return;
  }
  if (step === "2") {
    // "Começar do zero" (perfil sem nada): nenhuma cidade vem marcada (QA-10) e o passo pergunta a experiência (QA-08).
    const zero = profileEmpty(p) && !(p.education || []).length;
    const untouchedPlace = JSON.stringify(p.ireland?.counties || []) === '["Dublin"]' && /^dublin, ireland$/i.test(p.personal?.location || "");
    const roles = new Set(p.targetRoles || []), places = new Set(zero && untouchedPlace ? [] : homePlaces(p));
    const A = p.answers || {};
    const SC = zero ? await import("./sem-cv.js") : null, expHtml = SC ? SC.zeroExpHtml() : "";
    const yn = (k, label, hint) => `<fieldset class="ynq"><legend>${label}</legend>${hint ? `<p class="tiny muted">${hint}</p>` : ""}<div class="seg">${YN.map(([v, l]) => `<label><input type="radio" name="${k}" value="${v}" ${String(A[k]) === v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>`;
    const draw = () => {
      $("#wroles").innerHTML = [...new Set([...roles, ...ROLE_SUGGESTIONS])].map((r) => `<button type="button" class="chipbtn ${roles.has(r) ? "on" : ""}" data-role="${esc(r)}">${roles.has(r) ? icon("check") + " " : ""}${esc(r)}</button>`).join("");
      $("#wplaces").innerHTML = PLACES.map((r) => `<button type="button" class="chipbtn ${places.has(r) ? "on" : ""}" data-place="${esc(r)}">${places.has(r) ? icon("check") + " " : ""}${esc(r)}</button>`).join("");
    };
    app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 2 de 3</span><h1>Você e a Irlanda.</h1>
      <p class="sub">Com isso o StampWise coloca a linha certa de permissão de trabalho no CV e prioriza as vagas que combinam com você.</p>
      <form id="w2"><div class="grid g2"><div><label>Seu nome completo</label><input name="name" required value="${esc(p.personal?.name || state.me.name || "")}"></div>
        <div><label>Telefone <span class="opt">(de preferência irlandês, +353)</span></label><input name="phone" value="${esc(p.personal?.phone || "")}" placeholder="+353 8x xxx xxxx"></div>
        ${LOCAL ? `<div><label>E-mail</label><input name="email" type="email" value="${esc(p.personal?.email || "")}"></div>` : ""}</div>
        <label>Qual é o seu visto?</label><div class="radios">${VISA.map(([k, l, d]) => `<label class="radio"><input type="radio" name="visa" value="${k}" ${p.ireland?.visaStatus === k ? "checked" : ""}><div><b>${l}</b>${d ? `<span>${d}</span>` : ""}</div></label>`).join("")}</div>
        <label>Que vagas você procura? <span class="opt">(toque para escolher; pode digitar outra)</span></label><div class="chiprow" id="wroles"></div>
        <div class="row"><input id="wrole" placeholder="Outra vaga, ex.: Receptionist" class="flex-1"><button type="button" class="btn" id="waddrole">${icon("plus")} Adicionar</button></div>
        <label>Onde?</label><div class="chiprow" id="wplaces"></div>
        ${expHtml}
        <h3 class="mx-0 mt-28 mb-2">Duas respostas que liberam mais vagas</h3>
        <p class="small muted mx-0 mt-0 mb-6">Quase todo formulário pergunta isso. Responda uma vez e o StampWise usa em todos. Dá para mudar em Meu perfil.</p>
        ${yn("consent_privacy", "Posso aceitar o aviso de privacidade da empresa e confirmar que suas informações são verdadeiras?", "Sem isso, a maioria das vagas fica fora do envio automático.")}
        ${yn("declarations", "Você não tem parentes na empresa, não ocupa cargo público e não tem cláusula de não concorrência?", "Se algum for verdade, responda Não: essas vagas vão esperar você.")}
        <div class="row mt-26"><a class="btn ghost" href="#/start">${icon("back")} Voltar</a><span class="spacer"></span><button class="btn primary lg">Continuar ${icon("arrow")}</button></div></form></div>`;
    draw();
    app.onclick = (e) => {
      const r = e.target.closest("[data-role]"), pc = e.target.closest("[data-place]");
      if (r) { roles.has(r.dataset.role) ? roles.delete(r.dataset.role) : roles.add(r.dataset.role); draw(); }
      if (pc) { places.has(pc.dataset.place) ? places.delete(pc.dataset.place) : places.add(pc.dataset.place); draw(); }
    };
    const addRole = () => { const v = $("#wrole").value.trim(); if (v) { roles.add(v); $("#wrole").value = ""; draw(); } };
    $("#waddrole").onclick = addRole;
    $("#wrole").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addRole(); } };
    $("#w2").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      busy(e.submitter, async () => {
        p.personal = { ...p.personal, name: f.name, phone: f.phone, ...(LOCAL ? { email: f.email } : {}) };
        p.ireland = { ...p.ireland, visaStatus: f.visa || p.ireland?.visaStatus || "", counties: [...places] };
        const home = [...places].find((x) => x !== "Remote");
        if (zero && home && untouchedPlace) p.personal.location = `${home}, Ireland`;
        if (SC) SC.zeroExpApply(p, f);
        p.targetRoles = [...roles];
        p.answers ??= {};
        for (const k of ["consent_privacy", "declarations"]) if (f[k]) { p.answers[k] = f[k] === "true"; p.answers.updated_at = new Date().toISOString(); }
        await saveProfile(); app.onclick = null;
        if (LOCAL) state.me = await api("/api/me");
        location.hash = "#/start/3";
      });
    };
    return;
  }
  const role = p.targetRoles?.[0] || p.personal?.headline || "";
  const roles = (p.targetRoles?.length ? p.targetRoles : role ? [role] : ["Customer Service"]).slice(0, 3);
  const where = homePlaces(p)[0] || "";
  const score = profileScore(await cvEngine(), p);
  app.innerHTML = `<div class="wizard">${top}${prog}<span class="eyebrow">Passo 3 de 3</span><h1>Tudo pronto${firstName() ? `, ${firstName()}` : ""}.</h1>
    <div class="wcount" id="wcount" aria-live="polite"><div class="skeleton w-60"></div><div class="skeleton w-40"></div></div>
    <label class="choice pilot-opt"><input type="checkbox" id="wpilot"><span>${icon("plane", "lg")}</span><div><b>Ligar o piloto automático</b><p class="muted small mx-0 mt-2 mb-0">Todo dia ele busca ${role ? `vagas de <b>${esc(role)}</b>` : "vagas para você"} e prepara CV e carta para as melhores.${billing() && !state.me.pro ? ` <b>Cada CV preparado usa 1 das suas candidaturas grátis.</b>` : ""} Dá para desligar quando quiser.</p></div></label>
    <div class="row mt-22" id="wacts"><button class="btn primary lg" id="wgo">${icon("search")} Ver as vagas</button></div>
    <p class="small muted mt-18">A nota do seu perfil é <b>${score}</b> de 100. Quanto mais completo, melhores os CVs. <a href="#/profile">Completar depois</a></p></div>`;
  localStorage.setItem(onboardKey(), "1");
  const pilotOn = async () => { if ($("#wpilot")?.checked) await api("/api/autopilot", { method: "PUT", body: { enabled: true, roles } }).catch(() => {}); };
  $("#wgo").onclick = (e) => busy(e.currentTarget, async () => { await pilotOn(); state.autoSearch = role || "customer service"; location.hash = "#/search"; });
  // Números reais para os cargos e a cidade da pessoa: o mesmo cálculo do Modo Turbo.
  try {
    const r = await turboScan(roles, where);
    const ready = r.lanes.filter((l) => ["ready", "ext"].includes(l.lane)).length, needs = r.lanes.filter((l) => l.lane === "needs").length;
    if (!$("#wcount")) return;
    const auto = ready && !MOBILE;
    // Conta só as vagas do cargo (e da cidade), não o teto da busca (QA-09). No teto, diz "pelo menos".
    const wl = where.toLowerCase(), rl = roles.map((x) => x.toLowerCase());
    const mine = r.jobs.filter((j) => rl.some((x) => (j.title || "").toLowerCase().includes(x)) && (!wl || (j.location || "").toLowerCase().includes(wl))).length;
    const capped = mine && mine === r.jobs.length && r.jobs.length >= 40, others = r.jobs.length - mine;
    $("#wcount").innerHTML = `<p class="wbig">${mine ? `${capped ? "Pelo menos " : ""}<b>${mine}</b> ${mine === 1 ? "vaga aberta" : "vagas abertas"} de ${roles.map(esc).join(", ")}${where ? ` em ${esc(where)}` : " na Irlanda"}.` : `Nenhuma vaga com o nome ${roles.map(esc).join(", ")}${where ? ` em ${esc(where)}` : ""} hoje.`}${others > 0 ? ` <span class="wmore">E mais <b>${others}</b> ${others === 1 ? "parecida" : "parecidas"} para você.</span>` : ""}</p>
      ${ready ? `<p class="sub mx-0 mt-4 mb-0"><b>${ready}</b> ${ready === 1 ? "sai" : "saem"} pelo StampWise${MOBILE ? " no computador" : ""}: o formulário é preenchido e enviado com um CV feito para cada vaga.${needs ? ` Outras ${needs} pedem uma resposta sua antes.` : ""}</p>` : `<p class="sub mx-0 mt-4 mb-0">Nenhuma delas tem envio automático hoje. Você prepara o CV de cada uma em um toque e envia pelo site da empresa.</p>`}
      ${ready && MOBILE ? `<p class="callout mt-12">${icon("laptop")}<span>O envio automático roda no computador, no Chrome com a extensão do StampWise. No celular você vê as vagas e prepara os CVs.</span></p>` : ""}`;
    if (auto) {
      $("#wacts").insertAdjacentHTML("afterbegin", `<button class="btn primary lg" id="wturbo">${icon("send")} Enviar com StampWise</button>`);
      $("#wgo").className = "btn lg";
      $("#wturbo").onclick = (e) => busy(e.currentTarget, async () => { await pilotOn(); state.turboAuto = { roles, location: where }; location.hash = "#/turbo"; });
    }
    $("#wgo").innerHTML = `${icon("search")} Ver ${r.jobs.length === 1 ? "a vaga" : `as ${r.jobs.length} vagas`}`;
  } catch { if ($("#wcount")) $("#wcount").innerHTML = `<p class="sub">Vamos às vagas.</p>`; }
}

async function importFile(f) {
  if (!f) throw new Error("Escolha um arquivo");
  if (f.size > 8 * 1024 * 1024) throw new Error("Arquivo maior que 8 MB");
  const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
  if (!isPdf && !/\.(txt|md)$/i.test(f.name) && !/^text\//.test(f.type)) throw new Error("Envie o CV em PDF ou .txt (Word: Arquivo › Salvar como › PDF).");
  if (!isPdf) return api("/api/profile/import", { method: "POST", body: { text: await f.text() } });
  if (LOCAL) {
    // Versão estática: o PDF é lido aqui no navegador e nunca sai do seu aparelho.
    let text = "";
    try { text = await (await import("./pdf-text.js")).pdfToText(f); }
    catch { throw new Error("Não consegui abrir este PDF. Tente salvar de novo como PDF ou cole o texto do CV."); }
    if (text.replace(/\s/g, "").length < 50) throw new Error("Este PDF parece ser uma imagem escaneada, sem texto. Cole o texto do CV.");
    return api("/api/profile/import", { method: "POST", body: { text } });
  }
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(f); });
  return api("/api/profile/import-file", { method: "POST", body: { filename: f.name, data } });
}

async function viewNovo() {
  document.body.classList.remove("is-landing");
  if (FR.done) return frNext();
  if (!FR.file && !FR.text) { location.hash = profileEmpty(state.profile) ? "#/start" : "#/pronto"; return; }
  app.innerHTML = frStepsHtml();
  FR.busy = true;
  try { await frRead(); }
  finally { FR.busy = false; }
}
async function frRead() {
  // 1. Abrir o arquivo.
  let r = FR.read;
  if (!r && FR.text) r = { text: FR.text, kind: "txt", confirm: [], warnings: [] };
  frStep("open", "on", FR.file ? esc(FR.file.name) : "");
  if (!r) {
    try {
      r = await readCvText(FR.file, (ev) => {
        if (ev.step === "pages") frStep("open", "on", `${KIND_PT[ev.kind] || "Arquivo"} com ${pl(ev.pages, "página")}`);
        else if (ev.step === "ocr-load") frStep("open", "on", `Baixando o leitor de fotos (${Math.round(ev.pct || 0)}%), só na primeira vez`);
        else if (ev.step === "ocr") frStep("open", "on", `Lendo a foto: página ${ev.page} de ${ev.pages} (${Math.round(ev.pct || 0)}%)`);
      });
    } catch (e) { return frError("open", e); }
  }
  FR.read = r; mark("sw:read");
  frStep("open", "done", `${KIND_PT[r.kind] || "Arquivo"}${r.pages ? ` com ${pl(r.pages, "página")}` : ""}${r.ocr ? ", lido por foto" : ""}`);
  // 2. Montar o perfil.
  frStep("profile", "on");
  // O perfil salvo agora (não a cópia de quando o arquivo chegou): "Juntar" parte do que a pessoa tem de verdade (QA-18).
  if (FR.prev && state.me) FR.prev = await api("/api/profile").catch(() => FR.prev);
  let imp;
  try {
    if (r.upload) imp = await importFile(FR.file); // modo servidor, já com conta: o arquivo vai só para o seu servidor
    else imp = await api("/api/profile/import", { method: "POST", body: { text: r.text } });
  } catch (e) { return frError("profile", e); }
  FR.hints = imp.hints || imp.profile?.hints || null;
  let p = imp.profile; delete p.hints; delete p._rawText;
  if (FR.prev) {
    const choice = await frDiff(FR.prev, p);
    if (choice === "replace") p = { ...p, experience: imp.profile.experience, knowledgeBank: [], answers: FR.prev.answers };
    else p = mergeProfiles(FR.prev, p);
  }
  state.profile = p;
  try { await saveProfile(); } catch (e) { return frError("profile", e); }
  const name = p.personal?.name || "";
  frStep("profile", "done", `${name ? `${esc(name)}: ` : ""}${pl(p.experience?.length || 0, "experiência")}, ${pl(p.skills?.length || 0, "habilidade")}${p.languages?.length ? `, ${pl(p.languages.length, "idioma")}` : ""}`);
  mark("sw:profile");
  // 3. Vagas para a pessoa (plano da primeira vez: src/firstrun.js, papel inferencia).
  frStep("jobs", "on", "No feed de hoje");
  FR.plan = await frPlan();
  const s = FR.plan.stats;
  frStep("jobs", "done", s.matched ? `${pl(s.matched, "vaga combina", "vagas combinam")} com você${FR.plan.scarcity ? `, ${s.local || 0} no seu condado` : ""}` : "Pouca vaga para o seu perfil no feed de hoje. Ele muda todo dia.");
  frStep("ready", "on");
  const ready = s.readyAfterAll ?? s.ready ?? 0;
  frStep("ready", "done", ready ? `${pl(ready, "sai", "saem")} pelo StampWise, sem abrir site${MOBILE ? " (envio pelo computador)" : ""}` : "Nenhuma sai sozinha hoje: você prepara o CV e envia pelo site da empresa");
  mark("sw:ready");
  FR.done = true; FR.qi = 0; FR.file = null;
  FR.questions = (FR.plan.questions || []).filter((q) => !answered(q));
  FR.confira = conferItems();
  setTimeout(() => { if (location.hash === "#/novo") frNext(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 200 : 900);
}
const answered = (q) => {
  const A = state.profile?.answers || {};
  return q.key === "visa" ? Boolean(A.visa) : A[q.key] !== undefined && A[q.key] !== "";
};
// Junta o CV novo ao perfil: experiências novas entram, as antigas ficam; banco de conhecimento e respostas não mudam.
// Juntar = o perfil manda (QA-18). Do CV novo entra só o que falta: empregos novos, competências, idiomas, formação e
// cursos que não estão no perfil, e campos vazios. Resumo, contato e textos já corrigidos ou traduzidos ficam como estão.
function mergeProfiles(prev, next) {
  const low = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
  const same = (a, b) => low(a.company) && low(a.company) === low(b.company) && (low(a.role) === low(b.role) || (a.start && low(a.start) === low(b.start)) || (a.end && low(a.end) === low(b.end)));
  const union = (A = [], B = [], k = low) => [...A, ...B.filter((x) => !A.some((y) => k(y) === k(x)))];
  const fill = (A = {}, B = {}) => Object.fromEntries([...new Set([...Object.keys(B), ...Object.keys(A)])].map((k) => [k, A[k] != null && A[k] !== "" && !(Array.isArray(A[k]) && !A[k].length) ? A[k] : B[k]]));
  const pe = prev.experience || [], ne = next.experience || [];
  const experience = [...ne.map((e) => { const o = pe.find((x) => same(x, e)); return o ? { ...fill(o, e), bullets: o.bullets?.length ? o.bullets : e.bullets || [] } : e; }), ...pe.filter((o) => !ne.some((e) => same(o, e)))];
  return {
    ...fill(prev, next),
    personal: fill(prev.personal, next.personal), ireland: fill(prev.ireland, next.ireland),
    summary: prev.summary || next.summary || "",
    experience,
    skills: union(prev.skills, next.skills, (x) => low(x?.name ?? x)),
    languages: union(prev.languages, next.languages, (x) => low(x?.name ?? x)),
    education: union(prev.education, next.education, (x) => low(`${x?.degree}|${x?.school}`)),
    certifications: union(prev.certifications, next.certifications),
    projects: union(prev.projects, next.projects, (x) => low(x?.name ?? x)),
    targetRoles: union(prev.targetRoles, next.targetRoles),
    knowledgeBank: prev.knowledgeBank || [], answers: prev.answers,
  };
}
// Nome diferente no CV novo (QA-18): "Lucas Pereira" × "Ana Souza". Sobrenome a mais ou a menos não conta.
const otherPerson = (prev, next) => { const w = (n) => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean); const a = w(prev.personal?.name), b = w(next.personal?.name); return a.length > 0 && b.length > 0 && a[0] !== b[0]; };
function frDiff(prev, next) {
  const key = (e) => `${String(e.company || "").toLowerCase().trim()}|${String(e.role || "").toLowerCase().trim()}`;
  const old = new Set((prev.experience || []).map(key));
  const added = (next.experience || []).filter((e) => !old.has(key(e)));
  const gone = (prev.experience || []).filter((e) => !(next.experience || []).some((x) => key(x) === key(e)));
  const skillsNew = (next.skills || []).length - (prev.skills || []).length;
  const li = (e) => `<li>${esc(e.role || "Cargo")}${e.company ? `, ${esc(e.company)}` : ""}</li>`;
  $("#fr-below").innerHTML = `<div class="fr-diff card" data-step="diff"><h3>Você já tem um perfil. O que faço com este CV?</h3>
    ${added.length ? `<p class="small"><b>Novo neste CV:</b></p><ul class="small">${added.map(li).join("")}</ul>` : `<p class="small">Nenhuma experiência nova neste CV.</p>`}
    ${gone.length ? `<p class="small muted">No perfil, mas não neste CV: ${gone.map((e) => esc(e.role || e.company || "")).join(", ")}.</p>` : ""}
    ${skillsNew > 0 ? `<p class="small muted">${pl(skillsNew, "habilidade nova", "habilidades novas")}.</p>` : ""}
    ${otherPerson(prev, next) ? `<p class="callout warn small">${icon("bulb")}<span>Este CV é de <b>${esc(next.personal.name)}</b>, e o seu perfil é de <b>${esc(prev.personal.name)}</b>. Juntar não troca o seu nome nem o contato, mas pode misturar empregos de outra pessoa.</span></p>` : ""}
    <p class="tiny muted">Juntar mantém o seu perfil como está (resumo, contato, textos que você corrigiu ou traduziu, respostas prontas) e só acrescenta o que é novo neste CV.</p>
    <div class="row"><button class="btn primary" id="fr-merge">Juntar com o meu perfil</button><button class="btn ghost" id="fr-replace">Trocar pelo CV novo</button></div></div>`;
  return new Promise((ok) => {
    $("#fr-merge").onclick = () => { $("#fr-below").innerHTML = ""; ok("merge"); };
    $("#fr-replace").onclick = () => { if (confirm("Trocar o perfil pelo CV novo? O que você contou fora do CV sai. As respostas prontas ficam.")) { $("#fr-below").innerHTML = ""; ok("replace"); } };
  });
}
// Campos para conferir: dedução fraca (conf < 0,7), leitura por foto ou CV sem contato.
function conferItems() {
  const p = state.profile, f = FR.plan?.fields || {}, out = new Map();
  const add = (path, label, why) => { if (!out.has(path)) out.set(path, { path, label, why, value: getPath(p, path) || "" }); };
  const LABEL = { "personal.name": "Nome", "personal.email": "E-mail", "personal.phone": "Telefone", "personal.location": "Cidade" };
  for (const [k, path] of [["name", "personal.name"], ["email", "personal.email"], ["phone", "personal.phone"]]) {
    const x = f[k]; if (x && x.value && x.conf < 0.7) add(path, LABEL[path], x.why || "");
  }
  for (const path of FR.read?.confirm || []) if (LABEL[path]) add(path, LABEL[path], FR.read.ocr ? "Lido por foto: confira." : "");
  if (!p.personal?.name || /curriculum|vitae|resume|curr[ií]culo/i.test(p.personal.name)) add("personal.name", "Nome", "Não achei o seu nome no CV.");
  if (!p.personal?.email) add("personal.email", "E-mail", "Não achei e-mail no CV. As empresas respondem por ele.");
  if (!p.personal?.phone) add("personal.phone", "Telefone", "Não achei telefone no CV. De preferência irlandês (+353).");
  return [...out.values()];
}

// ---------- momento mágico ----------
async function viewMagic() {
  document.body.classList.remove("is-landing");
  const p = state.profile = await api("/api/profile");
  if (profileEmpty(p)) { location.hash = "#/start"; return; }
  app.innerHTML = frShell("pronto", `<div id="fr-magic" class="fr-magic"><div class="skeleton w-70 h-44"></div><div class="skeleton w-45"></div></div>`);
  FR.plan = await frPlan(FR.accept);
  await rankReady(); if (PREFS?.keepPlan(p, FR.plan)) saveProfile().catch(() => {}); // Pronto = Turbo = Início (QA-01)
  localStorage.setItem(onboardKey(), "1");
  // "Prontas" = com as respostas que a pessoa já deu (o plano é refeito agora). O que depende de pergunta pulada
  // aparece à parte, com o convite para responder.
  const s = FR.plan.stats || {}, ready = s.ready ?? s.readyAfterAll ?? 0, matched = s.matched || 0;
  const pending = (FR.plan.questions || []).filter((q) => q.unlocks > 0), later = Math.max(0, (s.readyAfterAll ?? ready) - ready);
  const first = firstName();
  const ext = EXT.on && EXT.queue && !MOBILE;
  const guest = Boolean(state.me?.guest);
  const box = $("#fr-magic"); if (!box) return;
  box.innerHTML = `<span class="eyebrow">${icon("sparkle")} Pronto${first ? `, ${esc(first)}` : ""}</span>
    <h1 class="fr-big">${matched ? `<b data-n="matched">${matched}</b> ${matched === 1 ? "vaga combina" : "vagas combinam"} com você.` : `<span data-n="matched" hidden>0</span>Seu perfil está pronto.`}</h1>
    <p class="fr-sub">${ready ? `<b data-n="ready">${ready}</b> ${ready === 1 ? "sai" : "saem"} pelo StampWise: o formulário é preenchido e enviado com um CV feito para cada vaga.${MOBILE ? " O envio roda no computador, com a extensão do Chrome." : ext ? "" : " Falta só a extensão do Chrome."}` : `<span data-n="ready" hidden>0</span>Nenhuma sai sozinha hoje. Você recebe o CV pronto e envia pelo site da empresa.`}${s.assist ? ` ${ready ? "Outras" : "Mas"} <b>${s.assist}</b> ${s.assist === 1 ? "sai preenchida" : "saem preenchidas"} para você: você confere e clica em Enviar.` : ""}</p>
    ${later && pending.length ? `<p class="fr-unlock">${icon("bolt")} Responda ${pl(pending.length, "pergunta")} e libere mais ${pl(later, "vaga")}. <button class="linkbtn" id="fr-answer">Responder agora</button></p>` : ""}
    ${FR.plan.scarcity?.message ? `<p class="callout fr-scarce">${icon("target")}<span>${esc(FR.plan.scarcity.message)}</span></p>` : ""}
    <div id="fr-cv" class="fr-cv"><div class="fr-cvload"><span class="spin"></span> Preparando o seu primeiro CV sob medida…</div></div>
    <div class="fr-acts" id="fr-acts"></div>
    ${guest ? `<div class="fr-guest"><p class="small">${icon("lock")} Seus dados estão só neste navegador.</p><div class="row"><button class="btn sm" id="fr-save">Guardar com senha</button><button class="linkbtn danger" id="fr-wipe">Apagar tudo deste navegador</button></div></div>` : ""}`;
  if ($("#fr-save")) $("#fr-save").onclick = () => { localStorage.setItem("jp-started", "1"); goAuth("register"); };
  if ($("#fr-answer")) $("#fr-answer").onclick = () => { FR.questions = pending; FR.qi = 0; FR.confira = []; frNext(); };
  if ($("#fr-wipe")) $("#fr-wipe").onclick = () => { if (confirm("Apagar seu perfil e tudo o que fez neste navegador? Não dá para desfazer.")) { const gone = state.me?.email || ""; local.wipe(); import("./safe.js").then((m) => m.wipeLeftovers(gone, { othersLeft: local.hasAccounts() })).catch(() => {}); state.me = null; state.profile = null; resetFR(); location.hash = ""; renderLanding(); toast("Tudo apagado deste navegador."); } };
  // 1º CV: o melhor da vaga que sai em 1 clique, preparado sozinho só uma vez.
  let got = null;
  try { got = await frFirstCv(FR.plan); } catch (e) { if (e?.upgrade) { $("#fr-cv").innerHTML = ""; return showUpgrade(e.message); } console.warn(e); }
  // A pessoa saiu da tela antes do CV terminar: o Início (ou Candidaturas) se atualiza com ele (QA-17).
  const cvBox = $("#fr-cv"); if (!cvBox) { if (got && /^#\/(dashboard|pipeline)?$/.test(location.hash || "#/")) route(); return; }
  if (!got) { cvBox.innerHTML = `<p class="small muted">Ainda não achei uma vaga boa para o primeiro CV. Abra a busca e escolha uma.</p>`; frActs(null); return; }
  mark("sw:cv");
  const { a, job } = got;
  cvBox.innerHTML = `<button class="fr-cvcard" data-open-app="${a.id}"><span class="ring-mini"><span class="sr-only">Encaixe </span>${job.match_score || "–"}<span class="sr-only"> de 100. </span></span><span><small>${a.cv_data?.needs_fix ? "Seu primeiro CV: falta passar uns pontos para o inglês" : "Seu primeiro CV, feito para esta vaga"}</small><b>${esc(job.title)}</b><em>${esc([job.company, job.location].filter(Boolean).join(" · "))}</em></span>${icon("arrow")}</button>`;
  cvBox.querySelector("[data-open-app]").onclick = () => openApplication(a.id);
  // O plano não contou nenhuma pronta, mas esta vaga sai pelo StampWise: a frase acompanha o botão.
  if (!ready && oneClick(job) && $(".fr-sub")) $(".fr-sub").innerHTML = `<span data-n="ready" hidden>0</span>Esta vaga sai pelo StampWise: o formulário é preenchido e enviado com o CV feito para ela.${MOBILE ? " O envio roda no computador, com a extensão do Chrome." : EXT.on ? "" : " Falta só a extensão do Chrome."}`;
  frActs(got);
}
// A vaga é da área do CV (ou do perfil)? Todas as palavras de um cargo da área aparecem no título da vaga
// ("Barista" em "Catering Assistant/ Barista"; "Warehouse Operative" em "Warehouse Operative - Limerick").
// Cargos da área = os do CV e os que o feed mais tem na mesma família (src/firstrun.js, roles com source "cv").
const ROLE_SKIP = new Set(["senior", "junior", "jr", "sr", "lead", "head", "trainee", "assistant", "the", "and", "of", "de", "e"]);
const roleWords = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1);
// Devolve 2 testes: cv (o cargo escrito no CV ou no perfil) e fam (qualquer cargo da mesma área).
function ownRole(plan, p) {
  const own = (plan.roles || []).filter((r) => r.source === "cv");
  const test = (titles) => {
    const sets = titles.map((t) => { const w = roleWords(t), core = w.filter((x) => !ROLE_SKIP.has(x)); return core.length ? core : w; }).filter((w) => w.length);
    return (j) => { const tw = new Set(roleWords(j?.title)); return sets.some((w) => w.every((x) => tw.has(x) || tw.has(x.replace(/s$/, "")) || tw.has(x + "s"))); };
  };
  const cvT = [...own.flatMap((r) => r.cvTitles || []), ...(p.targetRoles || [])];
  return { cv: test(cvT), fam: test([...cvT, ...own.flatMap((r) => r.feedTitles || [])]) };
}
async function frFirstCv(plan) {
  const firstKey = `jp-firstcv:${state.me?.email || "guest"}`;
  const p = state.profile;
  const terms = (plan.terms?.length ? plan.terms : p.targetRoles || []).slice(0, 3);
  if (!terms.length) return null;
  const where = plan.fields?.county?.value || homePlaces(p)[0] || "";
  const prevId = +localStorage.getItem(firstKey);
  if (prevId) {
    const a = await api(`/api/applications/${prevId}`).catch(() => null);
    if (a) return { a, job: a.job };
  }
  const r = await turboScan(terms, where);
  const byExt = new Map(r.jobs.map((j) => [String(j.external_id), j]));
  const fromBatch = (plan.batch || []).map((b) => byExt.get(String(b.id))).filter(Boolean);
  const lane = (j) => laneJob(j).lane, sends = (j) => ["ready", "ext"].includes(lane(j));
  // O 1º CV é para o cargo do próprio CV quando há vaga dele (um barista não entende um 1º CV de "Sales Associate").
  // Cargos vizinhos só entram quando o feed não tem nenhuma vaga do cargo da pessoa.
  // Ordem: área do CV que sai pelo StampWise (ou sai preenchida, no computador); qualquer uma que sai (como antes, e
  // aparece no Turbo: QA-01); a melhor da área na ordem do plano; e só no fim a 1ª do lote, que pode ser de área vizinha.
  const own = ownRole(plan, p), best = (xs) => [...xs].sort((x, y) => (y.match_score || 0) - (x.match_score || 0))[0];
  const pickBy = (ok) => fromBatch.find((j) => ok(j) && !offField(j)) || best(r.jobs.filter((j) => ok(j) && !offField(j)));
  const shows = (j) => sends(j) || (!MOBILE && lane(j) === "assist");
  const job = pickBy((j) => own.cv(j) && sends(j)) || pickBy((j) => own.fam(j) && sends(j)) || pickBy((j) => own.fam(j) && shows(j))
    || fromBatch.find(sends) || r.jobs.find((j) => sends(j) && !offField(j)) || pickBy(own.fam) || fromBatch[0] || r.jobs[0];
  if (!job) return null;
  if (PREFS?.addPlanJob(p, job.external_id)) saveProfile().catch(() => {});
  const a = await api(`/api/jobs/${job.id}/prepare`, { method: "POST" });
  localStorage.setItem(firstKey, String(a.id));
  await refreshMe().catch(() => {});
  return { a: await api(`/api/applications/${a.id}`), job };
}

export { viewMagic, viewNovo, viewStart };
