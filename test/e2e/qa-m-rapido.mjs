// qa (rodada 7): checagens rápidas, sem navegador. IDs em agents7/achados.md.
//  QA-M6  "Cidade, SIGLA, Ireland" (SmartRecruiters) usa a sigla do condado; "X or Y" e "Galway City" acham o condado
//  QA-M12 o board "Third-Party Job Posts" (cópia das vagas da Cloudbeds com o nome errado da empresa) não volta à lista
//  QA-M7  rascunho em inglês de quem foi cuidadora no Brasil sai sem buracos [palavra] (acamados, administrava, supervisão...)
// Uso: node test/e2e/qa-m-rapido.mjs   (rápido, sem navegador; QA_FEED=<pasta> confere também o feed baixado)
import fs from "node:fs";
import path from "node:path";
import { reporter, ROOT } from "./lib.mjs";
const { countiesOf } = await import(path.join(ROOT, "src/places.js"));
const { draftEnglish } = await import(path.join(ROOT, "src/jobtext.js"));
const R = reporter("qa: lugares das vagas e rascunho em inglês");
const got = (l) => [...countiesOf(l)].sort().join(",");

R.section("Locais reais do feed de 24/12");
for (const [loc, want] of [
  ["Athenry, G, Ireland", "Galway"], ["Rathdrum, WW, Ireland", "Wicklow"], ["Skryne, MH, Ireland", "Meath"], ["Tulla, CE, Ireland", "Clare"],
  ["Dundrum, TA, Ireland", "Tipperary"], ["Sligo, SO, Ireland", "Sligo"], ["Limerick, LK, Ireland", "Limerick"], ["Dublin, D, Ireland", "Dublin"],
  ["London OR Dublin", "Dublin"], ["Poland OR Romania OR Dublin", "Dublin"], ["South Dublin or Kilkenny", "Dublin,Kilkenny"], ["Galway City", "Galway"],
  // o que já funcionava continua igual
  ["Dundrum, Dublin", "Dublin"], ["Dublin 2", "Dublin"], ["Co. Cork", "Cork"], ["Carrigtohill, Co Cork, Ireland", "Cork"], ["Remote - Ireland", "*"], ["Remote - EMEA", ""],
]) R.check(got(loc) === want, `QA-M6 “${loc}” → ${got(loc) || "(nenhum)"} (esperado ${want || "(nenhum)"})`, "qa");

if (process.env.QA_FEED) {
  R.section("Feed baixado");
  const J = JSON.parse(fs.readFileSync(path.join(process.env.QA_FEED, "index.json"), "utf8")).jobs;
  const star = J.filter((j) => /, [A-Z]{1,2}, Ireland$/.test(j.location || "") && got(j.location) === "*");
  R.check(!star.length, `QA-M6 vagas com sigla de condado tratadas como “qualquer lugar”: ${star.length} ${star.slice(0, 3).map((j) => j.location).join(" | ")}`, "qa");
}
R.section("Rascunho em inglês: cuidadora (Joana, Galway)");
for (const [pt, want] of [
  ["Cuidava de idosos acamados e administrava a medicação com supervisão", "Looked after bedbound older people and administered medication under supervision"],
  ["Administrava medicamentos sob supervisão da enfermeira", "Administered medication under supervision of the nurse"],
  ["Dava banho e alimentação aos residentes", "Helped with washing and feeding to the residents"],
  ["Fazia a troca de fraldas e mudança de decúbito", "Provided continence care and repositioning"],
]) { const d = draftEnglish(pt); R.check(d.en === want && !d.unknown.length, `QA-M7 “${pt}” → “${d.en}”${d.unknown.length ? ` (sem tradução: ${d.unknown.join(", ")})` : ""}`, "qa"); }
R.section("Lista de boards (scripts/boards-ie.json)");
const boards = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/boards-ie.json"), "utf8")).boards;
const fake = boards.filter(([, slug, name]) => /third.?party|job posts?$/i.test(`${slug} ${name}`));
R.check(!fake.length, `QA-M12 boards que repetem vagas de outra empresa com nome falso: ${fake.map((b) => b.join(":")).join(", ") || "nenhum"}`, "qa");
process.exit(R.done());
