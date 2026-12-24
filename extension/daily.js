// Rodada diária da extensão: só regras, sem chrome.* (testada em test/daily.test.js).
// Uma vez por dia (~7h no relógio da pessoa) o service worker lê o feed do próprio site do StampWise,
// conta as vagas novas no cargo da pessoa e avisa (número no ícone + notificação). NUNCA envia nada:
// o envio continua saindo só da fila, depois que a pessoa toca em "Enviar estas N" no app.
// As contas seguem public/attention.js (formulários que esperam você, follow-up aos 7 dias, vagas novas).
(() => {
  const D = {};
  D.HOUR = 7;
  D.FRESH_DAYS = 3; // "nova" = publicada há até 3 dias (o mesmo do app)
  D.FOLLOWUP_DAYS = 7;
  D.NUDGE_DAYS = [7, 14]; // "Respondeu?"
  D.SEEN_MAX = 3000;
  const WAIT_USER = ["needs_you", "needs_code", "unconfirmed"];

  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+#]+/g, " ").trim();
  D.norm = norm;
  const GENERIC = new Set(["senior", "junior", "sr", "jr", "lead", "head", "of", "and", "the", "a", "in", "for", "to", "de", "e", "i", "ii", "iii", "team", "member", "staff", "general"]);
  const words = (s) => norm(s).split(" ").filter((w) => w.length > 1 && !GENERIC.has(w));

  // Cargo: o título tem a frase do cargo, ou todas as palavras que importam dele.
  D.roleMatch = (title, roles = []) => {
    const t = ` ${norm(title)} `, tw = new Set(words(title));
    return roles.some((r) => { const n = norm(r), w = words(r); return (n && t.includes(` ${n} `)) || (w.length > 0 && w.every((x) => tw.has(x))); });
  };
  // Lugar: sem lugar escolhido = toda a Irlanda; remoto conta.
  D.placeMatch = (job, places = []) => {
    const ps = places.map(norm).filter(Boolean);
    if (!ps.length || job.remote) return true;
    const loc = ` ${norm(job.location)} `;
    return !loc.trim() || ps.some((p) => loc.includes(` ${p} `));
  };
  // Caminho de envio (o mesmo de OC.laneOf, resumido): 1 clique, preenchida para você ou site da empresa.
  D.lane = (j, auto = {}) => j.oc === "form" && (j.ats === "greenhouse" ? auto.greenhouse !== false : j.ats === "workable" && auto.workable === true) ? "form"
    : j.oc === "assist" && auto[j.ats] === true ? "assist" : "site";

  // cfg = { roles: [..], places: [..] } (mandado pelo app). seen = ids já contados em rodadas anteriores.
  D.round = (index, cfg = {}, seen = [], now = Date.now()) => {
    const jobs = Array.isArray(index?.jobs) ? index.jobs : [];
    const old = new Set(seen), since = now - D.FRESH_DAYS * 864e5;
    const fresh = [];
    if (!cfg.roles?.length) return { fresh, form: 0, assist: 0, seen: [...old].slice(-D.SEEN_MAX) };
    for (const j of jobs) {
      const p = Date.parse(j.posted_at || "");
      if (!j.id || j.mm || !(p >= since) || old.has(j.id)) continue;
      if (!D.roleMatch(j.title, cfg.roles) || !D.placeMatch(j, cfg.places)) continue;
      fresh.push(j);
    }
    const live = new Set(jobs.map((j) => j.id));
    const keep = [...old].filter((id) => live.has(id)).concat(fresh.map((j) => j.id)).slice(-D.SEEN_MAX);
    return { fresh: fresh.map((j) => j.id), form: fresh.filter((j) => D.lane(j, index.auto) === "form").length, assist: fresh.filter((j) => D.lane(j, index.auto) === "assist").length, seen: keep };
  };

  // Próximas 7h no relógio da pessoa (tzo = minutos, como Date#getTimezoneOffset).
  D.nextAt = (now = Date.now(), tzo = new Date(now).getTimezoneOffset(), hour = D.HOUR) => {
    const local = new Date(now - tzo * 60e3);
    let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour) + tzo * 60e3;
    if (t <= now) t += 864e5;
    return t;
  };
  // O navegador estava fechado às 7h: roda ao abrir, se a última rodada tem mais de 20 h.
  D.overdue = (last, now = Date.now(), tzo = new Date(now).getTimezoneOffset()) => {
    if (!last) return true;
    const localHour = new Date(now - tzo * 60e3).getUTCHours();
    return now - last > 20 * 3600e3 && localHour >= D.HOUR;
  };

  // apps: candidaturas enviadas, sem resposta e sem follow-up ([{ id, title, company, at }]), mandadas pelo app.
  D.followups = (apps = [], now = Date.now()) => apps.filter((a) => now - Date.parse(a.at) >= D.FOLLOWUP_DAYS * 864e5).length;
  // "Respondeu?": uma pergunta por candidatura em cada etapa (7 e 14 dias). nudged = { "<id>": 14 }.
  D.nudgesDue = (apps = [], nudged = {}, now = Date.now()) => {
    const out = [];
    for (const a of apps) {
      const days = Math.floor((now - Date.parse(a.at)) / 864e5);
      const stage = [...D.NUDGE_DAYS].reverse().find((d) => days >= d);
      if (stage && (nudged[a.id] || 0) < stage && days < 30) out.push({ id: a.id, title: a.title || "", company: a.company || "", days, stage });
    }
    return out;
  };

  // Número no ícone: o mesmo total do app (attention.js): formulários + follow-ups + novas.
  D.badge = ({ queue = null, apps = [], fresh = 0, now = Date.now() } = {}) => {
    const forms = (queue?.items || []).filter((x) => WAIT_USER.includes(x.st ?? x.status)).length;
    const total = Math.min(99, forms + D.followups(apps, now) + Math.max(0, fresh | 0));
    return { text: total ? String(total) : "", color: forms ? "#b3261e" : "#9a6b00", forms, total };
  };

  // Texto da notificação (sem número inventado: só o que foi contado). null = nada a avisar.
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  D.text = ({ fresh = 0, form = 0, assist = 0, forms = 0, nudges = 0 } = {}) => {
    const parts = [];
    if (fresh) parts.push(`${pl(fresh, "vaga nova", "vagas novas")} no seu cargo${form ? `, ${form} em 1 clique` : ""}${assist ? `, ${assist} preenchida${assist > 1 ? "s" : ""} para você` : ""}.`);
    if (forms) parts.push(`${pl(forms, "formulário espera", "formulários esperam")} você.`);
    if (nudges) parts.push(`${pl(nudges, "candidatura", "candidaturas")} sem resposta há uma semana ou mais. Responderam?`);
    if (!parts.length) return null;
    return { title: fresh ? "Novas de hoje no StampWise" : "StampWise", message: parts.join(" ") + " Nada é enviado sem você." };
  };

  globalThis.SWD = D;
})();
