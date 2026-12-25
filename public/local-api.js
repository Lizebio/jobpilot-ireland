// Versão estática (GitHub Pages): imita a API do servidor dentro do navegador.
// Os dados ficam no localStorage deste navegador. Sem IA (a chave ficaria exposta).
import { feedAge } from "./attention.js";
// O motor (heuristic, feed, search: ~95 KB gzip) só carrega na 1ª rota que precisa dele, não na 1ª tela
// (test/platform-budget.test.js). Rotas leves (conta, painel, candidaturas) respondem sem ele.
let heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicFollowup, heuristicInterviewPrep, detectVisa, pickApplyEmail, searchFull, feedJob;
let engineP = null;
// "atualizadas hoje" só com feed de menos de 36 h; senão a data e, passando de 48 h, o aviso do atraso (QA-19).
const feedWhen = (u) => { const a = feedAge(u); return !a ? "" : a.fresh ? ", atualizadas hoje" : `, de ${a.date}${a.late ? ": a atualização diária atrasou" : ""}`; };
export const engineReady = () => (engineP ||= Promise.all([import("./heuristic.js"), import("./feed.js"), import("./search.js")])
  .then(([h, f, s]) => { ({ heuristicMatch, heuristicTailor, heuristicLetter, heuristicImport, heuristicProposal, heuristicFollowup, heuristicInterviewPrep, detectVisa } = h); ({ pickApplyEmail } = f); ({ searchFull, feedJob } = s); })
  .catch((e) => { engineP = null; throw e; }));
const LIGHT = /^\/api\/(auth\/|me$|config$|jobs\/seen$|stats$|autopilot$|profile$|applications(\/\d+)?$|jobs\?kind=\w+$|jobs\/\d+(\/save)?$)/;

// ---------- Vagas reais: feed diário publicado junto com o site (scripts/fetch-jobs.mjs) ----------
// A busca roda no worker (search.js): índice, correção de digitação, descrições e encaixe fora da tela.
const FEED_BASE = new URL("./feed/", import.meta.url);
const toJob = (j) => ({ source: "feed", external_id: j.id, title: j.title, company: j.company, location: j.location, url: j.url,
  apply_email: j.apply_email || null, description: j.description, desc_partial: Boolean(j.desc_partial), remote: !!j.remote, posted_at: j.posted_at || null,
  salary: j.salary || null, sector: j.sector || null, hours: j.hours || null,
  apply: j.ats ? { ats: j.ats, oc: j.oc || null, lvl: j.lvl || null, need: j.need || [], mm: !!j.mm } : null, _match: j.match || null });
async function feedSearch(keywords, location, profile) {
  const r = await searchFull(keywords, { location, profile, limit: 40 });
  return { wide: r.wide, titleHits: r.titleHits ?? null, hits: new Set(r.jobs.filter((j) => j.title_hit).map((j) => j.id)), jobs: r.jobs.map(toJob) };
}
// Resumo do feed (meta.json é pequeno e sempre conferido na rede: traz a chave de pausa do envio automático).
export async function feedInfo() {
  for (const f of ["meta.json", "index.json"]) {
    try {
      const r = await fetch(new URL(f, FEED_BASE), { cache: "no-cache" });
      if (!r.ok) continue;
      const ix = await r.json();
      if (ix?.count) return { count: ix.count, companies: ix.companies, updated_at: ix.updated_at, oneclick: ix.oneclick || 0, auto: ix.auto || null };
    } catch { /* tenta o próximo */ }
  }
  return null;
}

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
// Grava no localStorage. Sem espaço, a pessoa vê uma mensagem clara, não o erro cru do navegador.
const isQuota = (e) => e?.name === "QuotaExceededError" || e?.name === "NS_ERROR_DOM_QUOTA_REACHED" || e?.code === 22 || e?.code === 1014 || /quota/i.test(e?.message || "");
function put(key, value) {
  try { localStorage.setItem(key, value); }
  catch (e) {
    if (isQuota(e)) {
      // Guarda o limite real deste navegador (o que já estava ocupado + o que não coube) para o aviso de espaço.
      // O limite fica entre o que já cabia e o que não coube: guarda o meio (só quando a diferença é pequena).
      try { const had = usedChars(), at = had - (localStorage.getItem(key)?.length || 0) + value.length; if (at - had < 2e5) localStorage.setItem(QUOTA_KEY, String(Math.max(1e5, Math.round((had + at) / 2)))); } catch { /* cheio até para isso */ }
      throw Object.assign(err("O espaço deste navegador acabou. Baixe um backup em Meus dados e apague vagas antigas.", 507), { quota: true });
    }
    throw e;
  }
}
// ---------- espaço ----------
// O localStorage aceita ~5 M de caracteres no Chrome/Edge/Firefox e ~2,5 M no Safari e em todo navegador do iPhone
// (WebKit conta 2 bytes por caractere). Medido (rodada 6): 300 candidaturas reais = 3,6 M caracteres sem compactar.
const QUOTA_KEY = "stampwise-quota";
const usedChars = () => { let n = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || "").length; } } catch { /* sem acesso */ } return n; };
const webkit = () => { const ua = globalThis.navigator?.userAgent || ""; return /iPhone|iPad|iPod/.test(ua) || (/AppleWebKit/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(ua)); };
export function storageUse() {
  const learned = Number(localStorage.getItem(QUOTA_KEY)) || 0;
  const limit = learned > 0 ? learned : webkit() ? 2.5e6 : 5e6, used = usedChars();
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return { used, limit, pct, level: pct >= 90 ? "full" : pct >= 80 ? "high" : "ok", packed: !!db?.packed };
}
const setAccounts = (a) => put(ACCOUNTS, JSON.stringify(a));
// Cada aba fica presa à conta com que abriu (ou entrou). Se outra aba entrar com outra conta,
// esta aba para de gravar em vez de misturar os dados das duas pessoas.
let tabEmail = null;
try { tabEmail = localStorage.getItem(SESSION) || null; } catch { /* sem armazenamento */ }
function session() {
  const g = localStorage.getItem(SESSION);
  if (!tabEmail && g) tabEmail = g; // aba sem conta: segue a conta que entrou em outra aba
  return tabEmail && accounts()[tabEmail] ? tabEmail : null;
}
// "changed": outra conta entrou em outra aba; "out": a conta saiu em outra aba.
function sessionConflict() {
  if (!tabEmail) return null;
  const g = localStorage.getItem(SESSION);
  return g === tabEmail ? null : g ? "changed" : "out";
}
const conflictErr = (kind) => kind === "out"
  ? err("Você saiu da conta em outra aba. Entre de novo.", 401)
  : Object.assign(err("Você entrou com outra conta em outra aba. Recarregue esta página para continuar.", 409), { sessionChanged: true });
const persistStorage = () => { try { navigator.storage?.persist?.().catch(() => {}); } catch { /* sem suporte */ } };
const dataKey = (email = session()) => (email ? `${KEY}:${email}` : KEY);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function hashPw(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 150000, hash: "SHA-256" }, key, 256));
}
const normEmail = (e) => String(e || "").trim().toLowerCase();
export const signedIn = () => Boolean(session());
// Convidado: conta sem senha criada quando a pessoa solta o CV antes de se cadastrar. Os dados ficam só neste navegador.
const isGuest = (id) => Boolean(id && accounts()[id]?.guest);
export const hasAccounts = () => Object.values(accounts()).some((a) => !a.guest);
export const guestSession = () => isGuest(session());
export function startGuest() {
  if (session()) return { ok: true, existing: true };
  const all = accounts(), id = `guest-${crypto.randomUUID()}`;
  all[id] = { guest: true, name: "", created_at: now() };
  setAccounts(all);
  localStorage.setItem(SESSION, id); tabEmail = id;
  db = load(); save(); persistStorage();
  return { ok: true };
}
export const hasLegacyData = () => Boolean(localStorage.getItem(KEY));

// Duas abas da mesma conta: cada gravação confere se o que está guardado ainda é o que esta aba leu (ou gravou).
// Se outra aba gravou no meio de uma operação longa (preparar várias vagas, piloto automático), a operação é refeita
// sobre os dados novos em vez de apagar o que a outra aba fez.
let lastRaw = null;
const STALE = Symbol("stale");
// Lido por último (ou gravado) por esta aba: se o que está guardado não mudou, não lê tudo de novo.
// Uma rota que falha no meio descarta essa cópia (forget) para não sobrar mudança pela metade.
let cacheRaw = null, cacheDb = null;
const forget = () => { cacheRaw = null; cacheDb = null; };
function load() {
  const raw = localStorage.getItem(dataKey());
  lastRaw = raw;
  if (raw !== null && raw === cacheRaw && cacheDb) return cacheDb;
  let d = null;
  try { d = JSON.parse(raw); } catch { /* dados corrompidos: recomeça */ }
  // unpackDb pode pedir para tentar de novo (lz.js ainda baixando): esse erro sobe, nunca vira "dados vazios".
  if (d?.profile) { const out = unpackDb(d); cacheRaw = raw; return (cacheDb = out); }
  forget();
  return { profile: emptyProfile(), jobs: [], applications: [], events: [], seq: 1 };
}
// ---------- compactação sem perda ----------
// Passando de PACK_AT caracteres, os textos grandes (descrição da vaga, CV, carta, preparação de entrevista) são
// gravados comprimidos (public/lz.js, ~1/3 do tamanho). Na memória e no backup tudo continua em texto puro.
// Uma vez compactado, continua compactado (db.packed). Memória das conversões: cada texto é comprimido 1 vez por aba.
const PACK_AT = 1e6, PACK_MIN = 200, Z = "\u0001z";
const JOB_FIELDS = ["description", "match_data"], APP_FIELDS = ["cv_data", "cover_letter", "prep", "iv"];
const zMemo = new Map(), unzMemo = new Map();
// public/lz.js só baixa para quem tem dados compactados (quase ninguém na 1ª visita: test/platform-budget.test.js).
let LZ = null, lzP = null;
const ensureLz = () => (LZ ? Promise.resolve(LZ) : (lzP ||= import("./lz.js").then((m) => (LZ = m), (e) => { lzP = null; throw e; })));
const looksPacked = (key) => !LZ && (localStorage.getItem(key) || "").includes('"packed":true');
const memo = (m, k, v) => { if (m.size > 6000) m.clear(); m.set(k, v); };
function zip(v) {
  if (v == null) return v;
  const str = typeof v === "string" ? v : JSON.stringify(v), obj = typeof v !== "string";
  if (str.length < PACK_MIN || (!obj && str.startsWith(Z))) return v;
  const key = (obj ? "o" : "s") + str;
  let p = zMemo.get(key);
  if (p === undefined) { p = Z + (obj ? "o" : "s") + LZ.lzPack(str); memo(zMemo, key, p); memo(unzMemo, p, key); }
  return p;
}
function unzip(v) {
  if (typeof v !== "string" || !v.startsWith(Z)) return v;
  let key = unzMemo.get(v);
  if (key === undefined) {
    const str = LZ.lzUnpack(v.slice(Z.length + 1));
    if (str == null) return null; // estragado: melhor vazio que texto ilegível
    key = v[Z.length] + str; memo(unzMemo, v, key); memo(zMemo, key, v);
  }
  if (key[0] === "s") return key.slice(1);
  try { return JSON.parse(key.slice(1)); } catch { return null; }
}
const mapFields = (row, fields, fn) => { if (!row || typeof row !== "object") return row; const out = { ...row }; for (const f of fields) if (f in out) out[f] = fn(out[f]); return out; };
function packDb(d) {
  return { ...d, jobs: (d.jobs || []).map((j) => mapFields(j, JOB_FIELDS, zip)), applications: (d.applications || []).map((a) => mapFields(a, APP_FIELDS, zip)) };
}
function unpackDb(d) {
  if (!d.packed) return d;
  if (!LZ) { ensureLz().catch(() => {}); throw err("Carregando seus dados. Tente de novo em um instante.", 503); }
  d.jobs = (d.jobs || []).map((j) => mapFields(j, JOB_FIELDS, unzip));
  d.applications = (d.applications || []).map((a) => mapFields(a, APP_FIELDS, unzip));
  return d;
}
function serialize(d) {
  if (!d.packed) {
    const raw = JSON.stringify(d);
    if (raw.length > PACK_AT * 0.7 && !LZ) ensureLz().catch(() => {}); // perto do limite: o compactador já fica pronto
    if (raw.length < PACK_AT) return raw;
    if (!LZ) { ensureLz().catch(() => {}); return raw; } // compacta na próxima gravação
    d.packed = true;
  }
  return JSON.stringify(packDb(d));
}
if (looksPacked(dataKey())) await ensureLz();
let db = load();
// Grava só se algo mudou: antes, cada clique (até um GET) reescrevia tudo (3,6 MB com 300 candidaturas).
const save = (force = false) => {
  if (!session()) return;
  const c = sessionConflict();
  if (c) throw conflictErr(c);
  const cur = localStorage.getItem(dataKey());
  if (!force && cur !== lastRaw) throw Object.assign(err("Outra aba mudou seus dados. Tente de novo.", 409), { [STALE]: true });
  const raw = serialize(db);
  if (raw !== cur) put(dataKey(), raw);
  lastRaw = raw; cacheRaw = raw; cacheDb = db;
};

async function register(b) {
  const email = normEmail(b?.email), name = String(b?.name || "").trim();
  if (!name) throw err("Digite seu nome");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err("Esse e-mail não parece válido");
  if (String(b?.password || "").length < 8) throw err("A senha precisa de pelo menos 8 caracteres");
  const all = accounts();
  if (all[email]) throw err("Já existe uma conta com este e-mail neste navegador. Entre com ela.");
  // Quem começou como convidado leva o que já fez para a conta nova.
  const g = session();
  if (isGuest(g)) { const d = localStorage.getItem(dataKey(g)); if (d) put(dataKey(email), d); delete all[g]; localStorage.removeItem(dataKey(g)); }
  const salt = crypto.randomUUID();
  const first = !Object.keys(all).length;
  all[email] = { name, salt, hash: await hashPw(b.password, salt), created_at: now() };
  setAccounts(all);
  // Quem já usava a versão antiga (sem conta) leva os dados para a primeira conta criada.
  const legacy = localStorage.getItem(KEY);
  if (first && legacy) { put(dataKey(email), legacy); localStorage.removeItem(KEY); }
  localStorage.setItem(SESSION, email); tabEmail = email;
  db = load();
  db.profile.personal.name ||= name;
  db.profile.personal.email ||= email;
  save();
  persistStorage();
  return { ok: true };
}
async function login(b) {
  const email = normEmail(b?.email), acc = accounts()[email];
  if (!acc || (await hashPw(String(b?.password || ""), acc.salt)) !== acc.hash) throw err("E-mail ou senha incorretos", 401);
  if (looksPacked(dataKey(email))) await ensureLz();
  localStorage.setItem(SESSION, email); tabEmail = email;
  db = load();
  persistStorage();
  return { ok: true };
}
export function removeAccount(email) {
  email = normEmail(email);
  const all = accounts();
  if (!all[email]) throw err("Não há conta com este e-mail neste navegador");
  delete all[email]; setAccounts(all);
  localStorage.removeItem(dataKey(email));
  if (localStorage.getItem(SESSION) === email) localStorage.removeItem(SESSION);
  if (tabEmail === email) tabEmail = null;
  db = load();
}
const nextId = () => db.seq++;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

// Backup: sempre o que está gravado agora (outra aba pode ter mudado), em texto puro, sem a marca de compactação.
export const exportData = () => { db = load(); const { packed, ...plain } = db; return JSON.stringify(plain, null, 1); };
export function wipe() { const e = session(); if (e) removeAccount(e); else { localStorage.removeItem(KEY); db = load(); } }
export function importData(text) {
  let d;
  try { d = typeof text === "string" ? JSON.parse(text) : text; } catch { throw err("Arquivo de backup inválido"); }
  if (!d?.profile || typeof d.profile !== "object" || !Array.isArray(d.jobs)) throw err("Arquivo de backup inválido");
  // Backup antigo ou cortado: completa o que falta e acerta o contador de ids (id repetido misturaria candidaturas).
  d.applications = Array.isArray(d.applications) ? d.applications.filter((a) => a && typeof a === "object") : [];
  d.events = Array.isArray(d.events) ? d.events.filter((e) => e && typeof e === "object") : [];
  d.jobs = d.jobs.filter((j) => j && typeof j === "object");
  const ids = [...d.jobs, ...d.applications, ...d.events].map((x) => Number(x.id)).filter(Number.isFinite);
  d.seq = Math.max(Number(d.seq) || 1, ...ids.map((i) => i + 1), 1);
  const prev = db;
  db = unpackDb(d); delete db.packed; // cópia crua do localStorage também serve
  try { save(true); } catch (e) { db = prev; throw e; }
}

const appOf = (jobId) => db.applications.find((a) => a.job_id === jobId);
const jobOut = (j) => ({ ...j, application: appOf(j.id) ? { id: appOf(j.id).id, status: appOf(j.id).status } : null });
const logEvent = (appId, type, detail) => db.events.push({ id: nextId(), application_id: appId, type, detail, created_at: now() });

// Vagas que apareceram numa busca ficam só na memória desta aba. Só são gravadas quando a pessoa
// salva, prepara o CV ou registra a candidatura (antes, cada busca gravava 40 vagas e enchia o navegador).
const temp = new Map();
const jobById = (id) => db.jobs.find((x) => x.id === id) || temp.get(id) || null;
function promote(id) {
  const j = jobById(id);
  if (j && temp.has(id) && !db.jobs.some((x) => x.id === id)) { temp.delete(id); db.jobs.push(j); }
  return j;
}
function saveJob(kind, j, persist = true) {
  const same = (x) => x.source === j.source && x.external_id === j.external_id;
  let row = db.jobs.find(same) || [...temp.values()].find(same);
  if (row) {
    // Sem internet a busca só tem o trecho: não troca uma descrição completa por ele.
    const keepDesc = j.desc_partial && row.description && !row.desc_partial;
    Object.assign(row, { title: j.title, description: keepDesc ? row.description : j.description || row.description, desc_partial: keepDesc ? false : Boolean(j.desc_partial),
      salary: j.salary || null, url: j.url || row.url, location: j.location || row.location, apply: j.apply || row.apply || null });
  } else {
    const m = j._match || heuristicMatch(db.profile, j);
    row = {
      id: nextId(), kind, source: j.source, external_id: j.external_id || crypto.randomUUID(), title: j.title || "Sem título",
      company: j.company || null, location: j.location || null, url: j.url || null,
      apply_email: j.apply_email || pickApplyEmail(j.description || "", j.url) || null,
      description: j.description || "", desc_partial: Boolean(j.desc_partial), salary: j.salary || null, sector: j.sector || null, hours: j.hours || null, remote: !!j.remote, visa_sponsorship: detectVisa(j.description || ""),
      posted_at: j.posted_at || null, match_score: m.match_score, match_data: { ...m, mode: "heuristic" }, created_at: now(), apply: j.apply || null,
    };
    if (persist) db.jobs.push(row); else temp.set(row.id, row);
  }
  if (persist) promote(row.id);
  return row;
}
// Vaga do feed só com o resumo (a busca não baixa descrições, ou estava sem internet): baixa a descrição completa
// (1 fatia) ao abrir a vaga e antes de fazer o CV. O e-mail de envio e o visto são relidos no texto completo.
// wait: tempo máximo (ms) para abrir a vaga sem ficar presa numa rede ruim; o CV espera o tempo que for.
async function fillDescription(id, wait = 0) {
  const j = jobById(id);
  if (!j?.desc_partial || j.source !== "feed") return;
  await engineReady();
  const got = feedJob(j.external_id).catch(() => null);
  const full = await (wait ? Promise.race([got, new Promise((ok) => setTimeout(ok, wait, null))]) : got);
  if (!full || full.desc_partial || !j.desc_partial) return;
  j.description = full.description; j.desc_partial = false;
  j.apply_email ||= pickApplyEmail(j.description, j.url) || null;
  j.visa_sponsorship = detectVisa(j.description);
}

function plan() {
  const used = db.creditsUsed || 0;
  return { tier: LIMITED ? "free" : "pro", source: LIMITED ? null : "open", freeCredits: FREE, creditsUsed: used, creditsLeft: LIMITED ? Math.max(0, FREE - used) : null };
}
function prepare(jobId) {
  const j = jobById(jobId);
  if (!j) throw err("Vaga não encontrada");
  if (j.desc_partial) throw err("Esta vaga ainda não tem a descrição completa neste aparelho. Conecte-se à internet para fazer o CV certo para ela.", 503);
  promote(j.id);
  const charge = LIMITED && !appOf(j.id)?.cover_letter;
  if (charge && (db.creditsUsed || 0) >= FREE) throw upgradeErr();
  if (charge) db.creditsUsed = (db.creditsUsed || 0) + 1;
  const cv = j.kind === "freelance" ? null : heuristicTailor(db.profile, j);
  const letter = j.kind === "freelance" ? heuristicProposal(db.profile, j) : heuristicLetter(db.profile, j);
  let a = appOf(j.id);
  if (!a) { a = { id: nextId(), job_id: j.id, status: "ready", notes: "", applied_at: null, responded_at: null, created_at: now() }; db.applications.push(a); }
  Object.assign(a, { cv_data: cv, cover_letter: letter, ai_mode: "heuristic", updated_at: now() });
  // CV com português não fica "Pronta para enviar" (QA-12): volta a pronta quando gerado de novo sem bloqueio.
  if (["draft", "ready"].includes(a.status)) a.status = cv?.needs_fix || cv?.cv_empty ? "draft" : "ready";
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
  let changed = false;
  for (const a of db.applications) if (a.status === "applied" && a.applied_at && new Date(a.applied_at) < limit) {
    a.status = "ghosted"; a.updated_at = now(); logEvent(a.id, "status", `Sem resposta após ${GHOST_DAYS} dias → ghosted`); changed = true;
  }
  if (changed) save();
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
  let found = 0; const errors = []; const seen = new Map();
  for (const role of cfg.roles) {
    try { for (const j of (await feedSearch(role, cfg.location, db.profile)).jobs) { const row = saveJob("job", j, false); seen.set(row.id, row); found++; } }
    catch { errors.push("Não consegui carregar as vagas agora. Tente de novo em alguns minutos."); break; }
  }
  const fresh = [...seen.values()].filter((j) => !before.has(j.id) && !appOf(j.id)).sort((x, y) => (y.match_score || 0) - (x.match_score || 0));
  const good = fresh.filter((j) => (j.match_score || 0) >= cfg.minScore);
  // Só as melhores ficam gravadas (aparecem em "Vagas salvas" e no aviso de vagas novas).
  good.slice(0, 10).forEach((j) => promote(j.id));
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
  ["POST", /^\/api\/auth\/logout$/, () => {
    // Sai só da conta desta aba: se outra aba já entrou com outra conta, ela continua.
    if (!sessionConflict()) localStorage.removeItem(SESSION);
    tabEmail = null; db = load(); return { ok: true };
  }],
  ["GET", /^\/api\/me$/, () => ({ id: 1, name: db.profile.personal.name || accounts()[session()]?.name || "você", email: isGuest(session()) ? "" : session(), guest: isGuest(session()), aiEnabled: false, ghostDays: GHOST_DAYS, followupDays: FOLLOWUP_DAYS, hasAccess: true, pro: !LIMITED, plan: plan(), billing: LIMITED, isAdmin: false, local: true, priceLabel: SITE.priceLabel || "", newJobs: newJobs() })],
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
    return { mode: "heuristic", profile: merged, hints: p.hints || null };
  }],
  ["GET", /^\/api\/sources$/, async () => {
    const i = await feedInfo();
    return [{ id: "feed", label: i ? `Vagas reais de ${i.companies} empresas na Irlanda (${i.count} abertas${feedWhen(i.updated_at)})` : "Vagas reais de empresas na Irlanda", kind: "job", enabled: true }];
  }],
  ["POST", /^\/api\/search$/, async (b) => {
    if (!b?.keywords?.trim()) throw err("Informe palavras-chave");
    const kind = b.kind || "job";
    if (kind === "freelance") return { jobs: [], errors: ["A busca de freelas precisa da versão com servidor. Use “Colar vaga” e marque como freelance."] };
    let r;
    try { r = await feedSearch(b.keywords, b.location || "", db.profile); }
    catch { throw err("Não consegui carregar as vagas agora. Confira a internet e tente de novo."); }
    const found = r.jobs.map((j) => saveJob(kind, j, false)), hit = new Set(r.jobs.map((j, i) => (r.hits.has(j.external_id) ? found[i].id : null)).filter(Boolean));
    save();
    const errors = r.wide ? [`Poucas vagas em ${b.location} para “${b.keywords}”: mostrando toda a Irlanda.`] : [];
    // Nenhum título com o cargo buscado: diz isso e mostra as parecidas (QA-24), em vez de uma lista que parece resposta.
    if (found.length && r.titleHits === 0) errors.push(`Nenhuma vaga de “${b.keywords.trim()}” hoje. Parecidas com o que você buscou:`);
    if (!found.length) errors.push("Nenhuma vaga aberta com esse cargo agora. Tente em inglês (ex.: customer service, kitchen, warehouse) ou outra área. Vagas de outros sites: use “Colar vaga” ou a extensão StampWise.");
    // O cargo buscado primeiro (QA-24); o encaixe ordena dentro de cada grupo.
    return { jobs: found.map((j) => ({ ...jobOut(j), title_hit: hit.has(j.id) })).sort((x, y) => (y.title_hit - x.title_hit) || (y.match_score || 0) - (x.match_score || 0)), errors };
  }],
  ["GET", /^\/api\/jobs\?kind=(\w+)$/, (b, [, kind]) => db.jobs.filter((j) => j.kind === kind).sort((x, y) => (y.match_score || 0) - (x.match_score || 0)).map(jobOut)],
  ["GET", /^\/api\/jobs\/(\d+)$/, async (b, [, id]) => { if (jobById(+id)?.desc_partial) await fillDescription(+id, 6000); const j = jobById(+id); if (!j) throw err("Vaga não encontrada", 404); return { ...j, application: appOf(j.id) || null }; }],
  // Vaga do feed (busca enquanto digita) → vaga do app, sem gravar. Depois: /prepare, /track, /save.
  ["POST", /^\/api\/feed\/job$/, async (b) => {
    const fid = String(b?.fid || "");
    const have = db.jobs.find((x) => x.source === "feed" && x.external_id === fid);
    if (have && !have.desc_partial) return jobOut(have);
    const j = await feedJob(fid).catch(() => null);
    if (!j) { if (have) return jobOut(have); throw err("Vaga não encontrada. Ela pode ter sido fechada.", 404); }
    return jobOut(saveJob("job", toJob(j), false));
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/save$/, async (b, [, id]) => { await fillDescription(+id, 6000); const j = promote(+id); if (!j) throw err("Vaga não encontrada", 404); return jobOut(j); }],
  ["POST", /^\/api\/jobs$/, (b) => {
    if (!b.title || !b.description) throw err("Título e descrição são obrigatórios");
    const j = saveJob(b.kind || "job", { source: "manual", external_id: crypto.randomUUID(), ...b }); save(); return j;
  }],
  ["DELETE", /^\/api\/jobs\/(\d+)$/, (b, [, id]) => {
    const a = appOf(+id); if (a) { db.applications = db.applications.filter((x) => x !== a); db.events = db.events.filter((e) => e.application_id !== a.id); }
    db.jobs = db.jobs.filter((j) => j.id !== +id); temp.delete(+id); save(); return { ok: true };
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/analyze$/, (b, [, id]) => {
    const j = jobById(+id); if (!j) throw err("Vaga não encontrada", 404); const m = { ...heuristicMatch(db.profile, j), mode: "heuristic" };
    Object.assign(j, { match_score: m.match_score, match_data: m }); save(); return m;
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/prepare$/, async (b, [, id]) => { await fillDescription(+id); return prepare(+id); }],
  ["POST", /^\/api\/jobs\/prepare-batch$/, async (b) => {
    const out = [];
    for (const id of (b.ids || []).slice(0, 50)) {
      try { await fillDescription(id); out.push({ id, ok: true, application: prepare(id) }); }
      catch (e) { out.push({ id, ok: false, error: e.message, upgrade: !!e.upgrade }); }
    }
    return out;
  }],
  ["POST", /^\/api\/jobs\/(\d+)\/track$/, async (b, [, id]) => {
    await fillDescription(+id, 6000); // guardada com a descrição completa: entrevista e sem internet depois
    const j = promote(+id); if (!j) throw err("Vaga não encontrada");
    let a = appOf(j.id);
    if (!a) { a = { id: nextId(), job_id: j.id, status: "applied", notes: "", applied_at: now(), responded_at: null, cv_data: null, cover_letter: null, created_at: now(), updated_at: now() }; db.applications.push(a); logEvent(a.id, "status", "Candidatura registrada (enviada por fora)"); save(); }
    return detail(a.id);
  }],
  ["GET", /^\/api\/applications$/, () => {
    autoGhost();
    return db.applications.map((a) => { const j = db.jobs.find((x) => x.id === a.job_id) || {};
      return { id: a.id, status: a.status, applied_at: a.applied_at, responded_at: a.responded_at, updated_at: a.updated_at, notes: a.notes, ai_mode: a.ai_mode, cv_blocked: Boolean(a.cv_data?.needs_fix || a.cv_data?.cv_empty), cv_block: a.cv_data?.needs_fix ? "pt" : a.cv_data?.cv_empty ? "empty" : null,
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
    // Entrevista e oferta (public/entrevista.js): respostas, checklist, data. Só o que a pessoa escreveu, com limite de tamanho.
    if (b.iv && typeof b.iv === "object" && JSON.stringify(b.iv).length < 60000) a.iv = b.iv;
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
  ["POST", /^\/api\/applications\/(\d+)\/interview-prep$/, async (b, [, id]) => {
    const a = db.applications.find((x) => x.id === +id); if (!a) throw err("Candidatura não encontrada", 404);
    await fillDescription(a.job_id, 6000);
    if (LIMITED && !a.cover_letter) throw upgradeErr();
    a.prep = { ...heuristicInterviewPrep(db.profile, db.jobs.find((j) => j.id === a.job_id)), mode: "heuristic" };
    logEvent(a.id, "prep", "Preparação para entrevista gerada"); save(); return a.prep;
  }],
];

export async function localApi(path, { method = "GET", body } = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await callRoute(path, method, body); }
    catch (e) { forget(); if (!e?.[STALE] || attempt >= 3) throw e; } // outra aba gravou no meio: refaz com os dados novos
  }
}
async function callRoute(path, method, body) {
  if (looksPacked(dataKey()) || (lzP && !LZ)) await ensureLz().catch(() => {}); // compactador pedido: espera chegar
  db = load(); // outra aba pode ter alterado
  if (body && typeof body === "object") body = structuredClone(body); // o app pode mexer no objeto depois: não vaza para os dados
  const open = path.startsWith("/api/auth/") || path === "/api/config";
  if (!open) { const c = sessionConflict(); if (c) { if (c === "out") tabEmail = null; throw conflictErr(c); } }
  if (!open && !session()) throw err("Entre na sua conta", 401);
  for (const [m, re, fn] of routes) {
    const match = m === method && path.match(re);
    // GET não muda nada (autoGhost grava sozinho quando muda): não regrava os dados a cada leitura.
    if (match) { if (!LIGHT.test(path)) await engineReady(); const out = await fn(body, match); if (!open && method !== "GET") save(); return structuredClone(out); }
  }
  throw err(`Rota não disponível na versão estática: ${method} ${path}`, 404);
}
export const getApplication = (id) => { db = load(); return structuredClone({ app: detail(id), profile: db.profile }); };
// Para public/attention.js (número no ícone do app): só status e datas, sem texto de CV.
export const attentionInput = () => {
  if (!session()) return null;
  db = load();
  return { applications: db.applications.map(({ id, status, applied_at }) => ({ id, status, applied_at })), events: db.events.filter((e) => e.type === "followup_sent").map(({ application_id, type }) => ({ application_id, type })) };
};
