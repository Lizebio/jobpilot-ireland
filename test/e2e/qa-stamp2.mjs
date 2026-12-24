// qa: Stamp 2 e horas por semana (rápido, sem navegador). ID em agents5/qa-bugs.md.
//  QA-13  vaga de 30h ou 35h por semana não pode ganhar o bônus de "part-time" do Stamp 2 (limite: 20h nas aulas)
// Uso: node test/e2e/qa-stamp2.mjs
import path from "node:path";
import { reporter, ROOT } from "./lib.mjs";
const { hoursOf } = await import(path.join(ROOT, "src/jobtext.js"));
const { heuristicMatch } = await import(path.join(ROOT, "src/heuristic.js"));
const R = reporter("qa: Stamp 2 e horas");

R.section("Leitura das horas (src/jobtext.js hoursOf)");
for (const [t, want] of [
  ["30hr Sales Assistant, Part Time, Brown Thomas, Cork", 30], // título real do feed de 23/12 (Kurt Geiger)
  ["8hr Sales Assistant, Part Time, Kurt Geiger, Brown Thomas, Cork", 8],
  ["Part-time Barista - 35 hours per week", 35],
  ["Retail Assistant (24 hrs)", 24],
  ["Barista 20 hours per week", 20],
]) {
  const h = hoursOf(t);
  R.check(h.perWeek === want, `QA-13 “${t}” → ${h.perWeek ?? "sem número"} h/semana (esperado ${want}), tipo ${h.kind}`, "cv");
}

R.section("Encaixe para Stamp 2 (src/heuristic.js heuristicMatch)");
const ana = {
  personal: { name: "Ana Souza", location: "Cork" }, targetRoles: ["Sales Assistant"], skills: ["Retail Sales", "Cash handling", "Customer service"],
  ireland: { visaStatus: "stamp2", counties: ["Cork"] }, languages: [{ name: "English", level: "Intermediate" }],
  experience: [{ role: "Sales Assistant", company: "Renner", start: "2019-01", end: "2021-02", bullets: ["Served customers and organised the window display", "Hit the sales target every month"] }],
};
const job = (title, extra = "") => ({ title, company: "Loja", location: "Cork", description: `${title}. We are looking for a Sales Assistant to serve customers, handle cash and keep the shop floor tidy. ${extra}` });
const m20 = heuristicMatch(ana, job("Sales Assistant, Part Time", "20 hours per week."));
for (const [t, extra] of [["30hr Sales Assistant, Part Time", ""], ["Sales Assistant, Part Time", "35 hours per week."], ["Sales Assistant, Part Time", "30 hours per week."]]) {
  const m = heuristicMatch(ana, job(t, extra));
  const warned = (m.blockers || []).includes("stamp2_hours") || /20h|20 horas|Stamp 2/i.test(JSON.stringify(m.notes || m.summary || m.reasons || ""));
  R.check(warned && m.match_score < m20.match_score, `QA-13 Stamp 2 × “${t} ${extra}”: encaixe ${m.match_score} (vaga de 20h: ${m20.match_score}); aviso de horas: ${warned ? "sim" : "não"}; blockers [${(m.blockers || []).join(", ")}]`, "inteligencia");
}
process.exit(R.done());
