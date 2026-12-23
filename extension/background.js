// Abre o StampWise com a vaga capturada, preenche/captura a aba atual quando pedido pelo botão da extensão
// e cuida da fila de envio automático (regras em queue.js; o formulário em runner.js).
importScripts("queue.js");
const Q = globalThis.SWQ;
const QUEUE_URL = /^https:\/\/(([a-z0-9-]+\.)*greenhouse\.io|apply\.workable\.com|jobs\.smartrecruiters\.com)\//;
const APP_DEFAULT = "https://lizebio.github.io/jobpilot-ireland/";
const appUrl = async () => (await chrome.storage.local.get("appUrl")).appUrl || APP_DEFAULT;

async function openApp(hash = "") {
  const { appTab } = await chrome.storage.session.get("appTab");
  if (appTab) {
    try {
      const t = await chrome.tabs.get(appTab);
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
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
  const { runWin } = await chrome.storage.session.get("runWin");
  if (runWin) { try { await chrome.windows.get(runWin); return runWin; } catch { /* fechada */ } }
  return null;
}
async function openItem(it) {
  const focus = it.mode === "review";
  // Abre em branco, registra a aba e só então carrega o formulário: a página nunca pergunta "sou da fila?" antes do registro.
  let win = await runnerWindow(), tab;
  if (win) tab = await chrome.tabs.create({ windowId: win, url: "about:blank", active: true });
  else {
    const w = await chrome.windows.create({ url: "about:blank", focused: focus, width: 1100, height: 900, type: "normal" });
    win = w.id; tab = w.tabs[0];
    await chrome.storage.session.set({ runWin: win });
  }
  const { tabs = {} } = await chrome.storage.session.get("tabs");
  tabs[tab.id] = it.id;
  await chrome.storage.session.set({ tabs });
  await chrome.tabs.update(tab.id, { url: it.url });
  if (focus) await chrome.windows.update(win, { focused: true }).catch(() => {});
}
const itemOfTab = async (tabId) => ((await chrome.storage.session.get("tabs")).tabs || {})[tabId];
async function closeTab(id) {
  const { tabs = {} } = await chrome.storage.session.get("tabs");
  for (const [t, i] of Object.entries(tabs)) if (i === id) { delete tabs[t]; chrome.tabs.remove(+t).catch(() => {}); }
  await chrome.storage.session.set({ tabs });
}

async function pump() {
  const it = await withQ((s) => { Q.tick(s); const n = Q.next(s); return n ? { ...n } : null; });
  if (it) { try { await openItem(it); } catch (e) { await withQ((s) => Q.report(s, it.id, { ev: "error", why: "open", detail: e.message })); } }
  const s = await load();
  const active = s.items.some((x) => !Q.DONE.includes(x.st) && !Q.WAIT_USER.includes(x.st) && x.st !== "failed");
  if (active && !s.paused) chrome.alarms.create("q", { periodInMinutes: 0.5 }); else chrome.alarms.clear("q");
  // O alarme só toca a cada 30 s: se o próximo envio está para daqui a pouco, não espera o alarme.
  const wait = (s.nextAt || 0) - Date.now();
  if (active && !s.paused && !s.cur && wait > 0 && wait < 30e3) { clearTimeout(pump.t); pump.t = setTimeout(pump, wait + 100); }
  // Terminou: apaga os PDFs guardados de quem já saiu da fila.
  for (const x of s.items) if (Q.DONE.includes(x.st)) chrome.storage.local.remove(fileKey(x.id));
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "q") pump(); });
const recover = () => withQ((s) => Q.recover(s)).then(() => chrome.storage.session.remove(["tabs", "runWin"])).then(pump);
chrome.runtime.onStartup.addListener(recover);
chrome.runtime.onInstalled.addListener(recover);
// Fechou a janela da fila = pausa (o que estava no meio é tratado como interrompido).
chrome.windows.onRemoved.addListener(async (id) => {
  if (id !== (await chrome.storage.session.get("runWin")).runWin) return;
  await chrome.storage.session.remove("runWin");
  await withQ((s) => { if (s.cur) Q.report(s, s.cur, { ev: "error", why: "closed" }); s.paused = true; });
  pump();
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const id = await itemOfTab(tabId);
  if (!id) return;
  await withQ((s) => { const it = s.items.find((x) => x.id === id); if (it && !Q.DONE.includes(it.st) && !Q.WAIT_USER.includes(it.st)) Q.report(s, id, { ev: "error", why: "closed" }); });
  pump();
});

async function onRunner(m, tab) {
  const id = await itemOfTab(tab.id);
  if (!id) return { ok: false };
  if (m.type === "runner-hello") {
    const s = await load();
    const mode = Q.hello(s, id);
    if (!mode) return { mode: null };
    const it = s.items.find((x) => x.id === id);
    const files = mode === "fill" ? (await chrome.storage.local.get(fileKey(id)))[fileKey(id)] : null;
    return { mode, item: { id, fills: it.fills, title: it.title }, files };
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
}

async function onApp(m) {
  if (m.type === "q-add") {
    // Só formulários que a extensão sabe preencher: Greenhouse e Workable (envio) e SmartRecruiters (a pessoa clica em Enviar).
    const items = (m.items || []).filter((x) => x?.id && x.key && QUEUE_URL.test(x.url || ""));
    for (const x of items) if (x.files) await chrome.storage.local.set({ [fileKey(x.id)]: x.files });
    const r = await withQ((s) => Q.add(s, items.map(({ files, ...x }) => ({ ...x, hasFiles: !!files })), { cap: m.cap, auto: m.auto, tzo: m.tzo ?? new Date().getTimezoneOffset() }));
    for (const x of r.refused) if (!r.added.includes(x.id)) chrome.storage.local.remove(fileKey(x.id));
    pump();
    return { ok: true, ...r };
  }
  if (m.type === "q-pause") { await withQ((s) => { s.paused = !!m.paused; }); pump(); return { ok: true }; }
  if (m.type === "q-auto") { await withQ((s) => { s.auto = !!m.auto; if (m.cap) s.cap = Math.max(1, Math.min(Q.CAP_MAX, m.cap)); }); return { ok: true }; }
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
    if (t) { const tb = await chrome.tabs.get(+t); await chrome.tabs.update(tb.id, { active: true }); await chrome.windows.update(tb.windowId, { focused: true }); return { ok: true }; }
    const s = await load(); const it = s.items.find((x) => x.id === m.id);
    if (it) await chrome.tabs.create({ url: it.url });
    return { ok: true };
  }
  if (m.type === "q-get") return Q.view(await load());
  return null;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const run = async () => {
    if (m.type === "runner-hello" || m.type === "runner") return onRunner(m, sender.tab);
    if (m.type?.startsWith("q-")) { if (!sender.tab || sender.id !== chrome.runtime.id) return { ok: false }; return onApp(m); }
    if (m.type === "app-here") { await chrome.storage.session.set({ appTab: sender.tab?.id }); return { ok: true }; }
    if (m.type === "open-app") { await openApp(m.hash || ""); return { ok: true }; }
    if (m.type === "captured") { await saveCaptured(m.job); return { ok: true }; }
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
