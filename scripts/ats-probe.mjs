// Sonda dos formulários reais (roda no GitHub Actions, que tem internet aberta).
// Abre cada formulário, NÃO preenche e NÃO envia: só registra a estrutura dos campos, sinais de captcha e uma captura.
// Uso: node scripts/ats-probe.mjs <saída> [targets.json]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const OUT = process.argv[2] || "probe-out";
const targets = JSON.parse(fs.readFileSync(process.argv[3] || new URL("./ats-probe-targets.json", import.meta.url), "utf8"));
fs.mkdirSync(OUT, { recursive: true });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const inventory = () => {
  const out = [], seen = new Set();
  const txt = (n) => (n?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const labelOf = (el, root) => {
    const parts = [];
    if (el.id) { try { const l = root.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) parts.push("for:" + txt(l)); } catch {} }
    const w = el.closest("label"); if (w) parts.push("wrap:" + txt(w));
    for (const id of (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) { const n = root.getElementById?.(id) || document.getElementById(id); if (n) parts.push("lby:" + txt(n)); }
    let c = el.parentElement;
    for (let i = 0; i < 4 && c && !parts.length; i++, c = c.parentElement) { const l = c.querySelector("label,legend,[class*=label i],[class*=question i]"); if (l && !l.contains(el)) parts.push("near:" + txt(l)); }
    return parts.join(" | ");
  };
  const walk = (root, depth) => {
    const els = root.querySelectorAll("input,select,textarea,button,[role=combobox],[role=radio],[role=checkbox],[role=listbox],[role=option],[contenteditable=true]");
    for (const el of els) {
      if (seen.has(el)) continue; seen.add(el);
      const r = el.getBoundingClientRect();
      out.push({
        d: depth, tag: el.tagName.toLowerCase(), type: el.getAttribute("type"), id: el.id || null, name: el.getAttribute("name"), role: el.getAttribute("role"),
        req: el.required || el.getAttribute("aria-required") === "true" || null, ph: el.getAttribute("placeholder"), ac: el.getAttribute("autocomplete"),
        cls: (el.getAttribute("class") || "").slice(0, 120), aria: el.getAttribute("aria-label"), exp: el.getAttribute("aria-expanded"), ctl: el.getAttribute("aria-controls"),
        label: labelOf(el, root), text: ["button", "option"].includes(el.tagName.toLowerCase()) || el.getAttribute("role") === "option" ? txt(el).slice(0, 80) : null,
        vis: r.width > 0 && r.height > 0, opts: el.tagName === "SELECT" ? [...el.options].slice(0, 15).map((o) => o.textContent.trim()) : null,
        accept: el.getAttribute("accept"), multiple: el.multiple || null, dataQa: el.getAttribute("data-qa") || el.getAttribute("data-testid") || null,
      });
    }
    for (const h of root.querySelectorAll("*")) if (h.shadowRoot) walk(h.shadowRoot, depth + 1);
  };
  walk(document, 0);
  const sig = {
    recaptcha: !!document.querySelector("script[src*=recaptcha], iframe[src*=recaptcha], .g-recaptcha, [data-sitekey]"),
    hcaptcha: !!document.querySelector("script[src*=hcaptcha], iframe[src*=hcaptcha], .h-captcha"),
    turnstile: !!document.querySelector("script[src*='turnstile'], iframe[src*='challenges.cloudflare']"),
    datadome: !!document.querySelector("script[src*=datadome]") || /datadome/i.test(document.documentElement.innerHTML.slice(0, 200000)),
    forms: document.forms.length, iframes: [...document.querySelectorAll("iframe")].map((f) => f.src).slice(0, 10),
    h1: (document.querySelector("h1")?.textContent || "").trim().slice(0, 120), bodyText: document.body?.innerText?.slice(0, 1500),
  };
  return { sig, fields: out };
};

const browser = await chromium.launch({ args: ["--disable-blink-features=AutomationControlled"] });
const ctx = await browser.newContext({ userAgent: UA, locale: "en-IE", viewport: { width: 1280, height: 900 } });
const summary = [];
for (const t of targets.pages) {
  const pg = await ctx.newPage();
  const rec = { name: t.name, url: t.url };
  try {
    const res = await pg.goto(t.url, { waitUntil: "domcontentloaded", timeout: 45000 });
    rec.status = res?.status();
    await pg.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(4000);
    if (t.click) { await pg.click(t.click, { timeout: 8000 }).catch((e) => (rec.clickErr = e.message.split("\n")[0])); await pg.waitForTimeout(5000); }
    rec.final = pg.url(); rec.title = await pg.title();
    const inv = await pg.evaluate(inventory);
    rec.sig = inv.sig; rec.nfields = inv.fields.length;
    fs.writeFileSync(path.join(OUT, `${t.name}.fields.json`), JSON.stringify(inv, null, 1));
    fs.writeFileSync(path.join(OUT, `${t.name}.html`), (await pg.content()).slice(0, 1_500_000));
    await pg.screenshot({ path: path.join(OUT, `${t.name}.png`), fullPage: true }).catch(() => {});
  } catch (e) { rec.error = e.message.split("\n")[0]; }
  summary.push(rec); console.log(JSON.stringify({ ...rec, sig: rec.sig && { ...rec.sig, bodyText: undefined } }));
  await pg.close();
}
// Ashby: perguntas pelo GraphQL público da própria página.
const Q = `query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) { jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) { id title applicationForm { sections { title fieldEntries { ... on FormFieldEntry { id isRequired isHidden descriptionHtml field } } } } surveyForms { sections { fieldEntries { ... on FormFieldEntry { id isRequired isHidden field } } } } } }`;
for (const [org, id] of targets.ashbyGraphql || []) {
  try {
    const r = await fetch("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting", { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ operationName: "ApiJobPosting", variables: { organizationHostedJobsPageName: org, jobPostingId: id }, query: Q }) });
    const body = await r.text();
    fs.writeFileSync(path.join(OUT, `ashby-gql-${org}.json`), body);
    console.log("ashby gql", org, r.status, body.length);
    summary.push({ name: `ashby-gql-${org}`, status: r.status, bytes: body.length });
  } catch (e) { console.log("ashby gql fail", org, e.message); }
}
// SmartRecruiters: a página do formulário responde fora do navegador?
for (const u of targets.plainGet || []) {
  try { const r = await fetch(u, { headers: { "user-agent": UA, accept: "text/html" } }); const b = await r.text(); console.log("GET", r.status, b.length, u); summary.push({ name: "get", url: u, status: r.status, bytes: b.length, oc: /__OC_CONTEXT__/.test(b) }); fs.writeFileSync(path.join(OUT, `get-${summary.length}.html`), b.slice(0, 800000)); }
  catch (e) { console.log("GET fail", u, e.message); }
}
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
await browser.close();
