// Lugares da Irlanda: cidade ou bairro → condado, e condados vizinhos. Leve (sem o léxico), para a ordem das vagas
// (rank.js) e o plano da primeira vez (firstrun.js) usarem a mesma regra.
import { inIreland } from "./feed.js";

const nrm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Cidade, bairro ou condado (como aparecem no feed e nos CVs) → condado.
export const TOWN = {
  dublin: "Dublin", "north wall": "Dublin", sandyford: "Dublin", tallaght: "Dublin", swords: "Dublin", blanchardstown: "Dublin", "dublin airport": "Dublin", "dun laoghaire": "Dublin",
  clondalkin: "Dublin", lucan: "Dublin", balbriggan: "Dublin", santry: "Dublin", dundrum: "Dublin", "liffey valley": "Dublin", "grafton street": "Dublin",
  cork: "Cork", "little island": "Cork", ballincollig: "Cork", carrigtwohill: "Cork", carrigtohill: "Cork", mallow: "Cork", midleton: "Cork", cobh: "Cork", ringaskiddy: "Cork", bandon: "Cork",
  fermoy: "Cork", youghal: "Cork", watergrasshill: "Cork", douglas: "Cork", mahon: "Cork",
  galway: "Galway", oranmore: "Galway", tuam: "Galway", limerick: "Limerick", shannon: "Clare", ennis: "Clare", waterford: "Waterford", dungarvan: "Waterford", tramore: "Waterford",
  kilkenny: "Kilkenny", wexford: "Wexford", sligo: "Sligo", athlone: "Westmeath", mullingar: "Westmeath", moate: "Westmeath", drogheda: "Louth", dundalk: "Louth", bray: "Wicklow", wicklow: "Wicklow",
  naas: "Kildare", newbridge: "Kildare", leixlip: "Kildare", maynooth: "Kildare", kildare: "Kildare", celbridge: "Kildare", navan: "Meath", clonee: "Meath", dunboyne: "Meath", meath: "Meath",
  ashbourne: "Meath", ratoath: "Meath", trim: "Meath", tralee: "Kerry", killarney: "Kerry", kerry: "Kerry", carlow: "Carlow", tullamore: "Offaly", portlaoise: "Laois", "port laoise": "Laois",
  letterkenny: "Donegal", castlebar: "Mayo", westport: "Mayo", ballina: "Mayo", clonmel: "Tipperary", cashel: "Tipperary", nenagh: "Tipperary", thurles: "Tipperary", tipperary: "Tipperary",
  longford: "Longford", cavan: "Cavan", bailieborough: "Cavan", monaghan: "Monaghan", roscommon: "Roscommon", leitrim: "Leitrim", louth: "Louth", laois: "Laois", offaly: "Offaly",
  donegal: "Donegal", mayo: "Mayo", clare: "Clare", westmeath: "Westmeath",
};
// Condados onde dá para ir e voltar no dia (cidade principal a até cerca de 1h15 de ônibus ou carro).
export const NEAR = {
  Cork: ["Kerry", "Waterford", "Limerick"], Dublin: ["Kildare", "Meath", "Wicklow", "Louth"], Galway: ["Clare", "Mayo", "Roscommon"], Limerick: ["Clare", "Tipperary", "Cork"],
  Waterford: ["Kilkenny", "Wexford", "Tipperary"], Kilkenny: ["Waterford", "Carlow", "Laois", "Tipperary"], Kildare: ["Dublin", "Meath", "Wicklow", "Laois"], Meath: ["Dublin", "Kildare", "Louth", "Westmeath"],
  Wicklow: ["Dublin", "Wexford", "Kildare"], Louth: ["Meath", "Dublin", "Monaghan"], Clare: ["Limerick", "Galway"], Kerry: ["Cork", "Limerick"], Sligo: ["Leitrim", "Mayo", "Roscommon"],
  Westmeath: ["Longford", "Offaly", "Meath"], Wexford: ["Waterford", "Wicklow", "Carlow"], Tipperary: ["Limerick", "Kilkenny", "Waterford"], Mayo: ["Galway", "Sligo"], Donegal: ["Sligo", "Leitrim"],
  Carlow: ["Kilkenny", "Kildare", "Laois", "Wexford"], Laois: ["Kildare", "Offaly", "Kilkenny"], Offaly: ["Westmeath", "Laois", "Kildare"], Longford: ["Westmeath", "Roscommon"],
  Roscommon: ["Galway", "Westmeath", "Sligo"], Cavan: ["Meath", "Monaghan"], Monaghan: ["Louth", "Cavan"], Leitrim: ["Sligo", "Roscommon"],
};
// Condados de um local do feed. "Ireland" ou "Remote - Ireland" sem cidade → "*" (vale em qualquer condado, com peso menor).
// Sigla do condado que o SmartRecruiters põe no local ("Athenry, G, Ireland", "Dundrum, TA, Ireland"): vale mais que a
// cidade (há Dundrum em Dublin e em Tipperary). Sem ela, a vaga virava "qualquer lugar da Irlanda".
const CODE = { C: "Cork", CE: "Clare", CN: "Cavan", CW: "Carlow", D: "Dublin", DL: "Donegal", G: "Galway", KE: "Kildare", KK: "Kilkenny", KY: "Kerry",
  L: "Limerick", LK: "Limerick", LD: "Longford", LH: "Louth", LM: "Leitrim", LS: "Laois", MH: "Meath", MN: "Monaghan", MO: "Mayo", OY: "Offaly",
  RN: "Roscommon", SO: "Sligo", T: "Tipperary", TA: "Tipperary", WD: "Waterford", WH: "Westmeath", WX: "Wexford", WW: "Wicklow",
  CO: "Cork" }; // CO = Cork na norma ISO 3166-2:IE ("Skibbereen, CO, Ireland" ficava sem condado e sumia das buscas de Cork)
// Local para mostrar no cartão: "Athenry, G, Ireland" → "Athenry, Co. Galway"; "Dublin, County Dublin, Ireland" → "Dublin";
// "Cork, Ireland" → "Cork". Só encurta o que o anúncio diz; o que não reconhece fica como veio.
export function placeLabel(loc = "") {
  const s = String(loc || "").trim().replace(/\s+/g, " ");
  if (/;/.test(s)) return s.split(/\s*;\s*/).map((x) => placeLabel(x)).join("; ");
  const counties = new Set(Object.values(CODE).map(nrm));
  const m = s.match(/^(.+?),\s*(?:County\s+|Co\.?\s+)?([A-Za-z]+),\s*Ireland$/i);
  const county = m && (CODE[m[2]] || (counties.has(nrm(m[2])) ? m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() : ""));
  if (county) return nrm(m[1]) === nrm(county) ? m[1] : `${m[1]}, Co. ${county}`;
  const i = s.match(/^([^,]+?),\s*Ireland$/i);
  return i && !/remote|ireland/i.test(i[1]) ? i[1] : s;
}
export function countiesOf(loc = "") {
  const code = String(loc || "").match(/,\s*([A-Z]{1,2})\s*,\s*Ireland\s*$/);
  if (code && CODE[code[1]]) return new Set([CODE[code[1]]]);
  const t = nrm(loc), out = new Set();
  // "London or Dublin", "South Dublin or Kilkenny", "Galway City"
  for (const seg of t.split(/\s*[,;/|()]\s*|\s+-\s+|\s+or\s+/)) {
    const s = seg.replace(/^(county|co\.?)\s+/, "").replace(/\s+\d+$/, "").replace(/^(south|north|west|east)\s+(?=dublin)/, "").replace(/\s+city$/, "").trim();
    if (TOWN[s]) out.add(TOWN[s]);
  }
  if (!out.size && /\b(ireland|remote|anywhere)\b/.test(t) && inIreland(loc)) out.add("*");
  return out;
}
