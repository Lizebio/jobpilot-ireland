// Abre o StampWise com a vaga capturada e preenche/captura a aba atual quando pedido pelo botão da extensão.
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

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const run = async () => {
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
