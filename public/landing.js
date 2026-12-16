// Página inicial (vendas). Usada no site com servidor (visitante sem login) e na versão gratuita do navegador.
import { icon, esc } from "./ui.js";
import { art } from "./auth.js";

export function landingHtml({ price = "€9,90/mês", freeCredits = 3, local = false, appUrl = "", contactEmail = "" } = {}) {
  const cta = `<button class="btn primary lg" data-go="start">Começar grátis ${icon("arrow")}</button>`;
  return `<div class="lp">
  <header class="lp-nav"><a class="brand" href="#"><span class="mark">${icon("plane")}</span><span><b>JobPilot</b><small>Ireland</small></span></a>
    <nav><a href="#como">Como funciona</a><a href="#recursos">Recursos</a><a href="#precos">Preços</a><a href="#duvidas">Dúvidas</a></nav>
    <span class="spacer"></span>${local && appUrl ? `<a class="btn ghost hide-sm" href="${esc(appUrl)}">Já sou Pro</a>` : ""}<button class="btn ghost" data-go="login">Entrar</button>
    <button class="btn primary" data-go="start">Começar grátis</button></header>

  <section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">Para quem procura emprego na Irlanda</span>
      <h1>Um currículo <em class="s">sob medida</em> para cada vaga. Pronto em segundos.</h1>
      <p class="lead">Conte tudo o que você sabe uma única vez, inclusive o que nunca coube no seu CV. O JobPilot monta o CV no padrão irlandês para cada vaga, escreve a carta, envia sozinho quando a vaga pede CV por e-mail e acompanha cada candidatura até a resposta.</p>
      <div class="row">${cta}<a class="btn lg" href="#como">Ver como funciona</a></div>
      <p class="trust">${icon("check")} Grátis para começar ${icon("check")} Sem cartão ${icon("check")} Em português</p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="blob">${art()}</div>
      <div class="mock m1"><div class="mock-top"><span class="ring-mini">92</span><div><b>Customer Support Specialist</b><small>Fintech Dublin · Dublin 2 · híbrido</small></div></div>
        <div class="mock-tags"><span class="tag ok">Zendesk</span><span class="tag ok">CRM</span><span class="tag ok">Portuguese</span><span class="tag miss">Salesforce?</span></div>
        <div class="mock-btn">${icon("sparkle")} CV + carta prontos</div></div>
      <div class="mock m2"><span class="eyebrow">Esta semana</span><div class="mock-kpis"><div><b>12</b><small>enviadas</small></div><div><b>33%</b><small>responderam</small></div><div><b>2</b><small>entrevistas</small></div></div></div>
    </div>
  </section>

  <section class="strip" data-reveal><span>Feito para quem tem</span><b>Stamp 2</b><b>Stamp 1G</b><b>Stamp 4</b><b>Critical Skills</b><b>Passaporte europeu</b></section>

  <section class="lp-sec pain island">
    <div class="pain-item" data-reveal><span class="num"><span data-count="45">45</span> min</span><p>é quanto leva adaptar um CV à mão para <b>uma</b> vaga. Com o JobPilot: segundos.</p></div>
    <div class="pain-item" data-reveal style="--d:.1s"><span class="num">1 CV</span><p>igual para todas as vagas é o motivo nº 1 de silêncio. Recrutador na Irlanda filtra por palavras da vaga.</p></div>
    <div class="pain-item" data-reveal style="--d:.2s"><span class="num">?</span><p>"Para quem eu já mandei? Quem respondeu?" Sem controle, você perde follow-ups e entrevistas.</p></div>
  </section>

  <section class="lp-sec" id="como"><span class="eyebrow">Como funciona</span><h2 class="lp-h2" data-reveal>Quatro passos. <em class="s">Sem complicação.</em></h2>
    <div class="how">
      <div data-reveal style="--d:0.00s"><span class="k">01</span>${icon("user", "lg")}<b>Conte tudo uma vez</b><p>Envie seu CV em PDF e complete com o que nunca entrou nele: cursos, freelas, voluntariado, ferramentas.</p></div>
      <div data-reveal style="--d:0.08s"><span class="k">02</span>${icon("search", "lg")}<b>Encontre vagas</b><p>Busca em vários sites da Irlanda e nas páginas de carreira das empresas, ordenada pelo encaixe com você. Ou cole o link de qualquer vaga.</p></div>
      <div data-reveal style="--d:0.16s"><span class="k">03</span>${icon("sparkle", "lg")}<b>CV + carta sob medida</b><p>Um clique: CV no padrão irlandês com as palavras da vaga e carta de apresentação. Nada inventado.</p></div>
      <div data-reveal style="--d:0.24s"><span class="k">04</span>${icon("board", "lg")}<b>Acompanhe até a oferta</b><p>Quadro de candidaturas, lembrete de follow-up, preparação para entrevista e painel com seus números.</p></div>
    </div></section>

  <section class="lp-sec autopilot-sec" data-reveal>
    <div class="ap-copy"><span class="eyebrow">Piloto automático</span><h2 class="lp-h2">Você dorme. <em class="s">Ele se candidata.</em></h2>
      <p class="lead">Ligue uma vez e pronto: todo dia o JobPilot busca as vagas dos cargos que você quer, guarda as novas, monta o CV e a carta para as de maior encaixe e <b>envia sozinho</b> as que pedem o CV por e-mail. As que são pelo site da empresa ficam prontas para 1 clique. De manhã chega um resumo no seu e-mail.</p>
      <ul class="ap-points">${["Busca diária em vários sites e empresas", "CV + carta sob medida para as melhores vagas", "Envio automático por e-mail, com o CV em PDF anexado", "Resumo por e-mail, sem precisar abrir o app"].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul></div>
    <div class="ap-demo" aria-hidden="true">
      <div class="ap-mail"><span class="eyebrow">Hoje, 08:00 · JobPilot</span><b>2 candidaturas enviadas hoje pelo piloto</b>
        ${[["Customer Support Specialist", "Fintech Dublin", 92, 1], ["Barista / Front of House", "Grafton Coffee Co.", 84, 1], ["Retail Assistant", "Dundrum Town Centre", 78, 0]].map(([t, c, n, sent]) => `<div class="ap-row"><span class="ring-mini sm">${n}</span><span><b>${t}</b><small>${c}</small></span>${sent ? `<span class="tag ok">${icon("mail")} enviada</span>` : `<span class="tag gold">${icon("check")} 1 clique</span>`}</div>`).join("")}
        <span class="ap-btn">Abrir candidaturas ${icon("arrow")}</span></div>
    </div></section>

  <section class="lp-sec island" id="recursos"><span class="eyebrow">Recursos</span><h2 class="lp-h2" data-reveal>Tudo o que uma busca de emprego <em class="s">precisa</em>.</h2>
    <div class="feat">
      ${[["brain", "Perfil mestre", "Tudo o que você sabe num lugar só, inclusive o que estava fora do CV. A base de todos os currículos."],
        ["globe", "Filtro de visto", "Detecta vagas que oferecem sponsorship ou exigem permissão de trabalho, e respeita as 20h do Stamp 2."],
        ["file", "Padrão irlandês", "2 páginas, sem foto nem data de nascimento, linha de work authorisation, legível por robôs de triagem (ATS)."],
        ["mail", "Follow-up na hora certa", "Depois de 7 dias sem resposta, o e-mail de follow-up já vem escrito. É só copiar e enviar."],
        ["mic", "Treino de entrevista", "Perguntas prováveis da vaga com respostas montadas a partir das suas experiências reais (método STAR)."],
        ["chart", "Seus números", "Enviadas, respostas, entrevistas e o que funciona melhor: quais fontes e que tipo de vaga respondem mais."],
        ["briefcase", "Freelance", "Encontre projetos e gere propostas. Upwork, Fiverr e SideShift: é só colar o anúncio."],
        ["shield", "Seus dados são seus", "Exporte ou apague tudo quando quiser. Em conformidade com o GDPR."],
      ].map(([i, t, d], n) => `<div data-reveal style="--d:${(n % 4) * 0.07}s">${icon(i, "lg")}<b>${t}</b><p>${d}</p></div>`).join("")}
    </div></section>

  <section class="lp-sec honest" data-reveal><div><span class="eyebrow">Automático, sem queimar seu nome</span><h2 class="lp-h2">O que ele envia sozinho, e o que não.</h2></div>
    <p>Quando a vaga pede “mande seu CV para fulano@empresa.ie”, o JobPilot <b>envia sozinho</b>: carta no corpo, CV em PDF anexado e as respostas direto no seu e-mail. Com limite diário, uma candidatura por empresa e nunca repetindo. Já LinkedIn, Indeed e formulários de empresas proíbem robôs (contas são suspensas e há captcha). Nesses, tudo fica pronto e você envia em 1 clique. Mais candidaturas por dia, todas sob medida, e sua conta segura.</p></section>

  <section class="lp-sec" id="precos"><span class="eyebrow">Preços</span><h2 class="lp-h2" data-reveal>Comece grátis. <em class="s">Assine quando quiser mais.</em></h2>
    <div class="prices">
      <div class="price" data-reveal><span class="free-badge">Grátis</span><div class="amount">€0</div><p class="muted">Para sempre</p>
        <ul>${["Perfil mestre completo", "Busca de vagas", "Quadro de candidaturas ilimitado", "Painel com seus números", "Piloto automático: busca vagas todo dia", `<b>${freeCredits} candidaturas completas</b> com tudo do Pro, para testar`].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn block lg" data-go="start">Começar grátis</button></div>
      <div class="price pro" data-reveal style="--d:.12s"><span class="pro-badge">${icon("star")} Pro</span><div class="amount">${esc(price.split("/")[0] || price)}<small>${price.includes("/") ? "/" + esc(price.split("/").slice(1).join("/")) : ""}</small></div><p class="muted">Cancele quando quiser</p>
        <ul>${["Tudo do plano grátis", "<b>CV + carta ilimitados</b>, sob medida para cada vaga", "<b>Piloto automático completo</b>: prepara e envia por e-mail todo dia", "Preparação em lote (várias vagas de uma vez)", "Treino de entrevista em todas as vagas", "Follow-up pronto em todas as candidaturas", "Suporte por e-mail"].map((x) => `<li>${icon("check")}<span>${x}</span></li>`).join("")}</ul>
        <button class="btn primary block lg" data-go="start">Testar grátis primeiro</button></div>
    </div>
    <p class="muted small center">Pagamento seguro pelo Stripe. Um mês costuma bastar para chegar às primeiras entrevistas.</p></section>

  <section class="lp-sec faq island" id="duvidas"><span class="eyebrow">Dúvidas</span><h2 class="lp-h2">Perguntas frequentes</h2>
    ${[["Preciso saber usar computador bem?", "Não. Você envia o seu CV atual (ou responde algumas perguntas) e o app guia cada passo, com um botão de \"próximo passo\" sempre à vista. Funciona no celular."],
      ["O JobPilot inventa experiência no meu CV?", "Nunca. Ele só escolhe, reorganiza e reescreve o que você contou. Quando a vaga pede algo que você não tem, ele mostra como \"faltando\" para você decidir."],
      ["Ele se candidata sozinho?", "Sim, nas vagas que pedem o CV por e-mail: o piloto envia sozinho, com o CV em PDF e a carta, e as respostas chegam no seu e-mail. No LinkedIn, Indeed e formulários de empresas, não: esses sites proíbem robôs e suspendem contas. Nesses, tudo fica pronto e você envia em 1 clique."],
      ["Funciona com Stamp 2?", "Sim. Você informa seu visto e o JobPilot prioriza vagas part-time compatíveis, coloca a linha certa de permissão de trabalho no CV e avisa sobre vagas que exigem outro visto."],
      ["O CV sai em inglês?", "Sim, em inglês irlandês/britânico e no formato que os recrutadores daqui esperam. O app em si é todo em português."],
      ["O que acontece quando acabam as candidaturas grátis?", "Você continua usando o perfil, a busca e o quadro de candidaturas de graça. Só a criação de novos CVs e cartas sob medida pede o Pro."],
      ["Posso cancelar?", "Sim, a qualquer momento, sem multa. Seus dados continuam disponíveis e você pode baixá-los ou apagá-los quando quiser."],
    ].map(([q, a], n) => `<details data-reveal style="--d:${n * 0.04}s"><summary>${q}</summary><p>${a}</p></details>`).join("")}</section>

  <section class="final island" data-reveal><h2>Sua próxima entrevista começa com <em class="s">um CV certo</em>.</h2><p>Leva 2 minutos para montar o perfil e ver o primeiro CV adaptado.</p>${cta}</section>

  <footer class="lp-foot"><a class="brand" href="#"><span class="mark">${icon("plane")}</span><span><b>JobPilot</b><small>Ireland</small></span></a>
    <span class="spacer"></span><a href="privacy.html">Privacidade e termos</a>${contactEmail ? `<a href="mailto:${esc(contactEmail)}">${esc(contactEmail)}</a>` : ""}<span class="muted">© ${new Date().getFullYear()} JobPilot Ireland</span></footer>
</div>`;
}
