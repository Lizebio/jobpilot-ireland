// Versão estática (GitHub Pages): imita a API do servidor dentro do navegador.
// Os dados ficam no localStorage deste navegador. Sem IA (a chave ficaria exposta).
import { heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicFollowup, heuristicInterviewPrep, detectVisa } from "./heuristic.js";
import { searchFeed, shardOf, pickApplyEmail } from "./feed.js";

// ---------- Vagas reais: feed diário publicado junto com o site (scripts/fetch-jobs.mjs) ----------
const FEED_BASE = new URL("./feed/", import.meta.url);
let feedIx = null; const shardCache = new Map();
async function feedIndex() {
  if (feedIx) return feedIx;
  const r = await fetch(new URL("index.json", FEED_BASE), { cache: "no-cache" });
  if (!r.ok) throw new Error("feed indisponível");
  return (feedIx = await r.json());
}
async function withDescriptions(list) {
  const need = [...new Set(list.map((j) => shardOf(j.id)))].filter((n) => !shardCache.has(n));
  await Promise.all(need.map(async (n) => {
    const r = await fetch(new URL(`d-${n}.json`, FEED_BASE)).catch(() => null);
    shardCache.set(n, r?.ok ? await r.json() : {});
  }));
  return list.map((j) => ({ ...j, description: shardCache.get(shardOf(j.id))?.[j.id] || j.snippet || "" }));
}
async function feedSearch(keywords, location) {
  const ix = await feedIndex();
  let list = searchFeed(ix.jobs, { keywords, location, limit: 40 }), wide = false;
  if (list.length < 5 && location) { list = searchFeed(ix.jobs, { keywords, limit: 40 }); wide = true; }
  const full = await withDescriptions(list);
  return { wide, jobs: full.map((j) => ({ source: "feed", external_id: j.id, title: j.title, company: j.company, location: j.location, url: j.url,
    apply_email: j.apply_email || null, description: j.description, remote: !!j.remote, posted_at: j.posted_at || null,
    apply: j.ats ? { ats: j.ats, oc: j.oc || null, lvl: j.lvl || null, need: j.need || [], mm: !!j.mm } : null })) };
}
export async function feedInfo() { try { const ix = await feedIndex(); return { count: ix.count, companies: ix.companies, updated_at: ix.updated_at, oneclick: ix.oneclick || 0, auto: ix.auto || null }; } catch { return null; } }

// As chaves antigas ficam como estão para não apagar os dados de quem já usa.
const KEY = "jobpilot-data-v1";
const GHOST_DAYS = 21;
const FOLLOWUP_DAYS = 7;
const STATUSES = ["draft", "ready", "applied", "screening", "interview", "offer", "hired", "rejected", "ghosted", "withdrawn"];
const RESPONDED = ["screening", "interview", "offer", "hired", "rejected"];
const now = () => new Date().toISOString();
// Plano grátis só vale quando existe a versão Pro (site-config.js → appUrl). Sem ela, tudo liberado.
const SITE = globalThis.JOBPILOT_SITE || {};
const LIMITED = Boolean(SITE.appUrl);
const FREE = Number(SITE.freeCredits ?? 3);
const upgradeErr = () => Object.assign(err(`Você usou as ${FREE} candidaturas completas do plano grátis. Com um passe Pro você continua sem limite.`, 402), { upgrade: true });

function emptyProfile() {
  return {
    personal: { name: "", headline: "", email: "", phone: "", location: "Dublin, Ireland", linkedin: "", github: "", website: "" },
    ireland: { visaStatus: "", availableFrom: "", counties: ["Dublin"], remoteOk: true },
    targetRoles: [], summary: "", skills: [], experience: [], education: [], projects: [],
    certifications: [], languages: [{ name: "English", level: "" }, { name: "Portuguese", level: "Native" }],
    knowledgeBank: [],
  };
}
// Contas desta versão: ficam neste navegador (várias pessoas podem usar o mesmo computador).
// A senha nunca é guardada, só um hash PBKDF2 com sal.
const ACCOUNTS = "jobpilot-accounts";
const SESSION = "jobpilot-session";
const accounts = () => { try { return JSON.parse(localStorage.getItem(ACCOUNTS)) || {}; } catch { return {}; } };
const setAccounts = (a) => localStorage.setItem(ACCOUNTS, JSON.stringify(a));
const session = () => { const e = localStorage.getItem(SESSION); return e && accounts()[e] ? e : null; };
const dataKey = (email = session()) => (email ? `${KEY}:${email}` : KEY);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function hashPw(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 150000, hash: "SHA-256" }, key, 256));
}
const normEmail = (e) => String(e || "").trim().toLowerCase();
export const signedIn = () => Boolean(session());
export const hasAccounts = () => Object.keys(accounts()).length > 0;
export const hasLegacyData = () => Boolean(localStorage.getItem(KEY));

function load() {
  try { const d = JSON.parse(localStorage.getItem(dataKey())); if (d?.profile) return d; } catch { /* dados corrompidos: recomeça */ }
  return { profile: emptyProfile(), jobs: [], applications: [], events: [], seq: 1 };
}
let db = load();
const save = () => { if (session()) localStorage.setItem(dataKey(), JSON.stringify(db)); };

async function register(b) {
  const email = normEmail(b?.email), name = String(b?.name || "").trim();
  if (!name) throw err("Digite seu nome");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err("Esse e-mail não parece válido");
  if (String(b?.password || "").length < 8) throw err("A senha precisa de pelo menos 8 caracteres");
  const all = accounts();
  if (all[email]) throw err("Já existe uma conta com este e-mail neste navegador. Entre com ela.");
  const salt = crypto.randomUUID();
  const first = !Object.keys(all).length;
  all[email] = { name, salt, hash: await hashPw(b.password, salt), created_at: now() };
  setAccounts(all);
  // Quem já usava a versão antiga (sem conta) leva os dados para a primeira conta criada.
  const legacy = localStorage.getItem(KEY);
  if (first && legacy) { localStorage.setItem(dataKey(email), legacy); localStorage.removeItem(KEY); }
  localStorage.setItem(SESSION, email);
  db = load();
  db.profile.personal.name ||= name;
  db.profile.personal.email ||= email;
  save();
  return { ok: true };
}
async function login(b) {
  const email = normEmail(b?.email), acc = accounts()[email];
  if (!acc || (await hashPw(String(b?.password || ""), acc.salt)) !== acc.hash) throw err("E-mail ou senha incorretos", 401);
  localStorage.setItem(SESSION, email);
  db = load();
  return { ok: true };
}
export function removeAccount(email) {
  email = normEmail(email);
  const all = accounts();
  if (!all[email]) throw err("Não há conta com este e-mail neste navegador");
  delete all[email]; setAccounts(all);
  localStorage.removeItem(dataKey(email));
  if (localStorage.getItem(SESSION) === email) localStorage.removeItem(SESSION);
  db = load();
}
const nextId = () => db.seq++;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const exportData = () => JSON.stringify(db, null, 1);
export function wipe() { const e = session(); if (e) removeAccount(e); else { localStorage.removeItem(KEY); db = load(); } }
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
  if (row) Object.assign(row, { title: j.title, description: j.description || row.description, salary: j.salary || null, url: j.url || row.url, location: j.location || row.location, apply: j.apply || row.apply || null });
  else {
    row = {
      id: nextId(), kind, source: j.source, external_id: j.external_id || crypto.randomUUID(), title: j.title || "Sem título",
      company: j.company || null, location: j.location || null, url: j.url || null,
      apply_email: j.apply_email || pickApplyEmail(j.description || "", j.url) || null,
      description: j.description || "", salary: j.salary || null, remote: !!j.remote, visa_sponsorship: detectVisa(j.description || ""),
      posted_at: j.posted_at || null, match_score: m.match_score, match_data: { ...m, mode: "heuristic" }, created_at: now(), apply: j.apply || null,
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
// Piloto automático (versão do navegador): roda quando o app é aberto, no máximo 1 vez por dia.
function autopilotOf() {
  const a = db.autopilot || {};
  return {
    enabled: !!a.enabled, roles: a.roles || (db.profile.targetRoles || []).slice(0, 3), location: a.location ?? (db.profile.ireland?.counties?.[0] || "Dublin"),
    minScore: a.minScore ?? 65, autoPrepare: a.autoPrepare ?? true, emailDigest: false, lastRun: a.lastRun || null, lastSummary: a.lastSummary || null,
    everyHours: 24, maxPerRun: 5, mail: false, local: true,
  };
}
async function runAutopilot(manual) {
  const cfg = autopilotOf();
  if (!cfg.roles.length) throw err("Diga pelo menos um cargo para o piloto buscar");
  const before = new Set(db.jobs.map((j) => j.id));
  let found = 0; const errors = [];
  for (const role of cfg.roles) {
    try { for (const j of (await feedSearch(role, cfg.location)).jobs) { saveJob("job", j); found++; } }
    catch { errors.push("Não consegui carregar as vagas agora. Tente de novo em alguns minutos."); break; }
  }
  const fresh = db.jobs.filter((j) => j.kind === "job" && !before.has(j.id) && !appOf(j.id)).sort((x, y) => (y.match_score || 0) - (x.match_score || 0));
  const good = fresh.filter((j) => (j.match_score || 0) >= cfg.minScore);
  const prepared = []; let needsPro = false;
  if (cfg.autoPrepare) for (const j of good.slice(0, 5)) {
    try { prepare(j.id); prepared.push({ id: j.id, title: j.title, company: j.company, score: j.match_score }); }
    catch (e) { if (e.upgrade) { needsPro = true; break; } }
  }
  autoGhost();
  const summary = { at: now(), manual, searched: cfg.roles, found, newJobs: fresh.length, goodMatches: good.length, prepared, needsPro,
    followups: db.applications.filter(followupDue).length, errors, top: good.slice(0, 5).map((j) => ({ id: j.id, title: j.title, company: j.company, score: j.match_score })) };
  db.autopilot = { ...(db.autopilot || {}), lastRun: now(), lastSummary: summary };
  save();
  return { ...autopilotOf(), lastSummary: summary };
}
const newJobs = () => db.jobs.filter((j) => j.kind === "job" && !appOf(j.id) && j.created_at > (db.jobsSeenAt || "")).length;

function monday(d) { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); }

function stats() {
  autoGhost();
  const apps = db.applications, jobOf = (a) => db.jobs.find((j) => j.id === a.job_id) || {};
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, apps.filter((a) => a.status === s).length]));
  const sent = apps.filter((a) => a.applied_at), resp = sent.filter((a) => a.responded_at);
  const interviews = byStatus.interview + byStatus.offer + byStatus.hired;
  const weeks = {};
  sent.filter((a) => Date.now() - new Date(a.applied_at) < 56 * 864e5).forEach((a) => { const w = monday(a.applied_at); weeks[w] = (weeks[w] || 0) + 1; });
  const group = (fn) => Object.values(sent.reduce((acc, a) => { const k = fn(a); (acc[k] ||= { key: k, applied: 0, responded: 0 }); acc[k].applied++; if (a.responded_at) acc[k].responded++; return acc; }, {}));
  const band = (s) => (s >= 70 ? "alto (70+)" : s >= 40 ? "médio (40-69)" : "baixo (<40)");
  const days = resp.map((a) => (new Date(a.responded_at) - new Date(a.applied_at)) / 864e5);
  return {
    jobsSaved: db.jobs.filter((j) => j.kind === "job").length, gigsSaved: db.jobs.filter((j) => j.kind === "freelance").length,
    applied: sent.length, responded: resp.length, interviews, offers: byStatus.offer + byStatus.hired, hired: byStatus.hired,
    appliedThisWeek: sent.filter((a) => Date.now() - new Date(a.applied_at) < 7 * 864e5).length,
    responseRate: sent.length ? Math.round((resp.length / sent.length) * 100) : 0,
    interviewRate: sent.length ? Math.round((interviews / sent.length) * 100) : 0,
    avgDaysToResponse: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
    byStatus, weekly: Object.entries(weeks).map(([start, n]) => ({ start, n })),
    guarantee: (() => { const g = sent.filter((a) => Date.now() - new Date(a.applied_at) < 30 * 864e5 && jobOf(a).source !== "demo"); return { applied: g.length, responded: g.filter((a) => a.responded_at).length }; })(),
    bySource: group((a) => jobOf(a).source).map((g) => ({ source: g.key, applied: g.applied, responded: g.responded })),
    scoreBands: group((a) => band(jobOf(a).match_score || 0)).map((g) => ({ band: g.key, applied: g.applied, responded: g.responded })),
  };
}

const routes = [
  ["POST", /^\/api\/auth\/register$/, register],
  ["POST", /^\/api\/auth\/login$/, login],
  ["POST", /^\/api\/auth\/logout$/, () => { localStorage.removeItem(SESSION); db = load(); return { ok: true }; }],
  ["GET", /^\/api\/me$/, () => ({ id: 1, name: db.profile.personal.name || accounts()[session()]?.name || "você", email: session(), aiEnabled: false, ghostDays: GHOST_DAYS, followupDays: FOLLOWUP_DAYS, hasAccess: true, pro: !LIMITED, plan: plan(), billing: LIMITED, isAdmin: false, local: true, priceLabel: SITE.priceLabel || "", newJobs: newJobs() })],
  ["GET", /^\/api\/autopilot$/, () => autopilotOf()],
  ["PUT", /^\/api\/autopilot$/, (b) => {
    const cur = autopilotOf();
    const roles = Array.isArray(b.roles) ? b.roles.map((x) => String(x).trim()).filter(Boolean).slice(0, 5) : cur.roles;
    const next = { enabled: b.enabled ?? cur.enabled, roles, location: b.location ?? cur.location, minScore: Number(b.minScore ?? cur.minScore) || 0, autoPrepare: b.autoPrepare ?? cur.autoPrepare };
    if (next.enabled && !roles.length) throw err("Diga pelo menos um cargo para o piloto buscar");
    db.autopilot = { ...(db.autopilot || {}), ...next };
    return autopilotOf();
  }],
  ["POST", /^\/api\/autopilot\/run$/, (b) => runAutopilot(b?.auto ? false : true)],
  ["POST", /^\/api\/jobs\/seen$/, () => { db.jobsSeenAt = now(); return { ok: true }; }],
  ["GET", /^\/api\/config$/, () => ({ inviteRequired: false })],
  ["GET", /^\/api\/profile$/, () => structuredClone(db.profile)],
  ["PUT", /^\/api\/profile$/, (b) => { db.profile = b; save(); return { ok: true }; }],
  ["POST", /^\/api\/profile\/import$/, (b) => {
    const text = (b?.text || "").trim();
    if (text.length < 50) throw err("Cole o texto completo do seu CV");
    const p = heuristicImport(text);
    const known = new Set(db.profile.skills.map((x) => x.name.toLowerCase()));
    // Mesmo critério do servidor: o que o CV trouxe preenche; o que veio vazio mantém o que já existia.
    const cur = db.profile, keep = (v, f) => (v === undefined || v === "" || (Array.isArray(v) && !v.length) ? f : v);
    const merged = { ...cur };
    for (const k of ["targetRoles", "summary", "experience", "education", "certifications", "languages", "projects"]) merged[k] = keep(p[k], cur[k]);
    merged.skills = [...(cur.skills || []), ...p.skills.filter((x) => !known.has(x.name.toLowerCase()))];
    merged.personal = { ...cur.personal }; for (const [k, v] of Object.entries(p.personal || {})) merged.personal[k] = keep(v, cur.personal?.[k]);
    merged.ireland = { ...cur.ireland, ...(p.ireland || {}) };
    return { mode: "heuristic", profile: merged };
  }],
  ["GET", /^\/api\/sources$/, async () => {
    const i = await feedInfo();
    return [{ id: "feed", label: i ? `Vagas reais de ${i.companies} empresas na Irlanda (${i.count} abertas, atualizadas todo dia)` : "Vagas reais de empresas na Irlanda", kind: "job", enabled: true }];
  }],
  ["POST", /^\/api\/search$/, async (b) => {
    if (!b?.keywords?.trim()) throw err("Informe palavras-chave");
    const kind = b.kind || "job";
    if (kind === "freelance") return { jobs: [], errors: ["A busca de freelas precisa da versão com servidor. Use “Colar vaga” e marque como freelance."] };
    let r;
    try { r = await feedSearch(b.keywords, b.location || ""); }
    catch { throw err("Não consegui carregar as vagas agora. Confira a internet e tente de novo."); }
    const found = r.jobs.map((j) => saveJob(kind, j));
    save();
    const errors = r.wide ? [`Poucas vagas em ${b.location} para “${b.keywords}”: mostrando toda a Irlanda.`] : [];
    if (!found.length) errors.push("Nenhuma vaga aberta com esse cargo agora. Tente em inglês (ex.: customer service, kitchen, warehouse) ou outra área. Vagas de outros sites: use “Colar vaga” ou a extensão StampWise.");
    return { jobs: found.map(jobOut).sort((x, y) => (y.match_score || 0) - (x.match_score || 0)), errors };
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
    if (b.auto && typeof b.auto === "object") {
      a.auto = { st: String(b.auto.st || ""), at: b.auto.at || null, url: String(b.auto.proof?.url || ""), text: String(b.auto.proof?.text || "").slice(0, 400), answers: Number(b.auto.answers) || 0, byUser: !!b.auto.byUser };
      if (a.auto.st === "sent") logEvent(a.id, "auto_sent", a.auto.url ? `Enviada pelo StampWise · confirmação: ${a.auto.url}` : "Enviada pelo StampWise");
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
  const open = path.startsWith("/api/auth/") || path === "/api/config";
  if (!open && !session()) throw err("Entre na sua conta", 401);
  for (const [m, re, fn] of routes) {
    const match = m === method && path.match(re);
    if (match) { const out = await fn(body, match); if (!open) save(); return structuredClone(out); }
  }
  throw err(`Rota não disponível na versão estática: ${method} ${path}`, 404);
}
export const getApplication = (id) => { db = load(); return { app: detail(id), profile: db.profile }; };
