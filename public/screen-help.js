// Tela do StampWise: Ajuda e Guia Irlanda. Carregada sob demanda pelo app.js (screen("help")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  ANDROID, FIREFOX, WHAT, $, $$, EXT, LOCAL, MOBILE, SITE, api, bindShareApp, cfg, errlog, esc, icon, layout, offline, shareAppBtn, state, toast,
} from "./app.js";

// ---------- guia Irlanda ----------
async function viewGuia() {
  const G = await import("./guia.js");
  layout("guia", G.guiaHtml({ visa: state.profile?.ireland?.visaStatus || "" }) + `<p class="center small muted guia-share">Conhece alguém procurando emprego na Irlanda? ${shareAppBtn("linkbtn")}</p>`);
  bindShareApp();
  $$("[data-guia]").forEach((b) => (b.onclick = () => $(`#guia-${b.dataset.guia}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })));
}

// ---------- ajuda ----------
async function viewHelp() {
  [state.sources, PV, OFF] = await Promise.all([api("/api/sources"), import("./persist.js").catch(() => null), offline || import("./offline.js").catch(() => null)]);
  const faq = [
    ["Por onde eu começo?", "Monte o perfil (envie o CV ou responda as perguntas) e abra o Modo Turbo no computador. Nas vagas com a etiqueta “envio em 1 clique”, o StampWise faz o CV e envia. Nas outras, clique em “Preparar CV”, abra a candidatura e siga os 4 passos."],
    ["O que é o “encaixe”?", "Um número de 0 a 100 que compara uma vaga com o seu perfil. Acima de 70 é ótimo. É diferente da nota do perfil (em Meu perfil), que mede se o seu perfil está completo."],
    ["O CV inventa coisas?", "Não. Ele só usa o que você contou no perfil. O que a vaga pede e você não tem aparece como “faltando”, para você decidir."],
    ["Quais vagas o StampWise envia sozinho?", "As de formulário Greenhouse, Workable, SmartRecruiters ou Ashby: a maioria das vagas do feed, inclusive quase toda a hotelaria e o varejo. Ficam na aba “Vagas de 1 clique”, ou no botão “Enviar com StampWise” de cada vaga. Roda com a extensão, no computador (Chrome ou Edge) ou no Android (Firefox). Uma vaga só para e chama você quando aparece um captcha ou uma pergunta que só você sabe responder. As 3 primeiras você confere antes de enviar, e “enviada” só aparece com a página de confirmação da empresa. LinkedIn e Indeed proíbem robôs: lá o StampWise nunca envia, só prepara o CV e captura a vaga."],
    ["Como baixo o CV em PDF?", "Abra a candidatura e vá ao passo 1, “Baixar PDF”. Se o CV ainda tiver texto em português, o download fica bloqueado até corrigir. O PDF tem texto de verdade, lido sem problema pelos sistemas de recrutamento (ATS)."],
    ["O que a extensão faz?", "Nos sites de candidatura (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday e outros), ela preenche nome, contato, LinkedIn, cidade e a carta, e anexa o CV e a carta em PDF daquela vaga. Perguntas que só você pode responder (salário, data de início, diversidade) ficam em branco e destacadas, e o envio nesses sites é seu. Nas vagas do Modo Turbo, ela envia por você com as suas respostas prontas. No LinkedIn, Indeed, IrishJobs e outros, o botão “Capturar vaga” traz a vaga para o StampWise."],
    ["Já me candidatei por fora. Posso acompanhar aqui?", "Sim: em Candidaturas, “Registrar candidatura feita por fora”, ou abra uma vaga salva e clique em “Já me candidatei”. É grátis e sem limite."],
    ["O que quer dizer “1 clique”, “preenchida para você” e “Modo Turbo”?", "“1 clique”: você toca em Enviar todas e o StampWise faz o resto, vaga por vaga: gera o CV e a carta, abre o formulário da empresa, preenche as páginas com o seu perfil e as respostas prontas e clica em Enviar. Funciona com a extensão, no computador (Chrome ou Edge) e no Android (Firefox), nos formulários Greenhouse, Workable, SmartRecruiters e Ashby, a maioria das vagas da Irlanda. As 3 primeiras de cada um desses sites você confere e clica em Enviar, para ver que está tudo certo; depois vão sozinhas. Perguntas abertas, como “Why do you want to join us?” ou “Tell us about yourself”, vão com o pacote de respostas: um texto em inglês montado com o seu perfil e a vaga, que você pode trocar em Meu perfil › Respostas prontas. O pacote também cobre perguntas de situação (conflito, cliente difícil, pressão, pontos fracos, objetivos) pela forma de agir, sem inventar história, e qualquer outra pergunta aberta obrigatória recebe um texto sobre você com “posso detalhar na entrevista”. Caixas obrigatórias de privacidade passam sozinhas depois que você autoriza uma vez (marketing, nunca). Captcha ninguém pode pular: a aba aparece, você resolve só a verificação e o StampWise continua e envia sozinho. “Preenchida para você”: ele preenche tudo e você clica em Enviar. “No site da empresa”: LinkedIn, Indeed e sites que o StampWise não conhece; você envia por lá, com o CV e a carta prontos. “Modo Turbo”: para escolher outros cargos, cidade e encaixe. Nada sai sem você pedir."],
    ["E no iPhone, sem extensão?", "O iPhone não aceita a extensão que envia sozinha (só pela App Store, e o StampWise ainda não está lá). O que funciona de graça é o favorito StampWise: você salva uma vez (Ajuda, “Favorito: preencher num toque”, com passo a passo e um formulário de treino) e, na página da vaga, toca nele: ele preenche as páginas, inclusive as perguntas da empresa, CV e carta, e para no botão Enviar, que você toca. Para o envio sozinho, use o computador ou um Android. No iPhone, use o StampWise no Safari (não pelo ícone da tela de início)."],
    ["O que é follow-up?", "Um e-mail curto para o recrutador perguntando sobre a vaga, uma semana depois de enviar. Mostra interesse e lembra o recrutador de você. O StampWise avisa a hora e escreve o texto."],
  ];
  const PARTS = [["umclique", "Vagas de 1 clique"], ["dashboard", "Início"], ["search", "Buscar vagas"], ["pipeline", "Candidaturas"], ["profile", "Meu perfil"], ["turbo", "Modo Turbo"], ["jobs", "Vagas salvas"], ["guia", "Guia Irlanda"], ["account", LOCAL ? "Meus dados" : "Conta"]];
  layout("help", `<div class="pagehead"><div><span class="eyebrow">Ajuda</span><h1 class="mt-6">Como tirar o máximo do StampWise.</h1></div></div>
  ${androidCard()}${MOBILE ? installCard() : ""}
  ${EXT.on ? "" : `<a class="card flat guia-tip setup-tip" href="#/favorito">${icon("bolt")}<span><b>No iPhone: favorito que preenche num toque</b><small>Sem instalar nada: preenche o formulário com o seu perfil; você confere e toca em Enviar. Também no computador e no Android. Passo a passo com teste.</small></span>${icon("arrow")}</a>`}
  <div class="card" id="extensao"><div class="row"><h3 class="m-0">${icon("sparkle")} Extensão para Chrome e Edge</h3><span class="spacer"></span>${EXT.on ? `<span class="tag ok">${icon("check")} instalada</span>` : ""}</div>
    <p class="muted">É ela que faz o 1 clique: envia as vagas da aba “Vagas de 1 clique” (formulários Greenhouse, Workable, SmartRecruiters e Ashby) numa janela separada, página por página, com as suas respostas prontas, e só marca como enviada quando a empresa confirma. Em outros sites, preenche o formulário para você conferir e enviar. E captura vagas do LinkedIn, Indeed e IrishJobs.</p>
    ${ANDROID && SITE.firefoxAddonUrl && !EXT.on ? `<p class="callout m-0">${icon("phone")}<span>No Android, a extensão roda no Firefox: veja “Envio em 1 clique no Android”, acima.</span></p>`
      : MOBILE && !EXT.on ? `<p class="callout m-0">${icon("laptop")}<span>A extensão existe só no computador (Chrome ou Edge). Abra o StampWise lá para enviar pela extensão as vagas que aceitam. No iPhone, use o favorito StampWise: ele preenche o formulário e você toca em Enviar.</span></p>` : EXT.on ? `<p class="small m-0">Tudo certo. Abra uma candidatura e use <b>Abrir e preencher</b> no passo 3.</p>`
      : SITE.extensionStoreUrl ? `<a class="btn primary" href="${esc(SITE.extensionStoreUrl)}" target="_blank" rel="noopener">${icon("download")} Instalar da Chrome Web Store</a>`
      : extSteps()}</div>
  ${LOCAL ? `<div class="callout warn">${icon("bulb")}<div><b>Versão gratuita do navegador.</b> Tudo roda aqui e os dados ficam só neste navegador (use “Meus dados” para fazer backup). As vagas reais e o CV em PDF funcionam aqui. Importar vaga por link, alertas e envio automático por e-mail precisam da versão com servidor.</div></div>` : ""}
  <div class="card" id="partes"><h3 class="m-0">O que cada parte faz</h3><dl class="parts">${PARTS.map(([k, l]) => `<dt><a href="#/${k}">${l}</a></dt><dd>${WHAT[k]}</dd>`).join("")}</dl></div>
  <div class="card faq">${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>
  <div class="grid g2"><div class="card"><h3>${icon("flag")} Dicas para o mercado irlandês</h3><ul class="stack pl-18 m-0">
    <li>CV de no máximo 2 páginas, sem foto, data de nascimento ou estado civil.</li>
    <li>Deixe claro seu direito de trabalho (Stamp 2, Stamp 4, EU…). O CV gerado já tem essa linha.</li>
    <li>Telefone irlandês (+353) e endereço na Irlanda aumentam a taxa de resposta.</li>
    <li>Inglês britânico: “organise”, “CV”, “references available on request”.</li>
    <li>Sem resposta em ~3 semanas costuma ser “não”. Siga em frente: o app marca isso sozinho.</li></ul></div>
  <div class="card"><h3>${icon("globe")} Sites de vagas conectados</h3><table>
    ${state.sources.map((s) => `<tr><td>${esc(s.label)}</td><td>${s.kind === "job" ? "Emprego" : "Freelance"}</td><td>${s.enabled ? `<span class="tag ok">ativo</span>` : `<span class="tag">não configurado</span>`}</td></tr>`).join("")}
    ${LOCAL ? "" : `<tr><td>Qualquer site pelo link (LinkedIn, IrishJobs, Indeed…)</td><td>Emprego</td><td><span class="tag ok">ativo</span></td></tr>`}</table></div></div>
  ${cfg().contactEmail || SITE.contactEmail ? `<div class="card"><h3>${icon("mail")} Fale com a gente</h3><p class="m-0">Escreva para <a href="mailto:${esc(cfg().contactEmail || SITE.contactEmail)}">${esc(cfg().contactEmail || SITE.contactEmail)}</a>.</p></div>` : ""}
  ${MOBILE ? "" : installCard()}
  <div class="card" id="relatar"><h3>${icon("alert")} Relatar problema</h3>
    <p class="muted mt-0">Algo deu errado? Este texto tem só os erros técnicos guardados neste aparelho, sem CV, e-mail ou perfil. Conte o que você fazia, confira e ${cfg().contactEmail || SITE.contactEmail ? "mande por e-mail" : "copie para mandar a quem preferir"}.</p>
    <textarea id="errtext" aria-label="Texto do relatório" rows="8" class="small w-100 mono">${esc(errlog.reportText())}</textarea>
    <div class="row mt-10 gap-8"><button class="btn primary" id="errsend">${icon(cfg().contactEmail || SITE.contactEmail ? "mail" : "copy")} ${cfg().contactEmail || SITE.contactEmail ? "Enviar por e-mail" : "Copiar texto"}</button>${errlog.errors().length ? `<button class="btn ghost" id="errclear">Apagar o registro</button>` : ""}</div></div>`);
  wireHelpExtras();
  if (!window.__swInstall) addEventListener("sw-installable", () => redrawInstall(), { once: true }); // o convite do navegador chegou depois
}
// Instalar a extensão sem a loja: 4 passos, com o endereço para copiar (não dá para abrir chrome:// por link) e o
// texto certo no Edge, onde o "Modo de desenvolvedor" fica na coluna da esquerda.
function extSteps() {
  const edge = /\bEdg\//.test(navigator.userAgent), addr = edge ? "edge://extensions" : "chrome://extensions";
  return `<ol class="small mx-0 mt-0 mb-12 pl-20 ext-steps">
    <li>Baixe o arquivo e descompacte (clique com o botão direito e escolha <b>Extrair tudo</b>).</li>
    <li>Abra uma aba nova, cole <b>${addr}</b> na barra de endereço e aperte Enter. <button type="button" class="linkbtn" id="extaddr" data-addr="${addr}">Copiar o endereço</button></li>
    <li>Ligue o <b>Modo ${edge ? "de desenvolvedor" : "do desenvolvedor"}</b> (${edge ? "na coluna da esquerda" : "no canto superior direito"}), clique em <b>Carregar sem compactação</b> e escolha a pasta descompactada.</li>
    <li>Volte aqui e toque em <b>Já instalei</b>.</li></ol>
    <div class="row gap-8"><a class="btn primary" href="stampwise-extension.zip" download>${icon("download")} Baixar a extensão</a><button type="button" class="btn ghost" id="extreload">Já instalei</button></div>`;
}
// Ajuda: o app no celular (instalar, aviso de vagas novas) e relatar problema (public/offline.js, public/errlog.js).
// iPhone e Mac: o passo a passo vem de public/persist.js (o mesmo do aviso dos 7 dias). Só na versão do navegador.
const isInstalled = () => globalThis.matchMedia?.("(display-mode: standalone)")?.matches || navigator.standalone === true;
let PV = null, OFF = null; // public/persist.js e public/offline.js, carregados em viewHelp (a Ajuda pode abrir antes do app ligar o offline)
// Android: o envio em 1 clique roda no Firefox com a extensão (addons.mozilla.org). Só aparece com o link da loja
// configurado (site-config.js › firefoxAddonUrl): nada de prometer o que ainda não dá para instalar.
const PLAY_FIREFOX = "https://play.google.com/store/apps/details?id=org.mozilla.firefox";
function androidCard() {
  if (!ANDROID || !SITE.firefoxAddonUrl) return "";
  const addr = `${location.origin}${location.pathname}`.replace(/index\.html$/, "");
  if (EXT.on && EXT.queue) return `<div class="card" id="android1c"><div class="row"><h3 class="m-0">${icon("bolt")} Envio em 1 clique no Android</h3><span class="spacer"></span><span class="tag ok">${icon("check")} pronto</span></div>
    <p class="muted mb-0">A extensão está neste Firefox. Nas vagas com “envio em 1 clique”, toque em <b>Enviar em 1 clique</b>: ela abre o formulário, preenche, anexa o CV e envia. Na primeira vez em cada site, o Firefox pede para você permitir o acesso.</p></div>`;
  const step3 = FIREFOX ? `<li>Volte aqui e recarregue a página.</li>`
    : `<li>Abra <b>${esc(addr)}</b> no Firefox. ${LOCAL ? "Seus dados ficam neste navegador: para levar, use <b>Levar meus dados</b> abaixo e abra o arquivo no Firefox." : "Entre com a mesma conta."}</li>`;
  return `<div class="card gold" id="android1c"><h3 class="mt-0">${icon("bolt")} Envio em 1 clique no Android</h3>
    <p class="muted">No Android, o StampWise preenche e envia sozinho pelo <b>Firefox</b>, com a extensão. O Chrome do celular não aceita extensões.</p>
    <ol class="small mx-0 mt-0 pl-20">${FIREFOX ? "" : `<li><a href="${PLAY_FIREFOX}" target="_blank" rel="noopener">Instale o Firefox</a> (grátis, Play Store).</li>`}
      <li><a href="${esc(SITE.firefoxAddonUrl)}" target="_blank" rel="noopener">Adicione a extensão do StampWise</a> no Firefox e toque em <b>Adicionar</b>.</li>${step3}</ol>
    <div class="row gap-6">${FIREFOX ? `<a class="btn primary" href="${esc(SITE.firefoxAddonUrl)}" target="_blank" rel="noopener">${icon("download")} Adicionar a extensão</a>` : `<button type="button" class="btn primary" id="ffaddr">${icon("copy")} Copiar o endereço do site</button>${LOCAL ? `<button type="button" class="btn" id="ffmove">${icon("lock")} Levar meus dados</button>` : ""}`}</div></div>`;
}
function installCard() {
  if (!LOCAL) return "";
  const inst = isInstalled(), p = PV?.platform?.() || {};
  let body;
  if (inst) body = `<p class="m-0"><span class="tag ok">${icon("check")} instalado neste aparelho</span></p>`;
  else if (p.inApp) body = `<p class="muted m-0">Você está no navegador ${p.inApp === "deste app" ? "de outro app" : `do ${esc(p.inApp)}`}: daqui não dá para instalar. Toque nos três pontinhos e escolha abrir ${p.ios ? "no Safari" : "no Chrome"}.</p>`;
  else if (window.__swInstall) body = `<p class="muted mt-0">Abre como app, funciona sem internet e mostra no ícone quantas coisas esperam você.</p><button class="btn primary" id="instbtn">${icon("download")} Instalar</button>`;
  else if ((p.ios || p.mac) && PV?.installHtml) body = `<p class="muted mt-0">Instalado, ele abre como app, funciona sem internet e o navegador não apaga seus dados por falta de uso.</p>${PV.installHtml(p)}`;
  else if (ANDROID) body = `<p class="muted mt-0">Abre como app, funciona sem internet e pode avisar quando chegam vagas no seu cargo.</p><ol class="small mx-0 mt-0 mb-0 pl-20">
    <li>Toque nos três pontinhos <b>⋮</b> no canto de cima do navegador.</li>
    <li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b> (no Samsung Internet: <b>Adicionar página a › Tela inicial</b>).</li>
    <li>Abra o StampWise pelo ícone novo. Seus dados continuam lá.</li></ol>`;
  else if (MOBILE) return "";
  else body = `<p class="muted m-0">No Chrome ou no Edge, clique no ícone de instalar no fim da barra de endereço (ou no menu, em <b>Instalar StampWise</b>). Abre numa janela própria e funciona sem internet.</p>`;
  return `<div class="card" id="instalar"><h3>${icon(MOBILE ? "phone" : "download")} ${MOBILE ? "O StampWise como app" : "Instalar o StampWise"}</h3>${body}${notifyBlock()}</div>`;
}
// Aviso de vagas novas com o app fechado (notificação local, sem servidor). Só onde o navegador deixa.
function notifyBlock() {
  const s = OFF?.notifySupport?.();
  if (!s) return "";
  if (!s.ok) return s.why === "denied" ? `<p class="small muted mb-0">${icon("bell")} As notificações do StampWise estão bloqueadas neste navegador. Para receber o aviso de vagas novas, libere em Configurações do site › Notificações.</p>`
    : s.why === "ios" ? `<p class="small muted mb-0">${icon("bell")} No iPhone, o app não consegue checar vagas novas com ele fechado. Abra o StampWise uma vez por dia: as novas aparecem em “Vagas de hoje”.</p>` : "";
  const on = OFF.notifyOn();
  return `<div class="row mt-12 gap-8" id="notify"><span class="minw-0"><b>${icon("bell")} Avisar vagas novas no meu cargo</b><br><span class="small muted">${on ? "Ligado. Uma notificação quando o feed do dia trouxer vagas no seu cargo e na sua cidade." : "Uma notificação por dia, no máximo, quando chegam vagas no seu cargo e na sua cidade. Só cargo e cidade ficam guardados para isso, no aparelho."}</span></span>
    <span class="spacer"></span><button type="button" class="btn ${on ? "ghost" : "primary"} sm" id="notifybtn" aria-pressed="${on}">${on ? "Desligar" : "Ligar"}</button></div>`;
}
// Redesenha só o cartão do app (sem refazer a tela nem perder a rolagem).
function redrawInstall() {
  const el = $("#instalar"), html = installCard();
  if (el && html) { el.outerHTML = html; wireHelpExtras(); $("#notifybtn")?.focus(); }
}
function wireHelpExtras() {
  const fa = $("#ffaddr");
  if (fa) fa.onclick = async () => { const a = `${location.origin}${location.pathname}`.replace(/index\.html$/, ""); try { await navigator.clipboard.writeText(a); toast("Endereço copiado. Cole no Firefox."); } catch { toast(a); } };
  const fm = $("#ffmove");
  if (fm) fm.onclick = () => import("./celular-envio.js").then((m) => m.handoff({ target: "firefox" }));
  const ea = $("#extaddr");
  if (ea) ea.onclick = async () => {
    const ok = await navigator.clipboard?.writeText(ea.dataset.addr).then(() => true, () => false);
    toast(ok ? `Copiado: ${ea.dataset.addr}. Cole numa aba nova.` : `Digite ${ea.dataset.addr} numa aba nova.`);
  };
  const er = $("#extreload");
  if (er) er.onclick = () => location.reload(); // a extensão só entra nas páginas abertas depois de instalada
  const ib = $("#instbtn");
  if (ib) ib.onclick = async () => {
    const o = offline || (await import("./offline.js"));
    const r = await o.promptInstall();
    if (r === "accepted") { toast("Pronto: o StampWise está na sua tela inicial."); $("#instalar")?.remove(); }
  };
  const nb = $("#notifybtn");
  if (nb) nb.onclick = async () => {
    if (OFF.notifyOn()) { await OFF.disableNotify(); toast("Aviso de vagas novas desligado."); return redrawInstall(); }
    const r = await OFF.enableNotify();
    if (r === "on" || r === "on-wait") {
      window.__swAttention?.(); // grava cargos e lugares para o aviso (app.js › refreshAttention)
      toast(r === "on" ? "Ligado. O aviso chega quando o feed do dia trouxer vagas no seu cargo." : isInstalled() ? "Ligado. O navegador libera a checagem por trás depois de alguns dias de uso do app." : "Ligado. Para o aviso chegar com o app fechado, instale o StampWise (o navegador só checa por trás para apps instalados).");
    } else if (r === "denied") toast("O navegador bloqueou as notificações. Libere em Configurações do site › Notificações.", true);
    else if (r === "unsupported") toast("Este navegador não avisa com o app fechado. No Android, use o Chrome.", true);
    redrawInstall();
  };
  const send = $("#errsend");
  if (send) send.onclick = async () => {
    const how = await errlog.report({ text: $("#errtext").value, email: cfg().contactEmail || SITE.contactEmail || "" });
    if (how === "copied") toast("Texto copiado. Cole no e-mail ou na mensagem.");
    else if (!how) { $("#errtext").select(); toast("Não deu para copiar sozinho: o texto está selecionado, copie com Ctrl+C.", true); }
  };
  const clr = $("#errclear");
  if (clr) clr.onclick = () => { errlog.clear(); $("#errtext").value = errlog.reportText(); clr.remove(); toast("Registro apagado."); };
}

export { viewGuia, viewHelp };
