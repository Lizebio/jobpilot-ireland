// Listas de palavras e taxonomia de competências (dados puros, sem dependências).
// Usado pelo motor heurístico no servidor e no navegador: jobtext.js, heuristic.js, review.js, answers.js.

// ---------- Verbos de ação (presente → passado) ----------
export const VERBS = {
  achieve: "achieved", administer: "administered", advise: "advised", analyse: "analysed", answer: "answered", arrange: "arranged",
  assemble: "assembled", assess: "assessed", assist: "assisted", audit: "audited", automate: "automated", balance: "balanced",
  book: "booked", brief: "briefed", budget: "budgeted", build: "built", calculate: "calculated", check: "checked", clean: "cleaned",
  close: "closed", coach: "coached", collaborate: "collaborated", compile: "compiled", complete: "completed", configure: "configured",
  contribute: "contributed", cook: "cooked", coordinate: "coordinated", create: "created", cut: "cut", deliver: "delivered", deploy: "deployed",
  design: "designed", develop: "developed", diagnose: "diagnosed", document: "documented", draft: "drafted", drive: "drove", edit: "edited",
  ensure: "ensured", escalate: "escalated", establish: "established", evaluate: "evaluated", expand: "expanded", forecast: "forecast",
  greet: "greeted", grow: "grew", guide: "guided", handle: "handled", help: "helped", hire: "hired", identify: "identified",
  implement: "implemented", improve: "improved", increase: "increased", inspect: "inspected", install: "installed", introduce: "introduced",
  investigate: "investigated", label: "labelled", launch: "launched", lead: "led", load: "loaded", log: "logged", maintain: "maintained",
  manage: "managed", map: "mapped", mentor: "mentored", merge: "merged", migrate: "migrated", model: "modelled", monitor: "monitored",
  motivate: "motivated", negotiate: "negotiated", onboard: "onboarded", open: "opened", operate: "operated", order: "ordered",
  organise: "organised", oversee: "oversaw", pack: "packed", pick: "picked", plan: "planned", prepare: "prepared", present: "presented",
  prioritise: "prioritised", process: "processed", produce: "produced", promote: "promoted", provide: "provided", publish: "published",
  recommend: "recommended", reconcile: "reconciled", record: "recorded", recruit: "recruited", reduce: "reduced", redesign: "redesigned",
  refund: "refunded", replenish: "replenished", report: "reported", research: "researched", resolve: "resolved", respond: "responded",
  restock: "restocked", restructure: "restructured", review: "reviewed", run: "ran", save: "saved", schedule: "scheduled", sell: "sold",
  serve: "served", set: "set", ship: "shipped", simplify: "simplified", solve: "solved", sort: "sorted", source: "sourced",
  standardise: "standardised", stock: "stocked", streamline: "streamlined", supervise: "supervised", support: "supported", teach: "taught",
  test: "tested", track: "tracked", train: "trained", translate: "translated", troubleshoot: "troubleshot", update: "updated",
  upsell: "upsold", use: "used", verify: "verified", welcome: "welcomed", win: "won", write: "wrote", prepped: "prepped",
  // Trabalho prático (hotelaria, limpeza, varejo, armazém): "Making coffees…" → "Made coffees…".
  make: "made", take: "took", keep: "kept", receive: "received", refill: "refilled", unload: "unloaded", wash: "washed", fold: "folded",
  stack: "stacked", bake: "baked", pour: "poured", wrap: "wrapped", sweep: "swept", tidy: "tidied", vacuum: "vacuumed", scan: "scanned", mop: "mopped",
};
delete VERBS.prepped;
export const PAST_TO_PRESENT = Object.fromEntries(Object.entries(VERBS).map(([p, s]) => [s, p]));
export const WEAK_VERBS = new Set(["assisted", "assist", "helped", "help", "supported", "support", "participated", "worked", "did", "made", "was", "were", "used", "use"]);
// Verbos que também são substantivos comuns no começo de um item ("Process improvements…"): só mudamos o tempo com sinal claro.
export const NOUNISH = new Set(["process", "order", "report", "record", "review", "plan", "test", "research", "budget", "design", "model", "map",
  "label", "log", "source", "stock", "update", "use", "support", "document", "present", "schedule", "forecast", "help", "answer", "check",
  "book", "brief", "close", "cut", "set", "lead", "run", "pick", "pack", "load", "audit", "draft", "edit", "launch", "refund", "sort", "train", "track", "clean", "cook", "open", "ship", "win", "drive"]);
export const RESULT_WORDS = /\b(reduc|increas|cut|cutting|sav(ed|ing)|improv|grew|grow|won|promot|award|recogni[sz]ed|exceed|achiev)|from \d[\d,.]*\s*(%|h|days?|hours?)? to \d|\d\s*%/i;

// ---------- Clichês e marcas de texto "de IA" ----------
// [regex, severidade (high = bloqueia envio automático de carta/resposta), dica]
export const CLICHES = [
  [/\bpassionate( about)?\b/i, "med", "Mostre com um fato em vez de dizer"], [/\bhard[- ]?working\b/i, "med"], [/\bteam player\b/i, "med"],
  [/\bresults?[- ]driven\b/i, "med"], [/\bgo[- ]getter\b/i, "med"], [/\bself[- ]motivated\b/i, "low"], [/\bhighly motivated\b/i, "med"],
  [/\bmotivated individual\b/i, "med"], [/\bdetail[- ]oriented\b/i, "low"], [/\bdynamic\b/i, "low"], [/\bproactive\b/i, "low"],
  [/\b(fast|quick) learner\b/i, "med"], [/\bpeople person\b/i, "med"], [/\bthink(ing)? outside the box\b/i, "med"],
  [/\bstrong work ethic\b/i, "med"], [/\b(proven )?track record\b/i, "low"], [/\bsynerg(y|ies|ise)\b/i, "med"],
  [/\b(rock ?star|ninja|guru)\b/i, "high"], [/\bgo the extra mile\b/i, "med"], [/\bwear many hats\b/i, "med"],
  [/\bhit the ground running\b/i, "med"], [/\bbring to the table\b/i, "med"], [/\bexcellent communication skills\b/i, "low", "Prove: idiomas, clientes atendidos, apresentações"],
  [/\bto whom it may concern\b/i, "high", "Use “Dear Hiring Manager,”"], [/\bi am writing to (express|apply)\b/i, "med"],
  [/\b(i am|i'm) (so )?(excited|thrilled|delighted|eager) to (apply|submit)\b/i, "high"], [/\bperfect (candidate|fit)\b/i, "high"],
  [/\bi (truly |strongly )?believe (that )?i (would be|am) (a |an )?(great|ideal|perfect|strong|excellent)\b/i, "high"],
  [/\bat your (earliest )?convenience\b/i, "low"], [/\bthank you for your time and consideration\b/i, "low"],
  [/\bleverag(e|ed|es|ing)\b/i, "high", "use"], [/\butili[sz](e|ed|es|ing)\b/i, "med", "use"], [/\bspearhead(ed|ing|s)?\b/i, "high", "led"],
  [/\borchestrat(e|ed|ing)\b/i, "high"], [/\bfoster(ed|ing|s)?\b/i, "high"], [/\bhone[ds]?\b/i, "high"], [/\badept\b/i, "high"],
  [/\bseamless(ly)?\b/i, "high"], [/\brobust\b/i, "high"], [/\bcutting[- ]edge\b/i, "high"], [/\bever[- ]evolving\b/i, "high"],
  [/\b(fast-paced|dynamic) (world|landscape)\b/i, "med"], [/\blandscape\b/i, "high"], [/\btapestry\b/i, "high"],
  [/\bdelve\b/i, "high"], [/\bnavigat(e|ing) (the )?complexit/i, "high"], [/\bpivotal\b/i, "high"], [/\bmultifaceted\b/i, "high"],
  [/\bholistic\b/i, "high"], [/\bgame[- ]chang/i, "high"], [/\btestament to\b/i, "high"], [/\bunique blend\b/i, "high"],
  [/\binvaluable\b/i, "high"], [/\b(eager|excited) to contribute\b/i, "high"], [/\bmeaningful (impact|contribution)\b/i, "high"],
  [/\bimpactful\b/i, "high"], [/\belevat(e|ing)\b/i, "high"], [/\bembark\b/i, "high"], [/\bjourney\b/i, "med"],
  [/\b(resonates?|aligns?) (deeply |strongly )?with (me|my)\b/i, "high"], [/\bdeeply\b/i, "med"], [/\bgenuinely\b/i, "med"],
  [/(^|[.!?]\s+)(moreover|furthermore|additionally|in conclusion|ultimately),/i, "high"], [/\bnot only\b[^.]{0,60}\bbut also\b/i, "med"],
  [/\bin today's\b/i, "high"], [/\bi am confident that\b/i, "med"], [/\bthrive\b/i, "med"],
];

// ---------- Texto com "cara de IA" (além dos clichês acima) ----------
// [regex, severidade, troca segura (texto, função ou null = só avisa)]. Troca segura = o sentido não muda.
export const AI_STYLE = [
  [/\bspearhead(ed|ing|s)?\b/gi, "high", (m) => ({ spearhead: "lead", spearheads: "leads", spearheaded: "led", spearheading: "leading" })[m.toLowerCase()] || "led"],
  [/\bleverag(e|ed|es|ing)\b/gi, "high", (m) => ({ leverage: "use", leverages: "uses", leveraged: "used", leveraging: "using" })[m.toLowerCase()] || "used"],
  [/\butili[sz](e|ed|es|ing)\b/gi, "med", (m) => ({ e: "use", ed: "used", es: "uses", ing: "using" })[m.toLowerCase().replace(/^utili[sz]/, "")] || "use"],
  [/\bcollaborated cross-functionally with\b/gi, "high", "worked with"], [/\bcross-functionally\b/gi, "high", null],
  [/\bcultivat(ed|ing) (strong )?relationships\b/gi, "high", (m) => (/ing/i.test(m) ? "building relationships" : "built relationships")],
  [/\bcultivat(e|ed|es|ing)\b/gi, "high", null], [/\bbest[- ]in[- ]class\s*/gi, "high", ""], [/\bworld[- ]class\s*/gi, "high", ""],
  [/\bseamless(ly)?\s*/gi, "high", ""], [/\bcutting[- ]edge\s*/gi, "high", ""], [/\bstate[- ]of[- ]the[- ]art\s*/gi, "high", ""],
  [/\bin order to\b/gi, "low", "to"], [/\bon a daily basis\b/gi, "low", "daily"], [/\bon a weekly basis\b/gi, "low", "weekly"],
  [/\bresults?[- ](oriented|focused)\b/gi, "high", null], [/\bdetail[- ]driven\b/gi, "high", null], [/\bdata[- ]driven (insights?|decisions?|mindset|approach)\b/gi, "high", null],
  [/\b(customer|client|people)[- ]centric\b/gi, "high", null], [/\bproven (ability|experience|success|expertise)\b/gi, "high", null],
  [/\bexceptional (outcomes|results|service|customer|experiences?|value)\b/gi, "high", null], [/\bfast[- ]paced environments?\b/gi, "high", null],
  [/\bstrategic thinking\b/gi, "med", null], [/\b(a|my) passion for\b/gi, "high", null], [/\bempower(ed|ing|s)?\b/gi, "high", null],
  [/\bchampion(ed|ing|s)? (the|customer|client|change|initiatives?|feedback)\b/gi, "high", null], [/\btransformative\b/gi, "high", null],
  [/\bmeticulous(ly)?\b/gi, "high", null], [/\bunwavering\b/gi, "high", null], [/\bcommitment to excellence\b/gi, "high", null],
  [/\bdriv(e|es|ing|ed|en) (growth|results|success|impact|value|engagement|excellence|innovation)\b/gi, "high", null],
  [/\bdeliver(ed|ing|s)? (exceptional|outstanding|high-quality|superior)\b/gi, "high", null], [/\balign(s|ed)? (perfectly |closely )?with (your|the company's|my)\b/gi, "high", null],
  [/\bcontribute to (your|the) (team's |company's )?success\b/gi, "high", null], [/\bmake a (real |positive |meaningful )?difference\b/gi, "med", null],
  [/\bexcited (about|by) the (opportunity|prospect)\b/gi, "high", null], [/\bkeen eye for detail\b/gi, "med", null],
  [/\bplay(ed|s|ing)? a (key|pivotal|crucial|vital|instrumental) role\b/gi, "high", null], [/\binstrumental in\b/gi, "high", null],
  [/\b(crucial|paramount)\b/gi, "med", null], [/\bshowcas(e|ed|es|ing)\b/gi, "high", null], [/\bharness(ed|ing)?\b/gi, "high", null],
  [/\bunderscor(e|es|ed|ing)\b/gi, "high", null], [/\bboast(s|ed|ing)?\b/gi, "med", null], [/\bvalue[- ]add(ed)?\b/gi, "med", null],
  [/\bwide (range|array|variety) of\b/gi, "low", null], [/\bskill ?set\b/gi, "low", null], [/\bend[- ]to[- ]end (process|experience|journey|ownership)\b/gi, "med", null],
  [/\bstreamlin(e|ed|es|ing) (processes|workflows|operations)\b/gi, "med", null], [/\benhanc(e|ed|es|ing) (the )?(customer|client|user) experience\b/gi, "med", null],
  [/\bfacilitat(e|ed|es|ing) (seamless|effective|cross)/gi, "med", null], [/\bdedicated (professional|team player|individual)\b/gi, "med", null],
  [/\bdynamic (team|environment|professional|individual)\b/gi, "med", null], [/\bthrives? (in|on)\b/gi, "med", null], [/\bmyriad\b/gi, "high", null], [/\brealm\b/gi, "high", null],
];
// Final de frase com particípio ("…, ensuring X", "…, driving Y"): o ritmo mais comum de texto gerado por IA.
export const AI_TAIL = /,\s+(ensuring|driving|resulting in|leading to|enabling|fostering|empowering|streamlining|enhancing|contributing to|showcasing|demonstrating|highlighting|reflecting)\b/gi;

// ---------- Falsos cognatos e traduções literais (brasileiros) ----------
// [regex, substituto (texto, função ou null), explicação, autofix seguro?]
const swapAttend = (m) => m.replace(/attend(ed|ing)?/i, (v) => ({ attend: "serve", attended: "served", attending: "serving" })[v.toLowerCase()] || v);
export const FALSE_FRIENDS = [
  [/\bactually\b(?=\s+(i\s+)?(work|working|study|studying|live|living|am)\b)/i, "currently", "“Actually” = “na verdade”. Atualmente = “currently”.", true],
  [/\bactually\b/i, null, "“Actually” significa “na verdade”. Se quis dizer “atualmente”, use “currently”.", false],
  [/\bcostume\b/i, null, "“Costume” = fantasia. Hábito = “habit”.", false],
  [/\battend(ed|ing)? (the |our )?(customers?|clients?|guests?|public|people)\b/i, swapAttend, "“Attend” = comparecer. Atender cliente = “serve/assist customers”.", true],
  [/\battend(ed|ing)? (the )?(phone|calls?|telephone)\b/i, (m) => (/ed\b/i.test(m.split(" ")[0]) ? "answered calls" : "answer calls"), "Atender telefone = “answer calls”.", true],
  [/\bassist(ed)? (a |the |an )?(course|class|lecture|training|workshop)\b/i, (m) => m.replace(/assist(ed)?/i, (v) => (v.toLowerCase() === "assisted" ? "attended" : "attend")), "“Assist” = ajudar. Assistir a um curso = “attend”.", true],
  [/\breali[sz](ed|e|ing) (the |a |an )?(tasks?|activities|sales|projects?|services?|procedures?|audits?|inventory|stock)\b/i, null, "“Realize” = perceber. Realizar = “carry out / complete / do”.", false],
  [/\bpretend(ed|s)? to\b/i, (m) => m.replace(/pretend/i, "intend"), "“Pretend” = fingir. Pretender = “intend / plan”.", true],
  [/\bformation\b/i, "education", "“Formation” não é formação acadêmica: use “Education”.", true],
  [/\b(post|pos)[- ]?graduation\b/i, "postgraduate diploma", "Pós-graduação = “postgraduate diploma/certificate”.", false],
  [/\bgraduation in\b/i, "degree in", "Graduação = “bachelor's degree / degree in”.", true],
  [/\bsuperior (course|education|level|degree)\b/i, "degree", "Ensino superior = “degree / higher education”.", true],
  [/\bcollaborators\b/i, "team members", "Colaborador = “employee / team member”.", true],
  [/\bcollaborator\b/i, "team member", "Colaborador = “employee / team member”.", true],
  [/\beventually\b/i, "occasionally", "“Eventually” = no fim. Eventualmente = “occasionally”.", false],
  [/\bsensible\b/i, null, "“Sensible” = sensato. Sensível = “sensitive”.", false],
  [/\bpropaganda\b/i, "advertising", "Propaganda = “advertising”.", true],
  [/\bcell ?phones?\b/i, "mobile", "Na Irlanda: “mobile”.", true],
  [/\bsince (\d+|one|two|three|four|five|six|seven|eight|nine|ten) (years?|months?)\b/i, (m) => m.replace(/since/i, "for"), "Há 3 anos = “for 3 years”, não “since 3 years”.", true],
  [/\bmake (a |the )?(course|question|test|exam)\b/i, (m) => m.replace(/make/i, /question/i.test(m) ? "ask" : "take"), "Fazer curso/prova = “take a course/exam”. Fazer pergunta = “ask a question”.", true],
  [/\bproactivity\b/i, "initiative", "Proatividade = “initiative”.", true],
  [/\battendant\b/i, null, "“Atendente” de loja = “Sales Assistant / Customer Service Assistant”.", false],
  [/\bdata base\b/i, "database", "Banco de dados = “database”.", true],
  [/\br[ée]sum[ée]\b/i, "CV", "Na Irlanda use “CV”.", true],
];
export const UNCOUNTABLE = { informations: "information", knowledges: "knowledge", softwares: "software", feedbacks: "feedback",
  equipments: "equipment", advices: "advice", researches: "research", staffs: "staff", homeworks: "homework", furnitures: "furniture", evidences: "evidence" };
export const MISSPELL = { costumer: "customer", costumers: "customers", responsable: "responsible", experiance: "experience",
  sucess: "success", sucessful: "successful", managment: "management", enviroment: "environment", adress: "address",
  comunication: "communication", recieve: "receive", recieved: "received", atention: "attention", oportunity: "opportunity",
  profissional: "professional", tecnology: "technology", excelent: "excellent", accomodation: "accommodation",
  begginer: "beginner", fluente: "fluent", buget: "budget", inteligence: "intelligence", developement: "development",
  analist: "analyst", sistem: "system", proccess: "process", resposible: "responsible", organizated: "organised", sallary: "salary" };
export const LANG_CASE = ["english", "portuguese", "spanish", "french", "german", "italian", "dutch", "polish", "irish", "mandarin", "arabic", "russian", "japanese"];
// Grafia irlandesa/britânica.
export const UK = { organize: "organise", organized: "organised", organizing: "organising", organization: "organisation", organizations: "organisations",
  optimize: "optimise", optimized: "optimised", optimizing: "optimising", prioritize: "prioritise", prioritized: "prioritised", analyze: "analyse",
  analyzed: "analysed", analyzing: "analysing", standardize: "standardise", standardized: "standardised", specialize: "specialise", specialized: "specialised",
  recognize: "recognise", recognized: "recognised", minimize: "minimise", minimized: "minimised", maximize: "maximise", maximized: "maximised",
  summarize: "summarise", summarized: "summarised", utilize: "use", utilized: "used", utilizing: "using", center: "centre", centers: "centres",
  behavior: "behaviour", color: "colour", favorite: "favourite", labor: "labour", catalog: "catalogue", fulfill: "fulfil",
  enrollment: "enrolment", traveled: "travelled", traveling: "travelling", canceled: "cancelled", modeling: "modelling", labeled: "labelled",
  organizes: "organises", optimizes: "optimises", prioritizes: "prioritises", analyzes: "analyses", prioritizing: "prioritising", customize: "customise", customized: "customised",
  finalize: "finalise", finalized: "finalised", finalizing: "finalising", authorize: "authorise", authorized: "authorised", authorization: "authorisation",
  synchronize: "synchronise", synchronized: "synchronised", digitize: "digitise", digitized: "digitised", mobilize: "mobilise", mobilized: "mobilised",
  centralize: "centralise", centralized: "centralised", criticize: "criticise", apologize: "apologise", emphasize: "emphasise", emphasized: "emphasised",
  familiarize: "familiarise", familiarized: "familiarised", realize: "realise", realized: "realised", categorize: "categorise", categorized: "categorised",
  modernize: "modernise", modernized: "modernised", normalize: "normalise", normalized: "normalised", stabilize: "stabilise", stabilized: "stabilised",
  centered: "centred", meter: "metre", meters: "metres", liter: "litre", liters: "litres", theater: "theatre", honor: "honour", honored: "honoured",
  favor: "favour", favorable: "favourable", neighbor: "neighbour", neighborhood: "neighbourhood", humor: "humour", rumor: "rumour", harbor: "harbour",
  colors: "colours", behaviors: "behaviours", labeling: "labelling", modeled: "modelled", leveled: "levelled", fueled: "fuelled", counseling: "counselling",
  counselor: "counsellor", jewelry: "jewellery", defense: "defence", offense: "offence", license: "licence", practiced: "practised", practicing: "practising",
  program: "programme", programs: "programmes", gray: "grey", aluminum: "aluminium", cozy: "cosy", catalogs: "catalogues", dialog: "dialogue",
  fulfillment: "fulfilment", installment: "instalment", skillful: "skilful", judgment: "judgement", aging: "ageing", inquiry: "enquiry", inquiries: "enquiries",
  "cell phone": "mobile phone", "zip code": "postcode", "résumé": "CV", resume: "CV", vacation: "annual leave", "grade school": "primary school", "high school": "secondary school" };
// "program"/"license" são verbos e substantivos em inglês britânico ("computer program", "to license"); a troca só vale no contexto certo.
export const UK_CONTEXT = { program: /\b(training|graduate|apprenticeship|loyalty|volunteer|exchange|leadership|mentoring|degree|study|internship|onboarding|wellness|rewards?) program\b/i,
  programs: /\b(training|graduate|apprenticeship|loyalty|volunteer|exchange|leadership|mentoring|degree|study|internship|onboarding|wellness|rewards?) programs\b/i,
  license: /\b(driving|driver'?s|full|clean|forklift|security|psa|liquor|valid) license\b/i, resume: /\b(my|your|a|the|updated|send|attach(ed)?) resume\b/i, "résumé": /./, vacation: /\b(on|annual|paid) vacation\b/i };

// ---------- Português ----------
export const PT_WORDS = new Set(("que com para uma um não nao os na nas nos pelo pela pelos pelas também tambem foi sou tenho atendimento experiência experiencia " +
  "empresa clientes cliente vendas responsável responsavel atuei realizei trabalhei fiz ao à às é mais como por sobre entre atual anos meses curso " +
  "ensino completo cursando gestão gestao equipe atendente auxiliar estoque caixa loja garçom garçonete cozinha limpeza trabalho dos das " +
  "acostumada acostumado ritmo intenso conhecimento conhecimentos habilidades formação idiomas inglês português espanhol " +
  "atendia preparava fazia vendia trabalhava controlava organizava ajudava repunha abertura fechamento vitrine meta metas seguidos bati até dia dias " +
  "mercadorias produtos validade entregas região cerca pedidos funcionários colegas gerência gerenciei liderei coordenei desenvolvi criei participei " +
  "auxiliava auxiliei responsável pelo pela onde quando muito muita bem também ainda sempre nunca").split(" "));
// Terminações típicas do português (verbos no imperfeito/pretérito e substantivos), com tamanho mínimo para não pegar inglês ("Java").
const PT_MORPH = /^[a-zà-ú]{3,}(ava|avam|ávamos|ei|ou|ção|ções|mente|ando|endo|indo|agem)$/;
const EN_OK = new Set(["java", "lava", "nevada", "guava", "about", "thou", "sei", "rei", "sushi", "tempo", "commando", "legendo", "message", "passage", "package", "usage", "language", "manage", "village", "image", "stage", "page", "storage", "percentage", "coverage", "average", "mileage", "garage", "voltage", "leverage", "luggage", "baggage", "advantage", "heritage", "dosage", "postage", "cottage", "damage", "engage", "teenage", "voyage"]);
const PT_OK = new Set(["são", "josé", "café", "joão", "conceição", "antônio", "paulo", "maría", "garcía", "lópez", "méxico", "bogotá", "zürich"]);
// "da/de/do/das/dos/e" entre palavras com maiúscula é nome próprio ("Moreira dos Anjos", "Banco do Brasil"), não frase.
const NAME_PARTICLE = /(?<=\p{Lu}[\p{L}'’.-]*\s+)(?:da|de|do|das|dos|e|di|del)(?=\s+\p{Lu})/gu;
export function ptRatio(s) {
  s = String(s || "").replace(NAME_PARTICLE, " ");
  const w = String(s || "").toLowerCase().replace(/(https?:\/\/|www\.)\S+|\S+\.(com|ie|org|net|io|co)\b\S*/g, " ").match(/[a-zà-ú]+/g) || [];
  if (!w.length) return 0;
  const hits = w.filter((x) => PT_WORDS.has(x)).length + 0.5 * w.filter((x) => /[ãõçâêôáéíóú]/.test(x) && !PT_OK.has(x) && !PT_WORDS.has(x)).length
    + 0.6 * w.filter((x) => x.length >= 5 && !PT_WORDS.has(x) && !EN_OK.has(x) && !/[ãõçâêôáéíóú]/.test(x) && PT_MORPH.test(x)).length
    + (String(s).match(/(^|\s)e\s(?=[a-zà-ú])/gi) || []).length;
  return hits / w.length;
}
export const isPortuguese = (s) => {
  const r = ptRatio(s), n = String(s || "").split(/\s+/).filter(Boolean).length;
  return r >= 0.18 || (r >= 0.1 && n <= 6) || (n <= 3 && PT_TITLES.some(([re]) => re.test(String(s).trim())));
};
export const PT_TITLES = [
  [/^atendente( de loja| de balc[ãa]o)?$/i, ["Sales Assistant", "Customer Service Assistant"]],
  [/^atendente de (telemarketing|call ?center|sac)$/i, ["Call Centre Agent", "Customer Service Representative"]],
  [/^(operador(a)? de )?caixa$/i, ["Cashier", "Checkout Operator"]], [/^vendedor(a)?$/i, ["Sales Assistant", "Sales Associate"]],
  [/^gar[çc]o(m|nete)$/i, ["Waiter/Waitress", "Server"]], [/^cozinheir[oa]$/i, ["Cook", "Chef"]],
  [/^auxiliar de cozinha$/i, ["Kitchen Assistant", "Kitchen Porter"]], [/^copeir[oa]$/i, ["Kitchen Porter"]],
  [/^recepcionista$/i, ["Receptionist"]], [/^camareir[oa]$/i, ["Room Attendant", "Housekeeper"]],
  [/^(faxineir[oa]|auxiliar de limpeza)$/i, ["Cleaner", "Cleaning Operative"]], [/^bab[áa]$/i, ["Childminder", "Nanny"]],
  [/^cuidador(a)?( de idosos)?$/i, ["Care Assistant", "Carer"]], [/^t[ée]cnic[oa] de enfermagem$/i, ["Nursing Technician (Healthcare Assistant equivalent)"]],
  [/^enfermeir[oa]$/i, ["Nurse"]], [/^motorista$/i, ["Driver"]], [/^entregador(a)?$/i, ["Delivery Driver", "Courier"]],
  [/^estoquista$/i, ["Stock Assistant", "Warehouse Operative"]], [/^repositor(a)?$/i, ["Replenishment Assistant", "Shelf Stacker"]],
  [/^(auxiliar|assistente) administrativ[oa]$/i, ["Administrative Assistant"]], [/^auxiliar cont[áa]bil$/i, ["Accounts Assistant"]],
  [/^contador(a)?$/i, ["Accountant"]], [/^est[áa]gi[áa]ri[oa]\b/i, ["Intern"]], [/^jovem aprendiz$/i, ["Apprentice"]],
  [/^gerente( de (loja|vendas))?$/i, ["Manager", "Store Manager"]], [/^coordenador(a)?\b/i, ["Coordinator"]], [/^analista\b/i, ["Analyst"]],
  [/^(desenvolvedor(a)?|programador(a)?)\b/i, ["Developer", "Software Developer"]], [/^engenheir[oa]\b/i, ["Engineer"]],
  [/^professor(a)?$/i, ["Teacher"]], [/^promotor(a)? de vendas$/i, ["Brand Ambassador", "Promoter"]], [/^(aut[ôo]nom[oa]|mei)$/i, ["Self-employed"]],
  [/^manicure$/i, ["Nail Technician"]], [/^cabeleireir[oa]$/i, ["Hairdresser"]], [/^pedreiro$/i, ["General Operative (Construction)"]],
  [/^eletricista$/i, ["Electrician"]], [/^porteiro$/i, ["Concierge", "Doorman"]],
];
export const PT_DEGREES = [
  [/^(bacharelado|bacharel|gradua[çc][ãa]o)( em)?\b/i, "Bachelor's degree in"], [/^licenciatura( em)?\b/i, "Bachelor's degree (teaching) in"],
  [/^tecn[óo]logo( em)?\b/i, "Higher technical degree in"], [/^(p[óo]s[- ]gradua[çc][ãa]o|especializa[çc][ãa]o)( em)?\b/i, "Postgraduate diploma in"],
  [/^mestrado( em)?\b/i, "Master's degree in"], [/^doutorado( em)?\b/i, "PhD in"], [/^t[ée]cnico em\b/i, "Technical diploma in"],
  [/^ensino m[ée]dio\b.*/i, "Secondary school (Leaving Certificate equivalent)"], [/^curso de ingl[êe]s\b/i, "English language course"],
];
// Área do curso em português → inglês ("Técnico em Enfermagem" → "Technical diploma in Nursing").
export const PT_FIELDS = { enfermagem: "Nursing", administração: "Business Administration", administracao: "Business Administration", contabilidade: "Accounting",
  "ciências contábeis": "Accounting", "ciencias contabeis": "Accounting", economia: "Economics", direito: "Law", "recursos humanos": "Human Resources", logística: "Logistics", logistica: "Logistics",
  informática: "IT", informatica: "IT", "análise e desenvolvimento de sistemas": "Systems Analysis and Development", "ciência da computação": "Computer Science", "ciencia da computacao": "Computer Science",
  "sistemas de informação": "Information Systems", gastronomia: "Culinary Arts", nutrição: "Nutrition", nutricao: "Nutrition", turismo: "Tourism", hotelaria: "Hospitality Management",
  "segurança do trabalho": "Occupational Health and Safety", "seguranca do trabalho": "Occupational Health and Safety", marketing: "Marketing", publicidade: "Advertising",
  "publicidade e propaganda": "Advertising", jornalismo: "Journalism", pedagogia: "Education", psicologia: "Psychology", fisioterapia: "Physiotherapy", farmácia: "Pharmacy", farmacia: "Pharmacy",
  "engenharia civil": "Civil Engineering", "engenharia mecânica": "Mechanical Engineering", "engenharia elétrica": "Electrical Engineering", "engenharia de produção": "Production Engineering",
  "comércio exterior": "International Trade", "gestão comercial": "Sales Management", "gestão de recursos humanos": "Human Resources Management", eletrotécnica: "Electrical Technology",
  mecânica: "Mechanics", "estética": "Beauty Therapy", "radiologia": "Radiography", "análises clínicas": "Clinical Analysis", design: "Design", "design gráfico": "Graphic Design", arquitetura: "Architecture" };
// Competências comuns escritas em português → inglês (importação de CV).
export const PT_SKILLS = { "atendimento ao cliente": "Customer service", atendimento: "Customer service", "atendimento ao público": "Customer service", caixa: "Cash handling",
  "operação de caixa": "Cash handling", "operador de caixa": "Cash handling", barista: "Barista", "trabalho em equipe": "Teamwork", "trabalho em equipa": "Teamwork",
  "organização": "Organisation", organizacao: "Organisation", vendas: "Sales", limpeza: "Cleaning", estoque: "Stock control", "controle de estoque": "Stock control",
  "reposição": "Replenishment", "reposição de mercadorias": "Replenishment", cozinha: "Kitchen work", "liderança": "Team leadership", "comunicação": "Communication",
  pontualidade: "Punctuality", "pacote office": "Microsoft Office", "informática": "IT skills", "recepção": "Reception", "proatividade": "Initiative",
  "resolução de problemas": "Problem solving", "negociação": "Negotiation", "gestão de equipe": "Team leadership", "gestão de pessoas": "Team leadership",
  "excel avançado": "Excel (advanced)", "manipulação de alimentos": "Food hygiene", "latte art": "Latte art", "café espresso": "Espresso", "direção": "Driving" };
export const PT_MONTHS = { jan: "Jan", fev: "Feb", mar: "Mar", abr: "Apr", mai: "May", jun: "Jun", jul: "Jul", ago: "Aug", set: "Sep", out: "Oct", nov: "Nov", dez: "Dec" };
export const LANG_PT = { "inglês": "English", ingles: "English", "português": "Portuguese", portugues: "Portuguese", espanhol: "Spanish", "francês": "French",
  frances: "French", "alemão": "German", alemao: "German", italiano: "Italian", "holandês": "Dutch", "japonês": "Japanese", "mandarim": "Mandarin", russo: "Russian" };
export const LEVEL_PT = { nativo: "Native", nativa: "Native", fluente: "Fluent", "avançado": "Advanced", avancado: "Advanced", "intermediário": "Intermediate",
  intermediario: "Intermediate", "básico": "Basic", basico: "Basic", "língua materna": "Native" };

// ---------- Taxonomia de competências ----------
// [id, rótulo, frase (para usar dentro de uma frase), tipo, famílias, sinônimos (regex, EN+PT), opções]
// tipo: tool | domain | cert | soft | lang.  opções: { guard: regex que anula o achado (±50 caracteres), near: regex que precisa aparecer perto }
const T = [
  ["customer_success", "Customer Success", "customer success", "domain", "cs", ["customer success", "client success"]],
  ["account_management", "Account management", "account management", "domain", "cs,sales", ["account management", "account manager", "portfolio of (\\d+ )?(\\w+ )?(clients|accounts|customers)", "key accounts?"]],
  ["zendesk", "Zendesk", "Zendesk", "tool", "support,cs", ["zendesk"]],
  ["salesforce", "Salesforce", "Salesforce", "tool", "support,sales,cs", ["salesforce", "sfdc"], { guard: /(part of|acquired by|now part of|owned by|together with|join|at|by) salesforce|salesforce (is|will|believes|employment)/i }],
  ["hubspot", "HubSpot", "HubSpot", "tool", "sales,marketing,cs", ["hubspot"]],
  ["crm", "CRM", "CRM systems", "tool", "support,sales,cs,retail", ["crm", "crms", "crm systems?", "customer relationship management"], { guard: /#1 (ai )?crm|crm (company|leader)/i }],
  ["ticketing", "Ticketing systems", "ticketing systems", "tool", "support", ["ticketing( systems?)?", "freshdesk", "servicenow", "jira service( management| desk)?", "help ?desk software", "tickets?"], { guard: /(event|concert|airline|train) tickets?/i }],
  ["saas", "SaaS", "SaaS", "domain", "support,cs,sales", ["saas", "software as a service", "b2b software", "subscription software"]],
  ["onboarding", "Customer onboarding", "customer onboarding", "domain", "cs,support", ["(customer |client )?onboarding", "(customer|client) implementations?", "go-live", "time-to-live", "time to value"], { guard: /onboarding (programme|program|process|period|plan|buddy)|(comprehensive|structured|thorough|full|paid) onboarding|employee onboarding|onboarding (of )?new (hires|starters|employees|staff)/i }],
  ["adoption", "Product adoption", "product adoption", "domain", "cs", ["(product )?adoption", "product usage", "usage metrics", "health scores?", "health signals"]],
  ["retention", "Customer retention", "customer retention", "domain", "cs,sales", ["retention", "churn", "renewals?"]],
  ["expansion", "Upselling and expansion", "upselling and expansion", "domain", "cs,sales", ["upsell(ing)?", "cross-sell(ing)?", "expansion", "account growth"]],
  ["qbr", "Business reviews", "business reviews", "domain", "cs", ["qbrs?", "ebrs?", "business reviews?"]],
  ["csat", "CSAT / NPS", "customer satisfaction (CSAT/NPS)", "domain", "support,cs", ["csat", "nps", "customer satisfaction", "satisfaction scores?"]],
  ["escalations", "Escalation handling", "handling escalations", "domain", "support,cs", ["escalations?", "escalated"]],
  ["kb", "Knowledge base", "knowledge-base content", "domain", "support", ["knowledge base", "help[- ]cent(re|er)( articles)?", "help articles?", "self-serve content"]],
  ["sla", "SLAs", "SLAs", "domain", "support,ops", ["slas?", "service level agreements?"]],
  ["stakeholder", "Stakeholder management", "stakeholder management", "domain", "cs,ops,office", ["stakeholders?( management)?", "cross-functional"]],
  ["workshops", "Workshops and training", "running workshops", "domain", "cs,office", ["workshops?", "webinars?", "training sessions"]],
  ["api", "APIs", "APIs", "tool", "tech,support", ["apis?", "api integrations?", "webhooks?"]],
  ["integrations", "Integrations", "integrations", "domain", "tech,support,cs", ["integrations?"]],
  ["sql", "SQL", "SQL", "tool", "data,ops,support,tech", ["sql", "t-sql", "pl/sql", "bigquery"]],
  ["postgresql", "PostgreSQL", "PostgreSQL", "tool", "tech,data", ["postgres(ql)?"]],
  ["mysql", "MySQL", "MySQL", "tool", "tech,data", ["mysql"]],
  ["excel", "Excel", "Excel", "tool", "office,data,ops,finance,support", ["ms excel", "microsoft excel", "excel", "spreadsheets?", "google sheets", "planilhas?"], { guard: /\bexcel(s|led)? (in|at)\b/i }],
  ["powerbi", "Power BI", "Power BI", "tool", "data,ops", ["power ?bi"]],
  ["tableau", "Tableau", "Tableau", "tool", "data", ["tableau"]],
  ["looker", "Looker", "Looker", "tool", "data", ["looker( studio)?"]],
  ["python", "Python", "Python", "tool", "tech,data", ["python"]],
  ["pandas", "pandas", "pandas", "tool", "data", ["pandas"]],
  ["javascript", "JavaScript", "JavaScript", "tool", "tech", ["javascript", "js", "es6"]],
  ["typescript", "TypeScript", "TypeScript", "tool", "tech", ["typescript"]],
  ["react", "React", "React", "tool", "tech", ["react(\\.js|js)?"], { guard: /react (to|quickly|fast|calmly)/i }],
  ["angular", "Angular", "Angular", "tool", "tech", ["angular(js)?"]],
  ["vue", "Vue", "Vue", "tool", "tech", ["vue(\\.js)?"]],
  ["nodejs", "Node.js", "Node.js", "tool", "tech", ["node\\.?js", "node"]],
  ["express", "Express.js", "Express.js", "tool", "tech", ["express\\.js", "expressjs"]],
  ["nextjs", "Next.js", "Next.js", "tool", "tech", ["next\\.?js"]],
  ["django", "Django", "Django", "tool", "tech", ["django"]], ["flask", "Flask", "Flask", "tool", "tech", ["flask"]], ["fastapi", "FastAPI", "FastAPI", "tool", "tech", ["fastapi"]],
  ["java", "Java", "Java", "tool", "tech", ["java"]], ["spring", "Spring", "Spring", "tool", "tech", ["spring boot", "spring framework"]],
  ["kotlin", "Kotlin", "Kotlin", "tool", "tech", ["kotlin"]], ["csharp", "C#", "C#", "tool", "tech", ["c#"]], ["dotnet", ".NET", ".NET", "tool", "tech", ["\\.net", "asp\\.net"]],
  ["golang", "Go", "Go", "tool", "tech", ["golang", "go"], { near: /python|java\b|ruby|php|javascript|rust|c\+\+|kotlin|typescript|golang|programming|scripting/i, guard: /\bgo (the extra|above|beyond|live|to|through|out|back|ahead|further|hand)\b/i }],
  ["rust", "Rust", "Rust", "tool", "tech", ["rust"], { near: /programming|language|python|c\+\+|golang|systems/i }],
  ["php", "PHP", "PHP", "tool", "tech", ["php"]], ["laravel", "Laravel", "Laravel", "tool", "tech", ["laravel"]],
  ["ruby", "Ruby", "Ruby", "tool", "tech", ["ruby", "ruby on rails", "rails"]], ["swift", "Swift", "Swift", "tool", "tech", ["swift"], { near: /ios|xcode|apple|mobile|programming|kotlin/i }],
  ["ios", "iOS", "iOS", "tool", "tech", ["ios"]], ["android", "Android", "Android", "tool", "tech", ["android"]], ["flutter", "Flutter", "Flutter", "tool", "tech", ["flutter"]],
  ["mongodb", "MongoDB", "MongoDB", "tool", "tech", ["mongo(db)?"]], ["redis", "Redis", "Redis", "tool", "tech", ["redis"]],
  ["elasticsearch", "Elasticsearch", "Elasticsearch", "tool", "tech", ["elasticsearch"]], ["graphql", "GraphQL", "GraphQL", "tool", "tech", ["graphql"]],
  ["rest", "REST APIs", "REST APIs", "tool", "tech", ["rest(ful)? apis?", "restful"]], ["microservices", "Microservices", "microservices", "tool", "tech", ["micro-?services"]],
  ["kafka", "Kafka", "Kafka", "tool", "tech", ["kafka"]], ["rabbitmq", "RabbitMQ", "RabbitMQ", "tool", "tech", ["rabbitmq"]],
  ["aws", "AWS", "AWS", "tool", "tech", ["aws", "amazon web services"]], ["azure", "Azure", "Azure", "tool", "tech", ["azure"]], ["gcp", "GCP", "Google Cloud", "tool", "tech", ["gcp", "google cloud( platform)?"]],
  ["docker", "Docker", "Docker", "tool", "tech", ["docker", "containeri[sz]ation"]], ["kubernetes", "Kubernetes", "Kubernetes", "tool", "tech", ["kubernetes", "k8s"]],
  ["terraform", "Terraform", "Terraform", "tool", "tech", ["terraform"]], ["cicd", "CI/CD", "CI/CD", "tool", "tech", ["ci/cd", "continuous integration", "github actions", "jenkins", "gitlab ci"]],
  ["linux", "Linux", "Linux", "tool", "tech", ["linux"]], ["git", "Git", "Git", "tool", "tech", ["git"]], ["devops", "DevOps", "DevOps", "domain", "tech", ["devops"]],
  ["ml", "Machine learning", "machine learning", "domain", "tech,data", ["machine learning", "deep learning", "ml"]],
  ["spark", "Spark", "Spark", "tool", "data", ["spark"], { near: /data|hadoop|databricks|scala|pyspark|python|sql/i }], ["airflow", "Airflow", "Airflow", "tool", "data", ["airflow"]],
  ["dbt", "dbt", "dbt", "tool", "data", ["dbt"]], ["snowflake", "Snowflake", "Snowflake", "tool", "data", ["snowflake"]], ["etl", "ETL", "ETL", "tool", "data", ["etl", "elt"]],
  ["figma", "Figma", "Figma", "tool", "marketing,tech", ["figma"]], ["ux", "UX", "UX design", "domain", "marketing,tech", ["ux", "user experience design"]],
  ["seo", "SEO", "SEO", "domain", "marketing", ["seo", "search engine optimi[sz]ation"]], ["ga", "Google Analytics", "Google Analytics", "tool", "marketing", ["google analytics", "ga4"]],
  ["social_media", "Social media", "social media", "domain", "marketing", ["social media", "instagram", "tiktok", "facebook ads", "meta ads"]],
  ["content", "Content writing", "content writing", "domain", "marketing", ["content (writing|creation|marketing)", "copywriting", "blog posts?"]],
  ["sap", "SAP", "SAP", "tool", "finance,ops", ["sap"]], ["jira", "Jira", "Jira", "tool", "tech,ops", ["jira"]],
  ["agile", "Agile / Scrum", "Agile ways of working", "domain", "tech,ops", ["agile", "scrum", "kanban", "sprints?"]],
  ["testing", "Testing / QA", "testing", "domain", "tech", ["testing", "quality assurance", "selenium", "cypress", "jest", "unit tests?", "test automation"]],
  ["cybersecurity", "Cybersecurity", "cybersecurity", "domain", "tech", ["cyber ?security", "information security", "infosec"]],
  ["networking", "Networking", "networking", "domain", "tech", ["networking", "cisco", "tcp/ip"], { guard: /networking (events?|opportunit|drinks)/i }],
  ["itil", "ITIL", "ITIL", "cert", "tech,support", ["itil"]],
  ["it_support", "IT support", "IT support", "domain", "support,tech", ["it support", "service desk", "help ?desk", "desktop support", "it operations"]],
  ["cloud", "Cloud", "cloud platforms", "domain", "tech", ["cloud (platforms?|infrastructure|computing|services)"]],
  ["scripting", "Scripting", "scripting", "domain", "tech", ["scripting( languages?)?", "bash", "powershell"]],
  ["ai_tools", "AI tools", "AI tools", "domain", "tech,cs,support", ["generative ai", "chatbots?", "ai agents?", "ai tools", "llms?", "chatgpt"]],
  // Atendimento, varejo, hotelaria e serviços
  ["customer_service", "Customer service", "customer service", "domain", "support,retail,hosp_front,office", ["customer service", "customer care", "customer[- ]focused", "customer[- ]facing", "serv(e|ed|ing) (\\d+\\+? )?(customers|guests|clients)", "atendimento( ao cliente)?", "assist(ing)? customers"]],
  ["cash", "Cash handling", "cash handling", "domain", "retail,hosp_front", ["cash handling", "cash registers?", "tills?", "till use", "point of sale", "pos", "taking payments", "payments", "card payments", "cashier", "caixa"], { guard: /payments? (platform|infrastructure|compan|industry|solutions|processing|products?|team|partners?)|(global|online|digital|embedded) payments/i }],
  ["stock", "Stock and replenishment", "stock control and replenishment", "domain", "retail,logistics,hosp_front,kitchen", ["stock( control| rotation| take| room)?", "replenish(ing|ment)?", "restock(ing)?", "inventory", "estoque", "receiving (goods|deliveries)", "unpacking"], { guard: /stock (options|exchange|units|awards|grants)|equity|in stock|inventory of (our|the) (apis|systems)/i }],
  ["visual_merch", "Visual merchandising", "visual merchandising", "domain", "retail", ["visual merchandising", "window displays?", "planograms?", "merchandising"]],
  ["retail_sales", "Retail sales", "selling to customers", "domain", "retail", ["sales targets?", "selling", "vendas", "upsell(ing)? (products|items)"]],
  ["food_safety", "Food safety (HACCP)", "food safety (HACCP)", "cert", "hosp_front,kitchen,care", ["haccp", "food safety", "food hygiene", "allergens?", "manipula[çc][ãa]o de alimentos", "seguran[çc]a alimentar"]],
  ["barista", "Barista", "barista work", "domain", "hosp_front", ["barista", "espresso", "latte art", "coffee making", "specialty coffee"]],
  ["food_prep", "Food preparation", "food preparation", "domain", "kitchen,hosp_front", ["food prep(aration)?", "mise en place", "prep(ping)? (food|ingredients)", "sandwich(es)? making"]],
  ["kitchen", "Kitchen work", "kitchen work", "domain", "kitchen", ["kitchen", "commis", "line cook", "cozinha", "dishwash(ing|er)", "kitchen porter"]],
  ["front_of_house", "Front of house", "front-of-house service", "domain", "hosp_front", ["front of house", "foh", "table service", "waiting tables", "floor staff", "food service"]],
  ["bar", "Bar service", "bar service", "domain", "hosp_front", ["bar (staff|service|work)", "bartend(ing|er)", "cocktails?", "cellar"]],
  ["hospitality", "Hospitality", "hospitality experience", "domain", "hosp_front,kitchen", ["hospitality", "hotels?", "restaurants?", "caf[eé]s?", "catering", "cafeterias?", "padaria", "bakery", "coffee shop"], { guard: /hospitality (benefits|budget)/i }],
  ["retail", "Retail", "retail experience", "domain", "retail", ["retail", "shop floor", "loja", "supermarkets?", "stores?", "shops?"], { guard: /(store|stores) (data|files|information|credentials)|app store|play store|data ?store/i }],
  ["cleaning", "Cleaning", "cleaning", "domain", "cleaning,hosp_front,kitchen", ["cleaning", "cleaner", "housekeeping", "limpeza", "saniti[sz](e|ing)", "janitorial", "clean (and|&) tidy"]],
  ["manual_handling", "Manual Handling", "Manual Handling", "cert", "logistics,retail,care,cleaning,kitchen", ["manual handling"]],
  ["forklift", "Forklift licence", "a forklift licence", "cert", "logistics", ["forklift", "reach truck", "pallet truck", "empilhadeira"]],
  ["warehouse", "Warehouse work", "warehouse work", "domain", "logistics", ["warehouse", "picking", "packing", "despatch", "dispatch", "armaz[eé]m"], { guard: /data ?warehous/i }],
  ["delivery", "Delivery driving", "delivery driving", "domain", "logistics", ["delivery driv(er|ing)", "courier", "multi-drop", "entregador", "van driv(er|ing)", "deliver(ed|ing)? (\\d[\\d-]* )?parcels", "delivery routes?"]],
  ["safe_pass", "Safe Pass", "Safe Pass", "cert", "construction", ["safe pass"]],
  ["garda_vetting", "Garda vetting", "Garda vetting", "cert", "care,childcare,security", ["garda vett(ing|ed)"]],
  ["qqi", "QQI qualification", "a QQI qualification", "cert", "care,childcare", ["qqi( level \\d+)?", "fetac"]],
  ["first_aid", "First Aid", "First Aid", "cert", "care,childcare,security,hosp_front", ["first aid"]],
  ["personal_care", "Personal care", "personal care", "domain", "care", ["personal care", "patient care", "elderly care", "cuidador(a)?", "activities of daily living"]],
  ["dementia_care", "Dementia care", "dementia care", "domain", "care", ["dementia( care)?", "alzheimer'?s"]],
  ["moving_handling", "Moving and handling", "moving and handling", "domain", "care", ["(patient |people |safe )?moving and handling", "hoists?", "slide sheets?"]],
  ["care_records", "Care records", "care records", "domain", "care", ["care (notes|plans?|records|documentation)", "fluid (charts?|balance)", "nursing notes"]],
  ["infection_control", "Infection prevention and control", "infection prevention and control", "domain", "care,cleaning", ["infection (prevention|control)", "hand hygiene"]],
  ["safeguarding", "Safeguarding", "safeguarding", "domain", "care,childcare", ["safeguarding", "children first"]],
  ["childcare", "Childcare", "childcare", "domain", "childcare", ["childcare", "early years", "creche", "bab[áa]", "nanny", "childminding"]],
  ["driving", "Full driving licence", "a full driving licence", "cert", "logistics,care,sales", ["(full |clean )?driving licen[cs]e", "full clean licen[cs]e", "carteira de motorista", "driver'?s licen[cs]e", "car drivers?(?= (is |are )?(preferred|essential|required|desirable|an advantage))"], { guard: /no driving licen[cs]e (is )?(required|needed)/i }],
  ["psa", "PSA licence", "a PSA licence", "cert", "security", ["psa licen[cs]e"]],
  ["security_officer", "Security", "security work", "domain", "security", ["security officer", "security guard", "cctv", "access control", "patrols?"]],
  ["admin", "Administration", "office administration", "domain", "office", ["administration", "admin", "data entry", "filing", "diary management", "minute taking", "scheduling"], { guard: /admin (rights|panel|console|privileges)/i }],
  ["reception", "Reception", "reception work", "domain", "office,hosp_front", ["reception(ist)?", "front desk", "switchboard", "recepcionista"]],
  ["bookkeeping", "Bookkeeping", "bookkeeping", "domain", "finance", ["bookkeeping", "accounts payable", "accounts receivable", "reconciliations?", "invoic(es|ing)"]],
  ["payroll", "Payroll", "payroll", "domain", "finance,office", ["payroll"]],
  ["accounting", "Accounting", "accounting", "domain", "finance", ["accounting", "accountancy", "acca", "cpa", "aca", "financial statements", "month[- ]end"]],
  ["xero", "Xero / Sage / QuickBooks", "Xero, Sage or QuickBooks", "tool", "finance", ["xero", "sage", "quickbooks"]],
  ["prospecting", "Prospecting", "outbound prospecting", "domain", "sales", ["prospecting", "outbound", "cold call(ing|s)?", "lead generation", "sdr", "bdr"]],
  ["pipeline", "Pipeline management", "pipeline management", "domain", "sales", ["pipeline", "forecasting", "sales cycles?", "deal cycles?"]],
  ["closing", "Closing deals", "closing deals", "domain", "sales", ["closing (deals|sales|the sale|business|new business)", "quotas?", "new business", "closed[- ]won", "deal closing"]],
  ["b2b", "B2B", "B2B", "domain", "sales,cs", ["b2b"]],
  ["negotiation", "Negotiation", "negotiation", "domain", "sales,ops,logistics", ["negotiat(e|ed|ion|ing)"]],
  ["project_mgmt", "Project management", "project management", "domain", "ops,office,tech", ["project management", "project manager", "prince2", "pmp", "managed projects?"]],
  ["process_improvement", "Process improvement", "process improvement", "domain", "ops,support", ["process improvements?", "continuous improvement", "lean (methodolog|principles|six)", "six sigma", "streamlin(e|ed|ing)", "automat(e|ed|ing) (the |our )?(\\w+ )?(reports?|process(es)?|workflows?|tasks)", "workflow automation"]],
  ["reporting", "Reporting and dashboards", "reporting and dashboards", "domain", "ops,data,support", ["reporting( tools)?", "dashboards?", "kpis?", "(weekly|monthly|daily|sales|financial|management|refunds) reports?", "reports? (on|for)"], { guard: /reporting (to|into|line|directly)|reporting (any )?(issues|incidents|hazards|maintenance|concerns|faults)/i }],
  ["data_analysis", "Data analysis", "data analysis", "domain", "data,ops", ["data analysis", "analy[sz](e|ing) data", "analytics", "data-driven"]],
  ["training_people", "Training new staff", "training new staff", "domain", "support,hosp_front,retail,office,kitchen", ["trained (\\d+ )?(new )?(staff|hires|agents|baristas|team members|colleagues|employees|people)", "coaching", "mentoring", "training new"]],
  ["leadership", "Team leadership", "team leadership", "domain", "*", ["team lead(er)?", "supervis(e|ed|or|ing|ory)", "managed a team", "led a team", "people management", "line management", "managed (\\d+ )?(staff|people|employees|direct reports)"]],
  ["event_management", "Event management", "event management", "domain", "office,hosp_front", ["event (management|planning|organi[sz]ation)", "organi[sz]ed events?"]],
  ["translation", "Translation", "translation", "domain", "support,office", ["translat(ion|ions|ed|ing) (services|of documents|into|from|between)", "translator", "interpreter", "interpreting", "localisation", "localization"]],
  ["communication", "Communication", "communication", "soft", "*", ["communication( skills)?", "communicator", "interpersonal( skills)?"]],
  ["teamwork", "Teamwork", "teamwork", "soft", "*", ["teamwork", "team player", "collaborat(e|ion|ive|ively)", "trabalho em equipe"]],
  ["problem_solving", "Problem solving", "problem solving", "soft", "*", ["problem[- ]solv(ing|er)", "troubleshoot(ing)?"]],
  ["attention_detail", "Attention to detail", "attention to detail", "soft", "*", ["attention to detail", "detail[- ]oriented"]],
  ["flexibility", "Flexible availability", "flexible availability", "soft", "hosp_front,retail,cleaning,kitchen,logistics", ["flexib(le|ility)", "weekends?", "evenings?", "shift work"]],
  ["time_management", "Time management", "time management", "soft", "*", ["time management", "organi[sz]ational skills", "prioriti[sz](e|ing|ation)"]],
];
export const LANGS = ["english", "portuguese", "spanish", "german", "french", "italian", "dutch", "polish", "swedish", "norwegian", "danish", "finnish",
  "arabic", "japanese", "mandarin", "cantonese", "korean", "russian", "turkish", "hebrew", "hindi", "czech", "hungarian", "romanian", "greek", "flemish"];
for (const l of LANGS) T.push([`lang_${l}`, l[0].toUpperCase() + l.slice(1), l[0].toUpperCase() + l.slice(1), "lang", "*", [l]]);

const compile = (syns) => new RegExp(`(?<![a-z0-9])(?:${syns.join("|")})(?![a-z0-9])`, "gi");
export const TAXONOMY = T.map(([id, label, phrase, kind, fams, syn, opt = {}]) => ({
  id, label, phrase, kind, fams: fams.split(","), syn, re: compile(syn), guard: opt.guard || null, near: opt.near || null,
}));
export const TERM = Object.fromEntries(TAXONOMY.map((t) => [t.id, t]));

// O que sugere (sem provar) que a pessoa tem uma competência: vira pergunta “você tem?”, nunca entra no CV sozinho.
export const IMPLIES = {
  saas: /fintech|software|\bapps?\b|platform|startup|tech company/i, onboarding: /trained (new )?(clients|customers)|implementation|set up accounts?|enterprise accounts/i,
  retail: /padaria|bakery|loja|shop|store|supermercado/i, cash: /caixa|payments?|till|\bpos\b/i, stock: /estoque|stock|inventory|deliver(y|ies)/i,
  hospitality: /barista|caf[eé]|restaurant|hotel|\bbar\b|catering/i, food_safety: /kitchen|cozinha|barista|food|caf[eé]|restaurant/i,
  manual_handling: /warehouse|stock|deliver|lifting|armaz|barista|kitchen/i, customer_service: /customers?|clientes?|guests?/i,
  excel: /reports?|reporting|spreadsheet|planilha/i, kb: /articles?|faq|documentation/i, reporting: /dashboard|report/i,
  driving: /driver|delivery|motorista|entregador/i, csat: /satisfaction|feedback score/i, cleaning: /barista|kitchen|caf[eé]|housekeep|hotel/i,
  crm: /salesforce|hubspot|zendesk|pipedrive/i, ticketing: /zendesk|freshdesk|tickets?/i, retention: /retention|churn|renew/i,
};

// Famílias de cargos: [id, regex do título (EN+PT), famílias vizinhas]
export const FAMILIES = [
  ["hr", /recruit(er|ing|ment)|talent acquisition|\bhr\b|human resources|people (partner|consultant|operations|business partner)|hr business partner|recursos humanos/i, ["office"]],
  ["legal", /legal|counsel|company secretar|solicitor|lawyer|paralegal|compliance (officer|analyst|manager)|advogad|jur[ií]dic/i, ["office", "finance"]],
  ["cs", /customer success|client success|account manag|relationship manag|technical account|outcomes architect|implementation (specialist|manager|consultant)|onboarding (specialist|manager)/i, ["support", "sales", "ops"]],
  ["support", /customer (support|service|care|experience)|support (specialist|agent|associate|representative|engineer|analyst)|contact cent|call cent|help ?desk|service desk|it support|atendimento|atendente|\bsac\b/i, ["cs", "retail", "office", "hosp_front"]],
  ["ops", /operations? (analyst|associate|specialist|coordinator|manager)|business analyst|\bprocess (improvement|analyst|excellence|owner|specialist|lead|manager)|enablement|strategy (&|and) operations/i, ["cs", "data", "office"]],
  ["data", /data (analyst|scientist|engineer|support|specialist|officer|coordinator)|analytics|\bbi (analyst|developer|specialist)|reporting (analyst|specialist)|\bmis (analyst|assistant|specialist|executive|developer|officer|coordinator)|management information|database (analyst|administrator|developer)|analista de (dados|mis|bi)/i, ["ops", "tech"]],
  ["tech", /^(?!(?!.*\b(software|developer|devops|platform|cloud|backend|frontend|full ?stack|sre|ml|ai|data|web|mobile|security engineer|test automation|qa)\b).*\b(mechanical|electrical|civil|structural|geotechnical|hardware|fpga|asic|cpu|commissioning|field service|fire|validation|manufacturing|building services|roads|wastewater|transmission|rail|process|chemical|biomedical|hvac|mep|piping|instrumentation)\b).*(software|developer|engineer(?!.*(sales|solutions))|devops|\bsre\b|\bqa\b|tester|testing|frontend|backend|full ?stack|programador|desenvolvedor)/i, ["data"]],
  ["sales", /sales(?! assistant| advisor| associate| colleague)|account executive|business development|\bsdr\b|\bbdr\b|partnerships|solutions consultant/i, ["cs", "retail"]],
  ["retail", /sales (assistant|advisor|associate|colleague)|retail|\bstores?\b|\bshop\b|cashier|customer assistant|visual merch|stock|replenish|vendedor|caixa|loja|team member/i, ["hosp_front", "support", "logistics", "sales"]],
  ["hosp_front", /barista|counter|front of house|waiter|waitress|server\b|bar staff|bartender|catering assistant|food ?hall|deli\b|caf[eé]|gar[çc]o|(?<!airbnb |co-)host(ess)?\b|food service|general assistant/i, ["kitchen", "retail", "support", "cleaning"]],
  ["kitchen", /chef|cook|kitchen|\bporter|\bcommis\b|sous|butcher|baker|pastry|cozinh/i, ["hosp_front", "cleaning"]],
  ["cleaning", /\bclean(er|ers|ing)\b|housekeep|room attendant|janitor|hygiene|limpeza|faxin|camareir/i, ["kitchen", "hosp_front", "logistics"]],
  ["logistics", /warehouse|logistic|operative|picker|packer|forklift|driver|delivery (driver|rider|operative|assistant|associate|van)|courier|despatch|dispatch|estoqu|armaz|entregador|motorista/i, ["retail", "cleaning"]],
  ["care", /(?<!child)care (assistant|worker)|carer|healthcare assistant|support worker|nurse|nursing|cuidador|enferm/i, ["childcare", "cleaning"]],
  ["childcare", /childcare|early years|creche|nanny|bab[áa]/i, ["care"]],
  ["security", /(?<!(information|cyber|it|chief|data) )security (officer|guard)|steward|vigilante/i, ["logistics", "cleaning"]],
  ["office", /admin|administrat|\boffice\b|receptionist|secretary|data entry|clerk|personal assistant|executive assistant|recepcionista|(?<!\b(bim|cad|mep|site|design|engineering|construction) )coordinator/i, ["support", "ops", "finance"]],
  ["finance", /account(ant|s (assistant|payable|receivable))|bookkeep|payroll|finance|billing|credit control|audit|contador/i, ["office", "ops"]],
  ["marketing", /marketing|content|social media|\bseo\b|brand|copywrit|design(er)?/i, ["sales"]],
  ["construction", /construction|\bbim\b|quantity surveyor|site (engineer|manager|supervisor)|civil engineer|structural engineer|estimator|labourer|general operative|carpenter|electrician|plumber|pedreiro|eletricista/i, ["logistics"]],
];
export const FAMILY_NOUN = { cs: "Customer success", support: "Customer service", ops: "Operations", data: "Data", tech: "Software", sales: "Sales",
  retail: "Retail", hosp_front: "Hospitality", kitchen: "Kitchen", cleaning: "Cleaning", logistics: "Warehouse and logistics", care: "Care",
  childcare: "Childcare", office: "Administration", finance: "Finance", marketing: "Marketing", security: "Security", construction: "Construction", hr: "HR and recruitment", legal: "Legal" };

// Certificados que recrutadores irlandeses esperam, por família.
export const IE_CERTS = {
  hosp_front: [["food_safety", "Food Safety (HACCP) Level 1/2"], ["manual_handling", "Manual Handling"]],
  kitchen: [["food_safety", "Food Safety (HACCP) Level 2"], ["manual_handling", "Manual Handling"]],
  retail: [["manual_handling", "Manual Handling"]], logistics: [["manual_handling", "Manual Handling"]], cleaning: [["manual_handling", "Manual Handling"]],
  care: [["qqi", "QQI Level 5 in Healthcare Support"], ["garda_vetting", "Garda vetting"], ["manual_handling", "Manual Handling"], ["first_aid", "First Aid"]],
  childcare: [["qqi", "QQI Level 5 in Early Childhood Care"], ["garda_vetting", "Garda vetting"], ["first_aid", "First Aid"]],
  security: [["psa", "PSA licence"], ["garda_vetting", "Garda vetting"]], construction: [["safe_pass", "Safe Pass"], ["manual_handling", "Manual Handling"]],
};

// Palavras de seção do anúncio (o que a empresa pede x o que oferece).
export const JOB_HEADINGS = [
  ["boiler", /^(benefits.*|what we offer( you)?|why (join us|work with us|version 1|.+\?)|about (us|the company|the team)|who we are|company description|additional information|equal opportunit.*|policies|our approach.*|unleash your potential|a note on ai|privacy.*|our total rewards.*|the good stuff|what you('|’)ll get|perks.*|location( and working policy)?|how we work|culture.*|#.*|apply today!?|job application tip|video links.*|the okta experience|see yourself at.*|hiring and how we work|referral instructions|earnings)$/],
  ["nice", /^(preferred( qualifications| requirements)?|nice[- ]to[- ]haves?|bonus( points| skills.*)?|desirable( skills| experience)?|desired|things we love|it('|’)s a plus.*|pluses)$/],
  ["req", /^(qualifications|requirements|minimum requirements|minimum qualifications|basic qualifications|must[- ]haves?|essential( skills( & | and )experience)?|who you are|what you('|’)ll bring|what you bring|what you should bring|what we('|’)re looking for|skills you('|’)ll need( to bring)?|what skills do i need|what you('|’)ll need.*|candidate profile|ideal candidate|about you|you will have|you have|required|the ideal candidate|you might thrive.*|who thrives here|skills (&|and) experience|experience (&|and) skills|person specification)$/],
  ["resp", /^(responsibilities|key responsibilities|main responsibilities|what you('|’)ll (do|achieve|actually do|be doing)|what you will (do|be doing)|what will i be doing|in this role,? you('|’)?(ll| will)?|a day in the life.*|duties( include)?|the role|role overview|about the role|what is the role|the opportunity|what('|’)s the opportunity|how to be successful in this role|success measures|what success looks like|job description|role description|your role|the job|what your next job will be about)$/],
];

// Palavras mais pedidas por família de cargo (gerado do feed real; o feed diário atualiza em feed/market.json).
export const MARKET_SEED = {"updated_at":"2026-12-23","families":{"hr":{"n":23,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.52},{"id":"pipeline","label":"Pipeline management","df":0.35},{"id":"process_improvement","label":"Process improvement","df":0.35},{"id":"training_people","label":"Training new staff","df":0.3},{"id":"closing","label":"Closing deals","df":0.22},{"id":"customer_success","label":"Customer Success","df":0.22},{"id":"data_analysis","label":"Data analysis","df":0.22},{"id":"ai_tools","label":"AI tools","df":0.22},{"id":"onboarding","label":"Customer onboarding","df":0.22},{"id":"reporting","label":"Reporting and dashboards","df":0.17},{"id":"admin","label":"Administration","df":0.17},{"id":"retail_sales","label":"Retail sales","df":0.13},{"id":"negotiation","label":"Negotiation","df":0.13},{"id":"escalations","label":"Escalation handling","df":0.13},{"id":"customer_service","label":"Customer service","df":0.13},{"id":"b2b","label":"B2B","df":0.09},{"id":"networking","label":"Networking","df":0.09},{"id":"leadership","label":"Team leadership","df":0.09}]},"kitchen":{"n":60,"terms":[{"id":"food_safety","label":"Food safety (HACCP)","df":0.95},{"id":"kitchen","label":"Kitchen work","df":0.85},{"id":"stock","label":"Stock and replenishment","df":0.65},{"id":"hospitality","label":"Hospitality","df":0.57},{"id":"food_prep","label":"Food preparation","df":0.55},{"id":"cleaning","label":"Cleaning","df":0.48},{"id":"process_improvement","label":"Process improvement","df":0.32},{"id":"customer_service","label":"Customer service","df":0.3},{"id":"front_of_house","label":"Front of house","df":0.17},{"id":"retail","label":"Retail","df":0.13},{"id":"stakeholder","label":"Stakeholder management","df":0.08},{"id":"training_people","label":"Training new staff","df":0.08}]},"logistics":{"n":15,"terms":[{"id":"warehouse","label":"Warehouse work","df":0.4},{"id":"customer_service","label":"Customer service","df":0.4},{"id":"reporting","label":"Reporting and dashboards","df":0.4},{"id":"stakeholder","label":"Stakeholder management","df":0.4},{"id":"stock","label":"Stock and replenishment","df":0.33},{"id":"process_improvement","label":"Process improvement","df":0.33},{"id":"retail","label":"Retail","df":0.27},{"id":"pipeline","label":"Pipeline management","df":0.27},{"id":"data_analysis","label":"Data analysis","df":0.2},{"id":"csat","label":"CSAT / NPS","df":0.2},{"id":"customer_success","label":"Customer Success","df":0.2},{"id":"leadership","label":"Team leadership","df":0.13},{"id":"adoption","label":"Product adoption","df":0.13},{"id":"training_people","label":"Training new staff","df":0.13},{"id":"negotiation","label":"Negotiation","df":0.13},{"id":"itil","label":"ITIL","df":0.13},{"id":"bookkeeping","label":"Bookkeeping","df":0.13},{"id":"crm","label":"CRM","df":0.13}]},"tech":{"n":202,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.41},{"id":"api","label":"APIs","df":0.3},{"id":"testing","label":"Testing / QA","df":0.3},{"id":"aws","label":"AWS","df":0.3},{"id":"integrations","label":"Integrations","df":0.29},{"id":"java","label":"Java","df":0.28},{"id":"python","label":"Python","df":0.26},{"id":"ai_tools","label":"AI tools","df":0.25},{"id":"azure","label":"Azure","df":0.22},{"id":"gcp","label":"GCP","df":0.21},{"id":"golang","label":"Go","df":0.19},{"id":"training_people","label":"Training new staff","df":0.17},{"id":"cloud","label":"Cloud","df":0.17},{"id":"javascript","label":"JavaScript","df":0.15},{"id":"kubernetes","label":"Kubernetes","df":0.15},{"id":"process_improvement","label":"Process improvement","df":0.12},{"id":"customer_service","label":"Customer service","df":0.12},{"id":"ml","label":"Machine learning","df":0.1}]},"cs":{"n":30,"terms":[{"id":"customer_success","label":"Customer Success","df":0.8},{"id":"adoption","label":"Product adoption","df":0.8},{"id":"stakeholder","label":"Stakeholder management","df":0.7},{"id":"expansion","label":"Upselling and expansion","df":0.7},{"id":"retention","label":"Customer retention","df":0.63},{"id":"account_management","label":"Account management","df":0.57},{"id":"saas","label":"SaaS","df":0.57},{"id":"qbr","label":"Business reviews","df":0.5},{"id":"customer_service","label":"Customer service","df":0.47},{"id":"onboarding","label":"Customer onboarding","df":0.3},{"id":"b2b","label":"B2B","df":0.3},{"id":"pipeline","label":"Pipeline management","df":0.27},{"id":"data_analysis","label":"Data analysis","df":0.23},{"id":"integrations","label":"Integrations","df":0.23},{"id":"api","label":"APIs","df":0.2},{"id":"workshops","label":"Workshops and training","df":0.2},{"id":"ai_tools","label":"AI tools","df":0.2},{"id":"reporting","label":"Reporting and dashboards","df":0.17}]},"sales":{"n":136,"terms":[{"id":"pipeline","label":"Pipeline management","df":0.83},{"id":"prospecting","label":"Prospecting","df":0.68},{"id":"closing","label":"Closing deals","df":0.58},{"id":"stakeholder","label":"Stakeholder management","df":0.57},{"id":"retail_sales","label":"Retail sales","df":0.46},{"id":"retention","label":"Customer retention","df":0.35},{"id":"expansion","label":"Upselling and expansion","df":0.32},{"id":"adoption","label":"Product adoption","df":0.31},{"id":"saas","label":"SaaS","df":0.28},{"id":"training_people","label":"Training new staff","df":0.2},{"id":"customer_service","label":"Customer service","df":0.2},{"id":"cash","label":"Cash handling","df":0.18},{"id":"customer_success","label":"Customer Success","df":0.16},{"id":"salesforce","label":"Salesforce","df":0.15},{"id":"onboarding","label":"Customer onboarding","df":0.15},{"id":"negotiation","label":"Negotiation","df":0.14},{"id":"b2b","label":"B2B","df":0.13},{"id":"ai_tools","label":"AI tools","df":0.13}]},"support":{"n":20,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.65},{"id":"escalations","label":"Escalation handling","df":0.55},{"id":"api","label":"APIs","df":0.55},{"id":"process_improvement","label":"Process improvement","df":0.5},{"id":"ticketing","label":"Ticketing systems","df":0.45},{"id":"customer_service","label":"Customer service","df":0.4},{"id":"saas","label":"SaaS","df":0.35},{"id":"ai_tools","label":"AI tools","df":0.35},{"id":"csat","label":"CSAT / NPS","df":0.35},{"id":"integrations","label":"Integrations","df":0.35},{"id":"python","label":"Python","df":0.3},{"id":"reporting","label":"Reporting and dashboards","df":0.3},{"id":"data_analysis","label":"Data analysis","df":0.2},{"id":"onboarding","label":"Customer onboarding","df":0.2},{"id":"adoption","label":"Product adoption","df":0.2},{"id":"project_mgmt","label":"Project management","df":0.15},{"id":"training_people","label":"Training new staff","df":0.15},{"id":"cloud","label":"Cloud","df":0.15}]},"marketing":{"n":17,"terms":[{"id":"b2b","label":"B2B","df":0.41},{"id":"data_analysis","label":"Data analysis","df":0.41},{"id":"stakeholder","label":"Stakeholder management","df":0.35},{"id":"ai_tools","label":"AI tools","df":0.29},{"id":"reporting","label":"Reporting and dashboards","df":0.29},{"id":"adoption","label":"Product adoption","df":0.29},{"id":"pipeline","label":"Pipeline management","df":0.29},{"id":"figma","label":"Figma","df":0.24},{"id":"saas","label":"SaaS","df":0.24},{"id":"crm","label":"CRM","df":0.24},{"id":"customer_success","label":"Customer Success","df":0.12},{"id":"retention","label":"Customer retention","df":0.12},{"id":"expansion","label":"Upselling and expansion","df":0.12},{"id":"aws","label":"AWS","df":0.12},{"id":"azure","label":"Azure","df":0.12},{"id":"gcp","label":"GCP","df":0.12},{"id":"integrations","label":"Integrations","df":0.12},{"id":"translation","label":"Translation","df":0.12}]},"hosp_front":{"n":50,"terms":[{"id":"hospitality","label":"Hospitality","df":0.92},{"id":"food_safety","label":"Food safety (HACCP)","df":0.86},{"id":"customer_service","label":"Customer service","df":0.8},{"id":"food_prep","label":"Food preparation","df":0.74},{"id":"stock","label":"Stock and replenishment","df":0.72},{"id":"front_of_house","label":"Front of house","df":0.44},{"id":"cleaning","label":"Cleaning","df":0.38},{"id":"cash","label":"Cash handling","df":0.38},{"id":"kitchen","label":"Kitchen work","df":0.38},{"id":"barista","label":"Barista","df":0.18},{"id":"retail","label":"Retail","df":0.12},{"id":"reporting","label":"Reporting and dashboards","df":0.12},{"id":"csat","label":"CSAT / NPS","df":0.1}]},"legal":{"n":13,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.92},{"id":"negotiation","label":"Negotiation","df":0.69},{"id":"process_improvement","label":"Process improvement","df":0.31},{"id":"retail","label":"Retail","df":0.23},{"id":"project_mgmt","label":"Project management","df":0.23},{"id":"escalations","label":"Escalation handling","df":0.15},{"id":"hospitality","label":"Hospitality","df":0.15},{"id":"data_analysis","label":"Data analysis","df":0.15},{"id":"integrations","label":"Integrations","df":0.15},{"id":"cybersecurity","label":"Cybersecurity","df":0.15},{"id":"saas","label":"SaaS","df":0.08},{"id":"training_people","label":"Training new staff","df":0.08},{"id":"leadership","label":"Team leadership","df":0.08},{"id":"cash","label":"Cash handling","df":0.08},{"id":"cloud","label":"Cloud","df":0.08},{"id":"barista","label":"Barista","df":0.08},{"id":"api","label":"APIs","df":0.08},{"id":"ml","label":"Machine learning","df":0.08}]},"finance":{"n":9,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.78},{"id":"bookkeeping","label":"Bookkeeping","df":0.44},{"id":"reporting","label":"Reporting and dashboards","df":0.44},{"id":"payroll","label":"Payroll","df":0.33},{"id":"accounting","label":"Accounting","df":0.33},{"id":"saas","label":"SaaS","df":0.22},{"id":"admin","label":"Administration","df":0.22},{"id":"process_improvement","label":"Process improvement","df":0.22},{"id":"ticketing","label":"Ticketing systems","df":0.22},{"id":"aws","label":"AWS","df":0.11},{"id":"azure","label":"Azure","df":0.11},{"id":"gcp","label":"GCP","df":0.11},{"id":"cybersecurity","label":"Cybersecurity","df":0.11},{"id":"jira","label":"Jira","df":0.11},{"id":"sla","label":"SLAs","df":0.11},{"id":"customer_service","label":"Customer service","df":0.11},{"id":"excel","label":"Excel","df":0.11},{"id":"agile","label":"Agile / Scrum","df":0.11}]},"data":{"n":8,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.88},{"id":"data_analysis","label":"Data analysis","df":0.75},{"id":"reporting","label":"Reporting and dashboards","df":0.75},{"id":"sql","label":"SQL","df":0.75},{"id":"etl","label":"ETL","df":0.5},{"id":"process_improvement","label":"Process improvement","df":0.38},{"id":"azure","label":"Azure","df":0.38},{"id":"ai_tools","label":"AI tools","df":0.38},{"id":"integrations","label":"Integrations","df":0.38},{"id":"training_people","label":"Training new staff","df":0.25},{"id":"saas","label":"SaaS","df":0.25},{"id":"aws","label":"AWS","df":0.25},{"id":"salesforce","label":"Salesforce","df":0.25},{"id":"pipeline","label":"Pipeline management","df":0.25},{"id":"python","label":"Python","df":0.25},{"id":"git","label":"Git","df":0.25},{"id":"spark","label":"Spark","df":0.25},{"id":"cicd","label":"CI/CD","df":0.25}]},"cleaning":{"n":41,"terms":[{"id":"cleaning","label":"Cleaning","df":1},{"id":"stock","label":"Stock and replenishment","df":0.56},{"id":"customer_service","label":"Customer service","df":0.44},{"id":"leadership","label":"Team leadership","df":0.22},{"id":"onboarding","label":"Customer onboarding","df":0.15},{"id":"hospitality","label":"Hospitality","df":0.12},{"id":"retail","label":"Retail","df":0.1}]},"ops":{"n":17,"terms":[{"id":"stakeholder","label":"Stakeholder management","df":0.71},{"id":"reporting","label":"Reporting and dashboards","df":0.47},{"id":"process_improvement","label":"Process improvement","df":0.29},{"id":"project_mgmt","label":"Project management","df":0.29},{"id":"pipeline","label":"Pipeline management","df":0.29},{"id":"qbr","label":"Business reviews","df":0.29},{"id":"escalations","label":"Escalation handling","df":0.24},{"id":"adoption","label":"Product adoption","df":0.24},{"id":"saas","label":"SaaS","df":0.24},{"id":"retail","label":"Retail","df":0.18},{"id":"data_analysis","label":"Data analysis","df":0.18},{"id":"testing","label":"Testing / QA","df":0.18},{"id":"retention","label":"Customer retention","df":0.18},{"id":"closing","label":"Closing deals","df":0.18},{"id":"retail_sales","label":"Retail sales","df":0.18},{"id":"ai_tools","label":"AI tools","df":0.12},{"id":"expansion","label":"Upselling and expansion","df":0.12},{"id":"training_people","label":"Training new staff","df":0.12}]},"retail":{"n":21,"terms":[{"id":"retail","label":"Retail","df":1},{"id":"customer_service","label":"Customer service","df":0.86},{"id":"stock","label":"Stock and replenishment","df":0.76},{"id":"warehouse","label":"Warehouse work","df":0.38},{"id":"retail_sales","label":"Retail sales","df":0.33},{"id":"cash","label":"Cash handling","df":0.33},{"id":"visual_merch","label":"Visual merchandising","df":0.29},{"id":"training_people","label":"Training new staff","df":0.19},{"id":"hospitality","label":"Hospitality","df":0.14},{"id":"food_safety","label":"Food safety (HACCP)","df":0.14},{"id":"reporting","label":"Reporting and dashboards","df":0.1},{"id":"admin","label":"Administration","df":0.1}]},"security":{"n":5,"terms":[{"id":"security_officer","label":"Security","df":1},{"id":"customer_service","label":"Customer service","df":1},{"id":"psa","label":"PSA licence","df":0.8},{"id":"reception","label":"Reception","df":0.6},{"id":"leadership","label":"Team leadership","df":0.6},{"id":"first_aid","label":"First Aid","df":0.4},{"id":"testing","label":"Testing / QA","df":0.2},{"id":"excel","label":"Excel","df":0.2},{"id":"front_of_house","label":"Front of house","df":0.2}]},"office":{"n":9,"terms":[{"id":"admin","label":"Administration","df":0.67},{"id":"excel","label":"Excel","df":0.67},{"id":"stakeholder","label":"Stakeholder management","df":0.56},{"id":"customer_service","label":"Customer service","df":0.44},{"id":"reception","label":"Reception","df":0.44},{"id":"hospitality","label":"Hospitality","df":0.44},{"id":"process_improvement","label":"Process improvement","df":0.33},{"id":"front_of_house","label":"Front of house","df":0.33},{"id":"delivery","label":"Delivery driving","df":0.22},{"id":"reporting","label":"Reporting and dashboards","df":0.22},{"id":"cleaning","label":"Cleaning","df":0.22},{"id":"security_officer","label":"Security","df":0.22},{"id":"account_management","label":"Account management","df":0.11},{"id":"bookkeeping","label":"Bookkeeping","df":0.11},{"id":"onboarding","label":"Customer onboarding","df":0.11},{"id":"react","label":"React","df":0.11},{"id":"stock","label":"Stock and replenishment","df":0.11},{"id":"linux","label":"Linux","df":0.11}]}}};

// ---------- Rascunho em inglês de bullets em português (só tradução de palavras; nunca acrescenta fato) ----------
// [português (regex, sem acento obrigatório), inglês]. As frases maiores vêm antes das palavras soltas.
export const PT_EN = [
  // Frases prontas
  // Escritório e dados (perfil de analista escrito em português).
  ["consultas sql avan[cç]adas", "advanced SQL queries"], ["consultas (sql|em sql|no sql)", "SQL queries"], ["consultas (no |ao |em )?banco de dados", "database queries"],
  ["pacotes (de )?etl", "ETL packages"], ["processos (de )?etl", "ETL processes"], ["(no|em) power bi", "in Power BI"], ["(no|em) excel", "in Excel"], ["(no|em) sql server", "in SQL Server"],
  ["(montei|montava|criei|criava|desenvolvi|desenvolvia|constru[ií]) (os |as |v[aá]rios |novos )?(dashboards|pain[eé]is)", "built dashboards"], ["dashboards|pain[eé]is", "dashboards"],
  ["(apoiei|apoiava|ajudei|ajudava) (a|na) cria[cç][aã]o de", "helped create"], ["(apoiei|apoiava)", "supported"],
  ["relat[oó]rios semanais", "weekly reports"], ["relat[oó]rios mensais", "monthly reports"], ["relat[oó]rios di[aá]rios", "daily reports"], ["relat[oó]rios gerenciais", "management reports"],
  ["para a diretoria", "for senior management"], ["diretoria", "senior management"], ["para a ger[eê]ncia", "for management"], ["ger[eê]ncia", "management"],
  ["an[aá]lises? de dados", "data analysis"], ["banco de dados", "database"], ["bancos de dados", "databases"], ["qualidade dos dados", "data quality"],
  ["registros de hospedagem", "accommodation records"], ["hospedagem", "accommodation"], ["(automatizei|automatizava)", "automated"], ["indicadores", "KPIs"], ["avan[cç]ad[oa]s?", "advanced"], ["integra[cç](ões|oes)", "integrations"],
  // Trabalhos de entrada (cozinha, cuidado, armazém, limpeza, loja): rodada 6, frases reais de quem começa do zero.
  ["lou[cç]as? e panelas", "dishes, pots and pans"], ["panelas", "pots and pans"], ["no fechamento", "at closing time"], ["na abertura", "at opening time"],
  ["no final do turno", "at the end of the shift"], ["no final do dia", "at the end of the day"], ["no (balc[aã]o|atendimento)", "at the counter"], ["balc[aã]o", "counter"],
  ["(as |os )?entregas d[eo]s? fornecedores", "supplier deliveries"], ["(fazia|fiz|realizava|realizei) entregas", "made deliveries"], ["na regi[aã]o", "in the local area"],
  ["(fazia|fiz|realizava|realizei) (o |os )?invent[aá]rios?", "carried out stock counts"], ["invent[aá]rios?", "stock counts"],
  ["(repunha|repus|reabastecia|reabasteci) (o )?estoque", "replenished stock"], ["(repunha|repus) (as )?prateleiras", "restocked shelves"],
  ["(nas|[aà]s|em) consultas m[eé]dicas", "to medical appointments"], ["(acompanhava|acompanhei)(?= (os|as) (pacientes|idosos|residentes|crian[cç]as))", "accompanied"],
  ["(administrava|administrei|dava|dei) (a |as )?(medica[cç](ão|ao|ões|oes)|medicamentos?|rem[eé]dios?)", "administered medication"], ["(administrava|administrei)", "administered"],
  ["(dava|dei) banhos? e (a )?alimenta[cç](ão|ao)", "helped with washing and feeding"], ["(dava|dei) banhos? (n[oa]s|aos|[aà]s)", "helped to wash the"], ["(dava|dei) banhos?", "helped with washing"], ["(fazia|fiz|realizava|realizei)( a)? troca de fraldas", "provided continence care"],
  ["mudan[cç]as? de dec[uú]bito", "repositioning"], ["enfermeir[oa]s?", "~nurse"],
  ["idosos acamados", "bedbound older people"], ["pacientes acamados", "bedbound patients"], ["acamad[oa]s?", "bedbound"], ["(com|sob) supervis[aã]o", "under supervision"],
  ["com (o )?banho", "including washing"], ["banhos?", "washing"], ["alimenta[cç](ão|ao)", "feeding"], ["medica[cç](ão|ao|ões|oes)", "medication"], ["medicamentos?", "medication"],
  ["sinais vitais", "vital signs"], ["troca de fraldas", "continence care"], ["higiene pessoal", "personal care"], ["residentes?", "~resident"],
  ["(passava pano|passei pano)( n[oa]s?)?", "mopped the"], ["(varria|varri)", "swept"], ["(aspirava|aspirei)", "vacuumed"], ["banheiros?", "~bathroom"], ["escrit[oó]rios?", "~office"], ["lixo", "rubbish"],
  ["(colocava|coloquei|punha) etiquetas (nos|em) produtos", "labelled products"], ["(colocava|coloquei|punha)", "put"], ["paletes?", "~pallet"], ["pacotes?", "~parcel"], ["encomendas?", "~parcel"], ["provadores?", "fitting rooms"], ["etiquetas?", "~label"], ["pre[cç]os", "prices"], ["promo[cç](ão|ao|ões|oes)", "~promotion"],
  ["saladas?", "~salad"], ["sobremesas?", "~dessert"], ["lanches?", "~snack"], ["sandu[ií]ches?", "~sandwich"], ["legumes", "vegetables"], ["verduras", "vegetables"], ["frutas?", "fruit"], ["carnes?", "meat"], ["p(ães|aes|ão|ao)", "bread"],
  ["descarregar", "unload"], ["carregar", "load"], ["limpar", "clean"], ["lavar", "wash"], ["repor", "restock"], ["organizar", "organise"], ["preparar", "prepare"], ["atender", "serve"], ["cuidar d[eoa]s?", "look after"],
  ["abertura e fechamento (de|do|da) caixa", "opened and closed the till"], ["abertura e fechamento d[ao] loja", "opened and closed the shop"], ["abertura e fechamento d[ao] (restaurante|bar|caf[eé])", "opened and closed the venue"],
  ["(abria|abri) e (fechava|fechei) (o|a) (caixa)", "opened and closed the till"], ["(abria|abri) e (fechava|fechei) a loja", "opened and closed the shop"], ["(abria|abri) e (fechava|fechei) o (restaurante|bar|caf[eé])", "opened and closed the venue"],
  ["(batia|bati|batendo|atingia|atingi|alcancei|alcan[cç]ava|superei|superava) (a |as )?metas? de vendas", "hit the sales target"],
  ["(batia|bati|atingia|atingi|alcancei|superei|superava) (a |as )?metas?", "hit the target"], ["metas? de vendas", "sales target"],
  ["atendimento ao (cliente|p[uú]blico)", "customer service"], ["atendimento (a|aos) clientes", "customer service"],
  ["controle de estoque", "stock control"], ["reposi[cç][aã]o de (estoque|mercadorias?|produtos?)", "restocking"], ["fluxo de caixa", "cash flow"],
  ["contas a pagar", "accounts payable"], ["contas a receber", "accounts receivable"], ["folha de pagamento", "payroll"], ["notas? fisca(l|is)", "invoices"],
  ["latte art", "latte art"], ["(fazia|fiz|realizava|realizei|executava|executei)( a| o| as| os)?(?= (limpeza|organiza|prepara|separa|confer|reposi|entrega|montagem|manuten|abertura|fechamento|emiss|recebimento|controle))", ""], ["(era )?respons[aá]vel (pelo|pela|pelos|pelas)", "responsible for the"], ["(era )?respons[aá]vel por", "responsible for"], ["fechamento di[aá]rio( do caixa)?", "daily cash-up"], ["atendimento telef[oô]nico", "answering phone calls"], ["(durante )?o hor[aá]rio de pico", "at peak times"], ["(a )?entrada e sa[ií]da d[eoa]s?", "incoming and outgoing"], ["mobilidade reduzida", "limited mobility"], ["caf[eé]s? espresso", "espresso coffees"], ["(fazia|fiz|realizava|realizei) (o )?check-?in", "handled check-in"], ["no sistema", "in"], ["(em )?(per[ií]odo|tempo) integral", "full-time"], ["em meio (per[ií]odo|turno)", "part-time"], ["pratos (da |de )?cozinha italiana", "Italian dishes"], ["pratos (da |de )?cozinha japonesa", "Japanese dishes"], ["pratos (da |de )?cozinha brasileira", "Brazilian dishes"], ["pratos (da |de )?cozinha francesa", "French dishes"], ["pratos (da |de )?cozinha mexicana", "Mexican dishes"], ["meio (per[ií]odo|turno)", "part-time"], ["em(?= \\d[\\d,.]*%)", "by"], ["(da |de )?cozinha italiana", "Italian"], ["(da |de )?cozinha japonesa", "Japanese"], ["(da |de )?cozinha brasileira", "Brazilian"], ["(da |de )?cozinha francesa", "French"], ["(da |de )?cozinha mexicana", "Mexican"], ["controle d[eoa]s?", "kept track of"], ["(realizava|realizei)", "carried out"], ["check-?in e check-?out", "check-in and check-out"], ["meses seguidos", "months in a row"], ["anos seguidos", "years in a row"],
  ["(em|no|na) hor[aá]rio de pico", "at peak times"], ["no caixa", "at the till"], ["por (cento|%)", "%"], ["redes sociais", "social media"],
  ["novos (funcion[aá]rios|colaboradores)", "new staff"], ["(funcion[aá]rios|colaboradores) novos", "new staff"], ["boas pr[aá]ticas", "good practice"],
  ["seguran[cç]a alimentar", "food safety"], ["primeiros socorros", "first aid"], ["sem acidentes", "with no accidents"], ["tempo de espera", "waiting time"],
  ["cerca de", "around"], ["mais de", "over"], ["menos de", "under"], ["at[eé]", "up to"], ["em m[eé]dia", "on average"],
  ["por turno", "per shift"], ["por dia", "a day"], ["por semana", "a week"], ["por m[eê]s", "a month"], ["por hora", "an hour"], ["por noite", "a night"],
  ["todo m[eê]s", "every month"], ["todos os meses", "every month"], ["todo dia", "every day"], ["todos os dias", "every day"], ["toda semana", "every week"],
  // Verbos (imperfeito, pretérito, gerúndio e substantivo de ação) → passado em inglês
  ["(preparava|preparei|preparando|prepara[cç][aã]o d[eoa]s?)", "prepared"], ["(atendia|atendi|atendendo)", "served"],
  ["(organizava|organizei|organizando|organiza[cç][aã]o d[eoa]s?)", "organised"], ["(treinava|treinei|treinando|treinamento d[eoa]s?)", "trained"],
  ["(gerenciava|gerenciei|gerenciando|gest[aã]o d[eoa]s?)", "managed"], ["(supervisionava|supervisionei|supervis[aã]o d[eoa]s?)", "supervised"],
  ["(coordenava|coordenei|coordena[cç][aã]o d[eoa]s?)", "coordinated"], ["(liderava|liderei|lideran[cç]a d[eoa]s?)", "led"],
  ["(recebia|recebi|recebimento d[eoa]s?)", "received"], ["(repunha|repus|reabastecia|reabasteci)", "restocked"], ["(limpava|limpei|limpeza d[eoa]s?)", "cleaned"],
  ["(servia|servi)", "served"], ["(vendia|vendi)", "sold"], ["(cuidava|cuidei) d[eoa]s?", "looked after"], ["(ajudava|ajudei)( (a|o|os|as))?", "helped"],
  ["(respondia|respondi)( a| aos| as)?", "answered"], ["(resolvia|resolvi|resolu[cç][aã]o d[eoa]s?)", "resolved"], ["(montava|montei|montagem d[eoa]s?)", "assembled"],
  ["(embalava|embalei)", "packed"], ["(separava|separei|separa[cç][aã]o d[eoa]s?)", "picked"], ["(carregava|carreguei)", "loaded"], ["(descarregava|descarreguei)", "unloaded"],
  ["(conferia|conferi|confer[eê]ncia d[eoa]s?)", "checked"], ["(verificava|verifiquei)", "checked"], ["(registrava|registrei|registro d[eoa]s?)", "recorded"],
  ["(agendava|agendei|agendamento d[eoa]s?)", "booked"], ["(cozinhava|cozinhei)", "cooked"], ["(operava|operei|opera[cç][aã]o d[eoa]s?)", "operated"],
  ["(dirigia|dirigi)", "drove"], ["(entregava|entreguei)", "delivered"], ["(lavava|lavei)", "washed"], ["(arrumava|arrumei)", "tidied"],
  ["(reduzi|reduzia|reduzindo|redu[cç][aã]o d[eoa]s?)", "reduced"], ["(aumentei|aumentava|aumentando|aumento d[eoa]s?)", "increased"],
  ["(melhorei|melhorava|melhoria d[eoa]s?)", "improved"], ["(criei|criava|cria[cç][aã]o d[eoa]s?)", "created"], ["(desenvolvi|desenvolvia|desenvolvimento d[eoa]s?)", "developed"],
  ["(implantei|implementei|implanta[cç][aã]o d[eoa]s?|implementa[cç][aã]o d[eoa]s?)", "implemented"], ["(acompanhava|acompanhei|acompanhamento d[eoa]s?)", "followed up"],
  ["(emitia|emiti|emiss[aã]o d[eoa]s?)", "issued"], ["(processava|processei|processamento d[eoa]s?)", "processed"], ["(negociava|negociei|negocia[cç][aã]o d[eoa]s?)", "negotiated"],
  ["(elaborava|elaborei|elabora[cç][aã]o d[eoa]s?)", "prepared"], ["(analisava|analisei|an[aá]lise d[eoa]s?)", "analysed"], ["(monitorava|monitorei|monitoramento d[eoa]s?)", "monitored"],
  ["(controlava|controlei)", "kept track of"], ["(lan[cç]ava|lancei|lan[cç]amento d[eoa]s?)", "entered"], ["(abria|abri|abertura d[eoa]s?)", "opened"], ["(fechava|fechei|fechamento d[eoa]s?)", "closed"],
  ["(mantinha|mantive|manuten[cç][aã]o d[eoa]s?)", "maintained"], ["(cobrava|cobrei|cobran[cç]a d[eoa]s?)", "collected"], ["(instalava|instalei|instala[cç][aã]o d[eoa]s?)", "installed"],
  ["(ensinava|ensinei)", "taught"], ["(auxiliava|auxiliei)", "assisted"], ["(fazia|fiz)", "did"], ["(trabalhava|trabalhei)", "worked"], ["(usava|usei|utilizava|utilizei)", "used"],
  // Substantivos ("~" = conta: vira plural quando o português está no plural)
  ["bebidas?", "~drink"], ["caf[eé]s?", "~coffee"], ["clientes?", "~customer"], ["h[oó]spedes?", "~guest"], ["pacientes?", "~patient"],
  ["vitrines?", "~window display"], ["estoques?", "stock"], ["pedidos?", "~order"], ["entregas?", "~delivery"], ["mesas?", "~table"], ["quartos?", "~room"],
  ["funcion[aá]rios?", "staff"], ["colaboradores?", "staff"], ["equipes?", "~team"], ["caixas?", "till"], ["vendas?", "sales"], ["relat[oó]rios?", "~report"],
  ["planilhas?", "~spreadsheet"], ["consultas?", "~appointment"], ["m[eé]dicos?", "~doctor"], ["cozinhas?", "~kitchen"], ["produtos?", "~product"], ["reclama[cç](ão|ao|ões|oes)", "~complaint"],
  ["telefonemas?", "~call"], ["liga[cç](ão|ao|ões|oes)", "~call"], ["telefone", "phone"], ["e-?mails?", "~email"], ["reservas?", "~booking"], ["recep[cç][aã]o", "reception"],
  ["card[aá]pios?", "~menu"], ["pratos?", "~dish"], ["refei[cç](ão|ao|ões|oes)", "~meal"], ["lojas?", "~shop"], ["mercadorias?", "goods"], ["prateleiras?", "~shelf"],
  ["armaz[eé](m|ns)", "~warehouse"], ["pessoas", "people"], ["sal(ão|ao)", "dining room"], ["visitantes?", "~visitor"], ["convidados?", "~guest"], ["planos?", "~plan"], ["empresas?", "~company"], ["seguidores?", "~follower"], ["lou[cç]as?", "dishes"], ["limp[oa]s?", "clean"], ["kits?", "~kit"], ["fechamento", "closing"], ["di[aá]ri[oa]", "daily"], ["caminh(ão|ao|ões|oes)", "~lorry"], ["ve[ií]culos?", "~vehicle"], ["clientes? (fi[eé]is|recorrentes)", "regular customers"], ["empilhadeiras?", "~forklift"], ["seguran[cç]a", "safety"], ["higiene", "hygiene"], ["sistemas?", "~system"], ["processos?", "~process"],
  ["documentos?", "~document"], ["contratos?", "~contract"], ["fornecedores?", "~supplier"], ["or[cç]amentos?", "~quote"], ["pagamentos?", "~payment"], ["turnos?", "~shift"],
  ["meses", "months"], ["m[eê]s", "month"], ["anos", "years"], ["ano", "year"], ["semanas?", "~week"], ["dias?", "~day"], ["horas?", "~hour"], ["crian[cç]as?", "~child"], ["idosos", "older people"],
  ["eventos?", "~event"], ["registros?", "~record"], ["prontu[aá]rios?", "~patient record"], ["agendas?", "~diary"], ["salas?", "~room"], ["banheiros?", "~bathroom"],
  ["projetos?", "~project"], ["usu[aá]rios?", "~user"], ["servi[cç]os?", "~service"], ["custos?", "~cost"], ["metas?", "~target"], ["vendedores?", "sales staff"],
  // Adjetivos e palavras de ligação
  ["novos|novas|novo|nova", "new"], ["diariamente", "daily"], ["semanalmente", "weekly"], ["mensalmente", "monthly"], ["seguidos|seguidas", "in a row"],
  ["di[aá]ri[oa]s", "daily"], ["mensais", "monthly"], ["semanais", "weekly"], ["internacionais", "international"], ["grandes", "large"], ["pequenos", "small"],
  ["e", "and"], ["com", "with"], ["para", "for"], ["sem", "without"], ["cada", "each"], ["mais", "more"], ["entre", "between"], ["durante", "during"],
  ["em ingl[eê]s", "in English"], ["em portugu[eê]s", "in Portuguese"], ["em espanhol", "in Spanish"], ["ingl[eê]s", "English"], ["portugu[eê]s", "Portuguese"], ["espanhol", "Spanish"],
  ["do|da|dos|das", "of the"], ["no|na|nos|nas", "in the"], ["ao|aos|à|às", "to the"], ["de", "of"], ["em", "in"], ["por", "by"],
  ["o|os|a|as", "the"], ["um|uma", "a"],
];
