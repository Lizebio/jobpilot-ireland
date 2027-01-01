// Envio automático no formulário do Greenhouse e do Workable, numa janela aberta pela fila do StampWise.
// SmartRecruiters: só preenche o que dá; quem clica em Enviar é sempre a pessoa.
// Só age quando o service worker diz que esta aba é de um item da fila; fora disso não faz nada
// (e o page.js continua com o botão "Preencher" de sempre).
// Passos: preenche cada campo pelo nome que a API do Greenhouse dá (= id do campo na página),
// confere lendo de volta, confere que nenhum campo obrigatório ficou vazio, e só então envia.
// Nada de truques contra captcha: captcha, código por e-mail ou campo desconhecido = a pessoa resolve.
(() => {
  if (globalThis.__swRunner) return;
  const SITE = /(^|\.)greenhouse\.io$/.test(location.hostname) ? "gh" : location.hostname === "apply.workable.com" ? "wk" : location.hostname === "jobs.smartrecruiters.com" ? "sr" : location.hostname === "jobs.ashbyhq.com" ? "ab" : null;
  if (!SITE) { globalThis.__swRunner = Promise.resolve(false); return; }
  // A janela da fila costuma ficar atrás das outras: com a página escondida, o Chrome segura cada setTimeout em 1 s ou mais
  // e um formulário longo passava dos 2 min. Esperas curtas usam MessageChannel (não é segurado) e as esperas por
  // mudança na página usam MutationObserver. O formulário também avisa a fila que segue preenchendo ("progress").
  const yieldTask = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  async function sleep(ms) {
    if (!document.hidden || ms >= 1000) return new Promise((r) => setTimeout(r, ms));
    const end = performance.now() + Math.min(ms, 400);
    while (performance.now() < end) await yieldTask();
  }
  const norm = (s) => String(s || "").toLowerCase().replace(/\*/g, "").replace(/\s+/g, " ").trim();
  const fold = (s) => norm(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const alive = () => { try { return Boolean(chrome.runtime?.id); } catch { return false; } };
  const send = async (m) => { if (!alive()) throw new Error("ctx"); return chrome.runtime.sendMessage({ type: "runner", ...m }); };
  function waitFor(fn, ms = 3000, step = 150) {
    return new Promise((resolve) => {
      let done = false, mo = null, iv = 0, to = 0;
      const end = (v) => { if (done) return; done = true; mo?.disconnect(); clearInterval(iv); clearTimeout(to); resolve(v); };
      const check = () => { if (done) return; let v = null; try { v = fn(); } catch { /* DOM mudando */ } if (v) end(v); };
      check();
      if (done) return;
      mo = new MutationObserver(check);
      mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      iv = setInterval(check, step); // para o que não muda o DOM (ex.: arquivo anexado)
      to = setTimeout(() => { check(); end(null); }, ms);
    });
  }
  let lastBeat = 0;
  const beat = () => { if (Date.now() - lastBeat < 8000) return; lastBeat = Date.now(); send({ ev: "progress" }).catch(() => {}); };
  const visible = (el) => el && (el.type === "file" || el.getClientRects().length > 0 || el.closest("[class*=select]"));

  // ---------- encontrar o campo ----------
  const FORM = () => document.querySelector("#application-form, form#application_form, form[data-ui='application-form'], form[action*='applications'], form") || document.body;
  const INPUT = "input:not([type=hidden]), textarea, select, [role=combobox]";
  function byId(n) {
    const base = String(n || "").replace(/\[\]$/, "");
    if (!base) return null;
    const el = document.getElementById(base) || document.querySelector(`[name="${CSS.escape(n)}"], [name="${CSS.escape(base)}"], [name="job_application[${CSS.escape(base)}]"], [data-ui="${CSS.escape(base)}"]`)
      // Ashby: o bloco da pergunta traz o path da API (data-field-path); radios usam "<entrada>_<path>" como nome.
      || document.querySelector(`[data-field-path="${CSS.escape(base)}"], input[type=radio][name$="_${CSS.escape(base)}"]`);
    // Workable: data-ui pode estar no bloco do campo, não no input.
    if (el && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.getAttribute("role") !== "combobox") return el.querySelector(INPUT) || el;
    return el;
  }
  function labelEls() { return [...FORM().querySelectorAll("label, legend, [id$='-label'], .application-label, .label")]; }
  function byLabel(l) {
    const want = norm(l).slice(0, 80);
    if (!want) return null;
    const lab = labelEls().find((x) => { const t = norm(x.textContent); return t === want || t.startsWith(want) || (want.length > 25 && t.includes(want.slice(0, 60))); });
    if (!lab) return null;
    if (lab.htmlFor) { const el = document.getElementById(lab.htmlFor); if (el) return el; }
    const box = lab.closest(".field, .select, fieldset, .question, [class*=field], [class*=question]") || lab.parentElement;
    return box?.querySelector("input:not([type=hidden]), textarea, select") || null;
  }
  const findEl = (f) => byId(f.n) || byLabel(f.l);
  const boxOf = (el) => el.closest("[data-field-path], .field, .select, fieldset, .question, [class*=field], [class*=question]") || el.parentElement;
  // Mesmo texto de opção mesmo com acento, aspas curvas (don’t), espaço duro ou pontuação diferente.
  const same = (a, b) => norm(a) === norm(b) || (fold(a) !== "" && fold(a) === fold(b));
  // Sim/Não em botões (Ashby): clica no botão pedido e confere que ficou marcado.
  const yesNoBtns = (el) => [...(boxOf(el)?.querySelectorAll("button[data-option], .ashby-application-form-input-yesno button, [role=group] > button[aria-pressed]") || [])];
  async function pickYesNo(el, want) {
    const w = fold(want), bs = yesNoBtns(el);
    const b = bs.find((x) => fold(x.dataset.option || "") === w || fold(x.textContent) === w)
      || ({ true: "yes", false: "no" }[w] && bs.find((x) => fold(x.dataset.option || x.textContent) === { true: "yes", false: "no" }[w]));
    if (!b) return false;
    if (b.getAttribute("aria-pressed") !== "true") b.click();
    await sleep(80);
    return b.getAttribute("aria-pressed") === "true" || /active|selected/i.test(b.className);
  }

  // ---------- escrever como uma pessoa escreveria (React percebe) ----------
  function setNative(el, v) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  async function setText(el, v) {
    el.focus(); setNative(el, String(v)); el.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(30);
    return el.value === String(v);
  }
  const isCombo = (el) => el.getAttribute("role") === "combobox" || el.closest(".select__control, [class*=select__control]") || el.getAttribute("aria-autocomplete") === "list";
  // Só a lista deste campo. O formulário novo do Greenhouse tem a lista de países do telefone (intl-tel-input,
  // .iti__country-list) sempre na página: procurar "a primeira lista da página" pegava essa (Afghanistan…) e a pergunta
  // ficava em "Select…" (feedback real, 30/12, CarGurus).
  const OTHER_LIST = ".iti__country-list";
  const optionsNear = (el) => {
    const lb = el.getAttribute("aria-controls") && document.getElementById(el.getAttribute("aria-controls"));
    const own = boxOf(el)?.querySelector(`.select__menu, [class*=select__menu], [role=listbox]:not(${OTHER_LIST})`);
    const open = [...document.querySelectorAll(`.select__menu, [class*=select__menu], [role=listbox]:not(${OTHER_LIST})`)].filter((m) => m.getClientRects().length);
    const box = lb || own || (open.length === 1 ? open[0] : null);
    return box ? [...box.querySelectorAll("[role=option], .select__option")] : [];
  };
  // Toque de verdade (pointer + mouse + click) no campo: a lista do Greenhouse (react-select) não abre só com "mousedown"
  // no contorno, como abria antes. Medido no formulário real da CarGurus.
  function press(el) {
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const E = t.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
      el.dispatchEvent(new E(t, { bubbles: true, cancelable: true, composed: true, button: 0, view: window, pointerType: "mouse" }));
    }
  }
  function selected(el) {
    const b = el.closest(".select, .select-shell, [class*=select__container]") || boxOf(el);
    return [...b.querySelectorAll(".select__single-value, .select__multi-value__label, [class*=singleValue], [class*=multiValue] [class*=label]")].map((x) => norm(x.textContent));
  }
  async function pickCombo(el, want, { type = want, match } = {}) {
    const ctl = el.closest(".select__control, [class*=control]") || el.parentElement;
    el.focus(); press(el);
    const ok = match || ((o) => same(o.textContent, want));
    // Lista curta (Sim/Não): a opção já aparece ao abrir. Lista longa: digita para filtrar.
    let opt = await waitFor(() => optionsNear(el).find(ok), 700);
    if (!opt) { setNative(el, String(type).slice(0, 40)); opt = await waitFor(() => optionsNear(el).find(ok), 2500); }
    if (!opt) { setNative(el, ""); press(el); if (!optionsNear(el).length) ctl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); opt = await waitFor(() => optionsNear(el).find(ok), 1500); }
    if (!opt) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return false; }
    opt.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    opt.click();
    await sleep(160);
    const picked = norm(opt.textContent);
    return selected(el).includes(picked) || (el.tagName === "INPUT" && el.type !== "text" && norm(el.value) === picked)
      || (SITE !== "gh" && el.tagName === "INPUT" && norm(el.value) === picked); // lista própria do Workable: o valor fica no campo
  }
  async function pickSelect(el, want) {
    if (el.tagName === "SELECT") {
      const o = [...el.options].find((x) => same(x.textContent, want) || norm(x.value) === norm(want));
      if (!o) return false;
      setNative(el, o.value); return el.value === o.value;
    }
    if (yesNoBtns(el).length) return pickYesNo(el, want);
    if (el.type === "radio" || el.type === "checkbox") return pickChoice(el, [want]);
    return pickCombo(el, want);
  }
  // Grupo de opções (radio/checkbox): marca as que têm o texto pedido.
  async function pickChoice(el, wants) {
    const box = el.closest("fieldset") || boxOf(el);
    const inputs = [...box.querySelectorAll("input[type=radio], input[type=checkbox]")];
    const textOf = (i) => norm((i.id && document.querySelector(`label[for="${CSS.escape(i.id)}"]`)?.textContent) || i.closest("label")?.textContent || i.value);
    let ok = true;
    for (const w of wants) {
      const tf = { yes: "true", no: "false" }[norm(w)];
      const i = inputs.find((x) => same(textOf(x), w)) || inputs.find((x) => norm(x.value) === norm(w)) || (tf && inputs.find((x) => norm(x.value) === tf));
      if (!i) { ok = false; continue; }
      if (!i.checked) i.click();
      ok = ok && i.checked;
    }
    return ok;
  }
  async function setCheck(el, on) {
    if (el.type === "checkbox" && yesNoBtns(el).length) return pickYesNo(el, on ? "yes" : "no");
    if (el.type !== "checkbox") return isCombo(el) ? pickCombo(el, "", { match: (o) => /confirm|yes|agree|accept|acknowledge/i.test(o.textContent) }) : false;
    if (el.checked !== on) el.click();
    return el.checked === on;
  }
  // Data: campo nativo recebe AAAA-MM-DD; seletor de data com texto (Ashby, react-datepicker) recebe o texto e Enter.
  async function setDate(el, v) {
    const iso = String(v || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    if (el.type === "date") { setNative(el, iso); return el.value === iso; }
    const [y, m, d] = iso.split("-");
    const ph = String(el.placeholder || "");
    const txt = /dd.?mm/i.test(ph) ? `${d}/${m}/${y}` : /mm.?dd/i.test(ph) ? `${m}/${d}/${y}` : iso;
    el.focus(); setNative(el, txt);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(120);
    return String(el.value || "").trim() !== "";
  }
  async function setLocation(el, v) {
    const city = String(v).split(",")[0].replace(/\s+\d+\w?$/, "").trim() || "Dublin"; // "Dublin 8" → "Dublin"
    el.focus(); press(el); setNative(el, city);
    const want = (o) => /ireland/i.test(o.textContent) && norm(o.textContent).includes(norm(city));
    const opt = await waitFor(() => optionsNear(el).find(want) || [...document.querySelectorAll("[role=option], .pac-item, [class*=option]")].find(want), 8000, 250);
    if (!opt) return false;
    opt.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); opt.click();
    await sleep(400);
    const lat = document.querySelector("#latitude, [name=latitude], [name*='[latitude]']");
    return lat ? Boolean(lat.value) : norm(el.value).includes(norm(city)) || selected(el).some((s) => s.includes(norm(city)));
  }
  async function attach(el, b64, name) {
    let input = el.type === "file" ? el : boxOf(el)?.querySelector("input[type=file]");
    if (!input || !b64) return false;
    const file = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type: "application/pdf" });
    const dt = new DataTransfer(); dt.items.add(file);
    // O bloco do campo é guardado antes: o formulário novo do Greenhouse troca o campo de arquivo pelo nome do arquivo,
    // e procurar o bloco depois (campo já fora da página) fazia esperar 20 s por arquivo (feedback real, 30/12).
    const box = boxOf(input);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const named = () => [...FORM().querySelectorAll("span, div, p, a, li, button")].some((e) => e.children.length === 0 && e.textContent.trim() === name);
    const shown = await waitFor(() => (box?.isConnected && box.textContent.includes(name)) || named() || (input.isConnected && input.files?.[0]?.name === name && !box?.querySelector("[class*=error]")), 20000, 250);
    if (!shown && !input.isConnected && box) { // o campo foi redesenhado: tenta soltar o arquivo na área de envio
      const drop = box.querySelector("[class*=drop], [class*=upload]") || box;
      drop.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: dt }));
      return Boolean(await waitFor(() => box.textContent.includes(name), 8000, 250));
    }
    return Boolean(shown);
  }

  // Escola (Greenhouse): a lista é buscada enquanto se digita. Escolhe a que tem o mesmo nome do perfil;
  // se não existir na lista, "Other" só quando o formulário oferece. Nunca outra escola parecida.
  async function pickSchool(el, name) {
    const want = fold(name);
    const short = fold(String(name).replace(/\(.*?\)/g, "")); // "Universidade de São Paulo (USP)" → sem a sigla
    const same = (o) => { const t = fold(o.textContent).replace(/\(.*?\)/g, "").trim(); return t === want || t === short || fold(o.textContent) === want; };
    if (await pickCombo(el, name, { type: String(name).replace(/\(.*?\)/g, "").trim().slice(0, 40), match: same })) return true;
    return pickCombo(el, "Other", { type: "Other", match: (o) => /^other\b/i.test(norm(o.textContent)) });
  }
  // País do telefone pelo código de discagem (+353 Irlanda, +55 Brasil…). Número sem código = irlandês.
  const DIAL = [["353", "Ireland"], ["55", "Brazil"], ["44", "United Kingdom"], ["351", "Portugal"], ["34", "Spain"], ["39", "Italy"], ["33", "France"], ["49", "Germany"],
    ["48", "Poland"], ["40", "Romania"], ["31", "Netherlands"], ["32", "Belgium"], ["43", "Austria"], ["41", "Switzerland"], ["420", "Czech"], ["36", "Hungary"], ["30", "Greece"],
    ["370", "Lithuania"], ["371", "Latvia"], ["372", "Estonia"], ["359", "Bulgaria"], ["385", "Croatia"], ["380", "Ukraine"], ["90", "Turkey"], ["45", "Denmark"], ["46", "Sweden"],
    ["47", "Norway"], ["358", "Finland"], ["1", "United States"], ["52", "Mexico"], ["54", "Argentina"], ["56", "Chile"], ["57", "Colombia"], ["51", "Peru"], ["58", "Venezuela"],
    ["598", "Uruguay"], ["595", "Paraguay"], ["591", "Bolivia"], ["593", "Ecuador"], ["91", "India"], ["92", "Pakistan"], ["880", "Bangladesh"], ["63", "Philippines"], ["86", "China"],
    ["81", "Japan"], ["82", "Korea"], ["61", "Australia"], ["64", "New Zealand"], ["27", "South Africa"], ["234", "Nigeria"], ["20", "Egypt"], ["971", "United Arab Emirates"]];
  function dialCountry(tel) {
    const m = String(tel || "").replace(/[\s().-]/g, "").match(/^(?:\+|00)(\d{1,4})/);
    if (!m) return "Ireland";
    const hit = DIAL.filter(([c]) => m[1].startsWith(c)).sort((a, b) => b[0].length - a[0].length)[0];
    return hit ? hit[1] : null;
  }

  // ---------- conferir: nada obrigatório vazio ----------
  function emptyRequired() {
    const out = [];
    for (const el of FORM().querySelectorAll("[aria-required=true], [required]")) {
      if (!visible(el) || el.disabled || el.type === "hidden" || el.type === "submit") continue;
      let filled;
      if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) filled = Boolean(el.querySelector("input:checked")) || selected(el).length > 0 || Boolean([...el.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")].some((x) => String(x.value || "").trim()))
        // Greenhouse novo: o bloco do arquivo (role=group) pode trocar o campo pelo nome do arquivo anexado.
        || (/file-upload/.test(el.className) && /\.(pdf|docx?|rtf|txt)\b/i.test(el.textContent));
      else if (el.type === "file") filled = el.files?.length > 0 || /\.pdf|\.docx?/i.test(boxOf(el).textContent);
      else if (el.type === "checkbox" || el.type === "radio") filled = el.type === "checkbox" && !el.name ? el.checked : [...FORM().querySelectorAll(`[name="${CSS.escape(el.name)}"]`)].some((x) => x.checked);
      else if (isCombo(el) && el.tagName === "INPUT") filled = selected(el).length > 0 || Boolean(el.value && !el.closest("[class*=select]"));
      else filled = String(el.value || "").trim().length > 0;
      if (!filled) {
        // Rótulo da pergunta, não da opção: grupo de caixas usa a legenda; bloco de arquivo usa aria-labelledby ("Resume/CV", não "Attach").
        const lby = el.getAttribute("aria-labelledby") && document.getElementById(el.getAttribute("aria-labelledby").split(/\s+/)[0])?.textContent;
        const leg = (el.type === "checkbox" || el.type === "radio") && el.name && el.closest("fieldset")?.querySelector("legend")?.textContent;
        const lab = lby || leg || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.getAttribute("aria-label") || boxOf(el).querySelector("label, legend")?.textContent || el.name || el.id;
        out.push(String(lab || "").replace(/\s+/g, " ").replace(/\*/g, "").trim().slice(0, 140));
      }
    }
    if (SITE === "ab") out.push(...emptyAshby());
    return [...new Set(out)];
  }
  // Ashby: a obrigatória é marcada no título da pergunta (classe _required_), não no campo. Sim/Não e radios não têm "required".
  function emptyAshby() {
    const out = [];
    for (const box of document.querySelectorAll("[data-field-path]")) {
      const t = box.querySelector(".ashby-application-form-question-title");
      if (!t || !/_required_/.test(t.className) || !visible(box)) continue;
      const filled = [...box.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select")].some((x) => String(x.value || "").trim())
        || Boolean(box.querySelector("input[type=radio]:checked, input[type=checkbox]:checked, button[aria-pressed=true]"))
        || [...box.querySelectorAll("input[type=file]")].some((x) => x.files?.length);
      if (!filled) out.push(String(t.textContent || box.dataset.fieldPath).replace(/\s+/g, " ").replace(/\*/g, "").trim().slice(0, 140));
    }
    return out;
  }
  const signature = () => [...FORM().querySelectorAll("input, textarea, select")].filter((e) => e.type !== "hidden").map((e) => `${e.id || e.name}:${e.getAttribute("role") || e.type || e.tagName}`).join(",").slice(0, 3000);
  const mark = (el) => { const b = boxOf(el) || el; b.style.outline = "3px solid #e9b949"; b.style.outlineOffset = "4px"; b.style.borderRadius = "6px"; };

  // ---------- captcha ----------
  // Quase todo formulário do Greenhouse carrega o reCAPTCHA Enterprise invisível (selo no canto, nota em segundo plano).
  // Isso não é captcha. Captcha é um desafio aparecendo na tela: aí a pessoa resolve.
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 40 || r.height < 40 || r.bottom < 0 || r.top > innerHeight + 2000) return false; return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : getComputedStyle(el).visibility !== "hidden"; };
  // Turnstile (Cloudflare, no Workable): costuma se resolver sozinho e entregar um token. Sem token e com o quadro
  // na tela = desafio para a pessoa. Nada de clicar nele ou tentar contornar.
  // O Greenhouse novo traz <div class="application--turnstile"> vazio em todo formulário (sonda de 23/12): sem quadro nem token dentro, não é desafio.
  const turnstile = () => document.querySelector(".cf-turnstile, iframe[src*='challenges.cloudflare.com'], input[name='cf-turnstile-response']")
    || [...document.querySelectorAll("[class*=turnstile]")].find((x) => x.querySelector("iframe, input"));
  const turnstileToken = () => [...document.querySelectorAll("input[name='cf-turnstile-response']")].some((i) => i.value);
  // O quadro do Turnstile aparece enquanto ele se resolve sozinho: só conta como desafio na hora de enviar, depois de esperar o token.
  const isCf = (f) => /challenges\.cloudflare|cloudflare/i.test(f.src + " " + f.title) || f.closest(".cf-turnstile, [class*=turnstile]");
  function challenge({ cf = false } = {}) {
    const frames = [...document.querySelectorAll("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='challenges.cloudflare'], iframe[src*='captcha-delivery'], iframe[title*='captcha' i], iframe[title*='challenge' i]")]
      .filter((f) => !/size=invisible/.test(f.src) && !f.closest(".grecaptcha-badge") && (cf ? !turnstileToken() : !isCf(f)));
    return frames.some(shown) || [...document.querySelectorAll(".g-recaptcha:not([data-size=invisible]), .h-captcha:not([data-size=invisible]), #captcha")].some(shown);
  }

  // ---------- resultado ----------
  const SUBMIT = "button[type=submit], input[type=submit], #submit_app, button.application--submit, button[data-ui='apply-button'], button.ashby-application-form-submit-button";
  const submitBtn = () => [...FORM().querySelectorAll(SUBMIT)].find(visible) || [...document.querySelectorAll("button")].find((b) => /^(submit|send)( (my |your )?application)?$/i.test(b.textContent.trim()) && visible(b));
  const codeInputs = () => [...document.querySelectorAll("input[id^=security-input-], #security_code, input[name=security_code], input[autocomplete=one-time-code]")].filter(visible);
  const THANKS = /thank you for (applying|your application|your interest)|thanks for applying|application (has been |was )?(received|submitted|sent)|we('ve| have) received your application|successfully submitted/i;
  function outcome() {
    if (codeInputs().length || /security code|verification code/i.test(document.body.innerText.slice(0, 20000)) && document.querySelector("input[maxlength='1'], #security_code")) return { ev: "code" };
    const text = SITE === "sr" ? deepText() : document.body.innerText || "";
    const formGone = SITE === "sr" ? !srBtn(SR_FINAL) && !srBtn(SR_NEXT) : !document.querySelector("#application-form, #application_form") && !submitBtn();
    if ((/\/confirmation/.test(location.pathname) || THANKS.test(text)) && (formGone || /\/confirmation/.test(location.pathname))) {
      const m = text.match(THANKS);
      return { ev: "sent", proof: { url: location.href, text: m ? text.slice(Math.max(0, m.index - 60), m.index + 140).replace(/\s+/g, " ").trim() : "", at: Date.now() } };
    }
    const errs = [...document.querySelectorAll("[role=alert], .error, .field-error, .helper-text--error, [class*=error-message], #error_explanation")].filter((e) => visible(e) && e.textContent.trim());
    if (challenge()) return { ev: "error", why: "captcha" };
    if (errs.length && submitBtn()) { const detail = errs.map((e) => e.textContent.trim()).join(" | ").slice(0, 300); return { ev: "error", why: /captcha|robot|automated|bot\b/i.test(detail) ? "captcha" : "validation", detail }; }
    return null;
  }
  let outcomeBusy = false;
  async function watch(ms = 40000) {
    if (outcomeBusy) return; outcomeBusy = true;
    try { return await watchOnce(ms); } finally { outcomeBusy = false; }
  }
  async function watchOnce(ms) {
    await sleep(1200);
    const t0 = Date.now();
    // Erro na página só conta depois de 4 s (o site às vezes mostra e some enquanto envia).
    const r = await waitFor(() => { const o = outcome(); return o && (o.ev !== "error" || Date.now() - t0 > 4000) ? o : null; }, ms, 400);
    if (!r) return send({ ev: "error", why: "no_proof" });
    if (r.ev === "error" && r.why === "captcha") { if (await human()) return watchOnce(ms); return; } // nunca clica de novo
    await send(r);
    if (r.ev === "code") return waitCode();
  }

  // ---------- código de segurança (o Greenhouse manda por e-mail) ----------
  function waitCode() {
    banner("O Greenhouse mandou um código para o seu e-mail. Cole o código no StampWise (ou aqui mesmo) para terminar o envio.");
  }
  async function typeCode(code) {
    const boxes = codeInputs();
    if (!boxes.length) return false;
    const c = String(code).replace(/\s+/g, "");
    if (boxes.length > 1) boxes.forEach((b, i) => { b.focus(); setNative(b, c[i] || ""); });
    else setNative(boxes[0], c);
    await sleep(200);
    const r = await send({ ev: "submitting" });
    if (!r?.ok) return false;
    (submitBtn() || document.querySelector("button[type=submit]"))?.click();
    watch();
    return true;
  }

  // ---------- aviso na página ----------
  let bannerEl;
  globalThis.__swBannerOff = () => { bannerEl?.remove(); bannerEl = null; };
  function banner(msg) {
    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.style.cssText = "all:initial;position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);max-width:620px;width:calc(100% - 32px)";
      document.documentElement.appendChild(bannerEl);
      bannerEl.attachShadow({ mode: "open" });
    }
    bannerEl.shadowRoot.innerHTML = `<div style="font:600 14px/1.45 Inter,system-ui,sans-serif;background:#123826;color:#f4f1ea;border-radius:14px;padding:12px 16px;box-shadow:0 14px 40px -10px rgba(0,0,0,.45)"><span style="color:#e9b949">✓ StampWise</span> · ${msg.replace(/[<>&]/g, "")}</div>`;
  }

  // ---------- preencher ----------
  // f.r = 0: campo opcional (carta, LinkedIn…). Se falhar, segue sem ele: não segura o envio.
  const required = (f) => f.r !== 0 && f.req !== false;
  const CONSENT = /consent|privacy|gdpr|data protection|acknowledge|agree|certify/i;
  async function fillAll(item, files) {
    const done = [], bad = [], skipped = [];
    // "Country" do telefone (Greenhouse): o formulário exige e a API não lista. Vem do código do número.
    const cc = SITE === "gh" && document.getElementById("country"), tel = item.fills.find((f) => f.n === "phone" || f.k === "phone")?.v || "";
    if (cc && isCombo(cc) && !selected(cc).length) {
      const country = dialCountry(tel);
      if (country && await pickCombo(cc, country, { match: (o) => fold(o.textContent).startsWith(fold(country)) })) done.push("Country");
    }
    const used = new Set();
    for (const f of item.fills) {
      beat();
      let el = findEl(f);
      // Caixa de consentimento com nome diferente: procura pelo texto. Nunca pega a de dados de diversidade sem pedido.
      if (!el && f.ty === "checkbox") el = [...FORM().querySelectorAll("input[type=checkbox]")].find((c) => !c.checked && !used.has(c)
        && (f.k === "consent_demographic" ? /demographic/i.test(c.name + c.id) : !/demographic/i.test(c.name + c.id)) && CONSENT.test(boxOf(c).textContent));
      if (!el) { (required(f) ? bad : skipped).push(f.l); continue; }
      used.add(el);
      el.scrollIntoView?.({ block: "center" });
      let ok = false;
      try {
        if (f.ty === "file") ok = await attach(el, f.v === "letter" ? files?.coverPdf : files?.cv, f.v === "letter" ? files?.coverName : files?.cvName);
        else if (f.ty === "school") ok = await pickSchool(el, f.v);
        else if (f.ty === "select") ok = await pickSelect(el, f.v);
        else if (f.ty === "multi") {
          if (el.type === "checkbox") ok = await pickChoice(el, f.v);
          else { ok = true; for (const w of f.v) ok = (await pickCombo(el, w)) && ok; }
        }
        else if (f.ty === "checkbox") ok = await setCheck(el, f.v === true || f.v === "true");
        else if (f.ty === "date") ok = await setDate(el, f.v);
        else if (f.ty === "location") ok = isCombo(el) || el.getAttribute("aria-autocomplete") ? await setLocation(el, f.v) : await setText(el, f.v);
        else ok = isCombo(el) && el.tagName === "INPUT" ? await pickCombo(el, f.v) : await setText(el, f.v);
      } catch { ok = false; }
      if (ok) done.push(f.l);
      else if (required(f)) { bad.push(f.l); mark(el); }
      else skipped.push(f.l);
      await sleep(60);
    }
    return { done, bad, skipped };
  }

  let watching = false;
  function watchUserSubmit() {
    if (watching) return; watching = true;
    document.addEventListener("click", (e) => {
      if (!e.isTrusted || !e.target.closest?.(SUBMIT + ", button")) return;
      const b = e.target.closest("button, input[type=submit]");
      if (b !== submitBtn()) return;
      send({ ev: "submitting", byUser: true }).then((r) => r?.ok !== false && watch(60000)).catch(() => {});
    }, true);
  }

  async function run(r) {
    const { mode, item, files } = r;
    if (mode === "verify") {
      const res = await waitFor(() => outcome(), 10000, 300);
      return send(res || { ev: "error", why: "no_proof" });
    }
    if (mode === "code") { waitCode(); return; }
    if (item?.kit) globalThis.__swKit = item.kit; // respostas desta vaga (sabe a empresa: "já trabalhou aqui?")
    await send({ ev: "filling" });
    lastBeat = Date.now();
    const hb = setInterval(beat, 10000);
    try { return await fillAndGo(item, files); } finally { clearInterval(hb); }
  }
  // O formulário é montado por script: espera aparecer.
  const FIRST = { gh: "#first_name, [name='job_application[first_name]'], input[autocomplete=given-name]", wk: "[name=firstname], #firstname, [data-ui=firstname] input, input[autocomplete=given-name]", sr: "input[autocomplete=given-name], [name=firstName], #first-name-input, input",
    ab: "input[name=_systemfield_name], #_systemfield_name, input[name=_systemfield_email], input[type=email]" }[SITE]; // ab = Ashby (automacao)
  const deepAll = (sel, root = document, out = []) => {
    out.push(...root.querySelectorAll(sel));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) deepAll(sel, el.shadowRoot, out);
    return out;
  };
  // ---------- SmartRecruiters: várias páginas (dados → perguntas → revisão) ----------
  // Preenche cada página (page.js + kit de respostas) e toca em Next sozinho. Para quando falta uma resposta que só a
  // pessoa tem, quando aparece um captcha (a pessoa resolve; nunca mexemos) ou quando o site não aceita a página.
  // Na última página: no modo automático clica em Submit e só conta como enviada com a página de "obrigado";
  // nas primeiras de cada plataforma (e no favorito), deixa o Submit para a pessoa.
  const SR_NEXT = /^(next|next step|continue|save (and|&) continue|proceed|seguinte|pr[oó]ximo|continuar|avan[cç]ar)$/i;
  const SR_FINAL = /^(submit|submit (my |your )?application|apply|send( (my |your )?application)?|finish|enviar|candidatar)$/i;
  const deepText = () => { const out = []; const go = (n) => { if (n.nodeType === 3) out.push(n.nodeValue); else if (n.nodeType === 1 && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.tagName)) return; else { if (n.shadowRoot) go(n.shadowRoot); for (const c of n.childNodes || []) go(c); } }; go(document.body); return out.join(" ").replace(/\s+/g, " "); };
  const shownDeep = (el) => { if (!el.getClientRects().length) return false; for (let n = el; n && n.nodeType === 1; n = n.parentElement || n.getRootNode?.().host) { const cs = getComputedStyle(n); if (cs.display === "none" || cs.visibility === "hidden") return false; } return true; };
  const srBtn = (re) => deepAll("button, [role=button], input[type=submit]").find((b) => shownDeep(b) && !b.disabled && b.getAttribute("aria-disabled") !== "true" && re.test(String(b.textContent || b.value || "").replace(/\s+/g, " ").trim()));
  const pageSig = () => `${location.pathname}|${deepAll("input, select, textarea").filter(shownDeep).map((e) => e.name || e.id).join(",")}`;
  const srErrors = () => deepAll("[role=alert], [class*=error], [aria-invalid=true]").filter((e) => shownDeep(e) && (e.getAttribute("aria-invalid") === "true" || e.textContent.trim())).map((e) => e.textContent.trim() || e.name || "").filter(Boolean);
  async function srConsent() {
    // Caixa obrigatória de privacidade: só marca se a pessoa ligou isso nas respostas prontas (como no Greenhouse).
    const K = (await chrome.storage.local.get(["profile"])).profile?.kit;
    for (const c of deepAll("input[type=checkbox]")) {
      if (c.checked || !(c.required || c.getAttribute("aria-required") === "true")) continue;
      const t = String(c.closest("label")?.textContent || c.getRootNode()?.host?.textContent || c.getAttribute("aria-label") || "");
      if (K?.A?.consent_privacy === true && /privacy|personal data|data protection|gdpr|consent|processing/i.test(t) && !/marketing|newsletter|future (jobs|opportunit)|talent (pool|community)/i.test(t)) c.click();
    }
  }
  async function srWalk(go) {
    for (let page = 1; page <= 8; page++) {
      const fin = srBtn(SR_FINAL);
      if (fin) return { fin };
      const nxt = srBtn(SR_NEXT);
      if (!nxt) return { stop: "no_form" };
      const before = pageSig();
      nxt.click();
      const moved = await waitFor(() => pageSig() !== before || srBtn(SR_FINAL), 15000, 300);
      if (!moved) return { stop: challenge() ? "captcha" : "validation", detail: srErrors().slice(0, 3).join(" | ").slice(0, 300) };
      await sleep(900); beat();
      globalThis.__swPage?.step?.();
      if (challenge()) return { stop: "captcha" };
      const rep = await Promise.resolve(globalThis.__swPage?.fill?.()).catch(() => null);
      await srConsent();
      if (rep?.attention?.length) return { stop: "missing", missing: rep.attention };
      if (go === "review" && srBtn(SR_FINAL)) return { fin: srBtn(SR_FINAL) };
    }
    return { stop: "no_form" };
  }
  async function srFinish(item, res, missing) {
    const go = res?.go === "submit" ? "submit" : "review";
    globalThis.__swWalking = true;
    let w;
    try {
      w = missing.length ? { stop: "missing", missing } : await srWalk(go);
      // Captcha no meio das páginas: a pessoa resolve e o passeio continua de onde parou.
      for (let n = 0; w.stop === "captcha" && go === "submit" && n < 3 && await human(); n++) w = await srWalk(go);
    } finally { globalThis.__swWalking = false; }
    if (w.stop) {
      const msg = w.stop === "missing" ? `Falta você responder: ${w.missing.slice(0, 3).join("; ")}. Responda aqui e toque em Next; depois clique em Submit.`
        : w.stop === "captcha" ? "O site pediu uma verificação de segurança. Resolva aqui e continue: as próximas páginas já estão com as suas respostas."
          : w.stop === "validation" ? "O site não aceitou esta página. Confira o que está em vermelho e toque em Next." : "Confira esta página e continue no site.";
      banner(msg);
      watchSrSubmit();
      if (go === "submit") send({ ev: "error", why: w.stop === "missing" ? "form_changed" : w.stop, detail: (w.missing || []).join(" | ") || w.detail || "" }).catch(() => {});
      return;
    }
    if (go !== "submit") {
      banner("Preenchemos todas as páginas. Confira o resumo e clique em Submit: o StampWise registra o envio sozinho.");
      w.fin.scrollIntoView?.({ block: "center" });
      watchSrSubmit();
      return;
    }
    await sleep(700 + Math.random() * 900);
    if (challenge() && !await human()) { watchSrSubmit(); return; }
    const ok = await send({ ev: "submitting" });
    if (!ok?.ok) return;
    w.fin.click();
    await watch(60000);
  }
  // Clique da pessoa no Submit (dentro de shadow DOM: o alvo do evento é o componente, então olha o caminho todo).
  let srWatching = false;
  const res0Missing = (m) => m.slice(0, 8);
  function watchSrSubmit() {
    if (srWatching) return; srWatching = true;
    document.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      const b = e.composedPath().find((n) => n.nodeType === 1 && /^(BUTTON|INPUT)$/.test(n.tagName));
      if (!b || !SR_FINAL.test(String(b.textContent || b.value || "").replace(/\s+/g, " ").trim())) return;
      send({ ev: "submitting", byUser: true }).then((r) => r?.ok !== false && watch(60000)).catch(() => {});
    }, true);
  }

  // Captcha: nunca mexemos no desafio. A pessoa resolve só ele (a aba vem para a frente e a fila avisa) e o StampWise
  // continua sozinho dali: preenche, passa as páginas e envia, sem ela precisar clicar em mais nada. Espera até 15 min.
  async function human(detail = "") {
    banner("O site pediu uma verificação de segurança (“não sou um robô”). Resolva só ela: o StampWise continua e envia sozinho.");
    send({ ev: "error", why: "captcha", detail }).catch(() => {});
    const ok = await waitFor(() => !challenge() && (!turnstile() || turnstileToken()), 15 * 60e3, 1000);
    if (ok) { banner("Verificação feita. Continuando sozinho…"); await sleep(600); }
    return !!ok;
  }

  async function fillAndGo(item, files) {
    // SmartRecruiters monta o formulário com componentes (shadow DOM aberto): procura dentro deles também.
    const ready = await waitFor(() => (SITE === "sr" ? deepAll(FIRST).length : document.querySelector(FIRST) && submitBtn()), 25000, 300);
    if (!ready) return send({ ev: "error", why: codeInputs().length ? "security_code" : challenge() ? "captcha" : "no_form" });
    // Captcha na página: na fila automática, a pessoa resolve. Quando é a pessoa que envia (Abrir e preencher, favorito),
    // preenche tudo do mesmo jeito e o captcha fica para ela no fim, como sempre.
    if (challenge() && !item?.review && !await human()) return;
    let done = [], bad = [], srMissing = [];
    if (SITE === "ab" && item.fills?.length) ({ done, bad } = await fillAll(item, files)); // Ashby com respostas prontas (n = path do campo na API)
    else if (SITE === "ab") {
      // Ashby (modo preenchida para você): preenche pelo perfil e anexa o CV no campo "Resume", nunca no "Autofill from resume"
      // do topo (ele reescreve o formulário). Quem clica em Submit Application é sempre a pessoa.
      await waitFor(() => globalThis.__swPage, 3000, 100); // page.js (o mesmo do botão Preencher) pode chegar depois
      let rep = await Promise.resolve(globalThis.__swPage?.fill?.()).catch(() => null);
      if (!rep?.done?.length) { await sleep(800); rep = await Promise.resolve(globalThis.__swPage?.fill?.()).catch(() => null) || rep; } // formulário ainda montando
      done = rep?.done || [];
      const cvIn = document.querySelector("#_systemfield_resume, input[name=_systemfield_resume]")
        || [...document.querySelectorAll("input[type=file]")].find((i) => /resume|\bcv\b/i.test(boxOf(i)?.textContent || "") && !/autofill/i.test(boxOf(i)?.textContent || ""));
      if (cvIn && files?.cv && !cvIn.files?.length && await attach(cvIn, files.cv, files.cvName)) done.push("CV");
    } else if (SITE === "sr") {
      // SmartRecruiters: sem a lista oficial de perguntas. Preenche pelo perfil e pelo kit de respostas (o mesmo do botão
      // "Preencher") e percorre as páginas sozinho (srFinish).
      globalThis.__swAssist = true;
      const rep = await Promise.resolve(globalThis.__swPage?.fill?.()).catch(() => null);
      done = rep?.done || [];
      srMissing = rep?.attention || [];
      // Dois campos de arquivo (foto/carta e CV): o CV vai no último, como no site. Se o perfil já anexou, não repete.
      const fileIns = deepAll("input[type=file]"), cvIn = fileIns.at(-1);
      if (cvIn && files?.cv && !fileIns.some((i) => i.files?.length) && await attach(cvIn, files.cv, files.cvName)) done.push("CV");
    } else ({ done, bad } = await fillAll(item, files));
    await sleep(500);
    const empty = SITE === "sr" ? [] : emptyRequired();
    const missing = [...new Set([...bad, ...empty])];
    if (SITE === "sr") {
      await srConsent();
      // Falta da página 1 vai junto: a fila automática para e chama a pessoa; no modo conferir, ela responde aqui.
      const res = await send({ ev: "filled", missing: res0Missing(srMissing), sig: signature(), answers: done.length });
      return srFinish(item, res, srMissing);
    }
    const res = await send({ ev: "filled", missing, sig: signature(), answers: done.length });
    watchUserSubmit();
    const btn = SITE === "gh" ? "Submit" : SITE === "wk" ? "Submit application" : SITE === "ab" ? "Submit Application" : "Enviar";
    if (res?.go === "review") {
      banner(SITE === "sr" ? "Preenchemos esta página. Confira e toque em Next (Próximo): a próxima página é preenchida sozinha. No fim, você clica em Submit."
        : res.assist ? "Preenchemos o que deu. Confira tudo: aqui você clica em Enviar (Submit) no fim do formulário."
        : missing.length ? `Preenchemos quase tudo. Falta: ${missing.slice(0, 3).join("; ")}. Complete e clique em ${btn} no fim do formulário.`
          : res.rel ? `Preenchemos tudo. Confira e clique em ${btn} no fim do formulário.`
            : `Preenchemos tudo. Confira e clique em ${btn} no fim do formulário. É uma das suas primeiras candidaturas automáticas: depois disso o StampWise envia sozinho.`);
      submitBtn()?.scrollIntoView({ block: "center" });
      return;
    }
    // Ashby também envia (1.8): mesmo caminho do Greenhouse, com o que ficou vazio parando a vaga para a pessoa.
    if (res?.go !== "submit" || item?.assist) { if (missing.length) banner(`Falta: ${missing.slice(0, 3).join("; ")}. Complete e clique em ${btn}.`); return; }
    await sleep(800 + Math.random() * 1200);
    if (emptyRequired().length) return send({ ev: "error", why: "form_changed", detail: emptyRequired().join(" | ") });
    // Turnstile: espera o token que ele entrega sozinho. Sem token, a pessoa resolve (nunca mexemos no desafio).
    if (turnstile() && !turnstileToken()) {
      beat();
      if (!await waitFor(() => turnstileToken(), 20000, 500) && !await human("turnstile")) return;
    }
    const ok = await send({ ev: "submitting" });
    if (!ok?.ok) return;
    submitBtn().click();
    await watch();
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.type === "runner-code") { typeCode(m.code).then((ok) => reply({ ok }), () => reply({ ok: false })); return true; }
    return false;
  });

  globalThis.__swRunner = (async () => {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: "runner-hello", url: location.href }); } catch { return false; }
    if (!r?.mode) return false;
    run(r).catch((e) => { if (alive()) send({ ev: "error", why: "script", detail: String(e?.message || e).slice(0, 200) }).catch(() => {}); });
    return true;
  })();
})();
