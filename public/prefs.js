// Preferências aprendidas, guardadas só neste aparelho ("Não quero", salvar, enviar).
// A conta da regra (quanto cada sinal pesa, no máximo 8 pontos) está em rank.js. Aqui é só guardar e ler.
import { recordSignal, rankJobs, whyLine, companyKey } from "./rank.js";
export { placeLabel } from "./places.js"; // local curto no cartão ("Athenry, Co. Galway")

const key = (owner) => `sw-prefs:${String(owner || "guest").toLowerCase()}`;
const blank = () => ({ v: 1, f: {}, names: {}, hide: {} });

export function loadPrefs(owner) {
  try { const p = JSON.parse(localStorage.getItem(key(owner)) || "null"); return p && p.v === 1 ? p : blank(); } catch { return blank(); }
}
function save(owner, p) {
  // Guarda só as 300 vagas escondidas mais recentes (o resto já saiu do feed).
  const ids = Object.entries(p.hide || {}).sort((a, b) => b[1] - a[1]).slice(0, 300);
  p.hide = Object.fromEntries(ids);
  try { localStorage.setItem(key(owner), JSON.stringify(p)); } catch { /* sem espaço: a preferência vale só nesta sessão */ }
  return p;
}
// Chave estável da vaga: a do feed quando existe (a mesma vaga salva tem outro id local).
export const jobKey = (j) => String(j?.external_id || j?.fid || j?.id || "");
export const isHidden = (p, j) => Boolean(p?.hide?.[jobKey(j)]);

// "Não quero": esconde a vaga e, com motivo (cidade, area, empresa), aprende.
export function notWanted(owner, job, reason = "") {
  const p = recordSignal(loadPrefs(owner), job, "down", reason);
  p.hide[jobKey(job)] = Date.now();
  return save(owner, p);
}
// Salvou ou enviou: conta a favor.
export function liked(owner, job) { return save(owner, recordSignal(loadPrefs(owner), job, "up")); }
export function undoHide(owner, job) { const p = loadPrefs(owner); delete p.hide[jobKey(job)]; return save(owner, p); }
export function resetPrefs(owner) { try { localStorage.removeItem(key(owner)); } catch { /* nada */ } return blank(); }

// Resumo para "Meus dados": o que o app aprendeu, em frases curtas.
export function prefsSummary(p) {
  const rows = Object.entries(p?.f || {}).filter(([, [u, d]]) => u + d >= 2)
    .map(([k, [u, d]]) => ({ k, label: p.names?.[k] || k, up: u, down: d })).sort((a, b) => (b.up + b.down) - (a.up + a.down));
  return { hidden: Object.keys(p?.hide || {}).length, rows };
}

// ---------- Telas (aqui, e não no app.js, para não pesar a 1ª tela) ----------
// "Não quero" em 1 toque: o cartão some na hora e no lugar fica uma linha fina com "Por quê?" (opcional) e "Desfazer".
// Sem motivo, só esconde (não aprende nada). Com motivo, a ordem aprende (rank.js). Desfazer volta tudo, inclusive o que aprendeu.
// card = o elemento do cartão (some e volta no Desfazer). ui = { esc, toast }. done(hidden) avisa quem desenhou a lista.
const WHY = [["cidade", "Longe de mim"], ["area", "Não é a minha área"], ["empresa", "Esta empresa não"]];
function unlearn(owner, job, reason) {
  if (!reason) return;
  const p = loadPrefs(owner), inc = recordSignal(blank(), job, "down", reason).f;
  for (const [k, [, d]] of Object.entries(inc)) { const c = p.f[k]; if (!c) continue; c[1] = Math.max(0, c[1] - d); if (!c[0] && !c[1]) { delete p.f[k]; delete p.names[k]; } }
  save(owner, p);
}
export function nopeInline(owner, j, card, ui, done) {
  notWanted(owner, j, "");
  let why = "";
  const row = document.createElement("div");
  row.className = "nope-row"; row.setAttribute("role", "status"); if (card?.dataset?.id) row.dataset.id = card.dataset.id;
  const draw = () => {
    row.innerHTML = `<p class="nope-msg"><b>Vaga escondida.</b> ${why ? "Entendido: vagas parecidas vão mais para baixo." : "Por quê? <span class=\"muted\">(opcional)</span>"}</p>
      ${why ? "" : `<div class="nope-why">${WHY.map(([k, l]) => `<button type="button" class="chipbtn" data-why="${k}">${ui.esc(l)}</button>`).join("")}</div>`}
      <button type="button" class="linkbtn nope-undo" data-undo>Desfazer</button>`;
  };
  draw();
  row.addEventListener("click", (e) => {
    const b = e.target.closest("[data-why], [data-undo]"); if (!b) return;
    e.stopPropagation();
    if (b.dataset.why) { why = b.dataset.why; save(owner, recordSignal(loadPrefs(owner), j, "down", why)); draw(); row.querySelector("[data-undo]").focus({ preventScroll: true }); return; }
    unlearn(owner, j, why); undoHide(owner, j);
    if (card) { row.replaceWith(card); card.querySelector("[data-nope], .hj-skip")?.focus({ preventScroll: true }); } else row.remove();
    ui.toast?.("Vaga de volta na lista.");
    done?.(false);
  });
  if (card?.isConnected) { card.replaceWith(row); row.querySelector("[data-why]")?.focus({ preventScroll: true }); }
  done?.(true);
  return row;
}
// Gesto de arrastar o cartão para o lado (só toque; os botões continuam valendo). Esquerda = Não quero; direita = Salvar.
// root recebe o gesto de todos os cartões (sel). act(card, "left"|"right") faz a ação; devolve false se não deu.
export function swipeCards(root, sel, act, { canRight = () => true } = {}) {
  if (!root || root.dataset.swipe) return;
  root.dataset.swipe = 1;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let g = null, lastSwipe = 0;
  // O toque que terminou um arrasto não pode virar "abrir a vaga".
  root.addEventListener("click", (e) => { if (e.isTrusted && Date.now() - lastSwipe < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  const reset = (c) => { c.style.transform = ""; c.style.transition = ""; c.classList.remove("sw-l", "sw-r", "sw-go"); };
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || e.target.closest("input, textarea, select, .nope-row")) return;
    const c = e.target.closest(sel); if (!c) return;
    g = { c, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
  }, { passive: true });
  root.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; } // rolando a lista
      if (Math.abs(dx) < 14) return;
      g.on = true; try { g.c.setPointerCapture(e.pointerId); } catch {}
    }
    g.dx = dx < 0 || canRight(g.c) ? dx : dx / 4;
    g.c.style.transition = "none";
    g.c.style.transform = `translateX(${g.dx}px)`;
    const far = Math.abs(g.dx) > Math.min(110, g.c.offsetWidth * 0.35);
    g.c.classList.toggle("sw-l", g.dx < 0); g.c.classList.toggle("sw-r", g.dx > 0); g.c.classList.toggle("sw-go", far);
  }, { passive: true });
  const end = async (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { c, dx, on } = g; g = null;
    if (!on) return;
    lastSwipe = Date.now();
    const dir = dx < 0 ? "left" : "right", far = Math.abs(dx) > Math.min(110, c.offsetWidth * 0.35);
    c.style.transition = still ? "none" : "transform .18s ease";
    if (!far || (dir === "right" && !canRight(c))) { c.style.transform = ""; setTimeout(() => reset(c), 200); return; }
    if (dir === "left") c.style.transform = `translateX(${-c.offsetWidth}px)`; else c.style.transform = "";
    setTimeout(async () => { reset(c); await act(c, dir); }, still ? 0 : 160);
  };
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", (e) => { if (g && e.pointerId === g.id) { reset(g.c); g = null; } });
}
// Cartão de "Meus dados": o que a ordem aprendeu, com o botão para esquecer.
export function prefsCardHtml(owner, { esc, icon }) {
  const { hidden, rows } = prefsSummary(loadPrefs(owner));
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const line = (r) => `<li>Vagas ${esc(r.label)}: ${r.up ? `salvou ou enviou ${r.up}` : ""}${r.up && r.down ? ", " : ""}${r.down ? `"Não quero" ${r.down}` : ""}</li>`;
  return `<div class="card"><h3>${icon("bulb")} O que a ordem das vagas aprendeu</h3>
    <p class="muted mt-0">${hidden || rows.length ? `${n(hidden, "vaga escondida", "vagas escondidas")}.${rows.length ? " Isso muda a ordem em no máximo 8 pontos:" : " Ainda não muda a ordem: precisa de 2 sinais parecidos."}` : "Nada ainda. Quando você salva, envia ou marca “Não quero”, a ordem das vagas se ajusta aos poucos."}</p>
    ${rows.length ? `<ul class="small">${rows.slice(0, 6).map(line).join("")}</ul>` : ""}
    ${hidden || rows.length ? `<button class="btn" id="prefs-reset">${icon("refresh")} Esquecer preferências</button>` : ""}</div>`;
}

// Lista na ordem do rank.js, sem as vagas escondidas (as que já viraram candidatura ficam).
export const visibleRanked = (jobs, owner, profile, query = "") => { const p = loadPrefs(owner); return rankJobs(jobs.filter((j) => j.application || !isHidden(p, j)), { profile, prefs: p, query }); };
// "Por que esta vaga" + o ajuste das preferências, numa linha.
export const cardWhy = (j) => [whyLine(j), j.rank?.pref?.why].filter(Boolean).join(" ");

// ---------- Plano da 1ª vez (QA-01): a tela "Pronto", o Turbo e o Início contam as mesmas vagas ----------
// Grava no perfil os cargos, o lugar e as vagas que o plano contou. Devolve true se mudou algo.
export function keepPlan(p, plan) {
  const terms = (plan?.terms || []).slice(0, 5);
  if (!terms.length) return false;
  const county = plan.fields?.county?.value;
  if (county && !(p.ireland?.counties || []).length) p.ireland = { ...p.ireland, counties: [county] };
  const ids = [...new Set([...(plan.firstBatch || []).map((b) => String(b.id)), ...(plan.ids || []).map(String)])].slice(0, 400);
  // Os cargos ficam à parte (targetRoles não muda): refazer o plano com este perfil dá os mesmos cargos.
  p.prefs = { ...p.prefs, plan: { terms, ids, at: Date.now() } };
  return true;
}
// A vaga do 1º CV também entra na lista do plano.
export function addPlanJob(p, fid) {
  const ids = p.prefs?.plan?.ids || [];
  if (!fid || ids.includes(String(fid))) return false;
  p.prefs = { ...p.prefs, plan: { ...p.prefs?.plan, ids: [String(fid), ...ids].slice(0, 401) } };
  return true;
}
// "Preparar mais": no máximo 2 por empresa (contando as já feitas) e o mesmo cargo na mesma empresa uma vez.
const titleKey = (t) => String(t || "").toLowerCase().replace(/\(.*?\)|[-–|,].*$/g, "").replace(/\b(senior|junior|sr|jr|ii|iii|i)\b/g, "").replace(/\s+/g, " ").trim();
export function spreadPick(list, done = []) {
  const per = {}, seen = new Set();
  for (const j of done) { const c = companyKey(j.company); per[c] = (per[c] || 0) + 1; seen.add(c + "|" + titleKey(j.title)); }
  return list.filter((j) => { const c = companyKey(j.company), k = c + "|" + titleKey(j.title); if (seen.has(k) || (per[c] || 0) >= 2) return false; seen.add(k); per[c] = (per[c] || 0) + 1; return true; });
}
// Ids do plano ainda válidos (uma semana; depois a busca normal basta).
export const planIds = (p) => (Date.now() - (+p?.prefs?.plan?.at || 0) < 7 * 864e5 ? p.prefs.plan.ids || [] : []);
// Cargos para o Turbo e o Início: os do plano (uma semana), senão os do perfil.
export const planRoles = (p) => { const t = planIds(p).length ? p.prefs.plan.terms || [] : []; return (t.length ? t : p?.targetRoles || []).slice(0, 5); };
// O Turbo usa exatamente as vagas do plano quando os cargos pedidos são os do plano (QA-01).
export const planCovers = (p, roles) => { const t = new Set((p?.prefs?.plan?.terms || []).map((x) => String(x).toLowerCase())); return planIds(p).length > 0 && roles.length > 0 && roles.every((r) => t.has(String(r).toLowerCase())); };
