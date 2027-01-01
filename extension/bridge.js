// Ponte entre o site do StampWise e a extensão: recebe o perfil e a candidatura a preencher,
// e entrega as vagas capturadas. Só conversa com a própria página (mesma origem).
(() => {
  if (globalThis.__swBridge) return;
  globalThis.__swBridge = true;
  if (!/StampWise/i.test(document.title) && !document.querySelector('meta[name="application-name"][content="StampWise"]')) return;
  const M = chrome.runtime.getManifest();
  // localhost só para quem desenvolve (extensão carregada da pasta). A da Chrome Web Store tem update_url e ignora localhost.
  if (M.update_url && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  const V = M.version;
  const GESTURE = new Set(["q-add", "q-auto", "q-resolve", "q-code", "q-pause"]);
  const post = (m) => window.postMessage({ source: "stampwise-ext", ...m }, location.origin);
  document.documentElement.dataset.stampwiseExt = V;
  chrome.runtime.sendMessage({ type: "app-here", url: location.origin + location.pathname }).catch(() => {});

  async function sendCaptured() {
    const { captured } = await chrome.storage.local.get("captured");
    if (captured && Date.now() - captured.at < 60 * 60e3) post({ type: "captured", job: captured });
  }
  // Aba aberta por outra página do mesmo domínio (outro projeto do GitHub Pages): ela poderia rodar código aqui.
  // Nessa aba a extensão só diz oi; não aceita perfil, fila nem candidatura.
  const foreign = (() => { try { const o = window.opener; return !!o && o.location.pathname.replace(/[^/]*$/, "") !== location.pathname.replace(/[^/]*$/, ""); } catch { return true; } })();
  window.addEventListener("message", async (e) => {
    if (foreign && e.data?.type !== "ready") return;
    if (e.source !== window || e.origin !== location.origin || e.data?.source !== "stampwise-app") return;
    const d = e.data;
    if (d.type === "ready") { post({ type: "hello", version: V, queue: true, sr: true, srSend: true, ashby: true, daily: true }); sendCaptured(); pushQueue(); }
    else if (d.type === "profile" && d.profile) await chrome.storage.local.set({ profile: d.profile, appUrl: location.origin + location.pathname });
    // Candidatura a preencher (com as respostas do formulário): só depois de um clique de verdade na página do app.
    else if (d.type === "apply" && d.data) {
      if (!navigator.userActivation?.hasBeenActive) return post({ type: "apply-ok", blocked: true });
      await chrome.storage.local.set({ pending: { ...d.data, at: Date.now() } }); post({ type: "apply-ok" });
    }
    else if (d.type === "captured-ok") {
      const { captured } = await chrome.storage.local.get("captured");
      if (captured && captured.id === d.id) await chrome.storage.local.remove("captured");
    } else if (d.type === "forget") await chrome.runtime.sendMessage({ type: "forget" }).catch(() => chrome.storage.local.remove(["profile", "pending", "captured"]));
    else if (/^q-/.test(d.type || "")) {
      // Fila de envio automático: o app manda as candidaturas prontas e recebe o andamento.
      // O que pode levar a um envio só passa se a pessoa já clicou ou digitou nesta aba. Outra página do mesmo site
      // (lizebio.github.io é dividido com outros projetos do GitHub Pages) pode abrir o app e rodar código nele,
      // mas não consegue fingir um clique de verdade da pessoa.
      if (GESTURE.has(d.type) && !(d.type === "q-pause" && d.paused) && !navigator.userActivation?.hasBeenActive) {
        post({ type: "q-reply", rid: d.rid, reply: { ok: false, blocked: true, error: "A extensão só aceita este pedido depois de um clique seu na página do StampWise." } });
        return;
      }
      const r = await chrome.runtime.sendMessage({ ...d, source: undefined }).catch((err) => ({ ok: false, error: err.message }));
      post({ type: "q-reply", rid: d.rid, reply: r });
      if (d.type !== "q-get") pushQueue();
    }
  });
  async function pushQueue() { const v = await chrome.runtime.sendMessage({ type: "q-get" }).catch(() => null); if (v) post({ type: "q-state", state: v }); }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.captured?.newValue) sendCaptured();
    if (ch.q) pushQueue();
    // A pessoa enviou pelo "Abrir e preencher" e a página da empresa confirmou: o app marca como enviada.
    if (ch.pendingSent?.newValue) { post({ type: "sent-by-user", ...ch.pendingSent.newValue }); chrome.storage.local.remove("pendingSent"); }
  });
  post({ type: "hello", version: V, queue: true, sr: true, srSend: true, ashby: true, daily: true });
})();
