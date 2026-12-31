// Favorito "StampWise" (bookmarklet): o mesmo preenchedor da extensão (common.js + runner.js + page.js), sem instalar nada.
// Funciona no Chrome, Edge, Firefox e Safari, no computador e no celular. scripts/build-bookmarklet.mjs junta tudo.
//
// De onde vêm os dados (nada passa por servidor, é de uma aba para outra do mesmo navegador):
// 1. A aba foi aberta pelo StampWise ("Abrir e preencher"): pergunta para ela (window.opener). O app só responde para
//    a janela que ele mesmo abriu e só para o endereço da vaga que ele abriu.
// 2. Senão: abre uma janelinha do StampWise que pergunta "Preencher esta vaga em <site>?" e só manda depois do toque.
// Nunca clica em Enviar: a pessoa confere e envia. Na página de confirmação da empresa, avisa o app ("enviada").
(() => {
  if (globalThis.__swBM) return globalThis.__swBM.again();
  const APP = "__APP__", ORIGIN = new URL(APP).origin, VER = "__BMV__";
  let src = null, data = null, give;
  const got = new Promise((r) => (give = r));
  globalThis.__swBM = { again: () => (data ? globalThis.__swPage?.fill?.() : src ? null : ask()) };

  // ---------- aviso enquanto espera ----------
  let box = null;
  function note(html, btn, low = false) {
    if (!box) {
      box = document.createElement("div");
      box.style.cssText = `all:initial;position:fixed;z-index:2147483647;left:50%;${low ? "bottom" : "top"}:14px;transform:translateX(-50%);width:calc(100% - 28px);max-width:440px`;
      box.attachShadow({ mode: "open" });
      document.documentElement.appendChild(box);
    }
    box.shadowRoot.innerHTML = `<div style="font:500 14.5px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#123826;color:#f4f1ea;border-radius:16px;padding:14px 16px;box-shadow:0 14px 40px -10px rgba(0,0,0,.5)">
      <b style="color:#e9b949">StampWise</b> · ${html}${btn ? `<button style="display:block;margin-top:10px;width:100%;border:0;border-radius:12px;padding:11px;font:700 14.5px system-ui,sans-serif;background:#e9b949;color:#17160f;cursor:pointer">${btn}</button>` : ""}
      <button aria-label="Fechar" style="position:absolute;top:6px;right:10px;border:0;background:none;color:#f4f1ea;font-size:20px;cursor:pointer">×</button></div>`;
    const [go, x] = [btn && box.shadowRoot.querySelector("button"), box.shadowRoot.querySelector("button[aria-label]")];
    if (go) go.onclick = () => ask(true);
    x.onclick = () => { box.remove(); box = null; };
  }
  const hide = () => { box?.remove(); box = null; };

  // ---------- dados ----------
  addEventListener("message", (e) => {
    if (e.origin !== ORIGIN || !src || e.source !== src || e.data?.sw !== "data") return;
    if (data) return;
    data = e.data;
    hide();
    give(data);
    // O código do favorito fica salvo no navegador: quando o StampWise tem uma versão nova, avisa como trocar.
    if (data.bmv && data.bmv !== VER) setTimeout(() => note("tem uma versão nova do favorito, que preenche mais coisas. No StampWise, abra Ajuda › “Favorito: preencher num toque” e salve o favorito de novo (1 minuto).", null, true), 2500);
  });
  function ask(popup = false) {
    if (!popup && window.opener && window.opener !== window) {
      src = window.opener;
      try { src.postMessage({ sw: "hello", url: location.href }, ORIGIN); } catch { /* a aba de origem fechou */ }
      note("buscando o seu perfil na aba do StampWise…");
      setTimeout(() => { if (!data) { src = null; note("A aba do StampWise não respondeu. Abra pelo botão abaixo e escolha a vaga.", "Abrir o StampWise"); } }, 2500);
      return;
    }
    const w = window.open(`${APP}#/preencher?u=${encodeURIComponent(location.href)}`, "stampwise_fill", "popup,width=460,height=720");
    if (!w) return note("O navegador bloqueou a janela do StampWise.", "Tentar de novo");
    src = w;
    note("escolha a vaga na janela do StampWise e toque em Preencher.");
  }
  ask();

  // ---------- o que a extensão faria (chrome.*) ----------
  const tell = (m) => { try { src && !src.closed && src.postMessage({ sw: m.ev, appId: data?.appId || null, proof: m.proof || null }, ORIGIN); } catch { /* fechou */ } };
  const chrome = {
    runtime: {
      id: "stampwise-bookmarklet",
      onMessage: { addListener() {} },
      getManifest: () => ({ version: "bookmarklet" }),
      async sendMessage(m) {
        if (m?.type === "runner-hello") {
          const d = await got;
          // Com respostas da vaga (Greenhouse, Workable) ou num formulário de várias páginas (SmartRecruiters): o preenchedor da
          // fila cuida, sempre no modo conferir (quem clica em Submit é a pessoa). Sem isso, o preenchimento pelo perfil.
          const multi = location.hostname === "jobs.smartrecruiters.com";
          const it = d.item?.fills?.length ? d.item : multi ? { ...(d.item || {}), id: d.item?.id || "favorito", fills: [], title: d.pending?.title || "" } : null;
          return it ? { mode: "fill", item: { ...it, kit: d.pending?.kit || it.kit || null, review: true }, files: d.files || d.pending || null } : { mode: null };
        }
        if (m?.type === "runner") {
          if (m.ev === "filled") return { go: "review", rel: true };
          if (m.ev === "sent") tell(m);
          return { ok: true };
        }
        if (m?.type === "open-app") { window.open(APP, "_blank"); return { ok: true }; }
        return { ok: false };
      },
    },
    storage: {
      local: { async get() { const d = await got; return { profile: d.profile, pending: d.pending }; }, async set() {}, async remove() {} },
      onChanged: { addListener() {} },
    },
  };
  /*EXTENSION*/
})();
