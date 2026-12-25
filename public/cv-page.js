// Só usado na versão estática (GitHub Pages): monta o CV/carta a partir dos dados do navegador.
// No celular: texto que reflui (src/render.js) e uma barra embaixo com Voltar, Compartilhar PDF e Baixar.
// O PDF é o mesmo do app (public/cv-pdf.js), no modelo escolhido, com a mesma trava do "Baixar PDF" da candidatura.
// Nada sai do aparelho: o arquivo é feito aqui e só vai para onde a pessoa escolher no Compartilhar.
import { renderCV, renderLetter } from "./render.js";
import { getApplication, guestSession } from "./local-api.js";

const q = new URLSearchParams(location.search);
const id = Number(q.get("id")), kind = q.get("kind") === "letter" ? "letter" : "cv";
const TPL = { modern: 0, classic: 1, clean: 2 };
const tpl = Object.hasOwn(TPL, q.get("template") || "") ? q.get("template") : undefined;
const { app, profile } = getApplication(id);
const isLetter = kind === "letter" && Boolean(app?.cover_letter);
let html = "<!DOCTYPE html><html lang='pt-BR'><head><meta name='viewport' content='width=device-width, initial-scale=1'></head><body><p style='font-family:sans-serif;padding:20px'>Candidatura não encontrada neste navegador. <a href='./#/pipeline'>Abrir minhas candidaturas</a></p></body></html>";
if (isLetter) html = renderLetter(app.cover_letter, profile, app.job);
else if (app?.cv_data) html = renderCV(app.cv_data, profile, tpl);
document.open(); document.write(html); document.close();

// ---------- barra do celular ----------
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const TERMS_KEY = "jp-terms:guest"; // o mesmo de public/app.js
// O mesmo teste de public/app.js (hasPortuguese + cvPrinted): o que sai impresso não pode ter português.
const PT_WORDS = /\b(não|você|experiência|trabalho|atendimento|empresa|equipe|também|clientes|vendas|responsável|através|além)\b/gi;
const hasPortuguese = (s) => (String(s || "").match(PT_WORDS) || []).length >= 2;
const pick = (x) => (x == null ? "" : typeof x === "string" ? x : Array.isArray(x) ? x.map(pick).join(" ") : typeof x === "object" ? Object.values(x).map(pick).join(" ") : String(x));
const cvPrinted = (cv) => (cv ? pick([cv.headline, cv.summary, cv.experience, cv.skills, cv.education, cv.projects, cv.certifications, cv.languages]) : "");
const PDF_STOP = ["pt_text", "cv_structure"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const backUrl = `./#/pipeline/${id || ""}`;

async function blockers() {
  if (isLetter) return hasPortuguese(app.cover_letter.body) ? ["A carta ainda tem texto em português."] : [];
  const out = [];
  try {
    const { qualityGate } = await import("./review.js");
    const g = qualityGate({ profile: profile || {}, job: app.job, cv: app.cv_data, letter: null });
    for (const b of g.blockers) if (PDF_STOP.includes(b.code)) out.push(b.pt);
  } catch { /* sem a checagem completa, fica a do português */ }
  if (hasPortuguese(cvPrinted(app.cv_data)) && !out.some((x) => /portugu/i.test(x))) out.unshift("Há texto em português no CV.");
  return out;
}

const CSS = `
.swbar { font: 15px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1b1a17; }
.swbar button, .swbar a.b { font: inherit; font-weight: 600; border: 0; border-radius: 12px; min-height: 46px; padding: 0 16px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; background: #ecebe4; color: #1b1a17; }
.swbar .pri { background: #1d5439; color: #fff; flex: 1; }
.swbar button:disabled { opacity: .5; cursor: default; }
.swbar .row { display: flex; gap: 8px; align-items: center; }
.swbar .note { font-size: 13px; color: #555; margin: 0 0 8px; }
.swbar .msg { font-size: 13.5px; margin: 0 0 8px; padding: 8px 10px; border-radius: 10px; background: #fdf0d5; color: #5c3b00; }
.swbar .msg.ok { background: #e3f1e7; color: #1d5439; }
.swbar .msg a, .swbar label a { color: inherit; font-weight: 600; text-decoration: underline; }
.swbar label { display: flex; gap: 8px; align-items: flex-start; font-size: 13.5px; margin: 0 0 8px; }
.swbar label input { width: 22px; height: 22px; margin: 0; flex: none; }
.swbar :focus-visible { outline: 3px solid #e9b949; outline-offset: 2px; }
@media screen and (max-width: 700px), (pointer: coarse) {
  .swbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; background: #faf9f5; border-top: 1px solid #dcd9cf; padding: 10px max(12px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); box-shadow: 0 -6px 20px rgba(0, 0, 0, .06); }
  body { padding-bottom: calc(var(--swbar-h, 150px) + 16px) !important; }
  .toolbar button:not([data-tpl]) { display: none; }
}
@media screen and (min-width: 701px) and (pointer: fine) {
  .swbar { position: fixed; top: 10px; left: 10px; max-width: 360px; background: #faf9f5; border: 1px solid #dcd9cf; border-radius: 14px; padding: 10px; box-shadow: 0 6px 20px rgba(0, 0, 0, .08); }
  .swbar .back, .swbar .note { display: none; }
  .swbar.has-tb .row { display: none; }
  .swbar.has-tb:not(:has(label, .msg:not([hidden]))) { display: none; }
}
.toolbar button[aria-pressed="true"] { outline: 2px solid #e9b949; outline-offset: 1px; }
@media print { .swbar { display: none !important; } }`;

async function bar() {
  if (!app || !(isLetter || app.cv_data)) return;
  document.head.insertAdjacentHTML("beforeend", `<style>${CSS}</style>`);
  // Modelo em uso marcado na barra de modelos (render.js).
  const cur = tpl || Object.keys(TPL)[app.cv_data?.layout?.variant ?? 0] || "modern";
  document.querySelectorAll(".toolbar [data-tpl]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tpl === cur)));
  const el = Object.assign(document.createElement("div"), { className: document.querySelector(".toolbar") ? "swbar has-tb" : "swbar" });
  el.lang = "pt-BR"; el.setAttribute("role", "region"); el.setAttribute("aria-label", isLetter ? "Carta em PDF" : "CV em PDF");
  document.body.append(el);
  const stop = await blockers();
  const canShare = (f) => typeof navigator.canShare === "function" && (() => { try { return navigator.canShare({ files: [f] }); } catch { return false; } })();
  if (stop.length) {
    el.innerHTML = `<p class="msg" role="alert"><b>${isLetter ? "A carta" : "O CV"} ainda não pode sair em PDF.</b> ${stop.map(esc).join(" ")} <a href="${backUrl}">Corrigir no app</a></p>
      <div class="row"><a class="b back" href="${backUrl}">‹ Voltar</a></div>`;
    document.querySelector(".toolbar button:not([data-tpl])")?.remove(); // nem pela impressão
    return fit(el);
  }
  // O arquivo fica pronto antes do toque: o Safari só abre o Compartilhar se for logo depois do toque.
  const M = await import("./cv-pdf.js");
  const name = profile?.personal?.name;
  const bytes = isLetter ? M.letterPdfBytes(app.cover_letter, profile || {}) : M.cvPdfBytes({ ...app.cv_data, layout: { ...(app.cv_data.layout || {}), variant: TPL[cur] } }, profile || {});
  const file = new File([bytes], M.pdfName(name, isLetter ? "Cover_Letter" : "CV"), { type: "application/pdf" });
  const share = MOBILE && canShare(file);
  const needTerms = () => guestSession() && !localStorage.getItem(TERMS_KEY);
  el.innerHTML = `${needTerms() ? `<label><input type="checkbox" id="sw-terms"><span>Aceito os <a href="terms.html" target="_blank">termos de uso</a> e a <a href="privacy.html" target="_blank">privacidade</a> do StampWise.</span></label>` : ""}
    ${needTerms() ? "" : `<p class="note">${IOS && share ? "Para guardar no iPhone: Compartilhar PDF › Salvar em Arquivos." : "Prévia para ler no celular. O PDF sai em folha A4."}</p>`}
    <p class="msg ok" id="sw-msg" role="status" hidden></p>
    <div class="row"><a class="b back" href="${backUrl}" aria-label="Voltar ao StampWise">‹ Voltar</a>
      ${share ? `<button type="button" class="pri" id="sw-share">Compartilhar PDF</button><button type="button" id="sw-dl" aria-label="Baixar o PDF">Baixar</button>` : `<button type="button" class="pri" id="sw-dl">Baixar PDF</button>`}</div>`;
  const msg = (t, ok = true) => { const m = el.querySelector("#sw-msg"); m.hidden = false; m.className = `msg${ok ? " ok" : ""}`; m.textContent = t; fit(el); };
  const terms = el.querySelector("#sw-terms");
  if (terms) terms.onchange = () => (terms.checked ? localStorage.setItem(TERMS_KEY, new Date().toISOString()) : localStorage.removeItem(TERMS_KEY));
  const okTerms = () => { if (!needTerms()) return true; msg("Antes, marque o aceite dos termos logo acima.", false); terms?.focus(); return false; };
  const download = () => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    msg(IOS ? `PDF pronto: ${file.name}. Ele fica em Arquivos › Downloads.` : `PDF baixado: ${file.name}.`);
  };
  el.querySelector("#sw-dl").onclick = () => { if (okTerms()) download(); };
  el.querySelector("#sw-share")?.addEventListener("click", () => {
    if (!okTerms()) return;
    // Sem await antes do share: o gesto do toque precisa chegar inteiro ao navegador.
    navigator.share({ files: [file], title: file.name }).then(() => msg(`Pronto. ${isLetter ? "A carta foi" : "O CV foi"} para onde você escolheu.`), (e) => { if (e?.name !== "AbortError") download(); });
  });
  // "Salvar PDF" da barra de modelos (computador): baixa o PDF de verdade, no modelo escolhido, em vez de imprimir.
  const save = document.querySelector(".toolbar button:not([data-tpl])");
  if (save) { save.textContent = "Baixar PDF"; save.addEventListener("click", (e) => { e.stopImmediatePropagation(); if (okTerms()) download(); }, true); }
  // Voltar: a aba aberta pelo app fecha; senão volta para a candidatura.
  el.querySelector(".back").addEventListener("click", (e) => {
    if (history.length > 1) return;
    e.preventDefault(); window.close(); setTimeout(() => location.assign(backUrl), 250);
  });
  if (!isLetter) document.title = `${name || ""} CV`.trim();
  return fit(el);
}
// A barra de baixo não cobre o fim do CV.
function fit(el) { requestAnimationFrame(() => document.body.style.setProperty("--swbar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`)); }
bar().catch(() => {});
