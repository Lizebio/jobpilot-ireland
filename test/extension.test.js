import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { extractText, getDocumentProxy } from "unpdf";
import { zipDir } from "../scripts/zip-extension.mjs";
import { cvPdfBytes, letterPdfBytes, pdfName } from "../public/cv-pdf.js";
import { SAMPLE_PROFILE as P } from "../public/sample-profile.js";

const text = async (bytes) => (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text;

test("extensão: manifesto válido e todos os arquivos citados existem", () => {
  const m = JSON.parse(fs.readFileSync("extension/manifest.json", "utf8"));
  assert.equal(m.manifest_version, 3);
  const files = [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons), ...m.content_scripts.flatMap((c) => c.js)];
  for (const f of files) assert.ok(fs.existsSync(`extension/${f}`), f);
  assert.deepEqual(m.permissions.sort(), ["activeTab", "alarms", "notifications", "scripting", "storage"], "sem permissões além do necessário (notifications: resumo diário, 1.4.0)");
});

test("extensão: .zip para baixar tem todos os arquivos", () => {
  const z = zipDir("extension");
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  const end = z.length - 22;
  assert.equal(z.readUInt32LE(end), 0x06054b50);
  assert.equal(z.readUInt16LE(end + 10), fs.readdirSync("extension", { recursive: true }).filter((f) => fs.statSync(`extension/${f}`).isFile()).length);
  assert.ok(z.includes("stampwise-extension/manifest.json"));
  assert.ok(zipDir("extension").equals(z), "o mesmo conteúdo gera o mesmo arquivo");
});

test("PDF do navegador: CV e carta com texto de verdade, acentos e várias páginas", async () => {
  const cv = { headline: "Customer Success", summary: "Atendimento em português — “ótimo” €50", skills: P.skills, experience: [...P.experience, ...P.experience, ...P.experience], education: P.education, languages: P.languages };
  const pdf = cvPdfBytes(cv, P);
  assert.equal(String.fromCharCode(...pdf.slice(0, 5)), "%PDF-");
  const t = await text(pdf);
  for (const s of ["Mariana Costa", "PROFESSIONAL EXPERIENCE", "Stamp 1G", "português", "“ótimo” €50", "Zendesk", "References available"]) assert.ok(t.includes(s), s);
  assert.ok(!t.includes("[object Object]"));
  const lt = await text(letterPdfBytes({ body: "Dear Hiring Manager,\n\nI would love to join.\n\nKind regards,\nMariana" }, P));
  assert.match(lt, /Dear Hiring Manager/); assert.match(lt, /Kind regards,\s*\nMariana/);
  assert.equal(pdfName("Ana Lúcia Souza"), "Ana_Lucia_Souza_CV.pdf");
  assert.equal(pdfName("Ana", "Cover_Letter"), "Ana_Cover_Letter.pdf");
});

test("extensão 1.4.0: localhost só na extensão carregada da pasta (a da loja ignora)", async () => {
  const vm = await import("node:vm");
  const m = JSON.parse(fs.readFileSync("extension/manifest.json", "utf8"));
  assert.equal(m.version, "1.4.1");
  assert.deepEqual(m.permissions, ["storage", "activeTab", "scripting", "alarms", "notifications"], "1.4.0: só notifications de novo (justificada na loja)");
  assert.ok(!m.host_permissions, "nenhum host novo: o feed vem do próprio site (GitHub Pages aceita qualquer origem)");
  const code = fs.readFileSync("extension/bridge.js", "utf8");
  const run = (host, manifest) => {
    const ds = {};
    const ctx = { globalThis: null, location: { hostname: host, origin: `http://${host}`, pathname: "/" }, window: { addEventListener() {}, postMessage() {} },
      document: { title: "StampWise", documentElement: { dataset: ds }, querySelector: () => null },
      chrome: { runtime: { getManifest: () => manifest, sendMessage: () => Promise.resolve() }, storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } } };
    ctx.globalThis = ctx;
    vm.runInNewContext(code, ctx);
    return ds.stampwiseExt;
  };
  assert.equal(run("localhost", { version: "1.2.0" }), "1.2.0", "pasta (desenvolvimento): conversa com localhost");
  assert.equal(run("localhost", { version: "1.2.0", update_url: "https://clients2.google.com/service/update2/crx" }), undefined, "loja: ignora localhost");
  assert.equal(run("127.0.0.1", { version: "1.2.0", update_url: "x" }), undefined);
  assert.equal(run("lizebio.github.io", { version: "1.2.0", update_url: "x" }), "1.2.0");
  // A fila só aceita formulários que sabe preencher.
  const bg = fs.readFileSync("extension/background.js", "utf8");
  const re = new RegExp(bg.match(/const QUEUE_URL = \/(.+)\/;/)[1]);
  for (const u of ["https://job-boards.greenhouse.io/embed/job_app?for=a&token=1", "https://apply.workable.com/yugo/j/0CDA6985AD/apply/", "https://jobs.smartrecruiters.com/Acme/1", "https://jobs.ashbyhq.com/wayflyer/6326ad30-84e0-43a8-860b-6b2eb720aec5/application"]) assert.ok(re.test(u), u);
  for (const u of ["https://www.linkedin.com/jobs/view/1", "https://ie.indeed.com/viewjob?jk=1", "https://jobs.lever.co/x/1", "https://evil.com/apply.workable.com/"]) assert.ok(!re.test(u), u);
});
