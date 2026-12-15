// Versão estática (GitHub Pages): imita a API do servidor dentro do navegador.
// Os dados ficam no localStorage deste navegador. Sem IA (a chave ficaria exposta).
import { heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicFollowup, heuristicInterviewPrep, detectVisa, demoJobs } from "./heuristic.js";

const KEY = "jobpilot-data-v1";
const GHOST_DAYS = 21;
const FOLLOWUP_DAYS = 7;
const STATUSES = ["draft", "ready", "applied", "screening", "interview", "offer", "rejected", "ghosted", "withdrawn"];
const RESPONDED = ["screening", "interview", "offer", "rejected"];
const now = () => new Date().toISOString();
// Plano grátis só vale quando existe a versão Pro (site-config.js → appUrl). Sem ela, tudo liberado.
const SITE = globalThis.JOBPILOT_SITE || {};
const LIMITED = Boolean(SITE.appUrl);
const FREE = Number(SITE.freeCredits ?? 3);
const upgradeErr = () => Object.assign(err(`Você usou as ${FREE} candidaturas completas do plano grátis. Assine o Pro para continuar sem limite.`, 402), { upgrade: true });

function emptyProfile() {
  return {
    personal: { name: "", headline: "", email: "", phone: "", location: "Dublin, Ireland", linkedin: "", github: "", website: "" },
    ireland: { visaStatus: "", availableFrom: "", counties: ["Dublin"], remoteOk: true },
    targetRoles: [], summary: "", skills: [], experience: [], education: [], projects: [],
    certifications: [], languages: [{ name: "English", level: "" }, { name: "Portuguese", level: "Native" }],
    knowledgeBank: [],
  };
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.profile) return d; } catch { /* dados corrompidos: recomeça */ }
  return { profile: emptyProfile(), jobs: [], applications: [], events: [], seq: 1 };
}
let db = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const nextId = () => db.seq++;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const exportData = () => JSON.stringify(db, null, 1);
export function wipe() { localStorage.removeItem(KEY); db = load(); }
export function importData(text) {
  const d = JSON.parse(text);
  if (!d?.profile || !Array.isArray(d.jobs)) throw err("Arquivo de backup inválido");
  db = d; save();
}

const appOf = (jobId) => db.applications.find((a) => a.job_id === jobId);
const jobOut = (j) => ({ ...j, application: appOf(j.id) ? { id: appOf(j.id).id, status: appOf(j.id).status } : null });
const logEvent = (appId, type, detail) => db.events.push({ id: nextId(), application_id: appId, type, detail, created_at: now() });

function saveJob(kind, j) {
  let row = db.jobs.find((x) => x.source === j.source && x.external_id === j.external_id);
  const m = heuristicMatch(db.profile, j);
  if (row) Object.assign(row, { title: j.title, description: j.description, salary: j.salary || null });
  else {
    row = {
      id: nextId(), kind, source: j.source, external_id: j.external_id || crypto.randomUUID(), title: j.title || "Sem título",
      company: j.company || null, location: j.location || null, url: j.url || null,
      apply_email: j.apply_email || (j.description || "").match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] || null,
      description: j.description || "", salary: j.salary || null, remote: !!j.remote, visa_sponsorship: detectVisa(j.description || ""),
      posted_at: j.posted_at || null, match_score: m.match_score, match_data: { ...m, mode: "heuristic" }, created_at: now(),
    };
    db.jobs.push(row);
  }
  return row;
}

function plan() {
  const used = db.creditsUsed || 0;
  return { tier: LIMITED ? "free" : "pro", source: LIMITED ? null : "open", freeCredits: FREE, creditsUsed: used, creditsLeft: LIMITED ? Math.max(0, FREE - used) : null };
}
function prepare(jobId) {
  const j = db.jobs.find((x) => x.id === jobId);
  if (!j) throw err("Vaga não encontrada");
  const charge = LIMITED && !appOf(j.id)?.cover_letter;
  if (charge && (db.creditsUsed || 0) >= FREE) throw upgradeErr();
  if (charge) db.creditsUsed = (db.creditsUsed || 0) + 1;
  const cv = j.kind === "freelance" ? null : heuristicTailor(db.profile, j);
  const letter = j.kind === "freelance" ? heuristicProposal(db.profile, j) : heuristicLetter(db.profile, j);
  let a = appOf(j.id);
  if (!a) { a = { id: nextId(), job_id: j.id, status: "ready", notes: "", applied_at: null, responded_at: null, created_at: now() }; db.applications.push(a); }
  Object.assign(a, { cv_data: cv, cover_letter: letter, ai_mode: "heuristic", updated_at: now() });
  if (a.status === "draft") a.status = "ready";
  if (cv) j.match_score = Math.round(cv.match_score);
  logEvent(a.id, "prepared", "CV e carta gerados (heurístico)");
  save();
  return detail(a.id);
}
function detail(id) {
  const a = db.applications.find((x) => x.id === id);
  if (!a) return null;
  return { ...a, followup_due: followupDue(a), job: db.jobs.find((j) => j.id === a.job_id), events: db.events.filter((e) => e.application_id === a.id).reverse() };
}
function followupDue(a) {
  if (a.status !== "applied" || !a.applied_at || Date.now() - new Date(a.applied_at) < FOLLOWUP_DAYS * 864e5) return false;
  return !db.events.some((e) => e.application_id === a.id && e.type === "followup_sent");
}
function autoGhost() {
  const limit = Date.now() - GHOST_DAYS * 864e5;
  for (const a of db.applications) if (a.status === "applied" && a.applied_at && new Date(a.applied_at) < limit) {
    a.status = "ghosted"; a.updated_at = now(); logEvent(a.id, "status", `Sem resposta após ${GHOST_DAYS} dias → ghosted`);
  }
  save();
}
function monday(d) { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); }

function stats() {
  autoGhost();
  const apps = db.applications, jobOf = (a) => db.jobs.find((j) => j.id === a.job_id) || {};
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, apps.filter((a) => a.status === s).length]));
  const sent = apps.filter((a) => a.applied_at), resp = sent.filter((a) => a.responded_at);
  const interviews = byStatus.interview + byStatus.offer;
  const weeks = {};
  sent.filter((a) => Date.now() - new Date(a.applied_at) < 56 * 864e5).forEach((a) => { const w = monday(a.applied_at); weeks[w] = (weeks[w] || 0) + 1; });
  const group = (fn) => Object.values(sent.reduce((acc, a) => { const k = fn(a); (acc[k] ||= { key: k, applied: 0, responded: 0 }); acc[k].applied++; if (a.responded_at) acc[k].responded++; return acc; }, {}));
  const band = (s) => (s >= 70 ? "alto (70+)" : s >= 40 ? "médio (40-69)" : "baixo (<40)");
  const days = resp.map((a) => (new Date(a.responded_at) - new Date(a.applied_at)) / 864e5);
  return {
    jobsSaved: db.jobs.filter((j) => j.kind === "job").length, gigsSaved: db.jobs.filter((j) => j.kind === "freelance").length,
    applied: sent.length, responded: resp.length, interviews, offers: byStatus.offer,
    appliedThisWeek: sent.filter((a) => Date.now() - new Date(a.applied_at) < 7 * 864e5).length,
    responseRate: sent.length ? Math.round((resp.length / sent.length) * 100) : 0,
    interviewRate: sent.length ? Math.round((interviews / sent.length) * 100) : 0,
    avgDaysToResponse: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
    byStatus, weekly: Object.entries(weeks).map(([start, n]) => ({ start, n })),
    bySource: group((a) => jobOf(a).source).map((g) => ({ source: g.key, applied: g.applied, responded: g.responded })),
    scoreBands: group((a) => band(jobOf(a).match_score || 0)).map((g) => ({ band: g.key, applied: g.applied, responded: g.responded })),
  };
}

const routes = [
  ["GET", /^\/api\/me$/, () => ({ id: 1, name: db.profile.personal.name || "você", email: db.profile.personal.email, aiEnabled: false, ghostDays: GHOST_DAYS, followupDays: FOLLOWUP_DAYS, hasAccess: true, pro: !LIMITED, plan: plan(), billing: LIMITED, isAdmin: false, local: true, priceLabel: SITE.priceLabel || "" })],
  ["GET", /^\/api\/config$/, () => ({ inviteRequired: false })],
  ["GET", /^\/api\/profile$/, () => structuredClone(db.profile)],
  ["PUT", /^\/api\/profile$/, (b) => { db.profile = b; save(); return { ok: true }; }],
  ["POST", /^\/api\/profile\/import$/, (b) => {
    const text = (b?.text || "").trim();
    if (text.length < 50) throw err("Cole o texto completo do seu CV");
    const p = heuristicImport(text);
    const known = new Set(db.profile.skills.map((x) => x.name.toLowerCase()));
    return { mode: "heuristic", profile: { ...db.profile, summary: p.summary || db.profile.summary, skills: [...db.profile.skills, ...p.skills.filter((s) => !known.has(s.name.toLowerCase()))] } };
  }],
  ["GET", /^\/api\/sources$/, () => [{ id: "demo", label: "Vagas de exemplo (demo)", kind: "job", enabled: true }]],
  ["POST", /^\/api\/search$/, (b) => {
    if (!b?.keywords?.trim()) throw err("Informe palavras-chave");
    const kind = b.kind || "job";
    const found = kind === "job" ? demoJobs(b.keywords).map((j) => saveJob(kind, j)) : [];
    save();
    return { jobs: found.map(jobOut).sort((x, y) => (y.match_score || 0) - (x.match_score || 0)), errors: kind === "freelance" ? ["A busca de freelas precisa da versão com servidor. Use “Colar vaga” e marque como freelance."] : [] };
  }],
  ["GET", /^\/api\/jobs\?kind=(\w+)$/, (b, [, kind]) => db.jobs.filter((j) => j.kind === kind).sort((x, y) => (y.match_score || 0) - (x.match_score || 0)).map(jobOut)],
  ["GET", /^\/api\/jobs\/(\d+)$/, (b, [, id]) => { const j = db.jobs.find((x) => x.id === +id); if (!j) throw err("Vaga não encontrada", 404); return { ...j, application: appOf(j.id) || null }; }],
  ["POST", /^\/api\/jobs$/, (b) => {
    if (!b.title || !b.description) throw err("Título e descrição são obrigatórios");
    const j = saveJob(b.kind || "job", { source: "manual", external_id: crypto.randomUUID(), ...b }); save(); return j;
  }],
  ["DELETE", /^\/api\/jobs\/(\d+)$/, (b, [, id]) => {
    const a = appOf(+id); if (a) { db.applications = db.applications.filter((x) => x !== a); db.events = db.events.filter((e) => e.application_id !== a.id); }
    db.jobs = db.jobs.filter((j) => j.id !== +id); save(); return { ok: true };
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/analyze$/, (b, [, id]) => {
    const j = db.jobs.find((x) => x.id === +id); const m = { ...heuristicMatch(db.profile, j), mode: "heuristic" };
    Object.assign(j, { match_score: m.match_score, match_data: m }); save(); return m;
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/prepare$/, (b, [, id]) => prepare(+id)],
  ["POST", /^\/api\/jobs\/prepare-batch$/, (b) => (b.ids || []).slice(0, 50).map((id) => { try { return { id, ok: true, application: prepare(id) }; } catch (e) { return { id, ok: false, error: e.message, upgrade: !!e.upgrade }; } })],
  ["POST", /^\/api\/jobs\/(\d+)\/track$/, (b, [, id]) => {
    const j = db.jobs.find((x) => x.id === +id); if (!j) throw err("Vaga não encontrada");
    let a = appOf(j.id);
    if (!a) { a = { id: nextId(), job_id: j.id, status: "applied", notes: "", applied_at: now(), responded_at: null, cv_data: null, cover_letter: null, created_at: now(), updated_at: now() }; db.applications.push(a); logEvent(a.id, "status", "Candidatura registrada (enviada por fora)"); save(); }
    return detail(a.id);
  }],
  ["GET", /^\/api\/applications$/, () => {
    autoGhost();
    return db.applications.map((a) => { const j = db.jobs.find((x) => x.id === a.job_id) || {};
      return { id: a.id, status: a.status, applied_at: a.applied_at, responded_at: a.responded_at, updated_at: a.updated_at, notes: a.notes, ai_mode: a.ai_mode,
        job_id: j.id, title: j.title, company: j.company, location: j.location, url: j.url, source: j.source, kind: j.kind, match_score: j.match_score, salary: j.salary, followup_due: followupDue(a) };
    }).sort((x, y) => (y.updated_at > x.updated_at ? 1 : -1));
  }],
  ["GET", /^\/api\/applications\/(\d+)$/, (b, [, id]) => detail(+id) || (() => { throw err("Não encontrada", 404); })()],
  ["PATCH", /^\/api\/applications\/(\d+)$/, (b, [, id]) => {
    const a = db.applications.find((x) => x.id === +id); if (!a) throw err("Candidatura não encontrada");
    if (b.status && b.status !== a.status) {
      if (!STATUSES.includes(b.status)) throw err("Status inválido");
      logEvent(a.id, "status", `${a.status} → ${b.status}`); a.status = b.status;
      if (b.status === "applied" && !a.applied_at) a.applied_at = now();
      if (RESPONDED.includes(b.status) && !a.responded_at) a.responded_at = now();
    }
    if (b.notes !== undefined) a.notes = b.notes;
    if (b.cv_data) a.cv_data = b.cv_data;
    if (b.cover_letter) a.cover_letter = b.cover_letter;
    a.updated_at = now(); save(); return detail(a.id);
  }],
  ["DELETE", /^\/api\/applications\/(\d+)$/, (b, [, id]) => {
    db.applications = db.applications.filter((a) => a.id !== +id); db.events = db.events.filter((e) => e.application_id !== +id); save(); return { ok: true };
  }],
  ["GET", /^\/api\/stats$/, () => stats()],
  ["POST", /^\/api\/applications\/(\d+)\/followup$/, (b, [, id]) => {
    const a = db.applications.find((x) => x.id === +id); if (!a) throw err("Candidatura não encontrada", 404);
    if (b?.sent) { logEvent(a.id, "followup_sent", "Follow-up enviado"); a.updated_at = now(); save(); return detail(a.id); }
    if (LIMITED && !a.cover_letter) throw upgradeErr();
    return heuristicFollowup(db.profile, db.jobs.find((j) => j.id === a.job_id));
  }],
  ["POST", /^\/api\/applications\/(\d+)\/interview-prep$/, (b, [, id]) => {
    const a = db.applications.find((x) => x.id === +id); if (!a) throw err("Candidatura não encontrada", 404);
    if (LIMITED && !a.cover_letter) throw upgradeErr();
    a.prep = { ...heuristicInterviewPrep(db.profile, db.jobs.find((j) => j.id === a.job_id)), mode: "heuristic" };
    logEvent(a.id, "prep", "Preparação para entrevista gerada"); save(); return a.prep;
  }],
];

export async function localApi(path, { method = "GET", body } = {}) {
  db = load(); // outra aba pode ter alterado
  for (const [m, re, fn] of routes) {
    const match = m === method && path.match(re);
    if (match) { const out = fn(body, match); save(); return structuredClone(out); }
  }
  throw err(`Rota não disponível na versão estática: ${method} ${path}`, 404);
}
export const getApplication = (id) => { db = load(); return { app: detail(id), profile: db.profile }; };
