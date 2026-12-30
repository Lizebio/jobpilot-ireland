// Formulário de treino do favorito StampWise: quando o favorito preenche nome e e-mail, mostra "Funcionou!" e avisa a
// aba do StampWise que abriu esta (mesma origem). O botão de enviar não envia nada.
(() => {
  const $ = (id) => document.getElementById(id);
  let told = false;
  const check = () => {
    if (told || !$("first_name").value.trim() || !$("email").value.trim()) return;
    told = true;
    $("ok").classList.add("on"); $("tip").hidden = true;
    try { if (window.opener && window.opener !== window) window.opener.postMessage({ sw: "bm-ok" }, location.origin); } catch { /* aba do app fechou */ }
  };
  ["input", "change"].forEach((t) => document.addEventListener(t, check, true));
  setInterval(check, 700);
  $("application-form").addEventListener("submit", (e) => { e.preventDefault(); alert("É só um treino: nada foi enviado."); });
})();
