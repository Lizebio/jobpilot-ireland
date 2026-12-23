// Na página da vaga: preenche o formulário com o perfil, a carta e o CV do StampWise, ou captura a vaga.
// Nunca clica em "Enviar": a pessoa confere e envia.
(() => {
  if (globalThis.__swPage) return;
  const SW = globalThis.SW;
  const PENDING_MAX_AGE = 2 * 60 * 60e3;
  const state = { profile: null, pending: null, mine: new WeakMap(), report: null, dismissed: false, lastUrl: location.href };

  // ---------- descobrir o que cada campo pede ----------
  const norm = (s) => String(s || "").toLowerCase().replace(/[_[\]]+/g, " ").replace(/\s+/g, " ").trim();
  // Formulários montados com componentes (SmartRecruiters): os campos ficam dentro de shadow roots abertos.
  const rootOf = (el) => { const r = el.getRootNode?.(); return r && r.querySelector ? r : document; };
  const deepAll = (sel, root = document, out = []) => {
    out.push(...root.querySelectorAll(sel));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) deepAll(sel, el.shadowRoot, out);
    return out;
  };
  function labelOf(el) {
    const parts = [];
    const root = rootOf(el);
    if (el.id) { try { const l = root.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) parts.push(l.textContent); } catch { /* id estranho */ } }
    const wrap = el.closest("label"); if (wrap) parts.push(wrap.textContent);
    (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).forEach((id) => parts.push((root.getElementById?.(id) || document.getElementById(id))?.textContent || ""));
    parts.push(el.getAttribute("aria-label"), el.placeholder, el.name, el.id, el.getAttribute("autocomplete"), el.getAttribute("data-automation-id"), el.getAttribute("data-qa"));
    if (parts.filter(Boolean).join("").length < 3 || el.type === "file" || el.type === "radio" || el.type === "checkbox" || el.tagName === "TEXTAREA") {
      let c = el.parentElement;
      for (let i = 0; i < 5 && c; i++, c = c.parentElement) {
        const l = c.querySelector(":scope > label, :scope > legend, :scope > .application-label, :scope > [class*='label' i], :scope > [class*='question' i]");
        if (l && !l.contains(el)) { parts.push(l.textContent); break; }
      }
    }
    return norm(parts.filter(Boolean).join(" | "));
  }
  const visible = (el) => el.type === "file" || el.getClientRects().length > 0;
  const fields = () => deepAll("input, textarea, select").filter((el) =>
    !el.disabled && !el.readOnly && !["hidden", "submit", "button", "image", "reset", "password", "search"].includes(el.type) && visible(el));

  // ---------- respostas a partir do perfil ----------
  // Pode trabalhar sem patrocínio hoje (o mesmo do app). Stamp 1G e Stamp 2 também, com regras: o app trata os detalhes.
  const CAN_WORK = ["irish", "eu", "stamp4", "stamp1g", "stamp2"];
  const NO_SPONSOR = ["irish", "eu", "stamp4"]; // nunca vai precisar de patrocínio
  function rules(P, pend) {
    const [first, ...rest] = String(P.name || "").trim().split(/\s+/);
    const exp = P.experience?.[0] || {};
    return [
      // O que só a pessoa deve responder: fica em branco (e destacado se for obrigatório).
      ["skip", (d) => /captcha|referr?al code|salary|pay expect|compensation|notice period|start date|available from|date of birth|\bdob\b|gender|ethnic|race\b|veteran|disabilit|pronoun|sexual|religio|criminal|conviction|how did you hear|source/.test(d)],
      ["first", (d, el) => el.autocomplete === "given-name" || /first.?name|given.?name|forename|\bfname\b|legal first/.test(d), first],
      ["last", (d, el) => el.autocomplete === "family-name" || /last.?name|surname|family.?name|\blname\b/.test(d), rest.join(" ")],
      ["email", (d, el) => el.type === "email" || /e-?mail/.test(d), P.email],
      ["phone", (d, el) => (el.type === "tel" || /phone|mobile|telephone|contact number/.test(d)) && !/code|type|extension/.test(d), P.phone],
      ["linkedin", (d) => /linked.?in/.test(d), P.linkedin],
      ["github", (d) => /github/.test(d), P.github],
      ["website", (d) => /website|portfolio|personal (site|url|page)|other (url|link)/.test(d), P.website || P.github],
      ["name", (d) => /full.?name|^name\b|your name|\bname\b/.test(d) && !/company|employer|school|university|reference|manager|recruiter|user ?name|file|preferred|nick/.test(d), P.name],
      ["city", (d) => /\bcity\b|\blocation\b|\btown\b|where .*based|current address|address line/.test(d) && !/relocat|prefer|willing|country/.test(d), P.location],
      ["country", (d) => /\bcountry\b/.test(d) && !/code|phone|citizen|national/.test(d), "Ireland"],
      ["company", (d) => /current (company|employer)|most recent (company|employer)|present employer/.test(d), exp.company],
      ["title", (d) => /current (job )?title|current role|current position|most recent (job )?title/.test(d), exp.role],
      ["sponsor", (d) => /(require|need).{0,40}(sponsor|visa|work permit)|sponsorship/.test(d), NO_SPONSOR.includes(P.visa) ? "no" : null],
      ["authorized", (d) => /(authori[sz]ed|right|eligible|legally (able|entitled|permitted)|permission).{0,40}work/.test(d), CAN_WORK.includes(P.visa) ? "yes" : null],
      ["letter", (d, el) => el.tagName === "TEXTAREA" && /cover.?letter|motivation|why (do )?you want|why .{0,30}(join|work here|interested|this role)|additional information|message to (the )?(hiring|recruit)/.test(d), pend?.letter],
    ];
  }

  // Campos controlados por React/Vue: muda pelo setter nativo e avisa a página.
  function setValue(el, v) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    for (const t of ["input", "change", "blur"]) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
  }
  function chooseOption(sel, want) {
    const w = norm(want);
    const opt = [...sel.options].find((o) => norm(o.textContent) === w || norm(o.value) === w)
      || [...sel.options].find((o) => w.length > 2 && norm(o.textContent).startsWith(w))
      || (w === "yes" || w === "no" ? [...sel.options].find((o) => new RegExp(`^${w}\\b`).test(norm(o.textContent))) : null);
    if (!opt || sel.value === opt.value) return Boolean(opt);
    setValue(sel, opt.value); return true;
  }
  function chooseRadio(el, want) {
    const group = el.name ? [...rootOf(el).querySelectorAll(`input[type=radio][name="${CSS.escape(el.name)}"]`)] : [el];
    if (group.some((r) => r.checked)) return true;
    const pick = group.find((r) => new RegExp(`^${want}\\b`).test(norm((r.closest("label")?.textContent) || rootOf(r).querySelector(`label[for="${CSS.escape(r.id || "x")}"]`)?.textContent || r.value)));
    if (!pick) return false;
    pick.click(); return true;
  }
  function attach(input, b64, name) {
    if (!b64 || input.files?.length) return Boolean(input.files?.length);
    try {
      const dt = new DataTransfer();
      dt.items.add(new File([SW.b64ToBytes(b64)], name, { type: "application/pdf" }));
      input.files = dt.files;
      for (const t of ["input", "change"]) input.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
      return true;
    } catch { return false; }
  }
  const required = (el) => el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test((rootOf(el).querySelector(`label[for="${CSS.escape(el.id || "x")}"]`)?.textContent || "").trim());
  const mark = (el, ok) => { el.style.outline = ok ? "2px solid rgba(29,84,57,.55)" : "2px solid #e9b949"; el.style.outlineOffset = "2px"; };

  function fill() {
    const P = state.profile || {}, pend = state.pending;
    const R = rules(P, pend);
    const done = [], attention = [], files = [];
    const fs = fields();
    for (const el of fs) {
      const d = labelOf(el);
      if (el.type === "file") {
        if (/cover/.test(d)) { if (attach(el, pend?.coverPdf, pend?.coverName)) { files.push("carta"); mark(el, true); } }
        else if (/resume|\bcv\b|curriculum|attach/.test(d) || fs.filter((x) => x.type === "file").length === 1) { if (attach(el, pend?.cv, pend?.cvName)) { files.push("CV"); mark(el, true); } }
        continue;
      }
      if (el.type === "checkbox") continue; // termos e consentimentos: sempre a pessoa
      const rule = R.find(([, test]) => test(d, el));
      if (!rule || rule[0] === "skip" || rule[2] == null || rule[2] === "") {
        const empty = el.type === "radio" ? !rootOf(el).querySelector(`input[type=radio][name="${CSS.escape(el.name || "x")}"]:checked`) : !el.value;
        if (required(el) && empty) { mark(el, false); attention.push(d.split("|")[0].trim().slice(0, 60)); }
        continue;
      }
      const [key, , val] = rule;
      let ok = false;
      if (el.type === "radio") ok = chooseRadio(el, val);
      else if (el.tagName === "SELECT") ok = el.value && el.selectedIndex > 0 ? true : chooseOption(el, val);
      else if (!el.value) { if (["sponsor", "authorized"].includes(key)) continue; setValue(el, val); state.mine.set(el, val); ok = true; }
      else ok = true; // já tinha valor (digitado pela pessoa ou por nós): não mexe
      if (ok) { mark(el, true); if (!done.includes(key)) done.push(key); }
    }
    state.report = { done, attention: [...new Set(attention)], files: [...new Set(files)] };
    render();
    return state.report;
  }

  // ---------- painel ----------
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;z-index:2147483646;right:18px;bottom:18px";
  const root = host.attachShadow({ mode: "open" });
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const CSS_ = `:host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
    .card{width:320px;background:#f4f1ea;color:#17160f;border:1px solid #d8d0bd;border-radius:18px;box-shadow:0 18px 50px -12px rgba(18,56,38,.45);padding:16px 16px 14px;font-size:13.5px;line-height:1.45}
    .head{display:flex;align-items:center;gap:8px;margin-bottom:8px}.logo{width:26px;height:26px;border-radius:6px;background:#123826;display:grid;place-items:center;color:#e9b949;font-weight:800;font-size:14px}
    b.brand{font-size:15px}.brand span{color:#1d5439}.x{margin-left:auto;border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#6b675b;padding:2px 6px;border-radius:8px}.x:hover{background:#e9e3d6}
    .job{color:#4f4c43;font-size:12.5px;margin:0 0 8px}.line{display:flex;gap:8px;margin:5px 0}.ok{color:#1d5439;font-weight:700}.warn{color:#8a6410;font-weight:700}
    .btns{display:flex;gap:8px;margin-top:12px}button.b{flex:1;border:0;border-radius:12px;padding:10px 12px;font-weight:700;font-size:13.5px;cursor:pointer;background:#1d5439;color:#f4f1ea}
    button.b.ghost{background:#e9e3d6;color:#17160f}button.b:focus-visible,.x:focus-visible{outline:2px solid #e9b949;outline-offset:2px}.foot{font-size:11.5px;color:#6b675b;margin-top:10px}
    .pill{border:0;border-radius:999px;padding:11px 16px;background:#123826;color:#f4f1ea;font-weight:700;font-size:13.5px;cursor:pointer;box-shadow:0 12px 30px -10px rgba(18,56,38,.6);display:flex;gap:8px;align-items:center}.pill i{font-style:normal;color:#e9b949}`;
  const LABEL = { first: "nome", last: "sobrenome", name: "nome", email: "e-mail", phone: "telefone", linkedin: "LinkedIn", github: "GitHub", website: "site", city: "cidade", country: "país", company: "empresa atual", title: "cargo atual", letter: "carta", sponsor: "patrocínio de visto", authorized: "direito de trabalhar" };

  function hasForm() { return fields().filter((el) => el.type === "file" || el.type === "email" || /name|e-?mail|phone/.test(labelOf(el))).length >= 2; }
  function render() {
    if (state.dismissed) { host.remove(); return; }
    const form = hasForm(), job = !form ? SW.extractJob() : null;
    const pend = state.pending;
    let html;
    if (!form && !(job && job.found)) { host.remove(); return; }
    if (!form) {
      html = `<button class="pill" id="cap"><i>✓</i> Capturar vaga no StampWise</button>`;
    } else if (!state.profile) {
      html = `<div class="card"><div class="head"><span class="logo">✓</span><b class="brand">Stamp<span>Wise</span></b><button class="x" id="x" aria-label="Fechar">×</button></div>
        <p style="margin:0">Abra o StampWise uma vez, já com a sua conta, para a extensão aprender o seu perfil.</p>
        <div class="btns"><button class="b" id="app">Abrir o StampWise</button></div></div>`;
    } else {
      const r = state.report;
      html = `<div class="card" role="region" aria-label="StampWise"><div class="head"><span class="logo">✓</span><b class="brand">Stamp<span>Wise</span></b><button class="x" id="x" aria-label="Fechar">×</button></div>
        ${pend ? `<p class="job">${esc(pend.title)}${pend.company ? ` · ${esc(pend.company)}` : ""}</p>` : ""}
        ${r ? `${r.done.length ? `<div class="line"><span class="ok">✓</span><span>Preenchido: ${esc(r.done.map((k) => LABEL[k] || k).join(", "))}</span></div>` : ""}
          ${r.files.length ? `<div class="line"><span class="ok">✓</span><span>${esc(r.files.join(" e "))} em PDF anexado${r.files.length > 1 ? "s" : ""}</span></div>` : pend?.cv ? "" : `<div class="line"><span class="warn">!</span><span>Para anexar o CV sob medida, abra a vaga pelo StampWise (botão “Preencher com a extensão”).</span></div>`}
          ${r.attention.length ? `<div class="line"><span class="warn">!</span><span>${r.attention.length} pergunta${r.attention.length > 1 ? "s" : ""} para você, destacada${r.attention.length > 1 ? "s" : ""} em amarelo.</span></div>` : ""}`
        : `<p style="margin:0">Preencher este formulário com o seu perfil${pend?.cv ? ", a carta e o CV desta vaga" : ""}?</p>`}
        <div class="btns"><button class="b" id="fill">${r ? "Preencher de novo" : "Preencher"}</button></div>
        <div class="foot">Confira tudo e clique em Enviar no formulário. O StampWise nunca envia sem você.</div></div>`;
    }
    const sig = html.length + html.slice(0, 400) + JSON.stringify(state.report);
    if (sig === state.sig && host.isConnected) return;
    state.sig = sig;
    root.innerHTML = `<style>${CSS_}</style>${html}`;
    if (!host.isConnected) document.documentElement.appendChild(host);
    root.getElementById("x")?.addEventListener("click", () => { state.dismissed = true; host.remove(); });
    root.getElementById("fill")?.addEventListener("click", () => fill());
    root.getElementById("app")?.addEventListener("click", () => chrome.runtime.sendMessage({ type: "open-app" }));
    root.getElementById("cap")?.addEventListener("click", async (e) => {
      e.target.textContent = "Capturando…";
      const res = await chrome.runtime.sendMessage({ type: "captured", job: SW.extractJob() });
      e.target.textContent = res?.ok ? "Vaga enviada para o StampWise ✓" : "Não deu para capturar";
    });
  }

  // ---------- dados ----------
  const fresh = (p) => p && Date.now() - p.at < PENDING_MAX_AGE;
  const sameSite = (p) => { try { const u = new URL(p.url); return u.hostname === location.hostname; } catch { return false; } };
  async function load() {
    const { profile, pending } = await chrome.storage.local.get(["profile", "pending"]);
    state.profile = profile || null;
    state.pending = fresh(pending) && sameSite(pending) ? pending : null;
  }
  async function start() {
    // Aba aberta pela fila de envio: quem cuida é o runner.js.
    if (await globalThis.__swRunner) return;
    await load();
    // Abriu pelo botão do StampWise: preenche sozinho.
    if (state.pending && state.profile && hasForm()) fill(); else render();
  }
  chrome.storage.onChanged.addListener(async (ch, area) => {
    if (area !== "local" || (!ch.pending && !ch.profile)) return;
    if (await globalThis.__swRunner) return;
    const hadPending = Boolean(state.pending);
    await load();
    if (state.pending && !hadPending && state.profile && hasForm()) fill(); else render();
  });
  // Formulários de várias etapas (Workday, Ashby…) e páginas que mudam sem recarregar (LinkedIn).
  let t = null;
  new MutationObserver(async () => {
    if (await globalThis.__swRunner) return;
    clearTimeout(t);
    t = setTimeout(() => {
      if (location.href !== state.lastUrl) { state.lastUrl = location.href; state.report = null; state.dismissed = false; }
      if (state.report && state.pending && hasForm()) {
        const before = state.report.done.length + state.report.files.length;
        const r = fill();
        if (r.done.length + r.files.length === before) render();
      } else if (!host.isConnected || !state.report) render();
    }, 700);
  }).observe(document.documentElement, { childList: true, subtree: true });

  globalThis.__swPage = { fill: async () => { state.dismissed = false; await load(); if (!state.profile) return render(), { error: "noprofile" }; return fill(); }, extract: () => SW.extractJob() };
  start();
})();
