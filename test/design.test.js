// Sistema visual: o número de exceções só pode cair, e os pares de cor passam no AA (4,5:1) no claro e no escuro.
// Se um teste daqui falhar: use uma classe e os tokens de public/styles.css em vez de style="" ou font-size solto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
// Telas do app: app.js e os módulos de tela (vale também depois de dividir o app.js). sw.js fica de fora: a página offline não usa o styles.css.
const PUB = new URL("../public/", import.meta.url);
const screens = readdirSync(PUB).filter((f) => f.endsWith(".js") && f !== "sw.js").map((f) => [f, readFileSync(new URL(f, PUB), "utf8")]);

// Base medida em 24/12/2026, depois da etapa B (style="" estáticos viraram classes). Baixou? Atualize para baixo.
// Os que restam têm valor calculado (largura da barra, cor do status) e precisam ficar no style.
const BASE = { inlineStyles: 14, offScaleFonts: 4 };

test("nenhum style=\"\" com valor fixo nas telas", () => {
  const fixed = screens.flatMap(([f, s]) => (s.match(/style="[^"$]*"/g) || []).map((m) => `${f}: ${m}`));
  assert.deepEqual(fixed, [], "use uma classe (componente ou utilitário de public/styles.css) em vez de style fixo");
});

test("style=\"\" com valor calculado não aumenta", () => {
  const n = screens.reduce((t, [, s]) => t + (s.match(/style="/g) || []).length, 0);
  assert.ok(n <= BASE.inlineStyles, `as telas têm ${n} style="" (base ${BASE.inlineStyles}). Use uma classe em styles.css.`);
});

test("styles.css não ganha font-size fora da escala", () => {
  const off = (css.match(/font-size:\s*[^;}]+/g) || []).filter((d) => !/var\(--t-/.test(d));
  assert.ok(off.length <= BASE.offScaleFonts, `font-size fora da escala (--t-2xs a --t-3xl): ${off.join(" | ")}`);
});

// Letra grande do celular = zoom: 200% num celular de 390 px é uma tela de 195 px. Largura mínima fixa e grade
// auto-fill com coluna fixa empurram a tela para o lado; use min(Npx, 100%). Medido de verdade por test/e2e/m-visual.mjs.
test("nada de largura mínima fixa que empurra a tela para o lado com letra grande", () => {
  const minw = [...css.matchAll(/[{;\s]min-width:\s*(\d+)px\s*(?:!important\s*)?[;}]/g)].filter((m) => Number(m[1]) > 120).map((m) => m[0].trim());
  assert.deepEqual(minw, [], "troque min-width: Npx por min-width: min(Npx, 100%)");
  const grid = (css.match(/repeat\(auto-(?:fill|fit),\s*minmax\(\d+px/g) || []);
  assert.deepEqual(grid, [], "em repeat(auto-fill/auto-fit, minmax(...)), use minmax(min(Npx, 100%), 1fr)");
});

test("movimento novo some com “reduzir movimento”", () => {
  // Cada animação nomeada tem de estar desligada num bloco prefers-reduced-motion (ou no * geral, que já existe).
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*, \*::before, \*::after \{ animation: none !important; transition: none !important;/);
});

test("modo escuro tem um bloco só, ligado a html[data-theme]", () => {
  assert.equal((css.match(/:root\[data-theme="dark"\]\s*\{/g) || []).length, 1);
  assert.doesNotMatch(css, /prefers-color-scheme/);
});

const block = (sel) => {
  const i = css.indexOf(sel); assert.ok(i >= 0, sel);
  const body = css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
};
const light = block(":root {");
const dark = { ...light, ...block(':root[data-theme="dark"] {') };
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort(); return (y + 0.05) / (x + 0.05); };
const PAIRS = [["ink", "paper"], ["ink-2", "paper"], ["ink-3", "paper"], ["ink-3", "card"], ["ink-3", "surface"],
  ["on-forest-2", "forest-2"], ["on-btn", "btn"], ["gold-ink", "gold-soft"], ["warn-ink", "warn-soft"],
  ["moss-ink", "moss-soft"], ["bad-ink", "bad-soft"], ["moss", "card"]];

for (const [mode, t] of [["claro", light], ["escuro", dark]]) {
  test(`contraste AA no ${mode}`, () => {
    for (const [fg, bg] of PAIRS) {
      assert.ok(t[fg] && t[bg], `token ausente: --${fg} ou --${bg}`);
      const r = ratio(t[fg], t[bg]);
      assert.ok(r >= 4.5, `--${fg} em --${bg} no ${mode}: ${r.toFixed(2)}:1 (mínimo 4,5)`);
    }
  });
}
