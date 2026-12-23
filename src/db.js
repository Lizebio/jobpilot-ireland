import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, "jobpilot.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
-- Perfil mestre: tudo o que a pessoa sabe, mesmo o que nunca coube num CV.
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'job',            -- job | freelance
  source TEXT NOT NULL,
  external_id TEXT,
  title TEXT NOT NULL,
  company TEXT,
  location TEXT,
  url TEXT,
  apply_email TEXT,
  description TEXT,
  salary TEXT,
  remote INTEGER DEFAULT 0,
  visa_sponsorship INTEGER,                    -- 1 sim, 0 nao, NULL desconhecido
  posted_at TEXT,
  match_score INTEGER,
  match_data TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, source, external_id)
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'draft',
  cv_data TEXT,
  cover_letter TEXT,
  ai_mode TEXT,
  notes TEXT,
  applied_at TEXT,
  responded_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Quem tem acesso pago (por e-mail): liberado pelo Stripe, por código de convite ou pelo admin.
CREATE TABLE IF NOT EXISTS entitlements (
  email TEXT PRIMARY KEY,
  status TEXT NOT NULL,                        -- active | canceled
  source TEXT NOT NULL,                        -- stripe | invite | manual | legacy
  stripe_customer TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Piloto automático: busca e prepara candidaturas sozinho, todo dia.
CREATE TABLE IF NOT EXISTS autopilot (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  roles TEXT,                                  -- JSON: cargos a buscar
  location TEXT,
  min_score INTEGER NOT NULL DEFAULT 65,
  auto_prepare INTEGER NOT NULL DEFAULT 1,
  email_digest INTEGER NOT NULL DEFAULT 1,
  last_run TEXT,
  last_summary TEXT
);
-- Recuperar senha por e-mail (guarda só o hash do código).
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id, kind);
CREATE INDEX IF NOT EXISTS idx_apps_user ON applications(user_id, status);
`);

// Migrações simples para bancos criados por versões anteriores.
for (const sql of [
  "ALTER TABLE applications ADD COLUMN prep TEXT",
  "ALTER TABLE users ADD COLUMN credits_used INTEGER NOT NULL DEFAULT 0", // candidaturas completas usadas no plano grátis
  "ALTER TABLE users ADD COLUMN jobs_seen_at TEXT", // vagas criadas depois disso aparecem como "novas"
  "ALTER TABLE autopilot ADD COLUMN auto_send INTEGER NOT NULL DEFAULT 0", // enviar sozinho por e-mail (só com consentimento)
  "ALTER TABLE applications ADD COLUMN sent_to TEXT", // e-mail da empresa para onde a candidatura foi enviada
  "ALTER TABLE entitlements ADD COLUMN expires_at TEXT", // passes: fim do acesso (NULL = sem prazo: admin, convite, assinatura antiga)
  "ALTER TABLE entitlements ADD COLUMN payment_intent TEXT", // último pagamento, para revogar se houver reembolso
  "ALTER TABLE entitlements ADD COLUMN pass_days INTEGER", // dias do último passe comprado
  "CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')))", // cada aviso do Stripe vale uma vez
  "CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS email_tokens (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, expires_at TEXT NOT NULL)",
  // Alertas de vagas por e-mail (opcionais): com ou sem conta, sempre com confirmação do e-mail.
  `CREATE TABLE IF NOT EXISTS job_alerts (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL,
     keywords TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', verified_at TEXT, unsub_at TEXT, last_sent_at TEXT, sent_ids TEXT NOT NULL DEFAULT '[]',
     created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(email, keywords, location))`,
  "ALTER TABLE applications ADD COLUMN reply_count INTEGER NOT NULL DEFAULT 0", // respostas recebidas pelo endereço de resposta
  "ALTER TABLE jobs ADD COLUMN apply_meta TEXT", // envio em 1 clique: { ats, oc, lvl, need, mm } (src/oneclick.js)
  "ALTER TABLE applications ADD COLUMN auto TEXT", // envio automático pela extensão: { state, at, url, proof, answers }
]) {
  try { db.exec(sql); } catch { /* coluna já existe */ }
}
// Confirmação de e-mail: quem já tinha conta antes desta versão conta como confirmado.
try { db.exec("ALTER TABLE users ADD COLUMN email_verified_at TEXT"); db.exec("UPDATE users SET email_verified_at=datetime('now')"); } catch { /* já existe */ }

export const one = (sql, ...p) => db.prepare(sql).get(...p);
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
