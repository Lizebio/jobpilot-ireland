// Envio automático no formulário do Greenhouse e do Workable, numa janela aberta pela fila do StampWise.
// SmartRecruiters: só preenche o que dá; quem clica em Enviar é sempre a pessoa.
// Só age quando o service worker diz que esta aba é de um item da fila; fora disso não faz nada
// (e o page.js continua com o botão "Preencher" de sempre).
// Passos: preenche cada campo pelo nome que a API do Greenhouse dá (= id do campo na página),
// confere lendo de volta, confere que nenhum campo obrigatório ficou vazio, e só então envia.
// Nada de truques contra captcha: captcha, código por e-mail ou campo desconhecido = a pessoa resolve.
(() => {
  if (globalThis.__swRunner) return;
  const SITE = /(^|\.)greenhouse\.io$/.test(location.hostname) ? "gh" : location.hostname === "apply.workable.com" ? "wk" : location.hostname === "jobs.smartrecruiters.com" ? "sr" : null;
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
    const el = document.getElementById(base) || document.querySelector(`[name="${CSS.escape(n)}"], [name="${CSS.escape(base)}"], [name="job_application[${CSS.escape(base)}]"], [data-ui="${CSS.escape(base)}"]`);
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
  const boxOf = (el) => el.closest(".field, .select, fieldset, .question, [class*=field], [class*=question]") || el.parentElement;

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
  const optionsNear = (el) => {
    const lb = el.getAttribute("aria-controls") && document.getElementById(el.getAttribute("aria-controls"));
    const box = lb || boxOf(el)?.querySelector(".select__menu, [role=listbox]") || document.querySelector(".select__menu, [role=listbox]");
    return box ? [...box.querySelectorAll("[role=option], .select__option")] : [];
  };
  function selected(el) {
    const b = el.closest(".select, .select-shell, [class*=select__container]") || boxOf(el);
    return [...b.querySelectorAll(".select__single-value, .select__multi-value__label, [class*=singleValue], [class*=multiValue] [class*=label]")].map((x) => norm(x.textContent));
  }
  async function pickCombo(el, want, { type = want, match } = {}) {
    const ctl = el.closest(".select__control, [class*=control]") || el.parentElement;
    ctl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    el.focus();
    setNative(el, String(type).slice(0, 40));
    const ok = match || ((o) => norm(o.textContent) === norm(want));
    let opt = await waitFor(() => optionsNear(el).find(ok), 2500);
    if (!opt) { setNative(el, ""); ctl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); opt = await waitFor(() => optionsNear(el).find(ok), 1500); }
    if (!opt) { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return false; }
    opt.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    opt.click();
    await sleep(120);
    const picked = norm(opt.textContent);
    return selected(el).includes(picked) || (el.tagName === "INPUT" && el.type !== "text" && norm(el.value) === picked)
      || (SITE !== "gh" && el.tagName === "INPUT" && norm(el.value) === picked); // lista própria do Workable: o valor fica no campo
  }
  async function pickSelect(el, want) {
    if (el.tagName === "SELECT") {
      const o = [...el.options].find((x) => norm(x.textContent) === norm(want) || norm(x.value) === norm(want));
      if (!o) return false;
      setNative(el, o.value); return el.value === o.value;
    }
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
      const i = inputs.find((x) => textOf(x) === norm(w)) || inputs.find((x) => norm(x.value) === norm(w)) || (tf && inputs.find((x) => norm(x.value) === tf));
      if (!i) { ok = false; continue; }
      if (!i.checked) i.click();
      ok = ok && i.checked;
    }
    return ok;
  }
  async function setCheck(el, on) {
    if (el.type !== "checkbox") return isCombo(el) ? pickCombo(el, "", { match: (o) => /confirm|yes|agree|accept|acknowledge/i.test(o.textContent) }) : false;
    if (el.checked !== on) el.click();
    return el.checked === on;
  }
  async function setLocation(el, v) {
    const city = String(v).split(",")[0].replace(/\s+\d+\w?$/, "").trim() || "Dublin"; // "Dublin 8" → "Dublin"
    el.focus(); setNative(el, city);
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
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    const box = boxOf(input);
    const shown = await waitFor(() => box.textContent.includes(name) || (input.isConnected && input.files?.[0]?.name === name && !box.querySelector("[class*=error]")), 20000, 250);
    if (!shown && !input.isConnected) { // o campo foi redesenhado: tenta soltar o arquivo na área de envio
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
    const short = want.replace(/\(.*?\)/g, "").trim();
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
      if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) filled = Boolean(el.querySelector("input:checked")) || selected(el).length > 0 || Boolean([...el.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")].some((x) => String(x.value || "").trim()));
      else if (el.type === "file") filled = el.files?.length > 0 || /\.pdf|\.docx?/i.test(boxOf(el).textContent);
      else if (el.type === "checkbox" || el.type === "radio") filled = el.type === "checkbox" && !el.name ? el.checked : [...FORM().querySelectorAll(`[name="${CSS.escape(el.name)}"]`)].some((x) => x.checked);
      else if (isCombo(el) && el.tagName === "INPUT") filled = selected(el).length > 0 || Boolean(el.value && !el.closest("[class*=select]"));
      else filled = String(el.value || "").trim().length > 0;
      if (!filled) {
        const lab = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.getAttribute("aria-label") || boxOf(el).querySelector("label, legend")?.textContent || el.name || el.id;
        out.push(String(lab || "").replace(/\s+/g, " ").replace(/\*/g, "").trim().slice(0, 140));
      }
    }
    return [...new Set(out)];
  }
  const signature = () => [...FORM().querySelectorAll("input, textarea, select")].filter((e) => e.type !== "hidden").map((e) => `${e.id || e.name}:${e.getAttribute("role") || e.type || e.tagName}`).join(",").slice(0, 3000);
  const mark = (el) => { const b = boxOf(el) || el; b.style.outline = "3px solid #e9b949"; b.style.outlineOffset = "4px"; b.style.borderRadius = "6px"; };

  // ---------- captcha ----------
  // Quase todo formulário do Greenhouse carrega o reCAPTCHA Enterprise invisível (selo no canto, nota em segundo plano).
  // Isso não é captcha. Captcha é um desafio aparecendo na tela: aí a pessoa resolve.
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 40 || r.height < 40 || r.bottom < 0 || r.top > innerHeight + 2000) return false; return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : getComputedStyle(el).visibility !== "hidden"; };
  // Turnstile (Cloudflare, no Workable): costuma se resolver sozinho e entregar um token. Sem token e com o quadro
  // na tela = desafio para a pessoa. Nada de clicar nele ou tentar contornar.
  const turnstile = () => document.querySelector(".cf-turnstile, [class*=turnstile], iframe[src*='challenges.cloudflare.com'], input[name='cf-turnstile-response']");
  const turnstileToken = () => [...document.querySelectorAll("input[name='cf-turnstile-response']")].some((i) => i.value);
  // O quadro do Turnstile aparece enquanto ele se resolve sozinho: só conta como desafio na hora de enviar, depois de esperar o token.
  const isCf = (f) => /challenges\.cloudflare|cloudflare/i.test(f.src + " " + f.title) || f.closest(".cf-turnstile, [class*=turnstile]");
  function challenge({ cf = false } = {}) {
    const frames = [...document.querySelectorAll("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='challenges.cloudflare'], iframe[title*='captcha' i], iframe[title*='challenge' i]")]
      .filter((f) => !/size=invisible/.test(f.src) && !f.closest(".grecaptcha-badge") && (cf ? !turnstileToken() : !isCf(f)));
    return frames.some(shown) || [...document.querySelectorAll(".g-recaptcha:not([data-size=invisible]), .h-captcha:not([data-size=invisible]), #captcha")].some(shown);
  }

  // ---------- resultado ----------
  const SUBMIT = "button[type=submit], input[type=submit], #submit_app, button.application--submit, button[data-ui='apply-button']";
  const submitBtn = () => [...FORM().querySelectorAll(SUBMIT)].find(visible) || [...document.querySelectorAll("button")].find((b) => /^(submit|send)( (my |your )?application)?$/i.test(b.textContent.trim()) && visible(b));
  const codeInputs = () => [...document.querySelectorAll("input[id^=security-input-], #security_code, input[name=security_code], input[autocomplete=one-time-code]")].filter(visible);
  const THANKS = /thank you for (applying|your application|your interest)|thanks for applying|application (has been |was )?(received|submitted|sent)|we('ve| have) received your application|successfully submitted/i;
  function outcome() {
    if (codeInputs().length || /security code|verification code/i.test(document.body.innerText.slice(0, 20000)) && document.querySelector("input[maxlength='1'], #security_code")) return { ev: "code" };
    const text = document.body.innerText || "";
    const formGone = !document.querySelector("#application-form, #application_form") && !submitBtn();
    if ((/\/confirmation/.test(location.pathname) || THANKS.test(text)) && (formGone || /\/confirmation/.test(location.pathname))) {
      const m = text.match(THANKS);
      return { ev: "sent", proof: { url: location.href, text: m ? text.slice(Math.max(0, m.index - 60), m.index + 140).replace(/\s+/g, " ").trim() : "", at: Date.now() } };
    }
    const errs = [...document.querySelectorAll("[role=alert], .error, .field-error, .helper-text--error, [class*=error-message], #error_explanation")].filter((e) => visible(e) && e.textContent.trim());
    if (challenge()) return { ev: "error", why: "captcha" };
    if (errs.length && submitBtn()) { const detail = errs.map((e) => e.textContent.trim()).join(" | ").slice(0, 300); return { ev: "error", why: /captcha|robot|automated|bot\b/i.test(detail) ? "captcha" : "validation", detail }; }
    return null;
  }
  async function watch(ms = 40000) {
    await sleep(1200);
    const t0 = Date.now();
    // Erro na página só conta depois de 4 s (o site às vezes mostra e some enquanto envia).
    const r = await waitFor(() => { const o = outcome(); return o && (o.ev !== "error" || Date.now() - t0 > 4000) ? o : null; }, ms, 400);
    if (!r) return send({ ev: "error", why: "no_proof" });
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
      send({ ev: "submitting", byUser: true }).then(() => watch(60000)).catch(() => {});
    }, true);
  }

  async function run(r) {
    const { mode, item, files } = r;
    if (mode === "verify") {
      const res = await waitFor(() => outcome(), 10000, 300);
      return send(res || { ev: "error", why: "no_proof" });
    }
    if (mode === "code") { waitCode(); return; }
    await send({ ev: "filling" });
    lastBeat = Date.now();
    const hb = setInterval(beat, 10000);
    try { return await fillAndGo(item, files); } finally { clearInterval(hb); }
  }
  // O formulário é montado por script: espera aparecer.
  const FIRST = { gh: "#first_name, [name='job_application[first_name]'], input[autocomplete=given-name]", wk: "[name=firstname], #firstname, [data-ui=firstname] input, input[autocomplete=given-name]", sr: "input[autocomplete=given-name], [name=firstName], #first-name-input, input" }[SITE];
  const deepAll = (sel, root = document, out = []) => {
    out.push(...root.querySelectorAll(sel));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) deepAll(sel, el.shadowRoot, out);
    return out;
  };
  async function fillAndGo(item, files) {
    // SmartRecruiters monta o formulário com componentes (shadow DOM aberto): procura dentro deles também.
    const ready = await waitFor(() => (SITE === "sr" ? deepAll(FIRST).length : document.querySelector(FIRST) && submitBtn()), 25000, 300);
    if (!ready) return send({ ev: "error", why: codeInputs().length ? "security_code" : challenge() ? "captcha" : "no_form" });
    if (challenge()) return send({ ev: "error", why: "captcha" });
    let done = [], bad = [];
    if (SITE === "sr") {
      // SmartRecruiters: sem a lista oficial de perguntas. Preenche pelo perfil (o mesmo do botão "Preencher") e a pessoa envia.
      const rep = await Promise.resolve(globalThis.__swPage?.fill?.()).catch(() => null);
      done = rep?.done || [];
      // Dois campos de arquivo (foto/carta e CV): o CV vai no último, como no site. Se o perfil já anexou, não repete.
      const fileIns = deepAll("input[type=file]"), cvIn = fileIns.at(-1);
      if (cvIn && files?.cv && !fileIns.some((i) => i.files?.length) && await attach(cvIn, files.cv, files.cvName)) done.push("CV");
    } else ({ done, bad } = await fillAll(item, files));
    await sleep(500);
    const empty = SITE === "sr" ? [] : emptyRequired();
    const missing = [...new Set([...bad, ...empty])];
    const res = await send({ ev: "filled", missing, sig: signature(), answers: done.length });
    watchUserSubmit();
    const btn = SITE === "gh" ? "Submit" : SITE === "wk" ? "Submit application" : "Enviar";
    if (res?.go === "review") {
      banner(res.assist ? "Preenchemos o que deu. Confira tudo: aqui você clica em Enviar (Submit) no fim do formulário."
        : missing.length ? `Preenchemos quase tudo. Falta: ${missing.slice(0, 3).join("; ")}. Complete e clique em ${btn} no fim do formulário.`
          : res.rel ? `Preenchemos tudo. Confira e clique em ${btn} no fim do formulário.`
            : `Preenchemos tudo. Confira e clique em ${btn} no fim do formulário. É uma das suas primeiras candidaturas automáticas: depois disso o StampWise envia sozinho.`);
      submitBtn()?.scrollIntoView({ block: "center" });
      return;
    }
    if (res?.go !== "submit" || SITE === "sr") { if (missing.length) banner(`Falta: ${missing.slice(0, 3).join("; ")}. Complete e clique em ${btn}.`); return; }
    await sleep(800 + Math.random() * 1200);
    if (emptyRequired().length) return send({ ev: "error", why: "form_changed", detail: emptyRequired().join(" | ") });
    // Turnstile: espera o token que ele entrega sozinho. Sem token, a pessoa resolve (nunca mexemos no desafio).
    if (turnstile() && !turnstileToken()) {
      beat();
      if (!await waitFor(() => turnstileToken(), 20000, 500)) {
        banner(`O site pediu uma verificação de segurança. Resolva aqui e clique em ${btn}.`);
        return send({ ev: "error", why: "captcha", detail: "turnstile" });
      }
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
