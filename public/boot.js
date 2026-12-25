// Antes de pintar a página: tema escolhido e aviso de quem já usou (fora do HTML para a CSP não precisar de 'unsafe-inline').
try { if (localStorage.getItem("jobpilot-session") || localStorage.getItem("jp-started")) document.documentElement.classList.add("returning"); } catch {}
// Tema: sempre resolvido em html[data-theme] (o CSS tem um bloco escuro só). "Igual ao aparelho" segue o aparelho ao vivo.
(() => { const m = matchMedia("(prefers-color-scheme: dark)"); const set = () => { let t = ""; try { t = localStorage.getItem("sw-theme") || ""; } catch {} const dark = t === "dark" || (t !== "light" && m.matches); document.documentElement.dataset.theme = dark ? "dark" : "light";
  // Barra de status do celular (e da janela do app instalado) da cor do topo do app: --forest de cada tema (styles.css).
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b1f15" : "#123826"); }; set(); m.addEventListener?.("change", set); })();
// Instalar o app (Chrome/Edge): guarda o convite do navegador para o botão "Instalar" da Ajuda (public/offline.js › promptInstall).
addEventListener("beforeinstallprompt", (e) => { window.__swInstall = e; dispatchEvent(new Event("sw-installable")); });
addEventListener("appinstalled", () => { window.__swInstall = null; });
// Toque em "Começar grátis" na cópia pré-desenhada, antes do app carregar (4G lento): não se perde. O app repete o toque (app.js › renderLanding).
addEventListener("click", (e) => { if (window.__swLanding) return; const b = e.target.closest?.("#app [data-go]"); if (!b) return; e.preventDefault(); window.__swGo = b.dataset.go; b.classList.add("waiting"); b.setAttribute("aria-busy", "true"); }, true);
