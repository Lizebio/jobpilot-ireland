// "Começar do zero" e "indicar a um amigo": peças do StampWise que não precisam estar na 1ª tela (import dinâmico).
import { esc, icon } from "./ui.js";

const getPath = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= /^\d+$/.test(k) ? [] : {}), o)[last] = v; }

// Perguntas de experiência para quem não tem CV (QA-08). Tudo opcional; pode ser em português
// (o rascunho em inglês aparece antes do CV sair). Nada é inventado: o que ficar vazio não entra.
const LV = [["", "Escolha"], ["A2 (basic)", "Básico"], ["B1 (intermediate)", "Intermediário"], ["B2 (upper intermediate)", "Bom"], ["C1 (advanced)", "Avançado"], ["C2 (fluent)", "Fluente"]];
// Em seções (.wq): no celular, "Começar do zero" mostra uma por tela (public/screen-start.js); o .wq-t é o título de lá.
export const zeroExpHtml = () => `<section class="wq" data-wq="exp"><h2 class="wq-t" tabindex="-1">Qual foi o seu último trabalho?</h2><h3 class="wz-h">Sua experiência <span class="opt">(opcional, ajuda muito o CV)</span></h3>
        <p class="small muted wz-p">Pode escrever em português. Antes do CV sair, mostramos um rascunho em inglês para você conferir. Nada é inventado.</p>
        <div class="grid g2"><div><label>Último trabalho (cargo)</label><input name="x_role" enterkeyhint="next" placeholder="Ex.: Atendente, Garçom, Auxiliar de cozinha" autocomplete="organization-title" autocapitalize="sentences" enterkeyhint="next"></div>
          <div><label>Empresa</label><input name="x_company" enterkeyhint="next" placeholder="Ex.: Restaurante Sabor, São Paulo" autocomplete="organization" autocapitalize="words" enterkeyhint="next"></div></div>
        <label>O que você fazia lá? <span class="opt">(uma coisa por linha)</span></label><textarea name="x_did" rows="3" autocapitalize="sentences" placeholder="Atendia 80 clientes por dia&#10;Cuidava do caixa no fechamento"></textarea></section>
        <section class="wq" data-wq="edu"><h2 class="wq-t" tabindex="-1">Estudo e inglês</h2><p class="wq-help small muted">Opcional. Escreva o curso mais recente, aqui ou no Brasil.</p>
        <div class="grid g2"><div><label>Curso ou escola</label><input name="x_school" enterkeyhint="next" placeholder="Ex.: Ensino médio, Colégio X / English course, Dublin" autocomplete="off" autocapitalize="sentences" enterkeyhint="next"></div>
          <div><label>Seu inglês</label><select name="x_english">${LV.map(([v, l]) => `<option value="${esc(v)}">${l}</option>`).join("")}</select></div></div></section>`;

// Guarda no perfil o que a pessoa respondeu (campos x_* do formulário do passo 2).
export function zeroExpApply(p, f) {
  const did = String(f.x_did || "").split("\n").map((x) => x.replace(/^[-•*\s]+/, "").trim()).filter(Boolean);
  if (f.x_role?.trim()) p.experience = [{ role: f.x_role.trim(), company: (f.x_company || "").trim(), location: "", start: "", end: "", bullets: did, hidden: [] }];
  if (f.x_school?.trim()) p.education = [{ degree: f.x_school.trim(), school: "", start: "", end: "" }];
  if (f.x_english) p.languages = [{ name: "English", level: f.x_english }, ...(p.languages || []).filter((l) => !/^english$/i.test(l.name))];
  return p;
}

// Indicar a um amigo: só o endereço do site, sem código e sem rastreio.
export const SHARE_TEXT = "Estou usando o StampWise para me candidatar a vagas na Irlanda. É grátis:";
export function bindShareApp(toast, root = document) {
  root.querySelectorAll("[data-shareapp]").forEach((b) => (b.onclick = async () => {
    const url = location.origin + location.pathname;
    if (navigator.share) { try { await navigator.share({ title: "StampWise", text: SHARE_TEXT, url }); } catch { /* a pessoa fechou */ } return; }
    try { await navigator.clipboard.writeText(`${SHARE_TEXT} ${url}`); toast("Link copiado. Cole no WhatsApp ou onde quiser."); } catch { toast(url); }
  }));
}

// Pontos do perfil escritos em português: rascunho em inglês feito aqui (src/jobtext.js, sem IA, sem fatos novos).
// Nada entra no CV sem a pessoa aceitar. "Deixar de fora" tira o ponto do perfil.
export async function ptDraftsPanel(host, { onChange, D } = {}) {
  const { E, state, busy, saveProfile, toast, pl } = D;
  if (!E.draftEnglishBullets || !state.profile) return 0;
  const drafts = E.draftEnglishBullets(state.profile);
  if (!drafts.length) { host.innerHTML = ""; return 0; }
  const item = (d, i) => `<li class="ptd" data-path="${esc(d.path)}">
      <div class="tiny muted">${esc([d.role, d.company].filter(Boolean).join(" · ") || "Experiência")}</div>
      <p class="ptd-pt" lang="pt-BR"><span class="tiny muted">Seu texto:</span> ${esc(d.pt)}</p>
      <label class="tiny muted" for="ptd-${i}">Em inglês, para o CV</label>
      <textarea id="ptd-${i}" lang="en-GB" rows="2" readonly placeholder="Escreva em inglês">${esc(d.en || "")}</textarea>
      ${d.en == null ? `<p class="tiny ptd-warn">Não deu para traduzir com segurança. Escreva você, só com o que é verdade.</p>` : d.confidence < 0.8 ? `<p class="tiny ptd-warn">Confira antes de aceitar.</p>` : ""}
      ${d.unknown?.length ? `<p class="tiny ptd-warn">Ficou sem tradução: ${d.unknown.map(esc).join(", ")}. Complete você.</p>` : ""}
      <div class="row gap-6 mt-8"><button type="button" class="btn sm primary" data-ptok>${icon("check")} Aceitar</button><button type="button" class="btn sm" data-ptedit>${icon("edit")} Editar</button><button type="button" class="btn sm ghost danger" data-ptout title="Tira este ponto do seu perfil">Deixar de fora</button></div>
    </li>`;
  host.innerHTML = `<div class="ptdrafts card" role="region" aria-label="Rascunho em inglês">
    <h3 class="mx-0 mt-0 mb-4">${pl(drafts.length, "ponto em português", "pontos em português")}</h3>
    <p class="small muted mx-0 mt-0 mb-12">Fizemos um rascunho em inglês de cada um, sem acrescentar nada. Confira, ajuste se precisar e aceite. Só o que você aceitar entra no CV.</p>
    ${drafts.filter((d) => d.en).length > 1 ? `<div class="row ptd-all"><button type="button" class="btn sm" data-ptall>${icon("check")} Aceitar todos os rascunhos</button></div>` : ""}
    <ol class="ptd-list">${drafts.map(item).join("")}</ol><p class="small" id="ptd-end" hidden></p></div>`;
  const left = () => host.querySelectorAll(".ptd:not(.done)").length;
  const finish = () => { const end = host.querySelector("#ptd-end"); if (!left() && end) { end.hidden = false; end.textContent = "Pronto. Nenhum ponto em português ficou no perfil."; } onChange?.(left()); };
  // "Aceitar todos": um toque para os rascunhos completos; os que pedem a pessoa (sem tradução, partes entre [ ]) ficam abertos.
  host.querySelector("[data-ptall]")?.addEventListener("click", async (e) => {
    const lis = [...host.querySelectorAll(".ptd:not(.done)")], ok = [];
    for (const li of lis) {
      const path = li.dataset.path, en = li.querySelector("textarea").value.trim();
      if (!en) continue;
      const before = getPath(state.profile, path), v = getPath(E.applyDrafts(state.profile, [{ path, en }]), path);
      if (v && v !== before) { setPath(state.profile, path, v); ok.push(li); }
    }
    if (!ok.length) return toast("Nenhum rascunho pronto para aceitar. Complete em inglês e aceite um por um.", true);
    await busy(e.currentTarget, saveProfile);
    for (const li of ok) { li.classList.add("done"); li.querySelector("textarea").readOnly = true; li.querySelector(".row").innerHTML = `<span class="tag ok">${icon("check")} Entrou no perfil</span>`; }
    if (!left()) e.currentTarget.closest(".row")?.remove();
    finish();
  });
  host.querySelector(".ptd-list").addEventListener("click", async (e) => {
    const li = e.target.closest(".ptd"), b = e.target.closest("button");
    if (!li || !b || li.classList.contains("done")) return;
    const path = li.dataset.path, ta = li.querySelector("textarea");
    // Aviso no próprio item (não some sozinho e não cobre a tela como um toast).
    const say = (msg) => { let m = li.querySelector(".ptd-err"); if (!m) { m = Object.assign(document.createElement("p"), { className: "tiny ptd-err" }); m.setAttribute("role", "alert"); ta.after(m); } m.textContent = msg; ta.readOnly = false; ta.focus(); };
    li.querySelector(".ptd-err")?.remove();
    if (b.matches("[data-ptedit]")) { ta.readOnly = false; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return; }
    if (b.matches("[data-ptok]")) {
      const en = ta.value.trim();
      if (!en) return say("Escreva o texto em inglês antes de aceitar.");
      const before = getPath(state.profile, path), v = getPath(E.applyDrafts(state.profile, [{ path, en }]), path);
      if (!v || v === before) return say("Ainda tem português ou partes entre [ ]. Complete em inglês e aceite de novo.");
      setPath(state.profile, path, v);
    } else if (b.matches("[data-ptout]")) {
      const ks = path.split("."), k = +ks.pop(), parent = ks.join("."), list = getPath(state.profile, parent);
      if (!Array.isArray(list)) return;
      list.splice(k, 1);
      host.querySelectorAll(".ptd").forEach((x) => { const xs = x.dataset.path.split("."), xk = +xs.pop(); if (xs.join(".") === parent && xk > k) x.dataset.path = `${parent}.${xk - 1}`; });
    } else return;
    await busy(b, saveProfile);
    // Campo do perfil aberto na tela (aba Experiências) mostra o texto novo, para não voltar o português ao digitar.
    const par = path.split(".").slice(0, -1).join(".");
    document.querySelectorAll(`[data-lines="${CSS.escape(par)}"]`).forEach((t) => (t.value = (getPath(state.profile, par) || []).map((x) => (typeof x === "string" ? x : x?.text || "")).join("\n")));
    li.classList.add("done"); ta.readOnly = true;
    li.querySelector(".row").innerHTML = `<span class="tag ok">${icon("check")} ${b.matches("[data-ptout]") ? "Deixado de fora" : "Entrou no perfil"}</span>`;
    const next = host.querySelector(".ptd:not(.done) [data-ptok]");
    (next || host.querySelector("#ptd-end"))?.focus?.();
    finish();
  });
  return drafts.length;
}

// 1º CV com pontos em português (QA-12): antes de qualquer envio, o rascunho em inglês para aceitar aqui mesmo.
// Aceitou tudo: o CV desta vaga é gerado de novo e a tela volta ao normal.
export function frFixPt(got, box, D) {
  const { $, api, busy, toast, fail, openApplication, frActs } = D;
  box.innerHTML = `<div class="callout warn">${icon("bulb")}<div><b>Falta um passo para este CV sair.</b> Alguns pontos do seu perfil estão em português, e o CV vai em inglês. Fizemos um rascunho em inglês, sem acrescentar nada: confira e aceite.</div></div>
    <div class="row"><button class="btn primary lg" id="fr-fixpt">${icon("edit")} Ver o rascunho em inglês</button><button class="btn lg" id="fr-open">${icon("eye")} Ver o CV</button></div><div class="ptd-host" id="fr-ptd"></div>`;
  $("#fr-open").onclick = () => openApplication(got.a.id);
  $("#fr-fixpt").onclick = async (e) => {
    e.currentTarget.disabled = true;
    const n = await ptDraftsPanel($("#fr-ptd"), { D, onChange: (left) => { if (!left) redo(); } }).catch((err) => { fail(err); return -1; });
    if (n === 0) redo();
    $("#fr-ptd textarea, #fr-ptd button")?.focus();
  };
  const redo = () => busy($("#fr-fixpt"), async () => {
    await api(`/api/jobs/${got.job.id}/prepare`, { method: "POST" });
    got.a = await api(`/api/applications/${got.a.id}`);
    if (got.a.cv_data?.needs_fix) { toast("Ainda há texto em português no perfil. Abra o CV para ver onde.", true); return; }
    toast("CV gerado de novo, todo em inglês.");
    const small = $("#fr-cv .fr-cvcard small"); if (small) small.textContent = "Seu primeiro CV, feito para esta vaga";
    frActs(got);
  });
}
