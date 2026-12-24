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
export function countiesOf(loc = "") {
  const t = nrm(loc), out = new Set();
  for (const seg of t.split(/\s*[,;/|()]\s*|\s+-\s+/)) {
    const s = seg.replace(/^(county|co\.?)\s+/, "").replace(/\s+\d+$/, "").trim();
    if (TOWN[s]) out.add(TOWN[s]);
  }
  if (!out.size && /\b(ireland|remote|anywhere)\b/.test(t) && inIreland(loc)) out.add("*");
  return out;
}
