// Casca do app no celular: voltar, rolagem, teclado e janela que arrasta. Carregado pelo app.js logo depois da
// abertura (fora da 1ª tela). Sem este módulo o app funciona igual, só sem estes cuidados.
//
// Histórico: cada entrada ganha um número (nid), sempre crescente na pilha. Abrir a janela (#modal) ou o menu
// "Mais" (#sheet) empurra uma entrada com a mesma URL e { ov: "modal" | "sheet" }, assim o voltar do Android, o
// gesto de voltar e o botão do navegador FECHAM a janela em vez de sair da tela. Fechar pelo X, por Esc ou
// arrastando não mexe no histórico (history.back() junto com location.hash dá corrida no Chrome); a entrada vira
// "fantasma" e é pulada na próxima vez que a pessoa voltar ou avançar, sem "voltar morto".
const SEQ = "sw-nav-seq", POS = "sw-nav-pos";
let seq = +sessionStorage.getItem(SEQ) || 0, cb = {}, last = null, lastHash = location.hash, skipT = 0, skipping = false, missed = false, restoring = false, firstNid = 0;
const mem = (() => { try { return JSON.parse(sessionStorage.getItem(POS) || "{}"); } catch { return {}; } })();
const next = () => { sessionStorage.setItem(SEQ, ++seq); return seq; };
const orig = history.replaceState.bind(history);
const stamp = () => { if (!history.state?.nid) orig({ ...(history.state || {}), nid: next() }, ""); last = history.state; };
const openKind = () => (!document.getElementById("modal")?.hidden ? "modal" : document.getElementById("sheet")?.classList.contains("open") ? "sheet" : null);
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// O app troca a URL com replaceState(null, …) em vários lugares: o número e a marca da entrada continuam.
history.replaceState = function (s, t, u) {
  const keep = history.state?.nid ? { nid: history.state.nid, ...(history.state.ov ? { ov: history.state.ov, base: history.state.base } : {}) } : {};
  orig(s == null ? (keep.nid ? keep : s) : typeof s === "object" ? { ...keep, ...s } : s, t, u);
  last = history.state;
};

export function opened(kind) {
  if (history.state?.ov === kind && openKind() === kind) return; // já está na entrada desta janela
  stamp();
  history.pushState({ nid: next(), ov: kind, base: history.state.nid }, "");
  last = history.state;
}
function skip(dir) {
  skipping = true; clearTimeout(skipT);
  skipT = setTimeout(land, 500); // avançar no fim da pilha não dispara nada
  dir < 0 ? history.back() : history.forward();
}
function land() {
  clearTimeout(skipT);
  const was = skipping; skipping = false;
  // Pulou entradas: o hashchange do meio foi ignorado; se a URL final é outra, mostra a tela dela.
  if (was || missed) setTimeout(() => { if (location.hash !== lastHash) { lastHash = location.hash; cb.onHash?.(); } missed = false; }, 30);
}
addEventListener("popstate", () => {
  if (!history.state) return; // o Chrome também dispara popstate num link #/…: é tela nova, não voltar (o hashchange cuida)
  const to = history.state, from = last || {}, passing = skipping;
  last = history.state;
  if (location.hash !== lastHash) { restoring = true; setTimeout(() => (restoring = false), 2500); } // a tela vai mudar: não grava a rolagem da tela que sai na entrada nova
  const dir = (to.nid || 0) < (from.nid || Infinity) ? -1 : 1;
  const open = openKind(), wasOpen = !!open && open === from.ov;
  if (open && to.ov !== open) cb.close?.(open); // voltar com a janela ou o menu aberto: só fecha
  if (to.ov && to.ov !== openKind()) return skip(dir); // entrada de uma janela que já fechou
  if (!passing && !wasOpen && from.ov && dir < 0 && to.nid && to.nid === from.base) return skip(-1); // fechou pelo X: este voltar sai da tela
  land();
});
addEventListener("hashchange", () => { if (skipping) { missed = true; return; } lastHash = location.hash; stamp(); });
export const isSkipping = () => skipping;
export const canGoBack = () => (history.state?.nid || 0) > firstNid;

// ---------- rolagem ----------
// Nova tela abre no topo; voltar (ou avançar) devolve a rolagem que a entrada tinha.
let raf = 0;
addEventListener("scroll", () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const n = history.state?.nid; if (n && !restoring && !openKind()) mem[n] = Math.round(scrollY); }); }, { passive: true });
addEventListener("pagehide", () => { try { const k = Object.keys(mem).map(Number).sort((a, b) => b - a).slice(0, 60); sessionStorage.setItem(POS, JSON.stringify(Object.fromEntries(k.map((n) => [n, mem[n]])))); } catch {} });
export const savedY = () => { const n = history.state?.nid; return n && n in mem ? mem[n] : null; };
export function restore(y) {
  if (y == null) { scrollTo(0, 0); restoring = false; return; }
  const t0 = performance.now();
  const go = () => { // a lista pode crescer depois do primeiro desenho
    scrollTo(0, y);
    if (Math.abs(scrollY - y) > 2 && performance.now() - t0 < 1200) return requestAnimationFrame(go);
    restoring = false;
  };
  go();
}
export const settled = () => { restoring = false; };

// ---------- teclado (visualViewport) ----------
// O teclado do celular encolhe só a área visível: a barra de baixo e a janela ficariam atrás dele. --kb é a altura
// coberta pelo teclado, --vvh a altura visível; body.kb-open quando há um campo em foco e o teclado está aberto.
const editable = (el) => el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|file|range|color|hidden|image)$/.test(el.type)));
function vv() {
  const v = window.visualViewport; if (!v || v.scale > 1.05) return;
  const kb = Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)), root = document.documentElement.style;
  root.setProperty("--kb", kb + "px"); root.setProperty("--vvh", Math.round(v.height) + "px"); root.setProperty("--vvt", Math.round(v.offsetTop) + "px");
  const on = kb > 120 && editable(document.activeElement);
  if (on !== document.body.classList.contains("kb-open")) document.body.classList.toggle("kb-open", on);
  if (on) reveal(document.activeElement);
}
// O campo em foco e o botão principal do formulário (Continuar, Salvar, Buscar…) ficam acima do teclado. Barras de
// ação grudadas no rodapé (.wz-nav, .tfoot) sobem com o teclado pelo CSS (bottom: var(--kb)); aqui é o botão solto.
const stuckBar = (b) => { for (let e = b; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === "sticky" || p === "fixed") return e.matches(".modal") ? null : e; } return null; };
function reveal(el) {
  const v = window.visualViewport; if (!v || !editable(el)) return;
  const box = el.closest(".modal-box"), top = box ? Math.max(box.getBoundingClientRect().top, v.offsetTop) : v.offsetTop;
  let bottom = (box ? Math.min(box.getBoundingClientRect().bottom, v.offsetTop + v.height) : v.offsetTop + v.height) - 12;
  const by = (d) => (box ? (box.scrollTop += d) : scrollBy(0, d));
  const scope = el.form || el.closest(".modal-box, .fr, .wizard, .card, main"), y0 = el.getBoundingClientRect().top;
  const btn = scope && [...scope.querySelectorAll('button[type=submit], button:not([type]), .btn.primary')].find((b) => b.offsetHeight && !b.disabled && (b.type === "submit" || b.matches(".btn.primary")) && (b.getBoundingClientRect().top >= y0 - 4 || stuckBar(b)));
  const bar = btn && stuckBar(btn);
  if (bar) bottom = Math.min(bottom, bar.getBoundingClientRect().top - 8); // a barra grudada (Continuar) cobre o fim da área visível
  let r = el.getBoundingClientRect();
  if (r.bottom > bottom || r.top < top + 8) { by(r.top - (top + bottom) / 2 + r.height / 2); r = el.getBoundingClientRect(); }
  if (!btn || bar) return;
  const br = btn.getBoundingClientRect();
  if (br.bottom > bottom && br.bottom - r.top < bottom - top - 8) by(br.bottom - bottom);
}
if (window.visualViewport) { visualViewport.addEventListener("resize", vv); visualViewport.addEventListener("scroll", vv); }
addEventListener("focusin", (e) => { if (document.body.classList.contains("kb-open")) requestAnimationFrame(() => reveal(e.target)); else setTimeout(vv, 350); });
addEventListener("focusout", () => setTimeout(vv, 60));

// ---------- janela como sheet: arrastar para baixo fecha ----------
const narrow = () => matchMedia("(max-width: 820px)").matches;
function sheetDrag(box) {
  let y0 = 0, x0 = 0, t0 = 0, dy = 0, on = false, off = false;
  const reset = (anim) => { box.style.transition = anim && !reduce() ? "transform .2s var(--ease)" : ""; box.style.transform = ""; box.parentElement.style.background = ""; };
  box.addEventListener("touchstart", (e) => {
    on = false; off = !narrow() || e.touches.length > 1 || box.scrollTop > 0 || (editable(e.target) && !e.target.closest(".modal-grab"));
    // Começa dentro de algo que rola sozinho (abas, texto longo): o gesto é dele.
    for (let el = e.target; !off && el && el !== box; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 2 && el.scrollTop > 0) off = true;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = performance.now(); dy = 0;
  }, { passive: true });
  box.addEventListener("touchmove", (e) => {
    if (off) return;
    const d = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (!on) { if (dx > 10 && dx > Math.abs(d)) { off = true; return; } if (d < -4) { off = true; return; } if (d > 8 && box.scrollTop <= 0) on = true; else return; }
    e.preventDefault(); dy = Math.max(0, d);
    box.style.transition = "none"; box.style.transform = `translateY(${dy}px)`;
    box.parentElement.style.background = `rgba(8, 20, 14, ${Math.max(0, .5 - dy / 900)})`;
  }, { passive: false });
  box.addEventListener("touchend", () => {
    if (!on) return; on = false;
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > Math.min(140, box.offsetHeight * .3) || (v > .5 && dy > 50)) {
      if (reduce()) { reset(false); cb.close?.("modal"); return; }
      box.style.transition = "transform .18s ease-in"; box.style.transform = "translateY(105%)";
      setTimeout(() => { cb.close?.("modal"); reset(false); }, 170);
    } else reset(true);
  });
  box.addEventListener("touchcancel", () => { if (on) { on = false; reset(true); } });
}

export function init(opts) {
  cb = opts;
  history.scrollRestoration = "manual";
  stamp(); firstNid = history.state.nid;
  const modal = document.getElementById("modal");
  // A janela pode ser aberta por qualquer tela (openModal): observa o atributo hidden.
  new MutationObserver(() => { if (!modal.hidden) opened("modal"); }).observe(modal, { attributes: true, attributeFilter: ["hidden"] });
  if (!modal.hidden) opened("modal");
  sheetDrag(modal.querySelector(".modal-box"));
  vv();
}
