// Página inicial (vendas). Usada no site com servidor (visitante sem login) e na versão gratuita do navegador.
import { icon, esc, brandLockup } from "./ui.js";
import { art } from "./auth.js";

const DEFAULT_PASSES = [
  { days: 7, price: "€4,90", name: "Sprint de 7 dias" }, { days: 30, price: "€12,90", name: "Passe de 30 dias", best: true }, { days: 90, price: "€29,90", name: "Passe de 90 dias" },
];
export function landingHtml({ price = "a partir de €4,90", freeCredits = 3, local = false, appUrl = "", contactEmail = "", passes = DEFAULT_PASSES } = {}) {
  if (!passes?.length) passes = DEFAULT_PASSES;
  const cta = `<button class="btn primary lg" data-go="start">Começar grátis ${icon("arrow")}</button>`;
  return `<div class="lp">
  <header class="lp-nav"><a class="brand" href="#">${brandLockup()}</a>
    <nav><a href="#turbo">Modo Turbo</a><a href="#como">Como funciona</a><a href="#precos">Preços</a><a href="#duvidas">Dúvidas</a></nav>
    <span class="spacer"></span>${local && appUrl ? `<a class="btn ghost hide-sm" href="${esc(appUrl)}">Já sou Pro</a>` : ""}<button class="btn ghost" data-go="login">Entrar</button>
    <button class="btn primary" data-go="start">Começar grátis</button></header>

  <section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">Para quem procura emprego na Irlanda</span>
      <h1>Dezenas de vagas. Um currículo para cada. <em class="s">Uma tarde.</em></h1>
      <p class="lead">Envie seu CV uma vez. O StampWise acha as vagas na Irlanda que combinam com você, cria um CV e uma carta <b>sob medida para cada uma, ao mesmo tempo</b>, e envia. Você só acompanha as respostas chegando.</p>
      <div class="row">${cta}<a class="btn lg" href="#turbo">${icon("bolt")} Ver o Modo Turbo</a><button class="linkbtn show-xs" data-go="login">Já tenho conta: entrar</button></div>
      <p class="trust"><span>${icon("check")} <span><b data-feed-count>Centenas de</b> vagas reais abertas</span></span><span>${icon("check")} Grátis para começar</span><span>${icon("check")} Sem cartão</span><span>${icon("check")} Em português</span>${local ? "" : `<span>${icon("shield")} Garantia de resposta</span>`}</p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="blob">${art()}</div>
      <div class="mock m1"><div class="mock-top"><span class="ring-mini">92</span><div><b>Customer Support Specialist</b><small>Fintech Dublin · Dublin 2 · híbrido</small></div></div>
        <div class="mock-tags"><span class="tag ok">Zendesk</span><span class="tag ok">CRM</span><span class="tag ok">Portuguese</span><span class="tag miss">Salesforce?</span></div>
        <div class="mock-btn">${icon("sparkle")} CV + carta prontos</div></div>
    </div>
  </section>

  <section class="strip" data-reveal><span>Feito para quem tem</span><b>Stamp 2</b><b>Stamp 1G</b><b>Stamp 4</b><b>Critical Skills</b><b>Passaporte europeu</b></section>

  <section class="lp-sec pain island">
    <div class="pain-item" data-reveal><span class="num"><span data-count="68">68</span>%</span><p>dos recrutadores na Irlanda rejeitam por <b>falta de competências relevantes</b>. Muitas vezes você tem, só não estava no CV. O StampWise coloca as palavras da vaga que você realmente tem.</p></div>
    <div class="pain-item" data-reveal style="--d:.1s"><span class="num"><span data-count="21">21</span>%</span><p>das candidaturas caem por <b>formato ruim</b>. Aqui o CV sai no padrão irlandês: 2 páginas, sem foto, legível pelos robôs de triagem.</p></div>
    <div class="pain-item" data-reveal style="--d:.2s"><span class="num">2,3★</span><p>é a nota no Trustpilot de um dos robôs mais conhecidos que disparam <b>milhares de candidaturas</b> em vagas erradas. Spam queima seu nome. O StampWise só envia onde você encaixa.</p></div>
    <p class="sources">Fontes: pesquisa IrishJobs 2025 com 553 recrutadores; avaliações públicas no Trustpilot de ferramentas de auto-apply em massa.</p>
  </section>

  <section class="lp-sec turbo-sec" id="turbo">
    <div class="ts-copy" data-reveal><span class="eyebrow">${icon("bolt")} Modo Turbo</span><h2 class="lp-h2">Envio em 1 clique. Sem abrir site nenhum.</h2>
      <p class="lead">Escolha até 5 cargos. O StampWise lê o formulário de cada vaga e separa as que ele consegue <b>preencher e enviar sozinho</b>, com o seu perfil e as suas respostas prontas. Gera um CV e uma carta para cada uma e envia, pela extensão do navegador${local ? "" : " ou por e-mail"}. Hoje: <b data-feed-oneclick>centenas de</b> vagas com formulário que ele envia sozinho. As outras ficam separadas, com o motivo.</p>
      <ol class="ts-steps">${[["search", "Lê", "o formulário de cada vaga"], ["check", "Responde", "com o seu perfil e respostas prontas"], ["sparkle", "Gera", "um CV + carta para cada vaga"], ["send", "Envia", "e guarda a confirmação da empresa"]].map(([i, t, d]) => `<li>${icon(i)}<b>${t}</b><span>${d}</span></li>`).join("")}</ol></div>
    <div class="ts-demo" aria-hidden="true">
      <div class="ts-head"><b>Gerando currículos sob medida</b><span>15 vagas</span></div><div class="ts-bar"><i></i></div>
      <div class="ts-grid">${[["Customer Support Specialist", "Fintech Dublin", 96], ["Senior Customer Support", "Harbour Fintech", 92], ["Data Analyst", "Galway Medtech", 89], ["Support Associate", "Liffey Digital", 88], ["Operations Coordinator", "Kilkenny Cloud", 86], ["Junior Data Analyst", "Emerald Retail", 84], ["Customer Success", "Shannon Systems", 83], ["Admin Assistant", "Atlantic Health", 81], ["Sales Assistant", "Corrib Analytics", 79]].map(([t, c, n], i) => `<div class="ts-card" style="--i:${i}"><span class="ring-mini sm">${n}</span><b>${t}</b><small>${c}</small><span class="ts-st"><em>escrevendo…</em><em>${icon("check")} CV pronto</em><em>${icon("check")} enviada</em></span></div>`).join("")}</div>
    </div></section>

  <section class="lp-sec" id="como"><span class="eyebrow">Como funciona</span><h2 class="lp-h2" data-reveal>Quatro passos. Sem complicação.</h2>
    <div class="how">
      <div data-reveal style="--d:0.00s"><span class="k">01</span>${icon("user", "lg")}<b>Conte tudo uma vez</b><p>Envie seu CV em PDF e complete com o que nunca entrou nele: cursos, freelas, voluntariado, ferramentas.</p></div>
      <div data-reveal style="--d:0.08s"><span class="k">02</span>${icon("search", "lg")}<b>Encontre vagas</b><p>Busca em vários sites da Irlanda e nas páginas de carreira das empresas, ordenada pelo encaixe com você. Ou cole o link de qualquer vaga.</p></div>
      <div data-reveal style="--d:0.16s"><span class="k">03</span>${icon("sparkle", "lg")}<b>CV + carta sob medida</b><p>Um clique: CV no padrão irlandês com as palavras da vaga e carta de apresentação. Nada inventado.</p></div>
      <div data-reveal style="--d:0.24s"><span class="k">04</span>${icon("board", "lg")}<b>Acompanhe até a oferta</b><p>Quadro de candidaturas, lembrete de follow-up, preparação para entrevista e painel com seus números.</p></div>
    </div></section>

  <section class="lp-sec autopilot-sec" data-reveal>
    <div class="ap-copy"><span class="eyebrow">Piloto automático</span><h2 class="lp-h2">Vagas novas todo dia. Candidaturas já prontas.</h2>
      <p class="lead">${local ? "Ligue uma vez: sempre que você abre o app, o StampWise traz as vagas novas dos cargos que você quer, guarda as novas e monta o CV e a carta para as de maior encaixe. As que pedem CV por e-mail abrem no seu e-mail já escritas. As de formulário saem pelo Modo Turbo, num clique." : "Ligue uma vez: todo dia o StampWise busca as vagas dos cargos que você quer, guarda as novas, monta o CV e a carta para as de maior encaixe e, se você deixar, <b>envia sozinho</b> as que pedem o CV por e-mail. As de formulário saem pelo Modo Turbo, num clique. De manhã chega um resumo no seu e-mail."}</p>
      <ul class="ap-points">${(local ? ["Vagas reais de empresas na Irlanda, atualizadas todo dia", "CV + carta sob medida para as melhores vagas", "E-mail de candidatura já escrito", "Envio pelo Modo Turbo, com a extensão"] : ["Vagas reais de empresas na Irlanda, atualizadas todo dia", "CV + carta sob medida para as melhores vagas", "Envio automático por e-mail, com o CV em PDF anexado", "Resumo por e-mail, sem precisar abrir o app"]).map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul></div>
    <div class="ap-demo" aria-hidden="true">
      <div class="ap-mail"><span class="eyebrow">Hoje, 08:00 · StampWise</span><b>2 candidaturas enviadas hoje pelo piloto</b>
        ${[["Customer Support Specialist", "Fintech Dublin", 92, 1], ["Barista / Front of House", "Grafton Coffee Co.", 84, 1], ["Retail Assistant", "Dundrum Town Centre", 78, 0]].map(([t, c, n, sent]) => `<div class="ap-row"><span class="ring-mini sm">${n}</span><span><b>${t}</b><small>${c}</small></span>${sent ? `<span class="tag ok">${icon("mail")} enviada</span>` : `<span class="tag gold">${icon("check")} CV pronto</span>`}</div>`).join("")}
        <span class="ap-btn">Abrir candidaturas ${icon("arrow")}</span></div>
    </div></section>

  <section class="lp-sec island" id="recursos"><span class="eyebrow">Recursos</span><h2 class="lp-h2" data-reveal>Tudo o que uma busca de emprego precisa.</h2>
    <dl class="spec">
      ${[["Vagas reais, todo dia", `<b data-feed-count>Centenas de</b> vagas abertas em empresas na Irlanda, de cafés e lojas a tecnologia, direto das páginas de carreira. Atualizadas toda manhã.`],
        ["Perfil mestre", "Tudo o que você sabe num lugar só, inclusive o que nunca entrou no CV. É a base de todos os currículos."],
        ["Visto sem susto", "Marca as vagas que não oferecem sponsorship, sobe as part-time para quem tem Stamp 2 e põe a linha certa de permissão no CV."],
        ["Padrão irlandês", "2 páginas, sem foto nem data de nascimento, com work authorisation e legível pelos sistemas de triagem (ATS)."],
        ["Follow-up na hora certa", "Depois de 7 dias sem resposta, o e-mail de follow-up já vem escrito."],
        ["Treino de entrevista", "Perguntas prováveis da vaga, com respostas montadas a partir das suas experiências reais (método STAR)."],
        ["Extensão que envia", "Nas vagas com formulário Greenhouse, preenche, anexa o CV e a carta da vaga e envia, numa janela separada, com limite diário. As 3 primeiras você confere antes. Em outros sites (Lever, Workday…), preenche para você conferir e enviar. No LinkedIn, Indeed e IrishJobs, captura a vaga."],
        ["Seus dados são seus", "Exporte ou apague tudo quando quiser, em conformidade com o GDPR."],
      ].map(([t, d], n) => `<div data-reveal style="--d:${(n % 2) * 0.06}s"><dt><span>${String(n + 1).padStart(2, "0")}</span>${t}</dt><dd>${d}</dd></div>`).join("")}
    </dl></section>

  <section class="lp-sec vs-sec island" data-reveal><span class="eyebrow">Por que é diferente</span><h2 class="lp-h2">Volume e qualidade. Pela primeira vez.</h2>
    <div class="vs-wrap"><table class="vs"><thead><tr><th></th><th>Fazer na mão</th><th>Robôs de “auto-apply”</th><th class="us">StampWise</th></tr></thead><tbody>
      ${[["Tempo por candidatura", "30–45 min", "0 min", "<b>segundos</b>"], ["CV sob medida para cada vaga", "às vezes", "no", "yes"], ["Só vagas compatíveis com você", "yes", "no", "yes"], ["Padrão irlandês e filtro de visto", "depende", "no", "yes"], ["Risco de suspender sua conta", "nenhum", "alto", "<b>nenhum</b>"], ["Follow-up e acompanhamento", "planilha", "no", "yes"], ["Garantia de resposta", "no", "no", local ? "no" : "yes"]]
        .map(([r, ...c]) => `<tr><th>${r}</th>${c.map((v, i) => `<td class="${i === 2 ? "us" : ""}">${v === "yes" ? icon("check") : v === "no" ? `<span class="x">${icon("x")}</span>` : v}</td>`).join("")}</tr>`).join("")}
    </tbody></table></div>
    <p class="muted small" style="max-width:760px">O envio automático acontece no seu navegador, com os seus dados e só quando você manda: formulários Greenhouse pela extensão${local ? "" : " e vagas que pedem CV por e-mail"}. Até 15 por dia (você escolhe até 30), nunca a mesma vaga duas vezes e no máximo 2 por empresa por mês. Captcha, código por e-mail ou pergunta nova: o StampWise para e pergunta para você. LinkedIn e Indeed proíbem robôs e suspendem contas: lá ele só captura a vaga.</p></section>

  ${local ? "" : `<section class="lp-sec guarantee-sec" data-reveal><div class="seal-big">${icon("shield", "lg")}<span>100%</span></div>
    <div><span class="eyebrow">Garantia de resposta</span><h2 class="lp-h2">Resposta das empresas ou seu dinheiro de volta.</h2>
      <p class="lead">Com um passe de 30 dias ou mais, envie pelo menos 30 candidaturas pelo StampWise em 30 dias. Se nenhuma empresa responder, nem com um “não”, devolvemos 100% do que você pagou. Sem letras miúdas: o próprio app mostra seu progresso.</p></div></section>`}

  <section class="lp-sec" id="precos"><span class="eyebrow">Preços</span><h2 class="lp-h2" data-reveal>Comece grátis. Pague só pelos dias que usar.</h2>
    <div class="prices">
      <div class="price" data-reveal><span class="free-badge">Grátis</span><div class="amount">€0</div><p class="muted">Para sempre</p>
        <ul>${["Perfil mestre completo", "Busca de vagas", "Quadro de candidaturas ilimitado", "Painel com seus números", "Piloto automático: busca vagas todo dia", `<b>${freeCredits} candidaturas completas</b> no Modo Turbo, para testar`].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn block lg" data-go="start">Começar grátis</button></div>
      <div class="price pro" data-reveal style="--d:.12s"><span class="pro-badge">${icon("star")} Pro, por passe</span>
        <div class="pass-rows">${passes.map((p) => `<div class="${p.best ? "best" : ""}"><span>${esc(p.name || `${p.days} dias`)}${p.best ? ` <em>mais escolhido</em>` : ""}</span><b>${esc(p.price)}</b></div>`).join("")}</div>
        <p class="muted">Pagamento único. Sem renovação automática.</p>
        <ul>${["Tudo do plano grátis", "<b>Modo Turbo ilimitado</b>: dezenas de vagas de uma vez", "<b>CV + carta ilimitados</b>, sob medida para cada vaga", "<b>Envio automático</b> por e-mail, com o CV em PDF", "Piloto automático completo, todo dia", "Treino de entrevista e follow-up em todas", ...(local ? [] : ["<b>Garantia de resposta</b> ou seu dinheiro de volta"])].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn primary block lg" data-go="start">Testar grátis primeiro</button></div>
    </div>
    <p class="muted small center">Pagamento seguro pelo Stripe. Quando o passe acaba, a conta volta ao grátis e nada é apagado. <a href="terms.html">Regras de reembolso</a>.</p></section>

  <section class="lp-sec faq island" id="duvidas"><span class="eyebrow">Dúvidas</span><h2 class="lp-h2">Perguntas frequentes</h2>
    ${[["Preciso saber usar computador bem?", "Não. Você envia o seu CV atual (ou responde algumas perguntas) e o app guia cada passo, com um botão de \"próximo passo\" sempre à vista. Funciona no celular."],
      ["O StampWise inventa experiência no meu CV?", "Nunca. Ele só escolhe, reorganiza e reescreve o que você contou. Quando a vaga pede algo que você não tem, ele mostra como \"faltando\" para você decidir."],
      ["Ele se candidata sozinho?", `Sim, nas vagas com formulário que ele consegue preencher inteiro: com a extensão instalada, ele abre o formulário numa janela separada, preenche com o seu perfil e as suas respostas prontas, anexa o CV e a carta da vaga e envia. As 3 primeiras você confere e clica em Enviar; depois, vai sozinho (se você deixar). “Enviada” só aparece com a página de confirmação da empresa. Se o site pedir captcha, um código do seu e-mail ou uma pergunta que você nunca respondeu, ele para e pergunta.${local ? "" : " Nas vagas que pedem o CV por e-mail, o envio é pelo servidor."} No LinkedIn e no Indeed, não: esses sites proíbem robôs e suspendem contas.`],
      ["Para quantas vagas consigo aplicar por dia?", "Até 15 envios automáticos por dia (você pode subir para 30), para proteger o seu nome, e no máximo 2 por empresa por mês. Vagas fora do envio automático você faz pelo site da empresa, com a extensão preenchendo o formulário. Quantas saem em 1 clique depende do seu perfil e das suas respostas: o Turbo mostra o número antes de você enviar."],
      ...(local ? [] : [["Como funciona a garantia?", "Assine o Pro e envie pelo menos 30 candidaturas pelo StampWise em até 30 dias. Registre no quadro as respostas que chegarem. Se nenhuma empresa responder, nem para dizer não, é só pedir: devolvemos 100% do valor pago."]]),
      ["Funciona com Stamp 2?", "Sim. Você informa seu visto e as vagas part-time sobem no encaixe, enquanto as de tempo integral descem com um aviso para confirmar as horas. O CV e a carta levam a frase certa sobre as 20h semanais, e vagas que não oferecem sponsorship aparecem marcadas."],
      ["O CV sai em inglês?", "Sim, em inglês irlandês/britânico e no formato que os recrutadores daqui esperam. O app em si é todo em português."],
      ["O que acontece quando acabam as candidaturas grátis?", "Você continua usando o perfil, a busca e o quadro de candidaturas de graça. Só a criação de novos CVs e cartas sob medida pede o Pro."],
      ["Preciso cancelar alguma assinatura?", "Não. O StampWise não tem assinatura: você compra um passe de 7, 30 ou 90 dias, com pagamento único. Quando acaba, a conta volta ao plano grátis e tudo o que você fez continua lá. Desistiu nos primeiros 14 dias? Devolvemos o valor (inteiro, se você ainda não usou o passe)."],
    ].map(([q, a], n) => `<details data-reveal style="--d:${n * 0.04}s"><summary>${q}</summary><p>${a}</p></details>`).join("")}</section>

  <section class="final island" data-reveal><h2>Enquanto você lê isto, alguém já enviou <em class="s">dezenas de candidaturas</em>.</h2><p>Leva 2 minutos para enviar seu CV e ver as vagas que combinam com você.</p>${cta}</section>

  <footer class="lp-foot"><a class="brand" href="#">${brandLockup()}</a>
    <span class="spacer"></span><a href="terms.html">Termos e reembolso</a><a href="privacy.html">Privacidade</a>${contactEmail ? `<a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>` : ""}<span class="muted">© ${new Date().getFullYear()} StampWise</span></footer>
</div>`;
}
