// Salário só quando o anúncio diz (src/salary.js). Casos tirados de anúncios reais do feed de 23/12.
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSalary } from "../src/salary.js";

const t = (s) => extractSalary(s)?.text ?? null;

test("acha a faixa e a unidade que o anúncio escreve", () => {
  assert.equal(t("Rate of Pay: €16.63 per hour Hours per week: 37.50"), "€16,63 por hora");
  assert.equal(t("Salary: €42,000 per year, pro rata."), "€42.000 por ano");
  assert.equal(t("Salary: €14.50 - €15.12 Are you ready to rethink your routine?"), "€14,50–15,12 por hora");
  assert.equal(t("The base salary range for this role is €85,600 - €135,500."), "€85.600–135.500 por ano");
  assert.equal(t("Compensation: €45k-€55k DOE"), "€45.000–55.000 por ano");
  assert.equal(t("Salary: €42,108 + Mobility Allowance €500/month"), "€42.108 por ano");
  assert.equal(t("The minimum and maximum salary for this position is €3500 - €3700 monthly."), "€3.500–3.700 por mês");
  assert.equal(t("€29,000 Base Salary + Uncapped Commission | OTE €39,000+"), "€29.000 por ano (com comissão)");
});

test("não confunde salário com outro dinheiro", () => {
  assert.equal(t("In 2025, Eurofins generated total revenues of EUR €7.296 billion."), null);
  assert.equal(t("one of Europe's leading asset managers with €70bn Assets Under Management"), null);
  assert.equal(t("We raised €25,000,000 in Series B funding last year."), null);
  assert.equal(t("A €18 daily lunch stipend when you work from our Dublin office."), null);
  assert.equal(t("Plus a €3,000 annual bonus and a €500 referral bonus."), null);
  assert.equal(t("You will manage deals worth €50,000 to €200,000."), null);
  assert.equal(t("Competitive salary and great benefits."), null);
  assert.equal(t("Salary: €1,200,000 per annum"), null); // fora da faixa plausível
});

test("valor sem unidade só com palavra de pagamento por perto", () => {
  assert.equal(t("Salary: €14.94 • Industry: Retail"), "€14,94 por hora");
  assert.equal(t("We sell over €40,000 of product each week."), null);
});
