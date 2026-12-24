// Gera public/og.png (1200×630, a prévia do link no WhatsApp, Facebook e buscadores) a partir de um cartão HTML,
// com as fontes e as cores do app. Texto que não envelhece: nenhum número do dia, nenhuma pessoa ou empresa inventada.
// Uso (manual, quando a marca mudar): npm i --no-save playwright && node scripts/og-image.mjs [saída]
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { logoMark } from "../public/ui.js";

const out = process.argv[2] || new URL("../public/og.png", import.meta.url).pathname;
const font = (f) => `data:font/woff2;base64,${readFileSync(new URL(`../public/fonts/${f}`, import.meta.url)).toString("base64")}`;
const chip = (t) => `<span class="chip">${t}</span>`;
const line = (w, c = "") => `<i class="ln ${c}" style="width:${w}%"></i>`;

export const OG_TEXT = { h1: "Um CV sob medida para cada vaga na Irlanda.", sub: "Vagas reais todo dia · grátis no lançamento" };

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Bricolage; src: url(${font("bricolage.woff2")}) format("woff2"); font-weight: 200 800; }
@font-face { font-family: Geist; src: url(${font("geist.woff2")}) format("woff2"); font-weight: 100 900; }
@font-face { font-family: Mono; src: url(${font("geist-mono.woff2")}) format("woff2"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; font-family: Geist, sans-serif; color: #f4f1ea;
  background: radial-gradient(1100px 620px at 0% 0%, #1d5439 0%, #123826 55%, #0e2c1e 100%); display: flex; align-items: center; padding: 0 64px; gap: 48px; }
.copy { flex: 1 1 0; }
.brand { display: flex; align-items: center; gap: 14px; font-family: Bricolage; font-weight: 700; font-size: 30px; }
.brand svg { width: 46px; height: 46px; color: #f4f1ea; }
.brand i { font-style: normal; color: #e9b949; }
.brand small { font-family: Mono; font-weight: 400; font-size: 15px; letter-spacing: .18em; color: #a9c4b3; margin-left: 8px; }
h1 { font-family: Bricolage; font-weight: 700; font-size: 66px; line-height: 1.04; letter-spacing: -0.02em; margin: 34px 0 22px; }
h1 em { font-style: normal; color: #e9b949; }
.sub { font-size: 26px; color: #d7e3da; }
.chips { display: flex; gap: 10px; margin-top: 34px; }
.chip { font-family: Mono; font-size: 16px; letter-spacing: .06em; padding: 9px 16px; border: 1.5px solid rgba(244,241,234,.28); border-radius: 99px; color: #e3ece5; }
.art { flex: 0 0 400px; height: 440px; position: relative; }
.card { position: absolute; background: #fbfaf6; border-radius: 18px; box-shadow: 0 30px 60px -20px rgba(0,0,0,.55); padding: 26px 26px; color: #17160f; }
.cv { left: 0; top: 40px; width: 290px; height: 370px; transform: rotate(-3deg); }
.job { right: 0; top: 0; width: 230px; height: 200px; transform: rotate(4deg); background: #f4f1ea; }
.k { font-family: Mono; font-size: 12px; letter-spacing: .14em; color: #6b675b; text-transform: uppercase; }
.t { font-family: Bricolage; font-weight: 700; font-size: 22px; margin: 6px 0 14px; }
.ln { display: block; height: 9px; border-radius: 9px; background: #e2dccd; margin: 10px 0; }
.ln.g { background: #fbf0d1; height: 14px; }
.ln.m { background: #cfe0d3; }
.tag { display: inline-block; font-size: 13px; font-weight: 600; background: #fbf0d1; color: #6e500a; border-radius: 6px; padding: 4px 9px; margin: 4px 6px 0 0; }
.uk { position: absolute; left: 26px; bottom: 22px; font-family: Mono; font-size: 12px; letter-spacing: .1em; color: #12402a; background: #e3ede4; border-radius: 99px; padding: 6px 12px; }
.seal { position: absolute; right: 20px; bottom: 10px; width: 120px; height: 120px; color: #e9b949; filter: drop-shadow(0 12px 24px rgba(0,0,0,.4)); }
</style></head><body>
<div class="copy">
  <div class="brand">${logoMark()}<span>Stamp<i>Wise</i></span><small>IRELAND</small></div>
  <h1>Um CV sob medida para <em>cada vaga</em> na Irlanda.</h1>
  <p class="sub">${OG_TEXT.sub}</p>
  <div class="chips">${["STAMP 2", "STAMP 1G", "STAMP 4", "EU"].map(chip).join("")}</div>
</div>
<div class="art" aria-hidden="true">
  <div class="card cv"><p class="k">Curriculum vitae</p><p class="t">Seu nome</p>${line(70)}<p class="k" style="margin-top:22px">Experience</p>${line(36, "g")}${line(88)}${line(76)}${line(30, "g")}${line(82)}<p class="k" style="margin-top:22px">Skills</p>${line(64, "m")}${line(48)}<span class="uk">EN-GB</span></div>
  <div class="card job"><p class="k">Vaga · Irlanda</p><p class="t">A vaga que você escolheu</p><span class="tag">o que ela pede</span><span class="tag">o que você tem</span>${line(80)}</div>
  <div class="seal">${logoMark().replace('class="logo-mark "', 'class="logo-mark" style="width:120px;height:120px;color:#123826"')}</div>
</div>
</body></html>`;

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
writeFileSync(out, await page.screenshot({ type: "png" }));
await browser.close();
// O degradê pesa (~240 KB). Paleta de 192 cores com Pillow: ~90 KB, sem diferença visível. Sem Pillow, fica o PNG cheio.
try {
  execFileSync("python3", ["-c", "import sys; from PIL import Image; im=Image.open(sys.argv[1]).convert('RGB'); im.quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(sys.argv[1], optimize=True)", out]);
} catch { console.warn("Sem python3 + Pillow: og.png ficou sem compactar (o WhatsApp prefere menos de 300 KB)."); }
console.log(`og.png: ${out} (${(statSync(out).size / 1024).toFixed(0)} KB)`);
