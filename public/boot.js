// Antes de pintar a página: tema escolhido e aviso de quem já usou (fora do HTML para a CSP não precisar de 'unsafe-inline').
try { if (localStorage.getItem("jobpilot-session") || localStorage.getItem("jp-started")) document.documentElement.classList.add("returning"); } catch {}
// Tema: sempre resolvido em html[data-theme] (o CSS tem um bloco escuro só). "Igual ao aparelho" segue o aparelho ao vivo.
(() => { const m = matchMedia("(prefers-color-scheme: dark)"); const set = () => { let t = ""; try { t = localStorage.getItem("sw-theme") || ""; } catch {} document.documentElement.dataset.theme = t === "dark" || t === "light" ? t : m.matches ? "dark" : "light"; }; set(); m.addEventListener?.("change", set); })();
// Instalar o app (Chrome/Edge): guarda o convite do navegador para o botão "Instalar" da Ajuda (public/offline.js › promptInstall).
addEventListener("beforeinstallprompt", (e) => { window.__swInstall = e; dispatchEvent(new Event("sw-installable")); });
addEventListener("appinstalled", () => { window.__swInstall = null; });
