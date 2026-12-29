// Áreas e cidades das páginas de vagas para buscadores (vagas/*.html, geradas no build por scripts/seo-pages.mjs).
// A página inicial (public/landing.js, SEO_LINKS) linka as de área e cidade: test/seo.test.js confere que batem.
// A área sai do TÍTULO da vaga: o setor do feed erra em hotelaria (gerente de empresa de tecnologia cai lá).
// Os endereços não mudam de um dia para o outro: em dia de poucas vagas a página continua, só sem indexar.

// Cargos de escritório e tecnologia que contêm palavras de áreas por hora ("Device Driver Engineer", "Data Cleaning").
const OFFICE = /\b(engineer|developer|software|data|devops|architect|scientist|counsel|director|vp|vice president|head of)\b/i;

// slug: endereço (vagas/<slug>.html). name: como aparece no texto ("Vagas de <name>"). q: o que o app busca.
export const AREAS = [
  { slug: "barista", name: "barista, café e catering", q: "barista", re: /\bbarista|\bcaf[eé]\b|\bcoffee\b|catering assistant|deli assistant/i, ex: OFFICE },
  { slug: "kitchen-porter", name: "kitchen porter", q: "kitchen porter", re: /kitchen porter|kitchen assistant|\bkp\b|dish ?wash|pot ?wash/i, ex: OFFICE },
  { slug: "chef-cozinha", name: "chef e cozinha", q: "chef", re: /\bchef\b|\bcooks?\b|\bcommis\b|chef de partie/i, ex: OFFICE },
  { slug: "garcom-bar", name: "garçom, bar e salão", q: "waiter", re: /\bwaiter|\bwaitress|waiting staff|front of house|bartender|bar staff|food (?:and|&) beverage|\bf&b\b|\bhost(?:ess)?\b|restaurant (?:assistant|team|supervisor)/i, ex: OFFICE },
  { slug: "limpeza", name: "limpeza e housekeeping", q: "cleaner", re: /\bclean(?:er|ers|ing operative|ing assistant)\b|housekeep|room attendant|janitor|caretaker|(?<!kitchen )\bporter\b/i, ex: OFFICE },
  { slug: "cuidador", name: "cuidador, saúde e creche", q: "healthcare assistant", re: /health ?care assistant|child ?care|creche|\bhca\b|\bcarers?\b|care assistant|care worker|support worker|social care|\bnurs(?:e|es|ing)\b/i, ex: /consultant|improvement|engineer|developer|data|software|director/i },
  { slug: "armazem-motorista", name: "armazém, fábrica e motorista", q: "warehouse", re: /warehouse|\bpicker|\bpacker|forklift|general operative|production operative|machine operator|\bdrivers?\b|delivery (?:driver|associate)|stock (?:assistant|controller)|logistics (?:operative|associate)/i, ex: OFFICE },
  { slug: "loja-varejo", name: "loja e varejo", q: "retail assistant", re: /\bretail\b|sales assistant|sales advisor|\bstore\b|\bshop\b|cashier|customer assistant|visual merchandis/i, ex: OFFICE },
  { slug: "atendimento", name: "atendimento ao cliente", q: "customer service", re: /customer (?:service|support|care|experience|success)|call cent(?:re|er)|contact cent(?:re|er)|help ?desk|service desk|guest (?:services|relations)|receptionist|front desk/i },
  { slug: "seguranca", name: "segurança", q: "security officer", re: /security (?:officer|guard|operative|supervisor)|door ?supervisor|\bsteward/i, ex: /information|cyber|chief|engineer|analyst/i },
  { slug: "contabilidade", name: "contabilidade e finanças", q: "accountant", re: /accountant|accounts (?:payable|receivable|assistant)|bookkeep|payroll|credit control|finance (?:assistant|analyst|associate)|\bauditor\b|audit (?:assistant|associate|senior)/i },
  { slug: "tecnologia", name: "tecnologia (TI)", q: "software engineer", sectors: ["tech"] },
];

// m: confere o campo location da vaga. As 4 primeiras também ganham página por área (vagas/<área>-<cidade>.html).
export const CITIES = [
  { slug: "dublin", name: "Dublin", m: /\b(dublin|swords|tallaght|blanchardstown|sandyford|clondalkin|lucan|d[uú]n laoghaire|malahide|balbriggan)\b/i },
  { slug: "cork", name: "Cork", m: /\bcork\b/i },
  { slug: "galway", name: "Galway", m: /\bgalway\b/i },
  { slug: "limerick", name: "Limerick", m: /\b(limerick|shannon)\b/i },
  { slug: "waterford", name: "Waterford", m: /\bwaterford\b/i },
  { slug: "kilkenny", name: "Kilkenny", m: /\bkilkenny\b/i },
  { slug: "sligo", name: "Sligo", m: /\bsligo\b/i },
  { slug: "kildare", name: "Kildare", m: /\b(kildare|naas|maynooth|leixlip|newbridge|celbridge)\b/i },
  { slug: "wexford", name: "Wexford", m: /\b(wexford|enniscorthy|gorey|new ross)\b/i },
  { slug: "athlone", name: "Athlone e Westmeath", m: /\b(athlone|mullingar|westmeath)\b/i },
  { slug: "drogheda-dundalk", name: "Drogheda e Dundalk", m: /\b(drogheda|dundalk|louth)\b/i },
];
export const COMBO_CITIES = 4;

export const inArea = (area, job) => (area.sectors ? area.sectors.includes(job.sector) : area.re.test(job.title || "") && !(area.ex && area.ex.test(job.title || "")));
export const inCity = (city, job) => city.m.test(job.location || "");
