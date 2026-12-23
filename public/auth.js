// Tela de entrada: um cartão com a ilustração do produto de um lado e o formulário do outro.
// Trocar entre "Entrar" e "Criar conta" é um deslize curto (240 ms); entrar no app, um esmaecer (200 ms).
// Sem loop de animação: nada roda enquanto a tela está parada. Respeita "reduzir movimento".
import { icon, esc, brandLockup } from "./ui.js";
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion() ? 0 : ms));
export function art() {
  // Ilustração própria: o anúncio da vaga, o CV feito para ele (com as palavras da vaga marcadas)
  // e o carimbo de candidatura enviada. É o produto, sem paisagem genérica.
  return `<svg class="ill" viewBox="0 0 420 380" aria-hidden="true">
  <defs><path id="swring" d="M330 226 a44 44 0 1 1 -0.1 0"/></defs>
  <g class="pg s-ad" transform="rotate(5 300 150)">
    <rect x="214" y="40" width="176" height="210" rx="6" fill="#fffdf7" stroke="#e0dacb"/>
    <text x="232" y="70" font-family="Geist Mono, monospace" font-size="9.5" letter-spacing="1.2" fill="#6b675b">VAGA · DUBLIN 2</text>
    <text x="232" y="92" font-family="Bricolage, sans-serif" font-weight="700" font-size="15" fill="#17160f">Customer Support</text>
    <rect x="232" y="108" width="132" height="5" rx="2.5" fill="#ece7dc"/><rect x="232" y="120" width="118" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="232" y="136" width="52" height="14" rx="3" fill="#fbecc4"/><text x="238" y="146" font-family="Geist, sans-serif" font-size="9" font-weight="600" fill="#6b4e00">Zendesk</text>
    <rect x="290" y="136" width="36" height="14" rx="3" fill="#fbecc4"/><text x="296" y="146" font-family="Geist, sans-serif" font-size="9" font-weight="600" fill="#6b4e00">CRM</text>
    <rect x="232" y="160" width="126" height="5" rx="2.5" fill="#ece7dc"/><rect x="232" y="172" width="96" height="5" rx="2.5" fill="#ece7dc"/>
  </g>
  <g class="pg s-cv" transform="rotate(-4 140 210)">
    <rect x="40" y="70" width="200" height="262" rx="6" fill="#fff" stroke="#d8d0bd"/>
    <text x="60" y="104" font-family="Bricolage, sans-serif" font-weight="700" font-size="17" fill="#17160f">Ana Souza</text>
    <text x="60" y="120" font-family="Geist, sans-serif" font-size="9.5" fill="#6b675b">Dublin · Stamp 1G · ana@email.ie</text>
    <rect x="60" y="132" width="160" height="1" fill="#e0dacb"/>
    <text x="60" y="150" font-family="Geist Mono, monospace" font-size="8.5" letter-spacing="1.2" fill="#1d5439">EXPERIENCE</text>
    <rect x="60" y="160" width="140" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="60" y="172" width="44" height="12" rx="3" class="hl" fill="#fbecc4"/><rect x="108" y="175" width="96" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="60" y="192" width="124" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="60" y="204" width="30" height="12" rx="3" class="hl" fill="#fbecc4"/><rect x="94" y="207" width="100" height="5" rx="2.5" fill="#ece7dc"/>
    <text x="60" y="238" font-family="Geist Mono, monospace" font-size="8.5" letter-spacing="1.2" fill="#1d5439">SKILLS</text>
    <rect x="60" y="248" width="150" height="5" rx="2.5" fill="#ece7dc"/><rect x="60" y="260" width="112" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="60" y="284" width="64" height="5" rx="2.5" fill="#cfc7b4"/><rect x="60" y="296" width="132" height="5" rx="2.5" fill="#ece7dc"/>
  </g>
  <g class="stamp">
    <circle cx="330" cy="270" r="54" fill="none" stroke="#1d5439" stroke-width="3"/>
    <circle cx="330" cy="270" r="47" fill="none" stroke="#1d5439" stroke-width="1"/>
    <text font-family="Geist Mono, monospace" font-size="9.6" font-weight="600" letter-spacing="2.6" fill="#1d5439"><textPath href="#swring">ENVIADA · STAMPWISE · IRELAND ·</textPath></text>
    <path d="M310 270l13 13 25-27" fill="none" stroke="#1d5439" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <g class="pill"><rect x="22" y="22" width="122" height="36" rx="18" fill="#123826"/>
    <circle cx="42" cy="40" r="9" fill="none" stroke="#2c5a43" stroke-width="3.5"/><circle cx="42" cy="40" r="9" fill="none" stroke="#e9b949" stroke-width="3.5" stroke-dasharray="49 57" transform="rotate(-90 42 40)" stroke-linecap="round"/>
    <text x="58" y="45" font-family="Bricolage, sans-serif" font-weight="700" font-size="13.5" fill="#f4f1ea">87% encaixe</text></g>
</svg>`;
}

const eyeOff = '<svg class="i" viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function field({ name, label, type = "text", auto, ph, min, hint = "" }) {
  const pw = type === "password";
  return `<div class="af"><label for="au-${name}">${label}${hint ? ` <span class="af-hint">${hint}</span>` : ""}</label>
    <div class="af-in"><input id="au-${name}" name="${name}" type="${type}" ${auto ? `autocomplete="${auto}"` : ""} placeholder="${esc(ph || "")}" required ${min ? `minlength="${min}"` : ""}>
    ${pw ? `<button type="button" class="af-eye" aria-label="Mostrar senha" data-eye>${icon("eye")}</button>` : ""}</div></div>`;
}

export function mountAuth(root, opts) {
  const { local = false, inviteRequired = false, freeCredits = 3, billing = false, contactEmail = "", appUrl = "", mail = false, resetToken = "" } = opts;
  let mode = opts.mode === "login" ? "login" : "register";
  const year = new Date().getFullYear();
  const brand = `<span class="au-brand">${brandLockup()}</span>`;
  const resetForm = `<form class="au-form" data-form="reset" novalidate>
      <span class="au-kicker">Recuperar acesso</span><h2>Senha nova</h2>
      <p class="au-lead">Escolha uma senha nova. Depois disso você entra direto, e os outros aparelhos saem da conta.</p>
      ${field({ name: "newpassword", label: "Senha nova", type: "password", auto: "new-password", ph: "8 ou mais caracteres", min: 8 })}
      <p class="au-err" role="alert"></p>
      <button class="au-btn" type="submit"><span class="t">Salvar e entrar</span>${icon("arrow")}</button>
      <p class="au-swap"><button type="button" class="au-link strong" data-noreset>Entrar com a senha atual</button></p>
    </form>`;
  const loginForm = `<form class="au-form" data-form="login" novalidate ${resetToken ? "hidden" : ""}>
      <span class="au-kicker">Bem-vindo de volta</span><h2>Entrar</h2>
      <p class="au-lead">${local ? "Sua conta fica guardada neste navegador." : "Use o e-mail e a senha do cadastro."}</p>
      ${field({ name: "email", label: "E-mail", type: "email", auto: "email", ph: "voce@email.com" })}
      ${field({ name: "password", label: "Senha", type: "password", auto: "current-password", ph: "Sua senha" })}
      <div class="au-row"><span class="au-caps" hidden>${icon("alert")} Caps Lock ligado</span><button type="button" class="au-link" data-forgot>Esqueceu a senha?</button></div>
      <p class="au-err" role="alert"></p>
      <button class="au-btn" type="submit"><span class="t">Entrar</span>${icon("arrow")}</button>
      <p class="au-swap">Ainda não tem conta? <button type="button" class="au-link strong" data-swap="register">Criar conta grátis</button></p>
    </form>
    <div class="au-forgot" hidden><span class="au-kicker">Recuperar acesso</span><h2>Esqueceu a senha?</h2>
      ${local
        ? `<p class="au-lead">Como a conta desta versão fica só neste navegador, ninguém além de você tem a senha, nem nós. Se não lembrar, você pode apagar a conta deste navegador e criar outra. Os dados dessa conta serão perdidos.</p>
           ${field({ name: "remail", label: "E-mail da conta a apagar", type: "email", ph: "voce@email.com" })}<p class="au-err" role="alert"></p>
           <button class="au-btn danger" type="button" data-reset>Apagar esta conta do navegador</button>`
        : mail
        ? `<form class="au-form au-fform" data-form="forgot" novalidate><p class="au-lead">Digite o e-mail da sua conta. Enviamos um link para criar uma senha nova (vale por 1 hora).</p>
            ${field({ name: "femail", label: "E-mail", type: "email", auto: "email", ph: "voce@email.com" })}<p class="au-err" role="alert"></p>
            <button class="au-btn" type="submit"><span class="t">Enviar link</span>${icon("mail")}</button></form>
            <div class="au-sent" hidden><p class="au-lead">${icon("check")} Pronto. Se houver uma conta com esse e-mail, o link chega em instantes. Olhe também a caixa de spam.</p></div>`
        : `<p class="au-lead">Escreva para ${contactEmail ? `<a href="mailto:${esc(contactEmail)}?subject=Redefinir%20senha%20StampWise">${esc(contactEmail)}</a>` : "o suporte"} com o e-mail da sua conta. Respondemos com uma senha temporária, e você troca por uma nova em Conta.</p>
           ${contactEmail ? `<a class="au-btn" href="mailto:${esc(contactEmail)}?subject=Redefinir%20senha%20StampWise"><span class="t">Escrever para o suporte</span>${icon("mail")}</a>` : ""}`}
      <p class="au-swap"><button type="button" class="au-link strong" data-back>Voltar para entrar</button></p></div>`;
  const regForm = `<form class="au-form" data-form="register" novalidate>
      <span class="au-kicker">Comece grátis</span><h2>Criar conta</h2>
      <p class="au-lead">${billing || local ? `Leva 30 segundos. Sem cartão.${billing ? ` Ganhe ${freeCredits} candidaturas completas.` : ""}` : "Leva 30 segundos. Sem cartão."}</p>
      ${field({ name: "name", label: "Seu nome", auto: "name", ph: "Ex.: Mariana Costa" })}
      ${inviteRequired && !local ? field({ name: "invite", label: "Código de acesso", ph: "Recebido após o pagamento" }) : ""}
      ${field({ name: "email", label: "E-mail", type: "email", auto: "email", ph: "voce@email.com" })}
      ${field({ name: "password", label: "Senha", type: "password", auto: "new-password", ph: "8 ou mais caracteres", min: 8 })}
      <div class="au-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></div>
      <label class="au-check"><input type="checkbox" name="terms" required><span>Aceito os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a></span></label>
      <p class="au-err" role="alert"></p>
      <button class="au-btn" type="submit"><span class="t">Criar conta grátis</span>${icon("arrow")}</button>
      <p class="au-swap">Já tem conta? <button type="button" class="au-link strong" data-swap="login">Entrar</button></p>
    </form>`;

  root.innerHTML = `<div class="au" data-mode="${mode}">
    <a class="au-home" href="#" data-home>${icon("back")} Voltar ao início</a>
    <div class="au-card">
      <aside class="au-art" aria-hidden="true">${brand}${art()}
        <p class="au-say"><span data-say="login">Suas candidaturas esperam por você.</span><span data-say="register">Um CV feito para cada vaga.</span></p>
        <small class="au-copy">© ${year} StampWise${local ? " · conta neste navegador" : ""}</small></aside>
      <div class="au-mbrand">${brand}</div>
      <div class="au-panes">
        <section class="au-pane" data-pane="register" aria-label="Criar conta">${regForm}</section>
        <section class="au-pane" data-pane="login" aria-label="Entrar">${resetToken ? resetForm : ""}${loginForm}</section>
      </div>
      <p class="au-help">${contactEmail ? `Problemas para entrar? <a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>` : `<a href="privacy.html">Privacidade e termos</a>`}${local && appUrl ? ` · <a href="${esc(appUrl)}">Já é Pro? Entre aqui</a>` : ""}</p>
    </div></div>`;

  const $ = (s, el = root) => el.querySelector(s);
  const au = $(".au");
  let busy = false;

  function showPane(m) {
    for (const p of root.querySelectorAll(".au-pane")) { const on = p.dataset.pane === m; p.classList.toggle("on", on); p.inert = !on; }
    au.dataset.mode = m;
  }
  showPane(mode);

  async function setMode(m, { focus = true } = {}) {
    if (m === mode || busy) return;
    busy = true; mode = m;
    opts.onMode?.(m);
    resetForgot();
    au.classList.add("swapping");
    await wait(120);
    showPane(m);
    au.classList.remove("swapping");
    busy = false;
    if (focus) $(`[data-pane="${m}"] input`)?.focus({ preventScroll: true });
  }

  root.addEventListener("click", (e) => {
    const sw = e.target.closest("[data-swap]"); if (sw) return setMode(sw.dataset.swap);
    if (e.target.closest("[data-home]")) { e.preventDefault(); return opts.onHome?.(); }
    const eye = e.target.closest("[data-eye]");
    if (eye) { const inp = eye.parentElement.querySelector("input"); const show = inp.type === "password"; inp.type = show ? "text" : "password"; eye.innerHTML = show ? eyeOff : icon("eye"); eye.setAttribute("aria-label", show ? "Esconder senha" : "Mostrar senha"); inp.focus(); }
    if (e.target.closest("[data-forgot]")) { $('[data-form="login"]').hidden = true; $(".au-forgot").hidden = false; $(".au-forgot input, .au-forgot a")?.focus(); }
    if (e.target.closest("[data-back]")) resetForgot(true);
    if (e.target.closest("[data-noreset]")) { $('[data-form="reset"]').hidden = true; $('[data-form="login"]').hidden = false; opts.onMode?.("login"); $("#au-email")?.focus(); }
    if (e.target.closest("[data-reset]")) {
      const em = $("#au-remail").value.trim(), out = $(".au-forgot .au-err");
      if (!em) { out.textContent = "Digite o e-mail da conta."; return; }
      if (!confirm(`Apagar a conta ${em} e todos os dados dela deste navegador? Não dá para desfazer.`)) return;
      Promise.resolve(opts.onReset?.(em)).then(() => { out.textContent = ""; resetForgot(); setMode("register"); }).catch((x) => { out.textContent = x.message; });
    }
  });
  function resetForgot(focus) {
    const f = $('[data-form="login"]'), g = $(".au-forgot");
    if (g.hidden) return;
    g.hidden = true; f.hidden = false;
    const ff = $(".au-fform"); if (ff) { ff.hidden = false; $(".au-sent").hidden = true; }
    if (focus) $("#au-email", f)?.focus();
  }

  // Força da senha e Caps Lock
  const meter = $(".au-meter");
  $('[data-form="register"] input[name="password"]').addEventListener("input", (e) => {
    const v = e.target.value;
    const s = !v ? 0 : (v.length >= 8) + (v.length >= 12) + (/[a-z]/.test(v) && /[A-Z0-9]/.test(v)) + /[^A-Za-z0-9]/.test(v);
    meter.dataset.s = s;
    meter.querySelector("span").textContent = !v ? "" : ["Muito curta", "Fraca", "Boa", "Forte", "Excelente"][v.length < 8 ? 0 : s];
  });
  root.addEventListener("keyup", (e) => {
    if (!e.getModifierState) return;
    const c = $(".au-caps"); if (c) c.hidden = !e.getModifierState("CapsLock");
  });
  root.addEventListener("input", (e) => { e.target.closest(".af")?.classList.remove("bad"); });

  function check(form) {
    let first = null;
    for (const inp of form.querySelectorAll("input")) {
      const ok = inp.checkValidity();
      inp.closest(".af")?.classList.toggle("bad", !ok);
      if (!ok && !first) first = inp;
    }
    if (!first) return "";
    first.focus();
    if (first.type === "checkbox") return "Marque que aceita os termos para continuar.";
    if (first.type === "email") return first.value ? "Esse e-mail não parece válido." : "Digite seu e-mail.";
    if (first.type === "password" || first.name === "password") return first.value ? "A senha precisa de pelo menos 8 caracteres." : "Digite sua senha.";
    return "Preencha os campos destacados.";
  }
  function shake(el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }

  for (const form of root.querySelectorAll(".au-form")) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const err = form.querySelector(".au-err"), btn = form.querySelector(".au-btn");
      const msg = check(form);
      err.textContent = msg;
      if (msg) return shake(form);
      busy = true; btn.classList.add("loading"); btn.disabled = true;
      const body = Object.fromEntries(new FormData(form)); delete body.terms;
      if (form.dataset.form === "forgot") {
        try { await opts.onForgot(body.femail); form.hidden = true; $(".au-sent").hidden = false; }
        catch (x) { err.textContent = x.message; shake(form); }
        btn.classList.remove("loading"); btn.disabled = false; busy = false;
        return;
      }
      if (form.dataset.form === "reset") Object.assign(body, { token: resetToken, password: body.newpassword });
      try {
        await opts.onSubmit(form.dataset.form, body);
        btn.classList.remove("loading"); btn.classList.add("ok");
        btn.querySelector(".t").textContent = form.dataset.form === "register" ? "Conta criada!" : "Tudo certo!";
        await wait(160);
        au.classList.add("leaving");
        await wait(200);
        destroy();
        await opts.onDone?.();
      } catch (x) {
        err.textContent = x.message || "Não deu certo. Tente de novo.";
        shake(form);
        btn.classList.remove("loading"); btn.disabled = false; busy = false;
      }
    });
  }

  function destroy() { /* nada roda em segundo plano */ }
  setTimeout(() => $(`[data-pane="${mode}"] input`)?.focus({ preventScroll: true }), 60);
  return { setMode, destroy, get mode() { return mode; } };
}
