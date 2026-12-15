import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { db, one, all, run } from "./db.js";
import { providers, importFromUrl } from "./providers/index.js";
import * as ai from "./ai.js";
import { renderCV, renderLetter } from "./render.js";

const app = express();
const PROD = process.env.NODE_ENV === "production";
app.set("trust proxy", 1); // atrás do proxy HTTPS da hospedagem
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (PROD) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  next();
});
app.use(express.json({ limit: "2mb" }));
app.get("/healthz", (req, res) => res.json({ ok: true }));
const GHOST_DAYS = Number(process.env.GHOST_DAYS || 21);

// Acesso pago: com INVITE_CODES definido, só cria conta quem tem um código válido
// (ex.: enviado após o pagamento). Vários códigos separados por vírgula.
const INVITE_CODES = (process.env.INVITE_CODES || "").split(",").map((s) => s.trim()).filter(Boolean);
app.get("/api/config", (req, res) => res.json({ inviteRequired: INVITE_CODES.length > 0 }));

// Limite de tentativas de login/cadastro por IP (contra força bruta).
const attempts = new Map();
function rateLimit(req, res, next) {
  const now = Date.now(), key = req.ip;
  const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60_000);
  if (a.length >= 20) return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos." });
  a.push(now); attempts.set(key, a);
  if (attempts.size > 10_000) attempts.clear();
  next();
}
const STATUSES = ["draft", "ready", "applied", "screening", "interview", "offer", "rejected", "ghosted", "withdrawn"];
const RESPONDED = ["screening", "interview", "offer", "rejected"];

// ---------- Auth ----------
const hash = (pw, salt = crypto.randomBytes(16).toString("hex")) =>
  `${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
const verify = (pw, stored) => {
  const [salt, h] = stored.split(":");
  return crypto.timingSafeEqual(Buffer.from(h, "hex"), crypto.scryptSync(pw, salt, 64));
};
const cookie = (req, name) => (req.headers.cookie || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  run("INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,datetime('now','+30 days'))", token, userId);
  const secure = PROD ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure}`);
}
function auth(req, res, next) {
  const s = one("SELECT user_id FROM sessions WHERE token=? AND expires_at > datetime('now')", cookie(req, "sid") || "");
  if (!s) return res.status(401).json({ error: "Faça login" });
  req.uid = s.user_id;
  next();
}
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  console.error(e);
  res.status(e.status || 500).json({ error: e.message || "Erro interno" });
});
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

app.post("/api/auth/register", rateLimit, wrap((req, res) => {
  const { email, password, name, invite } = req.body || {};
  if (INVITE_CODES.length && !INVITE_CODES.includes((invite || "").trim())) throw Object.assign(new Error("Código de acesso inválido"), { status: 403 });
  if (!/^\S+@\S+\.\S+$/.test(email || "") || (password || "").length < 8 || !name) throw bad("Nome, e-mail válido e senha com 8+ caracteres");
  if (one("SELECT 1 FROM users WHERE email=?", email.toLowerCase())) throw bad("E-mail já cadastrado");
  const { lastInsertRowid } = run("INSERT INTO users(email,name,password_hash) VALUES(?,?,?)", email.toLowerCase(), name, hash(password));
  run("INSERT INTO profiles(user_id,data) VALUES(?,?)", lastInsertRowid, JSON.stringify(emptyProfile(name, email)));
  startSession(res, lastInsertRowid);
  res.json({ ok: true });
}));
app.post("/api/auth/login", rateLimit, wrap((req, res) => {
  const { email, password } = req.body || {};
  const u = one("SELECT * FROM users WHERE email=?", (email || "").toLowerCase());
  if (!u || !verify(password || "", u.password_hash)) throw Object.assign(new Error("Credenciais inválidas"), { status: 401 });
  startSession(res, u.id);
  res.json({ ok: true });
}));
app.post("/api/auth/logout", (req, res) => {
  run("DELETE FROM sessions WHERE token=?", cookie(req, "sid") || "");
  res.setHeader("Set-Cookie", "sid=; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/me", auth, (req, res) => {
  const u = one("SELECT id,email,name FROM users WHERE id=?", req.uid);
  res.json({ ...u, aiEnabled: ai.aiEnabled, ghostDays: GHOST_DAYS });
});

// ---------- Perfil mestre ----------
function emptyProfile(name = "", email = "") {
  return {
    personal: { name, headline: "", email, phone: "", location: "Dublin, Ireland", linkedin: "", github: "", website: "" },
    ireland: { visaStatus: "", availableFrom: "", counties: ["Dublin"], remoteOk: true },
    targetRoles: [], summary: "", skills: [], experience: [], education: [], projects: [],
    certifications: [], languages: [{ name: "English", level: "" }, { name: "Portuguese", level: "Native" }],
    knowledgeBank: [],
  };
}
const getProfile = (uid) => JSON.parse(one("SELECT data FROM profiles WHERE user_id=?", uid).data);

app.get("/api/profile", auth, (req, res) => res.json(getProfile(req.uid)));
app.put("/api/profile", auth, (req, res) => {
  run("UPDATE profiles SET data=?, updated_at=datetime('now') WHERE user_id=?", JSON.stringify(req.body), req.uid);
  res.json({ ok: true });
});
app.post("/api/profile/import", auth, wrap(async (req, res) => {
  const text = (req.body?.text || "").trim();
  if (text.length < 50) throw bad("Cole o texto completo do seu CV");
  const { profile, mode } = await ai.importCVText(text);
  const cur = getProfile(req.uid);
  const merged = { ...cur, ...profile, personal: { ...cur.personal, ...(profile.personal || {}) }, ireland: cur.ireland, knowledgeBank: cur.knowledgeBank };
  merged.experience = (merged.experience || []).map((e) => ({ hidden: [], ...e }));
  res.json({ profile: merged, mode });
}));

// ---------- Vagas ----------
const jobRow = (j) => j && ({ ...j, remote: !!j.remote, match_data: j.match_data ? JSON.parse(j.match_data) : null });

function saveJob(uid, kind, j, profile) {
  const m = ai.heuristicMatch(profile, j);
  const visa = ai.detectVisa(j.description || "");
  run(`INSERT INTO jobs(user_id,kind,source,external_id,title,company,location,url,apply_email,description,salary,remote,visa_sponsorship,posted_at,match_score,match_data)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id,source,external_id) DO UPDATE SET title=excluded.title, description=excluded.description, salary=excluded.salary`,
    uid, kind, j.source, j.external_id || crypto.randomUUID(), j.title || "Sem título", j.company || null, j.location || null, j.url || null,
    j.apply_email || (j.description || "").match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] || null,
    j.description || "", j.salary || null, j.remote ? 1 : 0, visa, j.posted_at || null, m.match_score, JSON.stringify({ ...m, mode: "heuristic" }));
  return one("SELECT * FROM jobs WHERE user_id=? AND source=? AND external_id=?", uid, j.source, j.external_id);
}

app.get("/api/sources", auth, (req, res) =>
  res.json(providers.map((p) => ({ id: p.id, label: p.label, kind: p.kind, enabled: p.enabled() }))));

app.post("/api/search", auth, wrap(async (req, res) => {
  const { keywords = "", location = "", kind = "job", sources } = req.body || {};
  if (!keywords.trim()) throw bad("Informe palavras-chave");
  const profile = getProfile(req.uid);
  const chosen = providers.filter((p) => p.kind === kind && p.enabled() && (!sources?.length || sources.includes(p.id)));
  const results = await Promise.allSettled(chosen.map((p) => p.search({ keywords, location })));
  const errors = [];
  const saved = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") return errors.push(`${chosen[i].label}: ${r.reason.message}`);
    for (const j of r.value) saved.push(saveJob(req.uid, kind, j, profile));
  });
  const withApp = saved.map((j) => ({ ...jobRow(j), application: one("SELECT id,status FROM applications WHERE job_id=?", j.id) || null }));
  withApp.sort((a, b) => (b.match_score || 0) - (a.match_score || 0));
  res.json({ jobs: withApp, errors });
}));

app.get("/api/jobs", auth, (req, res) => {
  const kind = req.query.kind || "job";
  const rows = all(`SELECT j.*, a.id AS app_id, a.status AS app_status FROM jobs j LEFT JOIN applications a ON a.job_id=j.id
                    WHERE j.user_id=? AND j.kind=? ORDER BY j.match_score DESC, j.created_at DESC LIMIT 500`, req.uid, kind);
  res.json(rows.map((r) => ({ ...jobRow(r), application: r.app_id ? { id: r.app_id, status: r.app_status } : null })));
});
app.get("/api/jobs/:id", auth, (req, res) => {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!j) return res.status(404).json({ error: "Vaga não encontrada" });
  res.json({ ...jobRow(j), application: one("SELECT * FROM applications WHERE job_id=?", j.id) || null });
});
app.post("/api/jobs", auth, wrap(async (req, res) => {
  const b = req.body || {};
  let j;
  if (b.url && !b.description) j = await importFromUrl(b.url);
  else {
    if (!b.title || !b.description) throw bad("Título e descrição são obrigatórios");
    j = { source: "manual", external_id: crypto.randomUUID(), ...b };
  }
  const saved = saveJob(req.uid, b.kind || "job", j, getProfile(req.uid));
  res.json(jobRow(saved));
}));
app.delete("/api/jobs/:id", auth, (req, res) => {
  run("DELETE FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  res.json({ ok: true });
});
app.post("/api/jobs/:id/analyze", auth, wrap(async (req, res) => {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!j) throw bad("Vaga não encontrada");
  const m = await ai.analyzeMatch(getProfile(req.uid), j);
  const visa = m.visa_sponsorship === "yes" ? 1 : m.visa_sponsorship === "no" ? 0 : j.visa_sponsorship;
  run("UPDATE jobs SET match_score=?, match_data=?, visa_sponsorship=? WHERE id=?", Math.round(m.match_score), JSON.stringify(m), visa, j.id);
  res.json(m);
}));

// ---------- Candidaturas ----------
const logEvent = (appId, type, detail = null) => run("INSERT INTO events(application_id,type,detail) VALUES(?,?,?)", appId, type, detail);

async function prepare(uid, jobId) {
  const j = one("SELECT * FROM jobs WHERE id=? AND user_id=?", jobId, uid);
  if (!j) throw bad("Vaga não encontrada");
  const profile = getProfile(uid);
  const { cv, mode } = j.kind === "freelance" ? { cv: null, mode: null } : await ai.tailorCV(profile, j);
  const letter = j.kind === "freelance" ? await ai.freelanceProposal(profile, j) : await ai.coverLetter(profile, j, cv);
  let a = one("SELECT * FROM applications WHERE job_id=?", j.id);
  if (!a) {
    const { lastInsertRowid } = run("INSERT INTO applications(user_id,job_id,status) VALUES(?,?,'ready')", uid, j.id);
    a = { id: lastInsertRowid, status: "ready" };
  }
  run("UPDATE applications SET cv_data=?, cover_letter=?, ai_mode=?, status=CASE WHEN status='draft' THEN 'ready' ELSE status END, updated_at=datetime('now') WHERE id=?",
    cv ? JSON.stringify(cv) : null, JSON.stringify({ subject: letter.subject, body: letter.body }), letter.mode, a.id);
  if (cv) run("UPDATE jobs SET match_score=? WHERE id=?", Math.round(cv.match_score), j.id);
  logEvent(a.id, "prepared", `CV e carta gerados (${letter.mode === "ai" ? "IA" : "heurístico"})`);
  return appDetail(uid, a.id);
}

function appDetail(uid, id) {
  const a = one("SELECT * FROM applications WHERE id=? AND user_id=?", id, uid);
  if (!a) return null;
  return {
    ...a, cv_data: a.cv_data ? JSON.parse(a.cv_data) : null, cover_letter: a.cover_letter ? JSON.parse(a.cover_letter) : null,
    job: jobRow(one("SELECT * FROM jobs WHERE id=?", a.job_id)),
    events: all("SELECT * FROM events WHERE application_id=? ORDER BY created_at DESC, id DESC", a.id),
  };
}

app.post("/api/jobs/:id/prepare", auth, wrap(async (req, res) => res.json(await prepare(req.uid, req.params.id))));

// Fila em lote: prepara CV+carta para várias vagas (3 em paralelo).
app.post("/api/jobs/prepare-batch", auth, wrap(async (req, res) => {
  const ids = (req.body?.ids || []).slice(0, 50);
  const out = [];
  const queue = [...ids];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      try { out.push({ id, ok: true, application: await prepare(req.uid, id) }); }
      catch (e) { out.push({ id, ok: false, error: e.message }); }
    }
  }));
  res.json(out);
}));

function autoGhost(uid) {
  const stale = all(`SELECT id FROM applications WHERE user_id=? AND status='applied' AND applied_at < datetime('now', ?)`, uid, `-${GHOST_DAYS} days`);
  for (const { id } of stale) {
    run("UPDATE applications SET status='ghosted', updated_at=datetime('now') WHERE id=?", id);
    logEvent(id, "status", `Sem resposta após ${GHOST_DAYS} dias → ghosted`);
  }
}

app.get("/api/applications", auth, (req, res) => {
  autoGhost(req.uid);
  const rows = all(`SELECT a.id,a.status,a.applied_at,a.responded_at,a.updated_at,a.notes,a.ai_mode,
                    j.id AS job_id,j.title,j.company,j.location,j.url,j.source,j.kind,j.match_score,j.salary
                    FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? ORDER BY a.updated_at DESC`, req.uid);
  res.json(rows);
});
app.get("/api/applications/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  d ? res.json(d) : res.status(404).json({ error: "Não encontrada" });
});
app.patch("/api/applications/:id", auth, wrap((req, res) => {
  const a = one("SELECT * FROM applications WHERE id=? AND user_id=?", req.params.id, req.uid);
  if (!a) throw bad("Candidatura não encontrada");
  const { status, notes, cv_data, cover_letter } = req.body || {};
  if (status && status !== a.status) {
    if (!STATUSES.includes(status)) throw bad("Status inválido");
    run("UPDATE applications SET status=? WHERE id=?", status, a.id);
    if (status === "applied" && !a.applied_at) run("UPDATE applications SET applied_at=datetime('now') WHERE id=?", a.id);
    if (RESPONDED.includes(status) && !a.responded_at) run("UPDATE applications SET responded_at=datetime('now') WHERE id=?", a.id);
    logEvent(a.id, "status", `${a.status} → ${status}`);
  }
  if (notes !== undefined) run("UPDATE applications SET notes=? WHERE id=?", notes, a.id);
  if (cv_data) run("UPDATE applications SET cv_data=? WHERE id=?", JSON.stringify(cv_data), a.id);
  if (cover_letter) run("UPDATE applications SET cover_letter=? WHERE id=?", JSON.stringify(cover_letter), a.id);
  run("UPDATE applications SET updated_at=datetime('now') WHERE id=?", a.id);
  res.json(appDetail(req.uid, a.id));
}));
app.delete("/api/applications/:id", auth, (req, res) => {
  run("DELETE FROM applications WHERE id=? AND user_id=?", req.params.id, req.uid);
  res.json({ ok: true });
});

// ---------- Estatísticas ----------
app.get("/api/stats", auth, (req, res) => {
  autoGhost(req.uid);
  const u = req.uid;
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  all("SELECT status, COUNT(*) n FROM applications WHERE user_id=? GROUP BY status", u).forEach((r) => (byStatus[r.status] = r.n));
  const applied = one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at IS NOT NULL", u).n;
  const responded = one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at IS NOT NULL AND responded_at IS NOT NULL", u).n;
  const interviews = byStatus.interview + byStatus.offer;
  const weekly = all(`SELECT strftime('%Y-%W', applied_at) wk, MIN(date(applied_at,'weekday 1','-7 days')) start, COUNT(*) n
                      FROM applications WHERE user_id=? AND applied_at >= datetime('now','-56 days') GROUP BY wk ORDER BY wk`, u);
  const bySource = all(`SELECT j.source, COUNT(*) applied, SUM(a.responded_at IS NOT NULL) responded
                        FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? AND a.applied_at IS NOT NULL GROUP BY j.source`, u);
  const avgResp = one(`SELECT AVG(julianday(responded_at)-julianday(applied_at)) d FROM applications WHERE user_id=? AND responded_at IS NOT NULL AND applied_at IS NOT NULL`, u).d;
  const scoreBands = all(`SELECT CASE WHEN j.match_score>=70 THEN 'alto (70+)' WHEN j.match_score>=40 THEN 'médio (40-69)' ELSE 'baixo (<40)' END band,
                          COUNT(*) applied, SUM(a.responded_at IS NOT NULL) responded
                          FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? AND a.applied_at IS NOT NULL GROUP BY band`, u);
  res.json({
    jobsSaved: one("SELECT COUNT(*) n FROM jobs WHERE user_id=? AND kind='job'", u).n,
    gigsSaved: one("SELECT COUNT(*) n FROM jobs WHERE user_id=? AND kind='freelance'", u).n,
    applied, responded, interviews, offers: byStatus.offer,
    appliedThisWeek: one("SELECT COUNT(*) n FROM applications WHERE user_id=? AND applied_at >= datetime('now','-7 days')", u).n,
    responseRate: applied ? Math.round((responded / applied) * 100) : 0,
    interviewRate: applied ? Math.round((interviews / applied) * 100) : 0,
    avgDaysToResponse: avgResp ? Math.round(avgResp * 10) / 10 : null,
    byStatus, weekly, bySource, scoreBands,
  });
});

// ---------- CV / carta para imprimir (PDF pelo navegador) ----------
app.get("/cv/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d?.cv_data) return res.status(404).send("CV não gerado");
  res.type("html").send(renderCV(d.cv_data, getProfile(req.uid), req.query.template));
});
app.get("/letter/:id", auth, (req, res) => {
  const d = appDetail(req.uid, req.params.id);
  if (!d?.cover_letter) return res.status(404).send("Carta não gerada");
  res.type("html").send(renderLetter(d.cover_letter, getProfile(req.uid), d.job));
});

app.use(express.static(path.resolve("public")));
const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => console.log(`JobPilot IE em http://localhost:${PORT}  (IA: ${ai.aiEnabled ? "Claude" : "modo heurístico"})`));
export { db };
