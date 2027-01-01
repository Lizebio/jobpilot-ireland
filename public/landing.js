// Página inicial (vendas). Usada no site com servidor (visitante sem login) e na versão gratuita do navegador.
// Promessas só do que o produto faz hoje: a parte do feed que sai pelo envio automático (formulário Greenhouse
// ou Workable, pela extensão no computador) vem do meta.json do dia. Em hotelaria e varejo são menos.
// Preços só aparecem quando dá para pagar de verdade (link de pagamento + contato + quem opera o serviço).
// Antes disso, a página diz "Grátis durante o lançamento" e não fala de Stripe, passe nem reembolso.
import { icon, esc, brandLockup } from "./ui.js";
import { art } from "./auth.js";
import { feedAge } from "./attention.js";

// "Escolher meu CV" é um <input type=file> de verdade (escondido) com o <label> como botão: o toque e o Enter já abrem
// o seletor na cópia pré-renderizada, antes do app.js carregar, e o boot pega o arquivo escolhido.
// "Tirar foto do CV" (celular): outro <input type=file>, só de imagem e com a câmera de trás (capture). Lido por OCR
// aqui no aparelho; depois da 1ª foto o app pergunta se o CV tem outra página.
export const CAM_ACCEPT = "image/*";
export const PICK_ACCEPT = ".pdf,.docx,.doc,.odt,.rtf,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*";
const DEFAULT_PASSES = [
  { days: 7, price: "€4,90", name: "Sprint de 7 dias" }, { days: 30, price: "€12,90", name: "Passe de 30 dias", best: true }, { days: 90, price: "€29,90", name: "Passe de 90 dias" },
];
// Dá para cobrar? Versão do navegador: precisa do site Pro (appUrl). Servidor: um passe com link do Stripe
// (ou o link antigo). Nos dois casos, só com contato e nome de quem opera o serviço preenchidos.
export function canSell({ local = false, appUrl = "", passes = [], paymentLink = "", contactEmail = "", legalName = "" } = {}) {
  const pay = local ? Boolean(appUrl) : Boolean(paymentLink || passes?.some?.((p) => p?.url));
  return Boolean(pay && String(contactEmail).trim() && String(legalName).trim());
}

// Vagas que saem em 1 clique: Greenhouse e Workable (oneclick) mais SmartRecruiters e Ashby (assist), que a extensão 1.8
// também envia, percorrendo as páginas. Só as plataformas ligadas no feed (meta.auto).
export function oneclickCount(meta) {
  if (!meta?.oneclick) return 0;
  const on = meta.auto ? ["smartrecruiters", "ashby"].some((a) => meta.auto[a] === true) : false;
  return meta.oneclick + (on ? meta.assist || 0 : 0);
}
// "cerca de 1 em cada 3" / "cerca de 8 em cada 10", a partir dos números do dia (meta.json: count, oneclick, assist, auto).
export function oneclickShare(meta) {
  const one = oneclickCount(meta);
  if (!meta?.count || !one) return "uma parte das";
  const r = one / meta.count;
  if (r >= 0.95) return "quase todas as";
  if (r >= 0.55) return `cerca de ${Math.round(r * 10)} em cada 10`;
  return `cerca de 1 em cada ${Math.round(meta.count / one)}`;
}

// Feed parado (QA-19): "abertas em 23/12" no lugar de "hoje", e a data da última atualização no lugar de "toda manhã".
export function applyFeedAge(root, meta, now = Date.now()) {
  const a = feedAge(meta?.updated_at, now);
  if (!a || a.fresh || !root?.querySelectorAll) return a;
  root.querySelectorAll("[data-feed-when]").forEach((el) => (el.textContent = a.when));
  root.querySelectorAll("[data-feed-fresh]").forEach((el) => (el.textContent = `Última atualização: ${a.date}.${a.note ? " " + a.note : ""}`));
  return a;
}
// Troca os números genéricos da página pelos do dia (usado no app e na pré-renderização).
export function fillFeedNumbers(html, meta) {
  if (!meta?.count) return html;
  html = html.replace(/(<b data-feed-count>)[^<]*(<\/b>)/g, `$1${meta.count.toLocaleString("pt-BR")}$2`);
  if (meta.oneclick) {
    html = html.replace(/(<b data-feed-oneclick>)[^<]*(<\/b>)/g, `$1${oneclickCount(meta).toLocaleString("pt-BR")}$2`);
    html = html.replace(/(<span data-feed-share>)[^<]*(<\/span>)/g, `$1${oneclickShare(meta)}$2`);
  }
  return html;
}

export function landingHtml({ firefoxAddonUrl = "", price = "a partir de €4,90", freeCredits = 3, local = false, appUrl = "", contactEmail = "", legalName = "", paymentLink = "", passes = DEFAULT_PASSES, guarantee = false } = {}) {
  const sell = canSell({ local, appUrl, passes, paymentLink, contactEmail, legalName });
  if (!passes?.length) passes = DEFAULT_PASSES;
  const share = `<span data-feed-share>uma parte das</span>`;
  const cta = `<button class="btn primary lg" data-go="start">Começar grátis ${icon("arrow")}</button>`;
  const faq = [
    ["Ele se candidata sozinho?", `Na maioria das vagas, sim. Nas vagas com formulário Greenhouse, Workable, SmartRecruiters ou Ashby (hoje ${share} vagas do feed, inclusive quase toda a hotelaria e o varejo), você toca em Enviar todas e a extensão do StampWise, no computador ou no Android, abre o formulário numa janela separada, preenche todas as páginas com o seu perfil e as suas respostas, anexa o CV e a carta daquela vaga e envia. As 3 primeiras você confere antes. “Enviada” só aparece com a página de confirmação da empresa. Captcha, código do seu e-mail ou pergunta nova: ele para e pergunta.${local ? "" : " Vagas que pedem o CV por e-mail podem ser enviadas pelo servidor."} Nas outras, ele prepara o CV e a carta e você envia pelo site da empresa.`],
    ["Funciona no celular?", firefoxAddonUrl ? "Sim. Busca, CVs e candidaturas funcionam em qualquer celular. O envio automático roda no computador (Chrome ou Edge) e no Android pelo Firefox, com a extensão do StampWise. No iPhone, você envia pelo site da empresa com as respostas prontas para copiar." : "Sim, para buscar vagas, preparar CVs e acompanhar as candidaturas. O envio automático roda no computador, porque depende da extensão do Chrome."],
    ["O StampWise é uma agência de emprego?", "Não. Ele não representa empresas, não seleciona ninguém e não promete entrevista. Ele prepara e envia as suas candidaturas, do jeito que você pedir, com os seus dados."],
    ["O StampWise inventa experiência no meu CV?", "Nunca. Ele escolhe, reorganiza e reescreve só o que você contou. Quando a vaga pede algo que você não tem, aparece como “faltando” para você decidir."],
    ["O CV parece feito por robô?", "Não deveria. O texto sai em inglês irlandês, com os seus fatos e sem as frases feitas típicas de texto gerado. Antes de enviar, uma checagem bloqueia português, frases genéricas e qualquer coisa que não esteja no seu perfil."],
    ["Para quantas vagas consigo aplicar por dia?", "Até 15 envios automáticos por dia (você pode subir para 30) e no máximo 2 por empresa por mês, para proteger o seu nome. O Modo Turbo mostra quantas vagas saem em 1 clique antes de você enviar."],
    ["Funciona com Stamp 2?", "Sim. As vagas part-time sobem no encaixe, as de tempo integral descem com um aviso para confirmar as horas, e o CV leva a frase certa sobre as 20 horas semanais."],
    ["E o LinkedIn e o Indeed?", "Esses sites proíbem robôs e suspendem contas. Lá o StampWise nunca envia: a extensão só traz a vaga para você preparar o CV."],
    sell ? ["Preciso cancelar alguma assinatura?", "Não há assinatura. Você compra um passe de 7, 30 ou 90 dias, com pagamento único. Quando acaba, a conta volta ao plano grátis e nada é apagado. Desistiu nos primeiros 14 dias? Devolvemos o valor (inteiro, se você ainda não usou o passe)."]
      : ["Quanto custa?", "Hoje, nada. O StampWise está em lançamento e tudo é grátis, sem cartão. Se um dia houver um plano pago, o preço aparece aqui antes, nada é cobrado sem você escolher e o que você fez continua seu."],
    ...(local || !sell || !guarantee ? [] : [["Como funciona a garantia?", "Com um passe de 30 dias ou mais, envie pelo menos 30 candidaturas pelo StampWise em 30 dias e registre as respostas no quadro. Se nenhuma empresa responder, nem para dizer não, devolvemos 100% do valor pago."]]),
  ];
  return `<div class="lp">
  <header class="lp-nav"><a class="brand" href="#">${brandLockup()}</a>
    <nav><a href="#como">Como funciona</a><a href="#turbo">Envio automático</a><a href="#precos">Preços</a><a href="#duvidas">Dúvidas</a></nav>
    <span class="spacer"></span>${local && appUrl ? `<a class="btn ghost hide-sm" href="${esc(appUrl)}">Já sou Pro</a>` : ""}<button class="btn ghost" data-go="login">Entrar</button>
    <button class="btn primary" data-go="start">Começar grátis</button></header>

  <section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">Para quem procura emprego na Irlanda</span>
      <h1>Um CV sob medida para cada vaga na Irlanda.</h1>
      <p class="lead lp-lead-long">Mande seu CV, em PDF, Word ou foto. Em segundos o StampWise monta seu perfil, acha as vagas que combinam com você e prepara um CV e uma carta em inglês para cada uma. No computador, com a extensão do Chrome, ele também preenche e envia por você em ${share} vagas. No celular, você prepara e envia pelo site da empresa.</p>
      <p class="lead lp-lead-short">Mande o CV em PDF, Word ou foto. O StampWise acha as vagas que combinam com você e faz um CV em inglês para cada uma. Você envia pelo site da empresa.</p>
      <div class="row lp-cta"><input type="file" id="lp-file" class="lp-file" accept="${PICK_ACCEPT}" aria-label="Escolher meu CV"><label class="btn primary lg" id="lp-pick" for="lp-file">${icon("upload")} Escolher meu CV</label><input type="file" id="lp-cam" class="lp-file" accept="${CAM_ACCEPT}" capture="environment" aria-label="Tirar foto do CV de papel"><label class="btn lg lp-camb" id="lp-campick" for="lp-cam">${icon("camera")} Tirar foto do CV</label><button class="btn ghost lg" data-go="zero">Sem CV? Comece do zero</button><button class="linkbtn show-xs" data-go="login">Já tenho conta: entrar</button></div>
      <p class="lp-drop"><span class="lp-draghint">Ou arraste o PDF ou o Word para qualquer lugar desta página. </span><span class="lp-safe">${icon("lock")} ${local ? "Lido neste aparelho. Nada sai daqui." : "Nada é enviado antes de você criar a conta."}</span></p>
      <p class="lp-ios tiny muted" hidden></p>
      ${local ? `<p class="lp-restore small muted">Já usou o StampWise e guardou uma cópia? <input type="file" id="lp-restore" class="lp-file" accept=".json,.stampwise,.txt,application/json,text/plain"><label for="lp-restore" class="linkbtn">Restaurar cópia</label></p>` : ""}
      <p class="trust"><span>${icon("check")} <span><b data-feed-count>Centenas de</b> vagas abertas <span data-feed-when>hoje</span></span></span><span>${icon("check")} ${sell ? "Grátis para começar" : "Grátis no lançamento"}</span><span>${icon("check")} Sem cartão</span><span>${icon("check")} Em português</span></p>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="hero-panel">${art()}</div></div>
  </section>

  <section class="strip"><span>Feito para quem tem</span><b>Stamp 2</b><b>Stamp 1G</b><b>Stamp 4</b><b>Critical Skills</b><b>Passaporte europeu</b></section>

  <section class="lp-sec" id="como"><span class="eyebrow">Como funciona</span><h2 class="lp-h2">Três passos.</h2>
    <div class="how">
      <div><span class="k">1</span><b>Solte seu CV</b><p>PDF ou Word, do jeito que está. O StampWise lê, monta o perfil e só pergunta o que o CV não diz, como o seu visto.</p></div>
      <div><span class="k">2</span><b>Veja as vagas que combinam</b><p>Vagas reais de empresas na Irlanda, atualizadas todo dia e ordenadas pelo encaixe com você. A busca funciona até sem internet.</p></div>
      <div><span class="k">3</span><b>Envie com um CV para cada vaga</b><p>CV no padrão irlandês e carta para cada vaga. Nas de formulário Greenhouse ou Workable, o StampWise envia. Nas outras, você envia pelo site.</p></div>
    </div></section>

  <section class="lp-sec turbo-sec" id="turbo">
    <div><span class="eyebrow">Envio automático</span><h2 class="lp-h2">Escolha as vagas. O StampWise envia.</h2>
      <p class="lead">No computador, com a extensão do Chrome, o StampWise lê o formulário de cada vaga e separa as que ele consegue preencher inteiras com o seu perfil e as suas respostas. Hoje são <b data-feed-oneclick>centenas de</b> vagas, ${share} do feed, na aba “Vagas de 1 clique”. As outras (captcha, LinkedIn, Indeed, perguntas que só você responde) ficam separadas, com o motivo.</p>
      <ul class="ap-points">${["Um CV e uma carta feitos para cada vaga, nunca o mesmo para todas", "As 3 primeiras você confere antes de enviar", "“Enviada” só com a página de confirmação da empresa", "15 por dia por padrão (você escolhe de 5 a 30, no Modo Turbo) e no máximo 2 por empresa por mês", "Nunca no LinkedIn nem no Indeed"].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul></div>
    <div class="ts-demo" aria-hidden="true">
      <div class="ts-head"><b>Fila do dia</b><span class="tag">Exemplo</span></div>
      ${[["Customer Support Specialist", "Empresa Exemplo Ltd", 92, "pronta"], ["Operations Coordinator", "Modelo & Co. (fictícia)", 86, "você confere"], ["Data Analyst", "Demo Medtech (fictícia)", 81, "na fila"]].map(([t, c, n, st]) => `<div class="ap-row"><span class="ring-mini sm">${n}</span><span><b>${t}</b><small>${esc(c)}</small></span><span class="tag ${st === "pronta" ? "ok" : ""}">${st === "pronta" ? icon("check") : icon("clock")} ${st}</span></div>`).join("")}
      <p class="tiny muted mx-0 mt-10 mb-0">Ilustração com empresas fictícias. Nenhuma candidatura real aparece aqui.</p>
    </div></section>

  <section class="lp-sec" id="recursos"><span class="eyebrow">O que vem junto</span><h2 class="lp-h2">O resto da busca de emprego, num lugar só.</h2>
    <dl class="spec">
      ${[["Vagas reais, todo dia", `<b data-feed-count>Centenas de</b> vagas abertas em empresas na Irlanda, direto das páginas de carreira. <span data-feed-fresh>Atualizadas toda manhã.</span>`],
        ["Visto sem susto", "Marca as vagas que não oferecem sponsorship, sobe as part-time para quem tem Stamp 2 e põe a linha certa de permissão no CV."],
        ["Padrão irlandês", "2 páginas, sem foto nem data de nascimento, com work authorisation e legível pelos sistemas de triagem (ATS)."],
        ["Follow-up na hora certa", "Depois de 7 dias sem resposta, o e-mail de follow-up já vem escrito."],
        ["Treino de entrevista", "Perguntas prováveis da vaga, com respostas montadas a partir das suas experiências reais."],
        ["Seus dados são seus", "Exporte ou apague tudo quando quiser, em conformidade com o GDPR."],
      ].map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}
    </dl></section>

  ${sell ? `<section class="lp-sec" id="precos"><span class="eyebrow">Preços</span><h2 class="lp-h2">Comece grátis. Pague só pelos dias que usar.</h2>
    <div class="prices">
      <div class="price"><span class="free-badge">Grátis</span><div class="amount">€0</div><p class="muted">Para sempre</p>
        <ul>${["Perfil, busca de vagas e quadro de candidaturas", "Piloto automático que busca vagas todo dia", `<b>${freeCredits} candidaturas completas</b> com CV e carta sob medida, para testar`].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn block lg" data-go="start">Começar grátis</button></div>
      <div class="price pro"><span class="pro-badge">${icon("star")} Pro, por passe</span>
        <div class="pass-rows">${passes.map((p) => `<div class="${p.best ? "best" : ""}"><span>${esc(p.name || `${p.days} dias`)}${p.best ? ` <em>sugerido</em>` : ""}</span><b>${esc(p.price)}</b></div>`).join("")}</div>
        <p class="muted">Pagamento único. Sem renovação automática.</p>
        <ul>${["Tudo do plano grátis", "<b>CV e carta ilimitados</b>, sob medida para cada vaga", "<b>Envio em 1 clique</b> nas vagas que aceitam, no computador com a extensão", ...(local ? [] : ["Envio por e-mail, com o CV em PDF", ...(guarantee ? ["<b>Garantia de resposta</b> ou seu dinheiro de volta"] : [])]), "Treino de entrevista e follow-up em todas"].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn primary block lg" data-go="start">Testar grátis primeiro</button></div>
    </div>
    <p class="muted small center">Pagamento seguro pelo Stripe. Quando o passe acaba, a conta volta ao grátis e nada é apagado. <a href="terms.html">Regras de reembolso</a>.</p></section>` : `<section class="lp-sec" id="precos"><span class="eyebrow">Preços</span><h2 class="lp-h2">Grátis durante o lançamento.</h2>
    <div class="prices prices-one">
      <div class="price pro"><span class="free-badge">Grátis no lançamento</span><div class="amount">€0</div><p class="muted">Sem cartão e sem cadastro de pagamento</p>
        <ul>${["Perfil, busca de vagas e quadro de candidaturas", "<b>CV e carta sob medida</b> para cada vaga, sem limite", "<b>Envio em 1 clique</b> nas vagas que aceitam, no computador com a extensão, no computador com a extensão", "Treino de entrevista e follow-up em todas", "Piloto automático que busca vagas todo dia"].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn primary block lg" data-go="start">Começar grátis</button></div>
    </div>
    <p class="muted small center">Se um dia houver um plano pago, o preço aparece aqui antes. Nada é cobrado sem você escolher, e o que você fez continua seu.</p></section>`}

  <section class="lp-sec faq" id="duvidas"><span class="eyebrow">Dúvidas</span><h2 class="lp-h2">Perguntas frequentes</h2>
    ${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</section>

  ${local ? `<div data-seo-links hidden></div>` : ""}

  <section class="final"><h2>Seu próximo emprego na Irlanda começa com um CV bem feito.</h2><p>Solte o CV e veja, em segundos, as vagas que combinam com você.</p><div class="row jc-center"><button class="btn primary lg" data-pick>${icon("upload")} Escolher meu CV</button>${cta.replace("btn primary lg", "btn lg")}</div></section>

  <footer class="lp-foot"><a class="brand" href="#">${brandLockup()}</a>
    <span class="spacer"></span><a href="terms.html">${sell ? "Termos e reembolso" : "Termos"}</a><a href="privacy.html">Privacidade</a>${contactEmail ? `<a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>` : ""}<span class="muted">© ${new Date().getFullYear()} StampWise</span></footer>
</div>`;
}
