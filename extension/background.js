// Abre o StampWise com a vaga capturada, preenche/captura a aba atual quando pedido pelo botão da extensão
// e cuida da fila de envio automático (regras em queue.js; o formulário em runner.js).
// Chrome: service worker (importScripts). Firefox (computador e Android): background.scripts no manifesto já carrega
// queue.js e daily.js antes deste arquivo.
if (typeof importScripts === "function") importScripts("queue.js", "daily.js");
// Firefox para Android (e Safari no iPhone) não têm janelas: a fila abre o formulário numa aba, na frente, um por vez.
const HAS_WIN = Boolean(chrome.windows?.create);
const Q = globalThis.SWQ, D = globalThis.SWD;
const QUEUE_URL = /^https:\/\/(([a-z0-9-]+\.)*greenhouse\.io|apply\.workable\.com|jobs\.smartrecruiters\.com|jobs\.ashbyhq\.com)\//;
const APP_DEFAULT = "https://lizebio.github.io/jobpilot-ireland/";
const appUrl = async () => (await chrome.storage.local.get("appUrl")).appUrl || APP_DEFAULT;

async function openApp(hash = "") {
  const { appTab } = await chrome.storage.session.get("appTab");
  if (appTab) {
    try {
      const t = await chrome.tabs.get(appTab);
      await chrome.tabs.update(t.id, { active: true });
      if (HAS_WIN) await chrome.windows.update(t.windowId, { focused: true });
      return;
    } catch { /* a aba foi fechada */ }
  }
  await chrome.tabs.create({ url: (await appUrl()) + hash });
}
async function saveCaptured(job) {
  if (!job?.title || !job?.description) throw new Error("Não encontramos uma vaga nesta página.");
  await chrome.storage.local.set({ captured: { ...job, id: crypto.randomUUID(), at: Date.now() } });
  await openApp("#/jobs");
}
// Para sites sem script automático: injeta na aba atual (permissão "activeTab", dada pelo clique no botão).
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["common.js", "page.js"] });
}

// ---------- fila de envio ----------
// Tudo passa por "locked" (um evento de cada vez) e o estado vive em chrome.storage.local:
// se o navegador fechar ou a extensão for atualizada no meio, recover() decide o que fazer sem enviar de novo.
let chain = Promise.resolve();
const locked = (fn) => (chain = chain.then(fn, fn));
const load = async () => Q.init((await chrome.storage.local.get("q")).q || {});
const store = (s) => chrome.storage.local.set({ q: s });
const fileKey = (id) => `qf:${id}`;
async function withQ(fn) {
  return locked(async () => { const s = await load(); const r = await fn(s); await store(s); return r; });
}

async function runnerWindow() {
  if (!HAS_WIN) return null;
  const { runWin } = await chrome.storage.session.get("runWin");
  if (runWin) { try { await chrome.windows.get(runWin); return runWin; } catch { /* fechada */ } }
  return null;
}
async function openItem(it) {
  const focus = it.mode === "review";
  // Abre em branco, registra a aba e só então carrega o formulário: a página nunca pergunta "sou da fila?" antes do registro.
  let win = await runnerWindow(), tab;
  if (!HAS_WIN) tab = await chrome.tabs.create({ url: "about:blank", active: true });
  else if (win) tab = await chrome.tabs.create({ windowId: win, url: "about:blank", active: true });
  else {
    const w = await chrome.windows.create({ url: "about:blank", focused: focus, width: 1100, height: 900, type: "normal" });
    win = w.id; tab = w.tabs[0];
    await chrome.storage.session.set({ runWin: win });
  }
  const { tabs = {} } = await chrome.storage.session.get("tabs");
  tabs[tab.id] = it.id;
  await chrome.storage.session.set({ tabs });
  await chrome.tabs.update(tab.id, { url: it.url });
  if (focus && HAS_WIN) await chrome.windows.update(win, { focused: true }).catch(() => {});
}
const itemOfTab = async (tabId) => ((await chrome.storage.session.get("tabs")).tabs || {})[tabId];
async function closeTab(id) {
  const { tabs = {} } = await chrome.storage.session.get("tabs");
  for (const [t, i] of Object.entries(tabs)) if (i === id) { delete tabs[t]; chrome.tabs.remove(+t).catch(() => {}); }
  await chrome.storage.session.set({ tabs });
}

async function pump() {
  const it = await withQ((s) => { Q.tick(s); Q.prune(s); const n = Q.next(s); return n ? { ...n } : null; });
  if (it) { try { await openItem(it); } catch (e) { await withQ((s) => Q.report(s, it.id, { ev: "error", why: "open", detail: e.message })); } }
  const s = await load();
  const active = s.items.some((x) => !Q.DONE.includes(x.st) && !Q.WAIT_USER.includes(x.st) && x.st !== "failed");
  if (active && !s.paused) chrome.alarms.create("q", { periodInMinutes: 0.5 }); else chrome.alarms.clear("q");
  // Falha técnica esperando a nova tentativa (1 h depois): o relógio toca na hora certa, mesmo com a fila parada.
  const retry = Q.retryAt(s);
  if (retry && !active) chrome.alarms.create("q-retry", { when: Math.max(Date.now() + 60e3, retry + 1e3) });
  badge(s);
  // O alarme só toca a cada 30 s: se o próximo envio está para daqui a pouco, não espera o alarme.
  const wait = (s.nextAt || 0) - Date.now();
  if (active && !s.paused && !s.cur && wait > 0 && wait < 30e3) { clearTimeout(pump.t); pump.t = setTimeout(pump, wait + 100); }
  // Terminou: apaga os PDFs guardados de quem já saiu da fila.
  for (const x of s.items) if (Q.DONE.includes(x.st)) chrome.storage.local.remove(fileKey(x.id));
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "q" || a.name === "q-retry") pump(); if (a.name === "daily") daily().finally(scheduleDaily); });
// Carta e CV abertos para preencher valem 2 horas (page.js); vencidos, saem do navegador.
const dropStale = async () => { const { pending } = await chrome.storage.local.get("pending"); if (pending && !(Date.now() - pending.at < 2 * 60 * 60e3)) await chrome.storage.local.remove("pending"); };
const recover = () => dropStale().catch(() => {}).then(() => withQ((s) => Q.recover(s))).then(() => chrome.storage.session.remove(["tabs", "runWin"])).then(pump).then(() => dailyStart());
chrome.runtime.onStartup.addListener(recover);
chrome.runtime.onInstalled.addListener(recover);

// ---------- rodada diária: avisa, nunca envia ----------
// Configuração vinda do app (q-daily): { on, roles, places, apps: [{ id, title, company, at }] }.
// Lê o feed do próprio site (o mesmo que o app usa; GitHub Pages responde a qualquer origem), conta e avisa.
const getDaily = async () => (await chrome.storage.local.get("daily")).daily || {};
// Alarme de uma vez só, remarcado depois de cada rodada para as próximas 7h (com o fuso daquele dia).
// Antes era "a cada 1440 min": depois da troca para o horário de verão (ou de volta) passava a tocar às 6h ou 8h.
async function scheduleDaily() {
  const d = await getDaily();
  if (!d.on) return chrome.alarms.clear("daily");
  const want = D.nextAt(Date.now() + 60e3); // +1 min: o alarme que acabou de tocar não remarca para a mesma hora
  const have = await chrome.alarms.get("daily");
  if (!have || have.periodInMinutes || Math.abs(have.scheduledTime - want) > 60e3) await chrome.alarms.create("daily", { when: want });
}
async function dailyStart({ quiet = false } = {}) {
  const d = await getDaily();
  if (!d.on) { chrome.alarms.clear("daily"); return; }
  await scheduleDaily();
  if (D.overdue(d.last, Date.now(), new Date().getTimezoneOffset())) daily({ quiet }); // aberto pelo app: só o número no ícone, sem notificação
}
async function badge(qs) {
  const d = await getDaily();
  const b = D.badge({ queue: qs || await load(), apps: d.on ? d.apps : [], fresh: d.on ? (d.fresh || []).length : 0 });
  await chrome.action.setBadgeText({ text: b.text }).catch(() => {});
  if (b.text) await chrome.action.setBadgeBackgroundColor({ color: b.color }).catch(() => {});
  return b;
}
let dailyRun = null;
async function daily({ quiet = false } = {}) {
  if (dailyRun) return dailyRun;
  dailyRun = (async () => {
    await dropStale().catch(() => {});
    const d = await getDaily();
    if (!d.on || !d.roles?.length) return { ok: false, why: "off" };
    let index = null;
    try {
      const r = await fetch(new URL("feed/index.json", await appUrl()), { cache: "no-cache" });
      if (r.ok) index = await r.json();
    } catch { /* sem internet: tenta na próxima rodada */ }
    if (!index) return { ok: false, why: "feed" };
    const now = Date.now(), res = D.round(index, d, d.seen || [], now);
    const due = D.nudgesDue(d.apps || [], d.nudged || {}, now);
    const fresh = [...new Set([...(d.fresh || []), ...res.fresh])];
    const nudged = { ...(d.nudged || {}) };
    for (const n of due) nudged[n.id] = n.stage;
    await chrome.storage.local.set({ daily: { ...d, last: now, seen: res.seen, fresh, nudged, feed: index.updated_at || "" } });
    const b = await badge();
    const t = D.text({ fresh: res.fresh.length, form: res.form, assist: res.assist, forms: b.forms, nudges: due.length });
    // Espera o Chrome criar a notificação antes de terminar a rodada (o SW pode dormir logo depois).
    if (t && !quiet && chrome.notifications) await new Promise((done) => chrome.notifications.create("sw-daily", { type: "basic", iconUrl: "icons/128.png", title: t.title, message: t.message, priority: 0 }, () => { void chrome.runtime.lastError; done(); }));
    return { ok: true, fresh: res.fresh.length, form: res.form, assist: res.assist, nudges: due.length, text: t };
  })();
  try { return await dailyRun; } finally { dailyRun = null; }
}
globalThis.__swDaily = daily; // para os testes de ponta a ponta
chrome.notifications?.onClicked.addListener((id) => { if (id === "sw-daily") { chrome.notifications.clear(id); openApp("#/hoje"); } });
// Fechou a janela da fila = pausa (o que estava no meio é tratado como interrompido).
chrome.windows?.onRemoved.addListener(async (id) => {
  if (id !== (await chrome.storage.session.get("runWin")).runWin) return;
  await chrome.storage.session.remove("runWin");
  await withQ((s) => { if (s.cur) Q.report(s, s.cur, { ev: "error", why: "closed" }); s.paused = true; });
  pump();
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const id = await itemOfTab(tabId);
  if (!id) return;
  // Formulário que a pessoa fechou enquanto conferia: não reabre sozinho (fica em "precisa de você").
  await withQ((s) => { const it = s.items.find((x) => x.id === id); if (it && !Q.DONE.includes(it.st) && !Q.WAIT_USER.includes(it.st)) Q.report(s, id, { ev: "error", why: it.st === "review" && it.rel ? "closed_by_you" : "closed" }); });
  pump();
});

// "Abrir e preencher" do app com as respostas do formulário (Greenhouse, Workable, Ashby): a aba não é da fila, mas o
// mesmo preenchedor da fila cuida dela, sem enviar (go: "review"). A pessoa confere e clica em Enviar.
const sameForm = (a, b) => {
  try {
    const x = new URL(a), y = new URL(b);
    if (x.hostname !== y.hostname) return false;
    const id = (u) => u.searchParams.get("token") || u.searchParams.get("gh_jid") || (u.pathname.match(/\/(\d{5,})|\/([A-Z0-9]{8,12})(?:\/|$)/i) || []).slice(1).find(Boolean) || u.pathname;
    return id(x) === id(y);
  } catch { return false; }
};
async function pendingRunner(m, tab) {
  const { pending } = await chrome.storage.local.get("pending");
  const ok = pending?.fills?.length && Date.now() - pending.at < 2 * 60 * 60e3 && sameForm(pending.url, m.url || tab.url || "");
  if (m.type === "runner-hello") {
    if (!ok) return { mode: null };
    const { cv, cvName, coverPdf, coverName } = pending;
    return { mode: "fill", item: { id: "pending", fills: pending.fills, title: pending.title, review: true }, files: { cv, cvName, coverPdf, coverName } };
  }
  if (m.ev === "filled") return { go: "review", rel: true };
  if (m.ev === "sent" && pending) chrome.storage.local.set({ pendingSent: { url: pending.url, appId: pending.appId || null, proof: m.proof || null, at: Date.now() } });
  return { ok: true };
}
async function onRunner(m, tab) {
  const id = await itemOfTab(tab.id);
  if (!id) return pendingRunner(m, tab);
  if (m.type === "runner-hello") {
    const s = await load();
    const mode = Q.hello(s, id);
    if (!mode) return { mode: null };
    const it = s.items.find((x) => x.id === id);
    const files = mode === "fill" ? (await chrome.storage.local.get(fileKey(id)))[fileKey(id)] : null;
    return { mode, item: { id, fills: it.fills, title: it.title, kit: it.kit || null }, files };
  }
  const r = await withQ((s) => {
    const it = s.items.find((x) => x.id === id);
    const before = it && { st: it.st, sub: it.submittedAt };
    Q.report(s, id, m);
    if (!it) return { ok: false };
    if (m.ev === "submitting") return { ok: it.st === "submitting" && (!before.sub || before.st === "needs_code") };
    if (m.ev === "filled") return { go: it.st === "armed" ? "submit" : it.st === "review" ? "review" : null, rel: !!it.rel, assist: !!it.assist, ats: it.ats };
    return { ok: true, st: it.st };
  });
  if (m.ev === "sent") setTimeout(() => closeTab(id), 4000);
  if (["sent", "code", "error"].includes(m.ev) || r.go === null || r.rel) pump();
  if (m.ev === "filled" && r.go === null || m.ev === "code" || m.ev === "error") focusTab(tab);
  return r;
}
async function focusTab(tab) {
  // Algo precisa da pessoa: deixa a aba visível (sem roubar o foco do que ela está fazendo).
  chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  // A janela da fila abre sem foco: pede atenção (pisca na barra de tarefas) para a pessoa ver o captcha ou a pergunta.
  if (tab.windowId) chrome.windows.update(tab.windowId, { drawAttention: true }).catch(() => {});
}

async function onApp(m) {
  if (m.type === "q-add") {
    // Só formulários que a extensão sabe preencher: Greenhouse e Workable (envio) e SmartRecruiters (a pessoa clica em Enviar).
    const items = (m.items || []).filter((x) => x?.id && x.key && QUEUE_URL.test(x.url || ""));
    for (const x of items) if (x.files) await chrome.storage.local.set({ [fileKey(x.id)]: x.files });
    const r = await withQ((s) => Q.add(s, items.map(({ files, ...x }) => ({ ...x, hasFiles: !!files })), { cap: m.cap, auto: m.auto, trust: m.trust, tzo: m.tzo ?? new Date().getTimezoneOffset() }));
    for (const x of r.refused) if (!r.added.includes(x.id)) chrome.storage.local.remove(fileKey(x.id));
    pump();
    return { ok: true, ...r };
  }
  if (m.type === "q-pause") { await withQ((s) => { s.paused = !!m.paused; }); pump(); return { ok: true }; }
  if (m.type === "q-auto") { await withQ((s) => { s.auto = !!m.auto; if (typeof m.trust === "boolean") s.trust = m.trust; if (m.cap) s.cap = Math.max(1, Math.min(Q.CAP_MAX, m.cap)); }); return { ok: true }; }
  if (m.type === "q-resolve") { await withQ((s) => Q.resolve(s, m.id, m.how)); if (m.how !== "retry") closeTab(m.id); pump(); return { ok: true }; }
  if (m.type === "q-remove") { await withQ((s) => Q.remove(s, m.ids || [])); for (const id of m.ids || []) chrome.storage.local.remove(fileKey(id)); return { ok: true }; }
  if (m.type === "q-code") {
    const { tabs = {} } = await chrome.storage.session.get("tabs");
    const t = Object.entries(tabs).find(([, i]) => i === m.id)?.[0];
    if (!t) return { ok: false, error: "A aba do formulário foi fechada." };
    return chrome.tabs.sendMessage(+t, { type: "runner-code", code: m.code });
  }
  if (m.type === "q-show") {
    const { tabs = {} } = await chrome.storage.session.get("tabs");
    const t = Object.entries(tabs).find(([, i]) => i === m.id)?.[0];
    if (t) { const tb = await chrome.tabs.get(+t); await chrome.tabs.update(tb.id, { active: true }); if (HAS_WIN) await chrome.windows.update(tb.windowId, { focused: true }); return { ok: true }; }
    const s = await load(); const it = s.items.find((x) => x.id === m.id);
    if (it) await chrome.tabs.create({ url: it.url });
    return { ok: true };
  }
  if (m.type === "q-get") return Q.view(await load());
  if (m.type === "q-daily") {
    // O app manda o cargo, os lugares e as candidaturas sem resposta. Ligar/desligar fica com a pessoa (Ajustes no app).
    const d = await getDaily();
    const apps = (Array.isArray(m.apps) ? m.apps : []).slice(0, 200).map((a) => ({ id: String(a.id), title: String(a.title || "").slice(0, 120), company: String(a.company || "").slice(0, 80), at: String(a.at || "") })).filter((a) => Date.parse(a.at));
    const next = { ...d, on: m.on !== false, roles: (m.roles || []).map(String).slice(0, 8), places: (m.places || []).map(String).slice(0, 6), apps };
    await chrome.storage.local.set({ daily: next });
    await dailyStart({ quiet: true }); await badge();
    return { ok: true, on: next.on, last: next.last || null, fresh: (next.fresh || []).length };
  }
  if (m.type === "q-daily-seen") { const d = await getDaily(); await chrome.storage.local.set({ daily: { ...d, fresh: [] } }); await badge(); return { ok: true }; }
  if (m.type === "q-daily-run") return daily({ quiet: !!m.quiet });
  return null;
}

// Quem pode pedir o quê: a fila e o "esquecer" só pela aba do app; preencher/capturar uma aba qualquer só pelo botão da extensão.
const APP_PAGE = /^https:\/\/lizebio\.github\.io\/jobpilot-ireland\//;
const DEV_PAGE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//; // só na extensão carregada da pasta (sem update_url)
const fromApp = (sender) => !!sender.tab && sender.id === chrome.runtime.id && (APP_PAGE.test(sender.url || "") || (!chrome.runtime.getManifest().update_url && DEV_PAGE.test(sender.url || "")));
const fromPopup = (sender) => !sender.tab && sender.id === chrome.runtime.id && String(sender.url || "").startsWith(chrome.runtime.getURL(""));
globalThis.__swSender = { fromApp, fromPopup }; // para os testes

// "Esquecer meu perfil" (botão da extensão) e "Apagar tudo" (app): apaga perfil, fila, PDFs, resumo diário e vaga capturada.
// Fica só o livro das vagas já enviadas (endereço da vaga, data e empresa), para nunca enviar a mesma vaga duas vezes.
async function forget() {
  await withQ((s) => { const keep = Q.init({ ledger: s.ledger, reviewed: s.reviewed, rev: s.rev }); for (const k of Object.keys(s)) delete s[k]; Object.assign(s, keep, { paused: true }); });
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(all).filter((k) => k !== "q"));
  await chrome.storage.session.remove(["tabs", "runWin", "appTab"]).catch(() => {});
  chrome.alarms.clear("daily"); chrome.alarms.clear("q"); chrome.alarms.clear("q-retry");
  chrome.notifications?.clear("sw-daily");
  await chrome.action.setBadgeText({ text: "" }).catch(() => {});
  return { ok: true };
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const run = async () => {
    if (m.type === "runner-hello" || m.type === "runner") return onRunner(m, sender.tab);
    if (m.type?.startsWith("q-")) { if (!fromApp(sender)) return { ok: false }; return onApp(m); }
    if (m.type === "forget") { if (!fromApp(sender) && !fromPopup(sender)) return { ok: false }; return forget(); }
    if (m.type === "app-here") { if (!fromApp(sender)) return { ok: false }; await chrome.storage.session.set({ appTab: sender.tab?.id }); return { ok: true }; }
    if (m.type === "open-app") { await openApp(m.hash || ""); return { ok: true }; }
    if (m.type === "captured") { await saveCaptured(m.job); return { ok: true }; }
    if ((m.type === "capture-tab" || m.type === "fill-tab") && !fromPopup(sender)) return { ok: false };
    if (m.type === "capture-tab") {
      await inject(m.tabId);
      const [r] = await chrome.scripting.executeScript({ target: { tabId: m.tabId }, func: () => globalThis.__swPage.extract() });
      await saveCaptured(r.result);
      return { ok: true, title: r.result.title };
    }
    if (m.type === "fill-tab") {
      await inject(m.tabId);
      const [r] = await chrome.scripting.executeScript({ target: { tabId: m.tabId }, func: () => globalThis.__swPage.fill() });
      return { ok: !r.result?.error, report: r.result };
    }
    return { ok: false };
  };
  run().then(reply, (e) => reply({ ok: false, error: e.message }));
  return true;
});
