// Para os dados não sumirem do aparelho (versão do navegador: tudo fica no localStorage, nada vai para servidor).
// - Safari (iPhone, iPad e Mac) e todo navegador do iPhone: depois de 7 dias de uso do navegador sem abrir o site, o
//   WebKit apaga localStorage, IndexedDB e cache do site. O app da Tela de Início tem contagem própria (só conta o
//   uso dele) e no uso normal não é apagado. navigator.storage.persist() não muda isso no Safari fora do app.
// - No iPhone, o app da Tela de Início guarda os dados separados do Safari: pode abrir vazio. Por isso: cópia antes.
// - Navegador dentro do Instagram, Facebook, TikTok, LinkedIn...: não instala e os dados somem com facilidade.
// O que este módulo faz: diz qual é o risco (platform, risk), decide o aviso (decide, puro e testado em
// test/persist.test.js), guarda a cópia (saveBackup: Compartilhar › Salvar em Arquivos no iPhone, download no resto)
// e monta o aviso no Início (mountNotice) e o passo a passo de instalar (installSteps). Sem DOM no topo do módulo.
export const KEYS = { backup: "sw-backup-at", snooze: "sw-persist-snooze" };
export const ITP_DAYS = 7;
const DAY = 864e5;

const ls = {
  get: (k) => { try { return globalThis.localStorage?.getItem(k) || ""; } catch { return ""; } },
  set: (k, v) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* sem espaço ou sem acesso */ } },
};

// Navegadores dentro de apps (o nome aparece no aviso). "; wv)" é a WebView genérica do Android.
const IN_APP = [[/Instagram/, "Instagram"], [/FBAN|FBAV|FB_IAB|FBIOS|Messenger/, "Facebook"], [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/LinkedInApp/, "LinkedIn"], [/Snapchat/, "Snapchat"], [/Pinterest/, "Pinterest"], [/\bLine\//, "LINE"], [/\bGSA\//, "app do Google"], [/; wv\)/, "deste app"]];

// { ios, android, mac, safari, chrome, inApp, installed }. nav e mm podem ser falsos nos testes.
export function platform(nav = globalThis.navigator, mm = globalThis.matchMedia) {
  const ua = nav?.userAgent || "";
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
  const android = /Android/.test(ua);
  const mac = !ios && /Macintosh/.test(ua);
  const inApp = (IN_APP.find(([re]) => re.test(ua)) || [])[1] || "";
  // Safari de verdade (no Mac e no iPhone). Chrome, Edge e Firefox do iPhone também são WebKit (ios cobre).
  const safari = /AppleWebKit/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg\/|OPR|OPiOS|Android/.test(ua) && !inApp;
  const chrome = /CriOS/.test(ua) ? "chrome-ios" : /EdgiOS/.test(ua) ? "edge-ios" : /FxiOS/.test(ua) ? "firefox-ios" : "";
  let installed = false;
  try { installed = Boolean(mm?.("(display-mode: standalone)")?.matches) || nav?.standalone === true; } catch { /* sem matchMedia */ }
  return { ios, android, mac, safari, chrome, inApp, installed };
}

// "inapp": navegador de app; "itp": WebKit que apaga em 7 dias (iPhone fora do app instalado, Safari do Mac); "" nenhum.
export function risk(p) {
  if (p.inApp) return "inapp";
  if (p.installed) return "";
  return p.ios || (p.mac && p.safari) ? "itp" : "";
}

const fmt = (t) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
// "pode": o WebKit conta 7 dias de uso do navegador sem abrir o site (celular parado não conta).
const ITP_LINE = (p) => `${p.ios ? "No iPhone, o navegador" : "O Safari"} pode apagar seu perfil e suas candidaturas depois de 7 dias sem você abrir o StampWise.`;

// Navegador dentro de outro app (Instagram, Facebook...): o que dizer. Também na página inicial (app.js › renderLanding).
export function inAppText(p) {
  const where = p.ios ? "no Safari" : "no Chrome";
  return `Você está no navegador ${p.inApp === "deste app" ? "de outro app" : `do ${p.inApp}`}: aqui seus dados podem sumir e não dá para instalar. Toque nos três pontinhos e escolha “Abrir ${where}”.`;
}
// O aviso do Início. Devolve null ou { kind, title, text, actions: ["backup"|"install"|"open"|"later"] }.
// hasData: perfil ou candidaturas. lastBackup e snoozeUntil: ms (0 = nunca). persisted: navigator.storage.persisted().
export function decide({ p, hasData, lastBackup = 0, snoozeUntil = 0, persisted = false, now = Date.now() }) {
  if (!hasData || now < snoozeUntil) return null;
  const r = risk(p), last = lastBackup ? ` Sua última cópia é de ${fmt(lastBackup)}.` : "";
  if (r === "inapp") return { kind: "inapp", short: "Neste navegador seus dados podem sumir.", title: `Abra o StampWise ${p.ios ? "no Safari" : "no Chrome"}`, text: `${inAppText(p)} Antes, guarde uma cópia.`, actions: ["backup", "later"] };
  if (r === "itp") {
    if (lastBackup && now - lastBackup < ITP_DAYS * DAY) return null;
    const how = p.ios ? "Instale na Tela de Início (aí não apaga) ou guarde uma cópia." : "Adicione ao Dock (Arquivo › Adicionar ao Dock) ou guarde uma cópia.";
    return { kind: lastBackup ? "itp-remind" : "itp-first", short: lastBackup ? `Última cópia: ${fmt(lastBackup)}. Guarde outra.` : `${p.ios ? "No iPhone, seus" : "No Safari, seus"} dados podem sumir.`, title: lastBackup ? "Hora de guardar outra cópia" : "Guarde uma cópia dos seus dados",
      text: `${ITP_LINE(p)}${last} ${how}`,
      actions: ["backup", "install", "later"] };
  }
  // Outros navegadores: só quando o navegador não garantiu guardar, e uma vez por mês.
  if (!persisted && (!lastBackup || now - lastBackup > 30 * DAY)) {
    return { kind: "remind", short: "Seus dados ficam só neste navegador.", title: "Guarde uma cópia dos seus dados",
      text: `Seu perfil e suas candidaturas ficam só neste navegador. Se ele limpar os dados do site, só uma cópia traz tudo de volta.${last}`,
      actions: ["backup", "later"] };
  }
  return null;
}
// Quanto tempo "Agora não" cala o aviso.
export const snoozeFor = (kind) => (kind === "inapp" ? 1 : kind === "remind" ? 14 : 3) * DAY;

// Passo a passo de instalar, por navegador (texto simples; o HTML fica em installHtml).
export function installSteps(p) {
  if (p.mac) return ["No Safari, abra o menu Arquivo e escolha “Adicionar ao Dock”.", "Abra o StampWise pelo Dock. Se ele abrir vazio, toque em “Restaurar cópia” e escolha o arquivo stampwise-backup."];
  const share = p.chrome ? "Toque em Compartilhar, no alto, ao lado do endereço." : "Toque em Compartilhar (o quadrado com a seta para cima), na barra do Safari.";
  return [
    "Guarde uma cópia antes: no iPhone, o app da Tela de Início não enxerga os dados do navegador e pode abrir vazio.",
    share,
    "Role a lista e toque em “Adicionar à Tela de Início”. Depois, em Adicionar.",
    "Abra o StampWise pelo ícone novo. Se ele abrir vazio, toque em “Restaurar cópia” e escolha o arquivo stampwise-backup.",
  ];
}

export const backupName = (now = Date.now()) => `stampwise-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
export const lastBackup = () => Number(ls.get(KEYS.backup)) || 0;
export const markBackup = (now = Date.now()) => ls.set(KEYS.backup, String(now));

// Guarda a cópia. text: local.exportData(). Chame direto do toque (sem await antes): o Safari só abre o Compartilhar
// com o gesto ainda valendo. No iPhone vai pelo Compartilhar (Salvar em Arquivos, iCloud Drive, AirDrop, e-mail);
// no resto, baixa o arquivo. "shared" | "downloaded" | "cancelled".
export async function saveBackup(text, { nav = globalThis.navigator, p = platform(nav), now = Date.now() } = {}) {
  const name = backupName(now);
  const file = new File([text], name, { type: "application/json" });
  if (p.ios || p.android) {
    let ok = false;
    try { ok = typeof nav.canShare === "function" && nav.canShare({ files: [file] }); } catch { ok = false; }
    if (ok) {
      try { await nav.share({ files: [file], title: "Cópia do StampWise" }); markBackup(now); return "shared"; }
      catch (e) { if (e?.name === "AbortError") return "cancelled"; /* outro erro: baixa */ }
    }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name, rel: "noopener" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  markBackup(now);
  return "downloaded";
}

export async function persisted() {
  try { return Boolean(await globalThis.navigator?.storage?.persisted?.()); } catch { return false; }
}

const STRINGS = {
  shared: "Cópia guardada. Se os dados sumirem, toque em “Restaurar cópia” e escolha o arquivo.",
  downloaded: "Cópia baixada. Se os dados sumirem, use “Restaurar backup” em Meus dados.",
  downloadedIOS: "Cópia salva em Downloads, no app Arquivos. Se os dados sumirem, toque em “Restaurar cópia” e escolha o arquivo.",
};
export const savedText = (how, p = platform()) => (how === "shared" ? STRINGS.shared : p.ios ? STRINGS.downloadedIOS : STRINGS.downloaded);

// ---------- DOM ----------
const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const installHtml = (p) => `<ol class="pv-steps">${installSteps(p).map((s) => `<li>${escH(s)}</li>`).join("")}</ol>`;

// Aviso compacto no Início (no celular, até ~96 px, deitado também): 1 linha + "Guardar cópia", "Por quê?" e "Agora não".
// O texto inteiro e o passo a passo de instalar abrem no toque em "Por quê?". Entra logo depois do cartão do próximo passo.
// ctx: { exportData, openModal, toast, icon, hasData }. Não faz nada se não houver risco.
export async function mountNotice(main, ctx) {
  if (!main || main.querySelector(".pv-note")) return null;
  const p = platform();
  const n = decide({ p, hasData: ctx.hasData, lastBackup: lastBackup(), snoozeUntil: Number(ls.get(KEYS.snooze)) || 0, persisted: await persisted() });
  if (!n || !main.isConnected || main.querySelector(".pv-note")) return null;
  const ic = (k) => ctx.icon?.(k) || "";
  const el = document.createElement("div");
  el.className = "callout warn pv-note";
  el.setAttribute("role", "note");
  el.innerHTML = `${ic("bulb")}<div class="pv-body"><p class="pv-short">${escH(n.short)}</p><div class="pv-acts"><button class="btn primary sm" data-pv="backup">${ic("download")} Guardar cópia</button><button class="linkbtn" data-pv="why" aria-haspopup="dialog">Por quê?</button><button class="linkbtn" data-pv="later">Agora não</button></div></div>`;
  const hero = main.querySelector(".card.hero"), bar = main.querySelector(".netbar");
  if (hero) hero.after(el); else if (bar) bar.after(el); else main.prepend(el);
  const save = async () => {
    const how = await saveBackup(ctx.exportData(), { p });
    if (how === "cancelled") return;
    ctx.toast?.(savedText(how, p));
    if (n.kind !== "inapp") el.remove();
  };
  el.onclick = (e) => {
    const b = e.target.closest("[data-pv]"); if (!b) return;
    if (b.dataset.pv === "later") { ls.set(KEYS.snooze, String(Date.now() + snoozeFor(n.kind))); el.remove(); return; }
    if (b.dataset.pv === "why") return openInstall(ctx, p, n, save);
    return save();
  };
  return n;
}

// "Por quê?" do aviso (n: o aviso, com o texto inteiro) ou só o passo a passo de instalar (sem n).
export function openInstall(ctx, p = platform(), n = null, save = null) {
  const steps = (p.ios || p.mac) && (!n || n.actions.includes("install"));
  ctx.openModal?.(`<h2>${escH(n ? n.title : `Instalar o StampWise ${p.mac ? "no Mac" : "no iPhone"}`)}</h2>
    <p class="sub">${escH(n ? n.text : "Instalado, ele abre como app, funciona sem internet e o navegador não apaga seus dados por falta de uso.")}</p>
    ${steps ? `${n ? `<h3>Como instalar</h3>` : ""}${installHtml(p)}` : ""}
    <div class="row"><button class="btn primary" data-pv-modal="backup">${ctx.icon?.("download") || ""} Guardar cópia agora</button></div>`, { narrow: true, refresh: false });
  const b = globalThis.document?.querySelector("[data-pv-modal=backup]");
  if (b) b.onclick = async () => { if (save) return save(); const how = await saveBackup(ctx.exportData(), { p }); if (how !== "cancelled") ctx.toast?.(savedText(how, p)); };
}
