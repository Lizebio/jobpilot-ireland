const $ = (id) => document.getElementById(id);
const say = (t, err = false) => { $("msg").textContent = t; $("msg").className = err ? "err" : ""; };
const tab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

(async () => {
  const { profile } = await chrome.storage.local.get("profile");
  $("who").innerHTML = profile?.name
    ? `Perfil de <b></b> pronto para preencher.`
    : "Abra o StampWise uma vez, já com a sua conta, para a extensão aprender o seu perfil.";
  if (profile?.name) $("who").querySelector("b").textContent = profile.name;
})();

$("fill").onclick = async () => {
  const t = await tab();
  const r = await chrome.runtime.sendMessage({ type: "fill-tab", tabId: t.id }).catch((e) => ({ ok: false, error: e.message }));
  if (r?.report?.error === "noprofile") return say("Abra o StampWise primeiro para a extensão aprender o seu perfil.", true);
  if (!r?.ok) return say("Esta página não deixa a extensão preencher.", true);
  const n = r.report.done.length + r.report.files.length;
  say(n ? `Pronto: ${n} item(ns) preenchido(s). Confira e envie.` : "Não encontramos campos para preencher aqui.", !n);
};
$("cap").onclick = async () => {
  const t = await tab();
  const r = await chrome.runtime.sendMessage({ type: "capture-tab", tabId: t.id }).catch((e) => ({ ok: false, error: e.message }));
  if (r?.ok) { say(`“${r.title}” enviada para o StampWise.`); setTimeout(() => window.close(), 900); }
  else say(r?.error || "Não encontramos uma vaga nesta página.", true);
};
$("app").onclick = async () => { await chrome.runtime.sendMessage({ type: "open-app" }); window.close(); };
$("forget").onclick = async (e) => { e.preventDefault(); const r = await chrome.runtime.sendMessage({ type: "forget" }).catch(() => null); if (!r?.ok) await chrome.storage.local.remove(["profile", "pending", "captured"]); $("who").textContent = "Perfil, fila e resumo apagados desta extensão."; };
