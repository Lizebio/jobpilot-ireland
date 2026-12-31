// Na página da vaga: preenche o formulário com o perfil, a carta e o CV do StampWise, ou captura a vaga.
// Nunca clica em "Enviar": a pessoa confere e envia.
(() => {
  if (globalThis.__swPage) return;
  const SW = globalThis.SW;
  const PENDING_MAX_AGE = 2 * 60 * 60e3;
  const state = { profile: null, pending: null, mine: new WeakMap(), busy: new WeakSet(), tasks: [], report: null, dismissed: false, lastUrl: location.href, kitDone: new WeakSet(), step: 1 };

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
    if (el.getAttribute("aria-label")) parts.push(el.getAttribute("aria-label"));
    const own = parts.some((x) => String(x || "").trim()); // tem rótulo de verdade (não só placeholder ou nome técnico)
    parts.push(el.placeholder, el.name, el.id, el.getAttribute("autocomplete"), el.getAttribute("data-automation-id"), el.getAttribute("data-qa"));
    // Sem rótulo próprio (Ashby: lista de local só com "Start typing..."), o título fica no bloco da pergunta.
    if (!own || el.type === "file" || el.type === "radio" || el.type === "checkbox" || el.tagName === "TEXTAREA") {
      let c = el.parentElement;
      for (let i = 0; i < 5 && c; i++, c = c.parentElement) {
        const l = c.querySelector(":scope > label, :scope > legend, :scope > .application-label, :scope > [class*='label' i], :scope > [class*='question' i]");
        if (l && !l.contains(el)) { parts.push(l.textContent); break; }
      }
    }
    return norm(parts.filter(Boolean).join(" | "));
  }
  // Campo de texto precisa estar de fato à vista: um site pode esconder campos (fora da tela, opacidade 0, 1px) para
  // colher telefone e endereço. Caixinhas e seletores costumam ser escondidos de propósito pelo próprio design do
  // formulário (o rótulo é o que aparece), então para eles basta existir na página.
  const seen = (el) => {
    const r = el.getBoundingClientRect(), d = document.documentElement;
    if (r.width < 4 || r.height < 4) return false;
    if (r.right < 0 || r.bottom < -d.scrollHeight || r.left > Math.max(d.scrollWidth, innerWidth)) return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement || n.getRootNode?.().host) {
      const cs = getComputedStyle(n);
      if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.1) return false;
    }
    return true;
  };
  const visible = (el) => el.type === "file" || (el.getClientRects().length > 0 && (["checkbox", "radio"].includes(el.type) || el.tagName === "SELECT" || seen(el)));
  const fields = () => deepAll("input, textarea, select").filter((el) =>
    !el.disabled && !el.readOnly && !["hidden", "submit", "button", "image", "reset", "password", "search"].includes(el.type) && visible(el));

  // ---------- respostas a partir do perfil ----------
  // Pode trabalhar sem patrocínio hoje (o mesmo do app). Stamp 1G e Stamp 2 também, com regras: o app trata os detalhes.
  const CAN_WORK = ["irish", "eu", "stamp4", "stamp1g", "stamp2"];
  const NO_SPONSOR = ["irish", "eu", "stamp4"]; // nunca vai precisar de patrocínio
  function rules(P, pend, hasLast = false) {
    const [first, ...rest] = String(P.name || "").trim().split(/\s+/);
    const exp = P.experience?.[0] || {};
    return [
      // O que só a pessoa deve responder: fica em branco (e destacado se for obrigatório).
      // Formulário traduzido pelo idioma do navegador (pt, es, fr, de): os mesmos campos com outros nomes.
      ["skip", (d) => /captcha|referr?al code|salary|pay expect|compensation|notice period|start date|earliest date|available from|date of birth|\bdob\b|gender|ethnic|race\b|veteran|disabilit|pronoun|sexual|religio|criminal|conviction|how did you hear|source|sal[aá]ri|pretens[aã]o|salaire|gehalt|nascimento|nacimiento|naissance|geburt|g[eê]nero|sexo|etnia|defici[eê]ncia|discapacidad|como (voc[eê] )?(soube|conheceu)|c[oó]mo (te )?enteraste/.test(d)],
      ["first", (d, el) => el.autocomplete === "given-name" || /first.?name|given.?name|forename|\bfname\b|legal first|primeiro nome|pr[eé]nom|vorname|nombre de pila/.test(d) || (hasLast && /^(nome|nombre|name)\b(?! completo)/.test(d)), first],
      ["last", (d, el) => el.autocomplete === "family-name" || /last.?name|surname|family.?name|\blname\b|sobrenome|apellido|nom de famille|nachname|cognome/.test(d), rest.join(" ")],
      ["email", (d, el) => el.type === "email" || /e-?mail|correo|courriel/.test(d), P.email],
      ["phone", (d, el) => (el.type === "tel" || /phone|mobile|telephone|contact number|telefone|tel[eé]fono|t[eé]l[eé]phone|telefon|celular|handy/.test(d)) && !/code|type|extension|c[oó]digo/.test(d), P.phone],
      ["linkedin", (d) => /linked.?in/.test(d), P.linkedin],
      ["github", (d) => /github/.test(d), P.github],
      ["website", (d) => /website|portfolio|personal (site|url|page)|other (url|link)/.test(d), P.website || P.github],
      ["name", (d) => /full.?name|^name\b|your name|\bname\b|nome completo|nombre completo|nom complet|vollst[aä]ndiger name|^nome\b|^nombre\b/.test(d) && !/company|employer|school|university|reference|manager|recruiter|user ?name|file|preferred|nick|empresa|escola|universidad/.test(d), P.name],
      ["city", (d) => /\bcity\b|\blocation\b|\btown\b|where .*based|current address|address line|cidade|ciudad|\bville\b|\bstadt\b|\bwohnort\b|localiza[cç][aã]o|ubicaci[oó]n/.test(d) && !/relocat|prefer|willing|country|pa[ií]s|work|authori|sponsor|visa|eligible|remote|onsite|office|trabalh|trabaj/.test(d), P.location],
      ["country", (d) => /\bcountry\b|\bpa[ií]s\b|\bpays\b|\bland\b/.test(d) && !/code|phone|citizen|national|c[oó]digo|telefon|work|authori|sponsor|visa|eligible|right|relocat|trabalh|trabaj/.test(d), "Ireland"],
      ["company", (d) => /current (company|employer)|most recent (company|employer)|present employer/.test(d), exp.company],
      ["title", (d) => /current (job )?title|current role|current position|most recent (job )?title/.test(d), exp.role],
      ["sponsor", (d) => /(require|need).{0,40}(sponsor|visa|work permit)|sponsorship/.test(d), NO_SPONSOR.includes(P.visa) ? "no" : null],
      // "Agora e no futuro": Stamp 2 e 1G têm prazo, então só responde sozinho quem nunca vai precisar de visto.
      ["authorized", (d) => /(authori[sz]ed|right|eligible|legally (able|entitled|permitted)|permission).{0,40}work/.test(d) && /future|futuro|avenir|zukunft/.test(d), NO_SPONSOR.includes(P.visa) ? "yes" : null],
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
  // Lista de sugestões (local do Ashby, Greenhouse): digita a cidade e escolhe a opção da Irlanda. Sem opção da Irlanda, não escolhe nada.
  const isList = (el) => el.getAttribute("role") === "combobox" || el.getAttribute("aria-autocomplete") === "list";
  const hasPick = (el) => Boolean(el.closest(".select-shell, .select, [class*=container]")?.querySelector("[class*=single-value], [class*=singleValue], [class*=multi-value]"));
  async function pickList(el, key, val, done) {
    const city = String(val || "").split(",")[0].replace(/\s+\d+\w?$/, "").trim();
    const [typed, want] = key === "city" ? [city, (o) => /ireland|irlanda|irlande|irland/i.test(o.textContent) && norm(o.textContent).includes(norm(city))]
      : key === "country" ? [val, (o) => norm(o.textContent) === norm(val)]
        : ["sponsor", "authorized"].includes(key) ? [val, (o) => new RegExp(`^${val}\\b`).test(norm(o.textContent))]
          : [val, (o) => norm(o.textContent) === norm(val)];
    if (!typed) return false;
    state.busy.add(el);
    try {
      // Toque de verdade no campo (a lista do Greenhouse novo não abre só com "mousedown"), depois digita para filtrar.
      el.focus();
      for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) el.dispatchEvent(new (t.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, composed: true, button: 0, view: window }));
      setValue(el, String(typed).slice(0, 40));
      const box = el.closest("[data-field-path], .select, .field, fieldset") || el.parentElement;
      let opt = null;
      for (let i = 0; i < 40 && !opt; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const lb = el.getAttribute("aria-controls") && document.getElementById(el.getAttribute("aria-controls"));
        opt = [...(lb || box).querySelectorAll("[role=option]")].find(want); // só a lista deste campo
      }
      if (!opt) { setValue(el, ""); el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); mark(el, false); return false; } // texto solto não vale
      opt.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); opt.click();
      await new Promise((r) => setTimeout(r, 200));
      mark(el, true);
      if (!done.includes(key)) done.push(key);
      render();
      return true;
    } finally { state.busy.delete(el); }
  }
  const yesNoGroups = () => deepAll(".ashby-application-form-input-yesno, [role=group]").filter((g) => {
    const bs = [...g.querySelectorAll(":scope > button")];
    return bs.length === 2 && bs.every((b) => /^(yes|no)$/.test(norm(b.dataset.option || b.textContent))) && visible(bs[0]);
  });
  const questionOf = (g) => (g.closest("[data-field-path], fieldset, .field, [class*=question]")?.querySelector("label, legend, [class*=title]")?.textContent || g.getAttribute("aria-label") || "");
  const isRequiredQ = (g) => { const t = g.closest("[data-field-path], fieldset, .field")?.querySelector("label, legend, [class*=title]"); return Boolean(t && (/_required_|required/.test(t.className) || /\*\s*$/.test(t.textContent.trim()))); };
  const mark = (el, ok) => { el.style.outline = ok ? "2px solid rgba(29,84,57,.55)" : "2px solid #e9b949"; el.style.outlineOffset = "2px"; };

  // ---------- perguntas da vaga pelo kit de respostas (formulários sem a lista oficial: SmartRecruiters, Workday…) ----------
  // O kit vem do app (respostas prontas + perfil). A mesma regra das vagas com lista oficial (SWOC.kitAnswer, de
  // src/oneclick.js): visto, sponsorship, aviso prévio, pretensão, "já trabalhou aqui?". Consentimento, diversidade e texto
  // livre ficam sempre para a pessoa.
  const kitOf = () => (globalThis.SWOC?.kitAnswer && (globalThis.__swKit || state.pending?.kit || state.profile?.kit)) || null;
  const OTHER_LIST = ".iti__country-list"; // lista de países do telefone (Greenhouse): nunca é a lista da pergunta
  const SKIP_TXT = (n) => n.nodeType === 1 && (/^(STYLE|SCRIPT|NOSCRIPT|SVG|SELECT|OPTION|TEXTAREA)$/i.test(n.tagName) || n === host
    || n.getAttribute?.("role") === "option" || n.getAttribute?.("role") === "listbox"
    || (n.tagName === "LABEL" && (n.querySelector("input[type=radio], input[type=checkbox]") || /^(radio|checkbox)$/.test(rootOf(n).getElementById?.(n.htmlFor)?.type || ""))));
  function deepText(n, out = []) {
    if (n.nodeType === 3) { out.push(n.nodeValue); return out; }
    if (SKIP_TXT(n)) return out;
    if (n.shadowRoot) deepText(n.shadowRoot, out);
    for (const c of n.childNodes || []) deepText(c, out);
    return out;
  }
  const cleanQ = (t) => String(t || "").replace(/\s+/g, " ").replace(/\b\d+\s*\/\s*\d+\b/g, " ").replace(/[*\s]+$/, "").trim();
  const up = (n) => n.parentElement || n.getRootNode?.().host || null;
  function questionFor(el) {
    const root = rootOf(el), byId = (id) => root.getElementById?.(id) || document.getElementById(id);
    const ids = (a) => (el.getAttribute(a) || "").split(/\s+/).filter(Boolean).map((id) => byId(id)?.textContent || "").join(" ");
    let t = "";
    if (el.type === "radio" || el.type === "checkbox") {
      t = el.closest("fieldset")?.querySelector("legend")?.textContent || "";
      const g = el.closest("[role=radiogroup], [role=group]");
      if (!t && g) t = g.getAttribute("aria-label") || (g.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => byId(id)?.textContent || "").join(" ");
    } else {
      if (el.id) { try { t = root.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent || ""; } catch { /* id estranho */ } }
      t ||= ids("aria-labelledby") || el.getAttribute("aria-label") || el.closest("label")?.textContent || "";
    }
    const raw = t;
    if (!cleanQ(t)) for (let n = up(el), i = 0; n && i < 6 && n !== document.body; n = up(n), i++) { t = deepText(n).join(" "); if (cleanQ(t).length > 3) break; }
    return { q: cleanQ(t).slice(0, 300), star: /\*\s*$/.test(String(raw || t).replace(/\b\d+\s*\/\s*\d+\b/g, "").trim()) };
  }
  const radioText = (r) => cleanQ((r.closest("label")?.textContent) || (r.id && rootOf(r).querySelector(`label[for="${CSS.escape(r.id)}"]`)?.textContent) || r.getAttribute("aria-label") || r.value);
  const radioGroup = (el) => (el.name ? [...rootOf(el).querySelectorAll(`input[type=radio][name="${CSS.escape(el.name)}"]`)] : [el]);
  // Lista com busca que não se apresenta como "combobox" (SmartRecruiters: campo com lupa que abre as opções).
  const comboish = (el) => el.tagName === "INPUT" && (isList(el) || el.getAttribute("aria-haspopup") === "listbox" || el.hasAttribute("aria-expanded")
    || [el.parentElement, el.parentElement?.parentElement, el.getRootNode?.().host].some((n) => n && /autocomplete|combo|select|dropdown|typeahead/i.test(`${n.tagName} ${typeof n.className === "string" ? n.className : ""}`)));
  function optionEls(el) {
    const lb = el.getAttribute("aria-controls") && (rootOf(el).getElementById?.(el.getAttribute("aria-controls")) || document.getElementById(el.getAttribute("aria-controls")));
    if (lb) return [...lb.querySelectorAll("[role=option]")];
    for (let n = el.parentElement || up(el), i = 0; n && i < 4; n = up(n), i++) {
      const o = [...n.querySelectorAll("[role=option]"), ...(n.shadowRoot ? n.shadowRoot.querySelectorAll("[role=option]") : [])].filter((x) => !x.closest(OTHER_LIST));
      if (o.length) return o;
    }
    const open = deepAll(`[role=listbox]:not(${OTHER_LIST})`).filter((m) => m.getClientRects().length && m.querySelector("[role=option]"));
    return open.length === 1 ? [...open[0].querySelectorAll("[role=option]")] : [];
  }
  const press = (el) => { for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) el.dispatchEvent(new (t.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, composed: true, button: 0, view: window })); };
  const wait = (fn, ms) => new Promise((res) => { const t0 = Date.now(); const go = () => { const v = fn(); if (v || Date.now() - t0 > ms) res(v); else setTimeout(go, 150); }; go(); });
  async function kitList(el, q, req, done, K) {
    state.busy.add(el);
    try {
      el.focus(); press(el);
      let opts = await wait(() => { const o = optionEls(el); return o.length ? o : null; }, 1500) || [];
      if (!opts.length) { // lista que só mostra opções ao digitar: digita a resposta e escolhe a opção igual
        const r0 = SWOC.kitAnswer(K, q, { required: req });
        if (!r0) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true })); return false; }
        setValue(el, String(r0.v).slice(0, 40));
        opts = await wait(() => { const o = optionEls(el); return o.length ? o : null; }, 3000) || [];
      }
      const r = opts.length && SWOC.kitAnswer(K, q, { options: opts.map((o) => cleanQ(o.textContent)), required: req });
      const o = r && opts.find((x) => cleanQ(x.textContent) === r.v);
      if (!o) {
        setValue(el, ""); el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
        if (req) { mark(el, false); if (state.report && !state.report.attention.includes(q.slice(0, 60))) state.report.attention.push(q.slice(0, 60)); }
        return false;
      }
      o.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true })); o.click();
      await new Promise((res) => setTimeout(res, 200));
      mark(el, true); done.push(r.k); state.kitDone.add(el); render();
      return true;
    } finally { state.busy.delete(el); }
  }
  // Responde pelo kit o campo que as regras do perfil não cobrem. true = respondido (ou na fila, para listas).
  function kitFill(el, done, seenRadio) {
    const K = kitOf();
    if (!K || el.type === "checkbox" || el.type === "file" || state.busy.has(el)) return false;
    if (el.type === "radio") {
      const g = radioGroup(el), key = el.name || el.id;
      if (seenRadio.has(key)) return true;
      seenRadio.add(key);
      if (g.some((x) => x.checked)) return true;
      const { q, star } = questionFor(el);
      const r = q && SWOC.kitAnswer(K, q, { options: g.map(radioText), required: star || g.some(required) });
      const pick = r && g.find((x) => radioText(x) === r.v);
      if (!pick) return false;
      pick.click(); mark(pick.closest("label") || pick, true); done.push(r.k);
      return true;
    }
    const { q, star } = questionFor(el), req = star || required(el);
    if (!q) return false;
    if (el.tagName === "SELECT") {
      if (el.selectedIndex > 0 && el.value) return true;
      const r = SWOC.kitAnswer(K, q, { options: [...el.options].filter((o) => o.value !== "").map((o) => cleanQ(o.textContent)), required: req });
      if (!r || !chooseOption(el, r.v)) return false;
      mark(el, true); done.push(r.k); return true;
    }
    if (comboish(el)) {
      if (hasPick(el) || state.kitDone.has(el)) return true;
      state.tasks.push(state.chain = (state.chain || Promise.resolve()).then(() => kitList(el, q, req, done, K)).catch(() => false));
      return true;
    }
    if (el.value) return true;
    const r = SWOC.kitAnswer(K, q, { required: req });
    if (!r) return false;
    const max = +el.getAttribute("maxlength") || 0;
    setValue(el, max > 0 ? String(r.v).slice(0, max) : String(r.v)); state.mine.set(el, r.v);
    mark(el, true); done.push(r.k);
    return true;
  }

  function fill() {
    const P = state.profile || {}, pend = state.pending;
    const fs = fields();
    const lastT = rules(P, pend).find(([k]) => k === "last")[1];
    const R = rules(P, pend, fs.some((el) => lastT(labelOf(el), el)));
    const done = [], attention = [], files = [], seenRadio = new Set();
    state.tasks = [];
    for (const el of fs) {
      const d = labelOf(el);
      if (el.type === "file") {
        if (el.closest("[class*=autofill]")) continue; // "Autofill from resume" (Ashby) reescreveria o formulário
        if (/cover/.test(d)) { if (attach(el, pend?.coverPdf, pend?.coverName)) { files.push("carta"); mark(el, true); } }
        // "Additional attachments" (página 2 do SmartRecruiters) não é o CV: o CV já foi na página 1.
        else if (/additional|other (doc|file)|supporting|photo|picture|portfolio/.test(d)) continue;
        else if (/resume|\bcv\b|curriculum|attach/.test(d) || (state.step === 1 && fs.filter((x) => x.type === "file").length === 1)) { if (attach(el, pend?.cv, pend?.cvName)) { files.push("CV"); mark(el, true); } }
        continue;
      }
      if (el.type === "checkbox") continue; // termos e consentimentos: sempre a pessoa
      const rule = R.find(([, test]) => test(d, el));
      if (!rule || rule[0] === "skip" || rule[2] == null || rule[2] === "" || (["sponsor", "authorized"].includes(rule[0]) && !isList(el) && el.tagName === "INPUT" && el.type !== "radio" && comboish(el))) {
        if (kitFill(el, done, seenRadio)) continue;
        const empty = el.type === "radio" ? !rootOf(el).querySelector(`input[type=radio][name="${CSS.escape(el.name || "x")}"]:checked`) : !el.value;
        // O nome da pergunta (não o rótulo da opção "Yes" do rádio), para a pessoa saber o que falta.
        if (required(el) && empty) { mark(el, false); attention.push((questionFor(el).q || d.split("|")[0].trim()).slice(0, 80)); }
        continue;
      }
      const [key, , val] = rule;
      let ok = false;
      if (el.type === "radio") ok = chooseRadio(el, val) || kitFill(el, done, seenRadio);
      else if (el.tagName === "SELECT") ok = el.value && el.selectedIndex > 0 ? true : chooseOption(el, val);
      else if (isList(el)) { // lista com busca (react-select do Greenhouse, local do Ashby): escolhe na lista, nunca deixa texto solto
        if (hasPick(el)) ok = true;
        else if (key === "country" && el.id === "country" && /^\+(?!353)/.test(String(P.phone || "").trim())) continue; // país do telefone: o do número
        // Uma lista por vez: o site fecha a lista aberta quando o foco vai para outra.
        else { if (!state.busy.has(el)) { state.busy.add(el); state.tasks.push(state.chain = (state.chain || Promise.resolve()).then(() => pickList(el, key, val, done)).catch(() => false)); } continue; }
      }
      else if (!el.value) { if (["sponsor", "authorized"].includes(key)) { kitFill(el, done, seenRadio); continue; } setValue(el, val); state.mine.set(el, val); ok = true; }
      else ok = true; // já tinha valor (digitado pela pessoa ou por nós): não mexe
      if (ok) { mark(el, true); if (!done.includes(key)) done.push(key); }
    }
    // Perguntas Sim/Não em botões (Ashby e outros): só visto e direito de trabalhar, pelo perfil. O resto é da pessoa.
    for (const g of yesNoGroups()) {
      const q = questionOf(g), d = norm(q);
      if (g.querySelector("button[aria-pressed=true]")) continue;
      const rule = R.find(([k, test]) => ["sponsor", "authorized"].includes(k) && test(d, g));
      const K = kitOf(), kr = !rule?.[2] && K ? SWOC.kitAnswer(K, cleanQ(q), { options: ["Yes", "No"], required: isRequiredQ(g) }) : null;
      const want = rule?.[2] || (kr && norm(kr.v));
      const b = want && [...g.querySelectorAll("button")].find((x) => norm(x.dataset.option || x.textContent) === want);
      if (b) { b.click(); mark(g, true); const k = rule?.[2] ? rule[0] : kr.k; if (!done.includes(k)) done.push(k); }
      else if (isRequiredQ(g)) { mark(g, false); attention.push(q.trim().slice(0, 60)); }
    }
    state.report = { done, attention: [...new Set(attention)], files: [...new Set(files)] };
    Promise.allSettled(state.tasks).then(() => { if (state.report) { state.report.done = [...new Set(done)]; render(); } });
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

  // Chaves do perfil pelo nome; perguntas da vaga respondidas pelo kit, pelo número.
  const doneText = (keys) => {
    const known = [...new Set(keys.filter((k) => LABEL[k]).map((k) => LABEL[k]))], other = new Set(keys.filter((k) => !LABEL[k])).size;
    return [...known, other ? `${other} pergunta${other > 1 ? "s" : ""} da vaga` : ""].filter(Boolean).join(", ");
  };
  // Formulário de várias páginas (SmartRecruiters: dados, perguntas, revisão): a pessoa toca em Next e a próxima é preenchida.
  const multiStep = () => state.step > 1 || location.hostname === "jobs.smartrecruiters.com";
  function hasForm() { return fields().filter((el) => el.type === "file" || el.type === "email" || /name|e-?mail|phone/.test(labelOf(el))).length >= 2; }
  function render() {
    if (state.dismissed) { host.remove(); return; }
    const form = hasForm() || (state.step > 1 && state.report && fields().length > 0), job = !form ? SW.extractJob() : null;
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
        ${r ? `${r.done.length ? `<div class="line"><span class="ok">✓</span><span>Preenchido: ${esc(doneText(r.done))}</span></div>` : ""}
          ${r.files.length ? `<div class="line"><span class="ok">✓</span><span>${esc(r.files.join(" e "))} em PDF anexado${r.files.length > 1 ? "s" : ""}</span></div>` : pend?.cv ? "" : `<div class="line"><span class="warn">!</span><span>Para anexar o CV sob medida, abra a vaga pelo StampWise (botão “Preencher com a extensão”).</span></div>`}
          ${r.attention.length ? `<div class="line"><span class="warn">!</span><span>${r.attention.length} pergunta${r.attention.length > 1 ? "s" : ""} para você, destacada${r.attention.length > 1 ? "s" : ""} em amarelo.</span></div>` : ""}`
        : `<p style="margin:0">Preencher este formulário com o seu perfil${pend?.cv ? ", a carta e o CV desta vaga" : ""}?</p>`}
        <div class="btns"><button class="b" id="fill">${r ? "Preencher de novo" : "Preencher"}</button></div>
        <div class="foot">${multiStep() ? "Formulário de várias páginas: confira esta e toque em Next (Próximo). A próxima página é preenchida sozinha. No fim, você clica em Enviar." : "Confira tudo e clique em Enviar no formulário."} O StampWise nunca envia sem você.</div></div>`;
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
    if (pending && !fresh(pending)) chrome.storage.local.remove("pending"); // carta e CV vencidos saem do navegador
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
    if (globalThis.__swWalking || (await globalThis.__swRunner && !globalThis.__swAssist)) return; // o runner está percorrendo as páginas
    clearTimeout(t);
    t = setTimeout(() => {
      const moved = location.href !== state.lastUrl;
      if (moved) {
        state.lastUrl = location.href; state.report = null; state.dismissed = false; state.step++;
        globalThis.__swBannerOff?.(); // o aviso da página anterior sai; o painel mostra o que foi feito nesta
      }
      // Página nova do mesmo formulário (ou perguntas que aparecem depois): preenche sozinha, como a primeira.
      const asked = state.pending || globalThis.__swAssist; // a pessoa pediu para preencher esta candidatura (app ou fila)
      if (asked && state.profile && !state.report && (moved || state.step > 1) && fields().length) fill();
      else if (state.report && asked && (hasForm() || state.step > 1)) {
        const before = state.report.done.length + state.report.files.length;
        const r = fill();
        if (r.done.length + r.files.length === before) render();
      } else if (!host.isConnected || !state.report) render();
    }, 700);
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Quem chama pelo código (runner) espera também as listas de sugestão terminarem.
  globalThis.__swPage = { step: () => { state.step++; state.report = null; state.lastUrl = location.href; }, fill: async () => { state.dismissed = false; await load(); if (!state.profile) return render(), { error: "noprofile" }; const r = fill(); await Promise.allSettled(state.tasks || []); return r; }, extract: () => SW.extractJob() };
  start();
})();
