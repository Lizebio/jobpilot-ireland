// "O que precisa de você": uma conta só, usada pelo número no ícone do app (setAppBadge) e pela extensão.
// Módulo puro: sem DOM, sem imports, sem chrome.*, sem rede. Contrato em test/platform-attention.test.js.
export const FOLLOWUP_DAYS = 7; // o mesmo de public/local-api.js (followupDue)
export const WAIT_USER = ["needs_you", "needs_code", "unconfirmed"]; // o mesmo de extension/queue.js (Q.WAIT_USER)
// "review": formulário aberto esperando a pessoa conferir e clicar em Enviar (as 3 primeiras de cada plataforma).
const WAITING = [...WAIT_USER, "review"];

const n = (x) => (Number.isFinite(+x) && +x > 0 ? Math.floor(+x) : 0);
const pl = (k, one, many) => `${k} ${k === 1 ? one : many}`;

export function attention({ applications = [], events = [], newMatches = 0, queue = null, now = Date.now() } = {}) {
  const items = Array.isArray(queue?.items) ? queue.items : [];
  const forms = items.filter((i) => WAITING.includes(i?.st ?? i?.status)).length; // q-state usa "st"
  const sentFollowup = new Set(events.filter((e) => e?.type === "followup_sent").map((e) => e.application_id));
  const followups = applications.filter((a) => a?.status === "applied" && a.applied_at
    && now - new Date(a.applied_at).getTime() >= FOLLOWUP_DAYS * 864e5 && !sentFollowup.has(a.id)).length;
  const fresh = n(newMatches);
  const list = [
    { key: "forms", count: forms, text: pl(forms, "formulário espera você", "formulários esperam você"), href: "#/turbo" },
    { key: "followups", count: followups, text: pl(followups, "candidatura pede follow-up", "candidaturas pedem follow-up"), href: "#/pipeline" },
    { key: "new", count: fresh, text: pl(fresh, "vaga nova para você", "vagas novas para você"), href: "#/hoje" },
  ].filter((i) => i.count > 0);
  return { total: forms + followups + fresh, newMatches: fresh, forms, followups, items: list };
}

export const badgeCount = (a) => Math.min(99, n(a?.total));

// Número no ícone do app instalado (Chrome/Edge no PC e Android, Safari 17+ instalado). Sem suporte: não faz nada.
export async function setBadge(count, nav = globalThis.navigator) {
  try {
    if (!nav?.setAppBadge) return false;
    if (count > 0) await nav.setAppBadge(count); else await nav.clearAppBadge?.();
    return true;
  } catch { return false; }
}

// Idade do feed (meta/index.updated_at): "hoje" só até 36 h; depois a data ("de 23/12") e, passando de 48 h,
// o aviso de que a atualização diária atrasou. Nunca dizer "atualizadas todo dia" com feed parado (QA-19).
export function feedAge(updated, now = Date.now()) {
  const t = Date.parse(updated || "");
  if (!Number.isFinite(t)) return null;
  const hours = Math.max(0, (now - t) / 36e5), d = new Date(t);
  const date = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const fresh = hours < 36, late = hours > 48;
  return { hours, fresh, late, date, when: fresh ? "hoje" : `em ${date}`, label: fresh ? "Vagas de hoje" : `Vagas de ${date}`,
    note: late ? "A atualização diária atrasou." : "" };
}

// Aviso de espaço (local-api.js › storageUse): uma vez por dia em cada nível, a partir de 80% do limite do navegador.
// last = o que já foi avisado ("AAAA-MM-DD:nível"). Devolve { key, text } ou null.
export function storageWarning(use, last = "", today = new Date().toISOString().slice(0, 10)) {
  if (!use || !["high", "full"].includes(use.level)) return null;
  const key = `${today}:${use.level}`;
  if (last === key) return null;
  const pct = Math.min(100, Math.max(0, Math.round(+use.pct || 0)));
  return { key, text: use.level === "full"
    ? `O espaço deste navegador está quase no fim (${pct}%). Baixe um backup agora: sem espaço, nada novo é gravado.`
    : `O espaço do StampWise neste navegador está ${pct}% cheio. Baixe um backup e apague vagas que você não vai usar.` };
}
