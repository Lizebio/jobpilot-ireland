// Tela de entrada "líquida": o painel da ilustração atravessa o cartão e a borda ondula como água.
// Cada linha da borda anda com um pequeno atraso próprio (ondas suaves, não aleatórias linha a linha),
// então a borda dobra em vez de quebrar. Sem bibliotecas: SVG + clip-path + requestAnimationFrame.
import { icon, esc } from "./ui.js";

const ROWS = 16;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const isNarrow = () => matchMedia("(max-width: 820px)").matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Atraso de cada linha (0..1): duas senoides com fases sorteadas, normalizadas.
// Vizinhas ficam parecidas, então a borda se curva junto.
function lagProfile() {
  const p = Math.random() * Math.PI * 2, q = Math.random() * Math.PI * 2;
  const raw = Array.from({ length: ROWS }, (_, i) => 0.6 * Math.sin(p + i * 0.55) + 0.4 * Math.sin(q + i * 1.3));
  const lo = Math.min(...raw), hi = Math.max(...raw);
  return raw.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

// Posições do painel (frações da largura do cartão). w* = quanto da onda de repouso a borda tem.
const POSE = {
  login: { L: -0.08, R: 0.56, wL: 0, wR: 1 },
  register: { L: 0.44, R: 1.08, wL: 1, wR: 0 },
  full: { L: -0.08, R: 1.08, wL: 0, wR: 0 },
  offR: { L: 1.08, R: 1.08, wL: 0, wR: 0 },
  offL: { L: -0.08, R: -0.08, wL: 0, wR: 0 },
};

function smoothPath(pts) {
  let d = "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

export function art() {
  // Ilustração original: céu, colinas irlandesas, cidade ao fundo, avião de papel em voo e cartões de CV flutuando.
  return `<svg class="ill" viewBox="0 0 420 380" aria-hidden="true">
  <defs>
    <radialGradient id="ausky" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#fbf7ec"/><stop offset="1" stop-color="#dcebe0"/></radialGradient>
    <clipPath id="auclip"><circle cx="210" cy="190" r="158"/></clipPath>
    <linearGradient id="auhill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d7a52"/><stop offset="1" stop-color="#1f5c3e"/></linearGradient>
  </defs>
  <circle cx="210" cy="190" r="174" fill="#e3ede4" opacity=".55" class="halo"/>
  <circle cx="210" cy="190" r="158" fill="url(#ausky)"/>
  <g clip-path="url(#auclip)">
    <circle class="sun" cx="282" cy="118" r="24" fill="#e9b949"/>
    <g class="cloud c1" fill="#fff"><ellipse cx="120" cy="96" rx="30" ry="11"/><ellipse cx="140" cy="88" rx="18" ry="12"/></g>
    <g class="cloud c2" fill="#fff" opacity=".85"><ellipse cx="300" cy="168" rx="26" ry="9"/><ellipse cx="314" cy="161" rx="15" ry="10"/></g>
    <g fill="#b9d2c1">
      <rect x="96" y="220" width="22" height="46" rx="2"/><rect x="122" y="206" width="16" height="60" rx="2"/><rect x="142" y="228" width="26" height="38" rx="2"/>
      <path d="M190 266 L194 150 L198 266 Z"/><rect x="206" y="214" width="20" height="52" rx="2"/><rect x="230" y="232" width="30" height="34" rx="2"/>
      <rect x="264" y="210" width="14" height="56" rx="2"/><rect x="282" y="226" width="24" height="40" rx="2"/>
      <path d="M150 266 q60 -38 120 0" fill="none" stroke="#b9d2c1" stroke-width="5"/>
    </g>
    <path d="M40 262 C110 232 170 250 230 246 C290 242 330 226 390 238 L390 360 L40 360 Z" fill="#9cc5a9"/>
    <path d="M40 290 C120 258 200 296 270 276 C320 262 360 268 390 278 L390 360 L40 360 Z" fill="#5f9b77"/>
    <path d="M40 318 C130 292 220 330 300 306 C340 296 370 300 390 306 L390 360 L40 360 Z" fill="url(#auhill)"/>
    <g class="clover" transform="translate(300 312)"><path d="M0 0 q2 12 -3 20" stroke="#f4f1ea" stroke-width="2" fill="none"/>
      <circle cx="-5" cy="-4" r="5" fill="#f4f1ea"/><circle cx="5" cy="-4" r="5" fill="#f4f1ea"/><circle cx="0" cy="-11" r="5" fill="#f4f1ea"/></g>
  </g>
  <path id="auroute" class="trail" d="M70 210 C70 120 170 70 250 92 C330 114 352 196 300 226 C250 256 196 214 224 168 C246 132 316 118 360 70"
    fill="none" stroke="#e8582b" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round" opacity=".55"/>
  <g class="plane">
    <path d="M-14 -9 L16 0 L-14 9 L-7 0 Z" fill="#e8582b"/><path d="M-7 0 L16 0 L-10 5 Z" fill="#b8411d"/>
    <animateMotion dur="9s" repeatCount="indefinite" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#auroute"/></animateMotion>
  </g>
  <g class="card k1"><rect x="16" y="226" width="92" height="112" rx="12" fill="#fff" stroke="#e0dacb"/>
    <rect x="28" y="240" width="40" height="7" rx="3.5" fill="#17160f"/><rect x="28" y="255" width="66" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="28" y="266" width="58" height="5" rx="2.5" fill="#ece7dc"/><rect x="28" y="277" width="62" height="5" rx="2.5" fill="#ece7dc"/>
    <rect x="28" y="294" width="30" height="5" rx="2.5" fill="#cfc7b4"/><rect x="28" y="305" width="54" height="5" rx="2.5" fill="#ece7dc"/>
    <circle cx="96" cy="234" r="13" fill="#1f5c3e"/><path d="m90 234 4 4 8-8" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
  <g class="card k2"><rect x="300" y="30" width="104" height="40" rx="20" fill="#17160f"/>
    <circle cx="322" cy="50" r="11" fill="none" stroke="#3b3a31" stroke-width="4"/><circle cx="322" cy="50" r="11" fill="none" stroke="#e9b949" stroke-width="4" stroke-dasharray="64 69" transform="rotate(-90 322 50)" stroke-linecap="round"/>
    <text x="340" y="55" font-family="Bricolage, sans-serif" font-weight="700" font-size="15" fill="#f4f1ea">92% fit</text></g>
  <g class="card k3"><rect x="296" y="300" width="112" height="38" rx="19" fill="#fff" stroke="#e0dacb"/>
    <circle cx="316" cy="319" r="6" fill="#e9b949"/><text x="328" y="324" font-family="Geist, sans-serif" font-weight="600" font-size="12.5" fill="#17160f">Entrevista 10h</text></g>
  <g class="bub" fill="#fff"><circle cx="64" cy="120" r="6"/><circle cx="380" cy="230" r="4"/><circle cx="352" cy="120" r="7"/><circle cx="96" cy="58" r="3.5"/><circle cx="170" cy="360" r="5"/></g>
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
  const brand = `<span class="au-brand"><span class="mark">${icon("plane")}</span><span><b>JobPilot</b><small>Ireland</small></span></span>`;
  const resetForm = `<form class="au-form" data-form="reset" novalidate>
      <span class="au-kicker">Recuperar acesso</span><h2>Senha nova</h2>
      <p class="au-lead">Escolha uma senha nova. Depois disso você entra direto, e os outros aparelhos saem da conta.</p>
      ${field({ name: "newpassword", label: "Senha nova", type: "password", auto: "new-password", ph: "8 ou mais caracteres", min: 8 })}
      <p class="au-err" role="alert"></p>
      <button class="au-btn" type="submit"><span class="t">Salvar e entrar</span>${icon("arrow")}</button>
      <p class="au-swap"><button type="button" class="au-link strong" data-noreset>← Entrar com a senha atual</button></p>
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
        : `<p class="au-lead">Escreva para ${contactEmail ? `<a href="mailto:${esc(contactEmail)}?subject=Redefinir%20senha%20JobPilot">${esc(contactEmail)}</a>` : "o suporte"} com o e-mail da sua conta. Respondemos com uma senha temporária, e você troca por uma nova em Conta.</p>
           ${contactEmail ? `<a class="au-btn" href="mailto:${esc(contactEmail)}?subject=Redefinir%20senha%20JobPilot"><span class="t">Escrever para o suporte</span>${icon("mail")}</a>` : ""}`}
      <p class="au-swap"><button type="button" class="au-link strong" data-back>← Voltar para entrar</button></p></div>`;
  const regForm = `<form class="au-form" data-form="register" novalidate>
      <span class="au-kicker">Comece grátis</span><h2>Criar conta</h2>
      <p class="au-lead">${billing || local ? `Leva 30 segundos. Sem cartão.${billing ? ` Ganhe ${freeCredits} candidaturas completas.` : ""}` : "Leva 30 segundos. Sem cartão."}</p>
      ${field({ name: "name", label: "Seu nome", auto: "name", ph: "Ex.: Mariana Costa" })}
      ${inviteRequired && !local ? field({ name: "invite", label: "Código de acesso", ph: "Recebido após o pagamento" }) : ""}
      ${field({ name: "email", label: "E-mail", type: "email", auto: "email", ph: "voce@email.com" })}
      ${field({ name: "password", label: "Senha", type: "password", auto: "new-password", ph: "8 ou mais caracteres", min: 8 })}
      <div class="au-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></div>
      <label class="au-check"><input type="checkbox" name="terms" required><span>Aceito os <a href="privacy.html" target="_blank">termos e a privacidade</a></span></label>
      <p class="au-err" role="alert"></p>
      <button class="au-btn" type="submit"><span class="t">Criar conta grátis</span>${icon("arrow")}</button>
      <p class="au-swap">Já tem conta? <button type="button" class="au-link strong" data-swap="login">Entrar</button></p>
    </form>`;

  root.innerHTML = `<div class="au" data-mode="${mode}">
    <div class="au-bg" aria-hidden="true"><i class="o1"></i><i class="o2"></i><i class="o3"></i>${Array.from({ length: 16 }, (_, i) => `<b style="--x:${(i * 61) % 100}%;--d:${(i * 1.7) % 11}s;--s:${4 + (i * 7) % 9}px;--t:${12 + (i * 5) % 10}s"></b>`).join("")}</div>
    <a class="au-home" href="#" data-home>${icon("arrow")} Voltar ao início</a>
    <div class="au-card">
      <div class="au-banner" aria-hidden="true">${brand}${art()}</div>
      <section class="au-pane" data-pane="register" aria-label="Criar conta">${regForm}</section>
      <section class="au-pane" data-pane="login" aria-label="Entrar">${resetToken ? resetForm : ""}${loginForm}</section>
      <div class="au-cover" aria-hidden="true">
        <div class="au-art">${brand}${art()}
          <p class="au-say"><span data-say="login">Suas candidaturas <em class="s">esperam por você.</em></span><span data-say="register">Um CV <em class="s">sob medida</em> para cada vaga.</span></p>
          <small class="au-copy">© ${year} JobPilot Ireland${local ? " · conta neste navegador" : ""}</small></div>
        <div class="au-mid">${brand}</div>
      </div>
      <p class="au-help">${contactEmail ? `Problemas para entrar? <a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>` : `<a href="privacy.html">Privacidade e termos</a>`}${local && appUrl ? ` · <a href="${esc(appUrl)}">Já é Pro? Entre aqui</a>` : ""}</p>
    </div></div>`;

  const $ = (s, el = root) => el.querySelector(s);
  const au = $(".au"), card = $(".au-card"), cover = $(".au-cover"), artEl = $(".au-art");
  let W = 1, H = 1, pose = { ...POSE[mode] }, anim = null, raf = 0, phase = Math.random() * 6, alive = true, busy = false;
  const narrow = () => isNarrow();

  // ---- formas ----
  const wave = (yn) => Math.sin(yn * Math.PI * 1.45 + phase) * 0.72 + Math.sin(yn * Math.PI * 3.2 + phase * 1.6) * 0.28;
  function edges(t) {
    const amp = Math.min(34, W * 0.034), wob = W * 0.06;
    const L = [], R = [];
    for (let i = 0; i < ROWS; i++) {
      const yn = i / (ROWS - 1), y = lerp(-0.05, 1.05, yn) * H;
      let xl, xr;
      if (!anim) {
        xl = pose.L * W - amp * pose.wL * wave(yn);
        xr = pose.R * W + amp * pose.wR * wave(yn);
      } else {
        const { from, to, lagL, lagR, leadR } = anim;
        const pr = (lead, o) => (lead ? ease(clamp((t - o * 0.3) / 0.7)) : ease(clamp((t - 0.14 - o * 0.3) / 0.56)));
        const pl = pr(!leadR, lagL[i]), pR = pr(leadR, lagR[i]);
        xl = lerp(from.L, to.L, pl) * W - amp * lerp(from.wL, to.wL, pl) * wave(yn) - wob * Math.sin(Math.PI * pl) * (lagL[i] - 0.5);
        xr = lerp(from.R, to.R, pR) * W + amp * lerp(from.wR, to.wR, pR) * wave(yn) + wob * Math.sin(Math.PI * pR) * (lagR[i] - 0.5);
      }
      xl = Math.min(xl, xr);
      L.push([xl, y]); R.push([xr, y]);
    }
    return { L, R };
  }
  function draw(now) {
    let t = 0;
    if (anim) {
      t = clamp((now - anim.start) / anim.dur);
      if (!anim.midDone && t >= anim.mid) { anim.midDone = true; anim.onMid?.(); }
      if (t >= 1) { const a = anim; pose = { ...a.to }; anim = null; a.done?.(); }
    }
    const { L, R } = edges(t);
    const Lr = [...L].reverse();
    const d = `M${R[0][0].toFixed(1)},${R[0][1].toFixed(1)}${smoothPath(R)}L${Lr[0][0].toFixed(1)},${Lr[0][1].toFixed(1)}${smoothPath(Lr)}Z`;
    cover.style.clipPath = cover.style.webkitClipPath = `path("${d}")`;
    // A ilustração acompanha o centro do painel e some um pouco no meio da travessia.
    const cx = (L.reduce((s, p) => s + clamp(p[0], 0, W), 0) + R.reduce((s, p) => s + clamp(p[0], 0, W), 0)) / (2 * ROWS);
    const aw = artEl.offsetWidth || W * 0.56;
    const k = anim ? Math.sin(Math.PI * t) : 0;
    artEl.style.transform = `translate3d(${(cx - aw / 2).toFixed(1)}px,0,0) scale(${(1 - 0.05 * k).toFixed(3)})`;
    artEl.style.opacity = (1 - 0.85 * k).toFixed(3);
  }
  function loop(now) {
    if (!alive || !root.contains(au)) { alive = false; return; }
    if (!reduceMotion()) phase += 0.006;
    draw(now);
    raf = requestAnimationFrame(loop);
  }
  function measure() {
    const r = card.getBoundingClientRect(); W = r.width || 1; H = r.height || 1;
    au.classList.toggle("narrow", narrow());
    if (!anim) pose = { ...(narrow() ? POSE.offR : POSE[mode]) };
  }
  const ro = new ResizeObserver(() => { measure(); draw(performance.now()); });
  ro.observe(card);
  measure();
  raf = requestAnimationFrame(loop);

  function run(from, to, { dur = 1150, leadR, mid = 0.5, onMid, done } = {}) {
    return new Promise((res) => {
      if (reduceMotion()) { onMid?.(); pose = { ...to }; done?.(); return res(); }
      anim = { from: { ...from }, to: { ...to }, start: performance.now(), dur, leadR, lagL: lagProfile(), lagR: lagProfile(), mid, onMid, midDone: false, done: () => { done?.(); res(); } };
    });
  }

  // ---- painéis e formulário ----
  function showPane(m, instant) {
    for (const p of root.querySelectorAll(".au-pane")) {
      const on = p.dataset.pane === m;
      p.classList.toggle("on", on);
      p.inert = !on;
      if (instant) p.classList.add("instant"); else p.classList.remove("instant");
    }
    au.dataset.mode = m;
  }
  showPane(mode, true);
  requestAnimationFrame(() => root.querySelectorAll(".au-pane").forEach((p) => p.classList.remove("instant")));

  async function setMode(m, { focus = true } = {}) {
    if (m === mode || busy) return;
    busy = true;
    const prev = mode; mode = m;
    opts.onMode?.(m);
    resetForgot();
    if (narrow()) {
      await run(POSE.offR, POSE.full, { dur: 620, leadR: false, mid: 2 });
      showPane(m, true);
      window.scrollTo(0, 0);
      await run(POSE.full, POSE.offL, { dur: 620, leadR: false, mid: 2 });
      pose = { ...POSE.offR };
      root.querySelectorAll(".au-pane").forEach((p) => p.classList.remove("instant"));
    } else {
      root.querySelectorAll(".au-pane").forEach((p) => { p.classList.remove("on"); p.inert = true; });
      await run(POSE[prev], POSE[m], { leadR: m === "register", mid: 0.48, onMid: () => showPane(m) });
    }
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
        // O painel cobre o cartão inteiro e a tela se abre para o app.
        const from = narrow() ? POSE.offR : POSE[mode];
        await run(from, POSE.full, { dur: 900, leadR: narrow() ? false : mode === "login", mid: 2 });
        au.classList.add("leaving");
        await new Promise((r) => setTimeout(r, reduceMotion() ? 0 : 420));
        destroy();
        await opts.onDone?.();
      } catch (x) {
        err.textContent = x.message || "Não deu certo. Tente de novo.";
        shake(form);
        btn.classList.remove("loading"); btn.disabled = false; busy = false;
      }
    });
  }

  function destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); }
  setTimeout(() => $(`[data-pane="${mode}"] input`)?.focus({ preventScroll: true }), 60);
  return { setMode, destroy, get mode() { return mode; } };
}
