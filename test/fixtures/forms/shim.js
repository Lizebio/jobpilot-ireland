// Comportamento mínimo dos formulários reais, para os HTML desta pasta (tirados da sonda de 23/12, sem os scripts do site).
// Imita só o que o preenchimento precisa: listas que abrem e filtram (react-select do Greenhouse, local do Ashby),
// arquivo anexado aparecendo pelo nome, botões Sim/Não do Ashby e o envio (que aqui nunca sai da página).
// Conta tudo em window.__FX para o teste conferir: envios, cliques no aviso de cookies, opções escolhidas.
(() => {
  const FX = (window.__FX = { submits: 0, cookies: 0, picks: [] });
  const OPTS = window.__OPTS || {};
  const LOC = ["Dublin, County Dublin, Ireland", "Dublin, Ohio, United States", "Cork, County Cork, Ireland", "Galway, County Galway, Ireland", "Limerick, County Limerick, Ireland"];
  const mk = (tag, attrs = {}, text = "") => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Greenhouse: react-select ----------
  for (const inp of document.querySelectorAll("input.select__input")) {
    const shell = inp.closest(".select-shell") || inp.closest(".select");
    const vc = shell.querySelector(".select__value-container");
    const ctl = shell.querySelector(".select__control");
    const conf = OPTS[inp.id] || {};
    const multi = Boolean(conf.multi);
    const all = conf.list || ["Yes", "No"];
    let menu = null, seq = 0;
    const close = () => { menu?.remove(); menu = null; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-controls"); };
    const choose = (label) => {
      if (!multi) vc.querySelectorAll(".select__single-value").forEach((x) => x.remove());
      const sv = mk("div", { class: multi ? "select__multi-value" : "select__single-value" });
      if (multi) sv.append(mk("div", { class: "select__multi-value__label" }, label)); else sv.textContent = label;
      vc.prepend(sv);
      vc.querySelector(".select__placeholder")?.remove();
      shell.parentElement.querySelector("[class*=requiredInput]")?.remove();
      inp.value = ""; FX.picks.push([inp.id, label]); close();
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const open = async () => {
      const my = ++seq, q = inp.value.trim().toLowerCase();
      let list;
      if (inp.id === "candidate-location") { if (q.length < 2) return close(); await wait(300); list = LOC.filter((o) => o.toLowerCase().includes(q)); }
      else list = all.filter((o) => o.toLowerCase().includes(q));
      if (my !== seq) return;
      close();
      menu = mk("div", { class: "select__menu", id: `react-select-${inp.id}-listbox`, role: "listbox" });
      const ml = mk("div", { class: "select__menu-list" });
      if (!list.length) ml.append(mk("div", { class: "select__menu-notice--no-options" }, "No options"));
      for (const o of list) {
        const op = mk("div", { class: "select__option", role: "option", "aria-selected": "false" }, o);
        op.addEventListener("mousedown", (e) => e.preventDefault());
        op.addEventListener("click", () => choose(o));
        ml.append(op);
      }
      menu.append(ml); shell.append(menu);
      inp.setAttribute("aria-expanded", "true"); inp.setAttribute("aria-controls", menu.id);
    };
    ctl.addEventListener("mousedown", open);
    inp.addEventListener("input", open);
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }

  // ---------- Ashby: local com lista ----------
  for (const inp of document.querySelectorAll("input.ashby-application-form-input-autocomplete")) {
    const box = inp.parentElement;
    let lb = null, seq = 0;
    const close = () => { lb?.remove(); lb = null; inp.setAttribute("aria-expanded", "false"); };
    inp.addEventListener("input", async () => {
      const my = ++seq, q = inp.value.trim().toLowerCase();
      if (q.length < 2) return close();
      await wait(350);
      if (my !== seq) return;
      close();
      lb = mk("div", { role: "listbox", class: "_results_ashby" });
      for (const o of LOC.filter((x) => x.toLowerCase().includes(q))) {
        const op = mk("div", { role: "option", class: "_result_ashby" }, o);
        op.addEventListener("click", () => { inp.value = o; FX.picks.push(["location", o]); close(); });
        lb.append(op);
      }
      box.append(lb); inp.setAttribute("aria-expanded", "true");
    });
  }

  // ---------- Ashby: Sim/Não ----------
  for (const g of document.querySelectorAll(".ashby-application-form-input-yesno")) {
    const cb = g.querySelector("input[type=checkbox]");
    for (const b of g.querySelectorAll("button[data-option]")) b.addEventListener("click", () => {
      for (const x of g.querySelectorAll("button[data-option]")) x.setAttribute("aria-pressed", String(x === b));
      cb.checked = b.dataset.option === "yes";
      FX.picks.push([cb.name, b.dataset.option]);
    });
  }

  // ---------- arquivo anexado ----------
  document.addEventListener("change", (e) => {
    const i = e.target;
    if (i.type !== "file" || !i.files?.length) return;
    const box = i.closest(".file-upload, .ashby-application-form-input-file, [class*=autofill-input-root]") || i.parentElement;
    box.querySelector(".fx-file")?.remove();
    box.append(mk("div", { class: "fx-file" }, i.files[0].name));
    if (/autofill/.test(box.className)) FX.autofill = (FX.autofill || 0) + 1;
  }, true);

  // ---------- envio: nunca sai daqui ----------
  const thanks = () => {
    FX.submits++;
    const root = document.querySelector("#application-form") || document.querySelector(".ashby-application-form-container")?.parentElement;
    if (window.__FX_THANKS) setTimeout(() => { root.replaceWith(mk("div", { class: "confirmation" }, "Thank you for applying. Your application has been received.")); history.pushState({}, "", location.pathname.replace(/\/?$/, "/confirmation")); }, 400); // a resposta do site chega depois do clique
  };
  document.addEventListener("submit", (e) => { e.preventDefault(); thanks(); }, true);
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button");
    if (!b) return;
    // O site trata o clique em Enviar por script (sem a validação nativa do navegador, que barraria os grupos de caixas "required").
    if (b.classList.contains("ashby-application-form-submit-button") || (b.type === "submit" && b.closest("#application-form"))) { e.preventDefault(); thanks(); }
    if (b.closest("[aria-label='Cookie consent']")) FX.cookies++;
  }, true);
})();
