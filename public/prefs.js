// Preferências aprendidas, guardadas só neste aparelho ("Não quero", salvar, enviar).
// A conta da regra (quanto cada sinal pesa, no máximo 8 pontos) está em rank.js. Aqui é só guardar e ler.
import { recordSignal, rankJobs, whyLine, companyKey } from "./rank.js";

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
// "Não quero": pergunta o motivo. ui = { openModal, closeModal, esc, toast, $ }.
export function askNotWanted(owner, j, ui, done) {
  const R = [["cidade", "Longe de mim"], ["area", "Não é a minha área"], ["empresa", "Não quero esta empresa"], ["", "Outro motivo"]];
  ui.openModal(`<h2>Esconder esta vaga?</h2><p class="sub">${ui.esc(j.title)}${j.company ? " · " + ui.esc(j.company) : ""}</p>
    <p class="small muted">Diga o motivo e as próximas listas levam isso em conta. Fica só neste aparelho. Dá para desfazer em Meus dados.</p>
    <div class="chiprow" id="nope-why">${R.map(([k, l]) => `<button type="button" class="chipbtn" data-why="${k}">${ui.esc(l)}</button>`).join("")}</div>`);
  ui.$("#nope-why").onclick = (e) => {
    const b = e.target.closest("[data-why]"); if (!b) return;
    notWanted(owner, j, b.dataset.why);
    ui.closeModal();
    ui.toast(b.dataset.why ? "Vaga escondida. Vagas parecidas vão aparecer mais abaixo." : "Vaga escondida.");
    done?.();
  };
}
// Cartão de "Meus dados": o que a ordem aprendeu, com o botão para esquecer.
export function prefsCardHtml(owner, { esc, icon }) {
  const { hidden, rows } = prefsSummary(loadPrefs(owner));
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const line = (r) => `<li>Vagas ${esc(r.label)}: ${r.up ? `salvou ou enviou ${r.up}` : ""}${r.up && r.down ? ", " : ""}${r.down ? `"Não quero" ${r.down}` : ""}</li>`;
  return `<div class="card"><h3>${icon("bulb")} O que a ordem das vagas aprendeu</h3>
    <p class="muted" style="margin-top:0">${hidden || rows.length ? `${n(hidden, "vaga escondida", "vagas escondidas")}.${rows.length ? " Isso muda a ordem em no máximo 8 pontos:" : " Ainda não muda a ordem: precisa de 2 sinais parecidos."}` : "Nada ainda. Quando você salva, envia ou marca “Não quero”, a ordem das vagas se ajusta aos poucos."}</p>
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
