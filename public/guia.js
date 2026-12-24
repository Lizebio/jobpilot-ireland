// Guia Irlanda: o básico para trabalhar na Irlanda, em português simples, sempre com o link da fonte oficial.
// Não é orientação jurídica nem de imigração. Valores que mudam todo ano levam o ano e "confira na fonte".
// Carregado só quando a pessoa abre #/guia ou o painel (import dinâmico).
import { esc, icon } from "./ui.js";

// Quando o texto foi escrito. Quem revisar contra as fontes atualiza esta data.
export const GUIA_DATA = "dez. 2026";

const SRC = {
  isd: ["irishimmigration.ie", "https://www.irishimmigration.ie/"],
  ci: ["citizensinformation.ie", "https://www.citizensinformation.ie/en/employment/"],
  ciMoney: ["citizensinformation.ie", "https://www.citizensinformation.ie/en/money-and-tax/"],
  ciHousing: ["citizensinformation.ie", "https://www.citizensinformation.ie/en/housing/"],
  welfare: ["mywelfare.ie", "https://www.mywelfare.ie/"],
  revenue: ["revenue.ie", "https://www.revenue.ie/"],
  wrc: ["workplacerelations.ie", "https://www.workplacerelations.ie/en/"],
  rtb: ["rtb.ie", "https://www.rtb.ie/"],
};

// Cada item: h (título), p (frases curtas), src (fonte oficial), visa (para quem é, opcional), yearly (valor muda todo ano).
export const GUIA = [
  { id: "stamps", t: "Vistos e stamps", ic: "globe", items: [
    { visa: ["stamp2"], h: "Stamp 2 (estudante)", p: ["Nas aulas: até 20 horas por semana.", "Nas férias: até 40 horas por semana. As férias são junho, julho, agosto e setembro, e de 15 de dezembro a 15 de janeiro.", "O curso precisa estar na lista de cursos aceitos (ILEP)."], src: SRC.isd },
    { visa: ["stamp1g"], h: "Stamp 1G (graduado)", p: ["Pode trabalhar em tempo integral, sem employment permit.", "Vale por um prazo limitado. Veja a data no seu IRP e planeje o próximo passo antes."], src: SRC.isd },
    { visa: ["stamp1"], h: "Stamp 1 (employment permit)", p: ["Você trabalha para a empresa que está no permit.", "Trocar de empresa costuma exigir um permit novo. Confira as regras antes de aceitar outra vaga."], src: SRC.isd },
    { visa: ["stamp4"], h: "Stamp 4", p: ["Pode trabalhar em qualquer emprego, sem permit."], src: SRC.isd },
    { visa: ["eu"], h: "Cidadão da UE (ex.: passaporte italiano ou português)", p: ["Pode morar e trabalhar sem permissão de trabalho.", "Não precisa de IRP. Leve o passaporte europeu quando a empresa pedir o right to work."], src: SRC.isd },
    { visa: ["stamp3"], h: "Stamp 3 (dependente)", p: ["Não permite trabalhar.", "Em alguns casos (ex.: parceiro com Critical Skills) dá para pedir outra permissão. Confira no site do ISD antes de se candidatar."], src: SRC.isd },
    { visa: ["needs_sponsorship"], h: "Employment permit", p: ["A empresa pede o permit por você. Os tipos mais comuns são Critical Skills e General Employment Permit.", "Cada tipo tem salário mínimo e lista de profissões próprios, que mudam com o tempo. Confira na fonte."], src: ["enterprise.gov.ie", "https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/"] },
    { h: "IRP (cartão de residência)", p: ["Quem não é da UE e fica mais de 90 dias registra a permissão e recebe o cartão IRP.", "Marque e renove pelo site do ISD. A taxa de registro tem sido €300; confira na fonte."], src: SRC.isd, yearly: true },
  ] },
  { id: "comecar", t: "Antes do primeiro salário", ic: "check", items: [
    { h: "PPS number", p: ["É o seu número para trabalho, impostos e serviços públicos.", "Peça no MyWelfare. Normalmente há um atendimento presencial com documento com foto e comprovante de endereço."], src: SRC.welfare },
    { h: "Registrar o emprego na Revenue", p: ["Com o PPS, entre no myAccount da Revenue e registre o novo emprego (Jobs and Pensions).", "Sem isso, a empresa desconta o imposto de emergência, bem mais alto. O que foi a mais volta depois, mas demora."], src: SRC.revenue },
    { h: "Conta no banco", p: ["O salário cai em conta com IBAN. Pela regra do SEPA, um IBAN de outro país da zona do euro deve ser aceito."], src: SRC.ciMoney },
  ] },
  { id: "salario", t: "Salário e contracheque", ic: "chart", items: [
    { h: "Salário mínimo", p: ["Em 2026 o salário mínimo nacional para adultos é €14,15 por hora.", "O valor muda quase todo 1º de janeiro. Confira na fonte."], src: SRC.ci, yearly: true },
    { h: "Contracheque (payslip)", p: ["A empresa tem que entregar um payslip a cada pagamento, com o valor bruto e cada desconto.", "Os descontos comuns são PAYE (imposto), USC e PRSI."], src: SRC.ci },
    { h: "Gorjetas", p: ["A empresa não pode usar gorjeta para completar o seu salário.", "Ela precisa informar como as gorjetas são divididas."], src: SRC.ci },
  ] },
  { id: "direitos", t: "Contrato e direitos", ic: "shield", items: [
    { h: "Contrato por escrito", p: ["Até 5 dias depois de começar, você recebe por escrito os pontos principais: nome das partes, endereço, duração, salário e horas esperadas.", "O resto das condições vem por escrito no primeiro mês."], src: SRC.ci },
    { h: "Descanso e pausas", p: ["11 horas seguidas de descanso a cada 24 horas.", "Pausa de 15 minutos depois de 4h30 de trabalho, e de 30 minutos depois de 6 horas (pode incluir a de 15)."], src: SRC.ci },
    { h: "Férias pagas", p: ["Tempo integral: 4 semanas de trabalho por ano.", "Meio período: em geral 8% das horas trabalhadas."], src: SRC.ci },
    { h: "Algo errado?", p: ["Converse primeiro com a empresa, por escrito.", "Se não resolver, a Workplace Relations Commission (WRC) recebe queixas e tem informação em linguagem simples."], src: SRC.wrc },
  ] },
  { id: "morar", t: "Aluguel", ic: "home", items: [
    { h: "Cuidado com golpe", p: ["Nunca pague depósito antes de ver o imóvel (ou uma chamada de vídeo ao vivo) e de saber quem é o dono.", "Peça recibo de tudo o que pagar."], src: SRC.ciHousing },
    { h: "Depósito e registro", p: ["Por lei, o depósito e o aluguel adiantado não passam de um mês de aluguel cada. Confira na fonte.", "O RTB registra os aluguéis e resolve disputas entre inquilino e dono."], src: SRC.rtb, yearly: true },
  ] },
];

const inHolidays = (d) => { const m = d.getMonth(), day = d.getDate(); return (m >= 5 && m <= 8) || (m === 11 && day >= 15) || (m === 0 && day <= 15); };
const fmt = (d) => d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");

// Dica curta para o painel, de acordo com o visto e a data. null quando não há nada útil a dizer.
export function guiaTip(visa, now = new Date()) {
  if (visa === "stamp2") {
    const y = now.getFullYear();
    if (inHolidays(now)) {
      const end = now.getMonth() >= 5 && now.getMonth() <= 8 ? new Date(y, 8, 30) : new Date(now.getMonth() === 11 ? y + 1 : y, 0, 15);
      return { t: "Férias do Stamp 2: até 40 horas por semana", d: `Vale até ${fmt(end)}. Depois volta o limite de 20 horas.` };
    }
    const next = now.getMonth() < 5 ? new Date(y, 5, 1) : new Date(y, 11, 15);
    return { t: "Stamp 2 nas aulas: até 20 horas por semana", d: `As próximas férias começam em ${fmt(next)}. Aí o limite sobe para 40 horas.` };
  }
  if (visa === "stamp3") return { t: "Stamp 3 não permite trabalhar", d: "Veja no guia o que conferir antes de se candidatar." };
  if (visa === "eu") return { t: "Com passaporte europeu você não precisa de permissão", d: "Nem de IRP. Antes do primeiro salário, peça o PPS." };
  return { t: "Primeiro emprego na Irlanda?", d: "PPS, registro na Revenue e salário mínimo: o básico em 2 minutos." };
}

// Página #/guia. O bloco do visto da pessoa vem primeiro. Os atalhos são botões (um link #guia-x trocaria a tela).
export function guiaHtml({ visa = "" } = {}) {
  const item = (x) => `<div class="gi"><h3>${esc(x.h)}</h3>${x.p.map((s) => `<p>${esc(s)}</p>`).join("")}
    <p class="tiny muted">Fonte: <a href="${esc(x.src[1])}" target="_blank" rel="noopener">${esc(x.src[0])}</a>${x.yearly ? " · valor que muda: confira na fonte" : ""}</p></div>`;
  const mine = GUIA[0].items.find((x) => x.visa?.includes(visa));
  const sec = (s) => {
    const items = s.items.filter((x) => !x.visa || s.id !== "stamps" || x !== mine);
    return `<section class="card guia-sec" id="guia-${s.id}"><h2>${icon(s.ic)} ${esc(s.t)}</h2>${items.map(item).join("")}</section>`;
  };
  return `<div class="pagehead"><div><span class="eyebrow">Guia Irlanda</span><h1 style="margin-top:6px">O básico para trabalhar na Irlanda.</h1>
      <p class="sub">Resumo em português, com o link oficial de cada assunto. Não é orientação jurídica. Texto de ${GUIA_DATA}: regras e valores mudam, confira sempre na fonte.</p></div></div>
    ${mine ? `<section class="card gold guia-sec" id="guia-seu"><span class="eyebrow">O seu caso</span>${item(mine)}</section>` : ""}
    <nav class="chiprow guia-nav" aria-label="Assuntos">${GUIA.map((s) => `<button type="button" class="chipbtn" data-guia="${s.id}">${esc(s.t)}</button>`).join("")}</nav>
    ${GUIA.map(sec).join("")}`;
}
