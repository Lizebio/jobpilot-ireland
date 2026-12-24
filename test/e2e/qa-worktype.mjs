// qa: filtro "Sem experiência" (src/worktype.js), sem navegador. ID em agents5/qa-bugs.md.
//  QA-23  vaga que pede 3, 5 ou 8 anos não entra em "Sem experiência" (trechos reais do feed de 23/12)
// Uso: node test/e2e/qa-worktype.mjs
import path from "node:path";
import { reporter, ROOT } from "./lib.mjs";
const { workType } = await import(path.join(ROOT, "src/worktype.js"));
const R = reporter("qa: Sem experiência");
for (const [title, description] of [
  ["Account Executive - Mid Market (UKI)", "What you bring • 3+ years of full-cycle B2B software sales in a closing role • Training provided on our products."],
  ["Assistant General Counsel (Dublin / London)", "Qualified lawyer with at least 8 years post-qualification experience, specifically with financial services regulation."],
  ["Recruiter - Europe", "You have 5 years of full-cycle recruitment experience, ideally with technology hiring. Full training on our systems."],
  ["Customer Service Assistant", "Minimum 3 years' customer-facing experience in a busy retail environment."],
]) {
  const w = workType({ title, description });
  R.check(!w.entry, `QA-23 “${title}” (“${description.slice(0, 60)}…”) marcada como sem experiência: ${w.entry ? "sim" : "não"}`, "produto");
}
R.check(workType({ title: "Kitchen Porter", description: "No experience needed, full training provided." }).entry, "QA-23 controle: Kitchen Porter sem experiência continua marcada", "produto");
process.exit(R.done());
