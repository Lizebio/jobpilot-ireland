// Lê o CV de qualquer arquivo comum e devolve texto limpo, na ordem de leitura.
// Puro: roda igual no Node (src/cvfile.js) e no navegador (public/cv-file.js; o build copia este arquivo para o site).
// PDF: posição de cada pedaço de texto (pdf.js via unpdf), colunas em ordem (XY-cut), bullets pelo recuo, sem rodapé.
// Word (.docx), OpenDocument (.odt), RTF e TXT: sem dependência (ZIP com DecompressionStream).
// Foto e PDF escaneado: OCR opcional, injetado por quem chama (public/cv-file.js), e o resultado sai marcado ocr: true.
// Contrato com a interface: scratchpad agents3/arquivos-contract.md (resumo no fim deste arquivo).

export const MAX_BYTES = 15 * 1024 * 1024;

export const MESSAGES = {
  empty: "O arquivo está vazio.",
  too_big: "Arquivo maior que 15 MB. Mande uma versão menor do CV.",
  too_big_inside: "Este arquivo fica grande demais ao abrir. Salve o CV de novo em PDF e mande.",
  pdf_locked: "Este PDF tem senha. Abra, salve uma cópia sem senha e tente de novo.",
  pdf_broken: "Não consegui abrir este PDF. Salve de novo como PDF ou mande o arquivo do Word.",
  no_text: "Este PDF é uma imagem, sem texto. Mande o PDF original ou o arquivo do Word.",
  ocr_failed: "Não consegui ler esta foto. Tire outra com boa luz e o papel reto, ou mande o PDF.",
  ocr_unavailable: "O leitor de fotos não carregou. Confira a internet e tente de novo, ou mande o PDF.",
  doc_legacy: "Este é um arquivo antigo do Word (.doc). No Word, vá em Arquivo › Salvar como e escolha PDF ou .docx.",
  pages: "Este arquivo é do Pages. No Mac, vá em Arquivo › Exportar para › PDF.",
  heic: "Este navegador não abre fotos HEIC. No iPhone, escolha a foto pela Fototeca (ela vira JPG sozinha) ou mande o PDF do CV.",
  too_short: "Li o arquivo, mas achei pouco texto. Confira se é o CV certo.",
  unknown: "Não sei abrir este arquivo. Mande o CV em PDF, Word ou .txt.",
  reader_unavailable: "O leitor de arquivos não carregou. Tente de novo.",
};
export const WARNINGS = {
  ocr: "Lemos o CV por foto. Confira nome, e-mail, telefone e datas.",
  ocr_low: "A foto saiu pouco nítida. Confira tudo com atenção.",
  few_sections: "Não achei as seções de costume (Experiência, Formação). Confira o perfil.",
};
export class CvReadError extends Error {
  constructor(code, status = 422) { super(MESSAGES[code] || MESSAGES.unknown); this.code = code; this.pt = this.message; this.status = status; }
}
const warn = (code) => ({ code, pt: WARNINGS[code] });

// ---------- tipo do arquivo ----------
const latin1 = (u8, a = 0, b = u8.length) => { let s = ""; for (let i = a; i < Math.min(b, u8.length); i++) s += String.fromCharCode(u8[i]); return s; };
const hasName = (u8, name) => latin1(u8).includes(name); // nomes do ZIP ficam sem compressão nos cabeçalhos

/** "pdf" | "docx" | "odt" | "rtf" | "txt" | "doc" | "pages" | "image" | "heic" | "zip" | "unknown" */
export function sniffCv(bytes, name = "", type = "") {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const n = String(name).toLowerCase(), head = latin1(u8, 0, 1024);
  if (head.includes("%PDF-")) return "pdf";
  if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) {
    if (hasName(u8, "word/document.xml")) return "docx";
    if (head.includes("application/vnd.oasis.opendocument.text") || (hasName(u8, "content.xml") && /\.odt$/.test(n))) return "odt";
    if (hasName(u8, "Index/Document.iwa") || hasName(u8, "index.xml") && /\.pages$/.test(n) || /\.pages$/.test(n)) return "pages";
    return /\.docx$/.test(n) ? "docx" : /\.odt$/.test(n) ? "odt" : "zip";
  }
  if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) return "doc";
  if (head.startsWith("{\\rtf")) return "rtf";
  if (/^ftyp(heic|heix|hevc|mif1|msf1)/.test(latin1(u8, 4, 12)) || /\.hei[cf]$/.test(n) || /heic|heif/.test(type)) return "heic";
  if ((u8[0] === 0xff && u8[1] === 0xd8) || (u8[0] === 0x89 && head.slice(1, 4) === "PNG") || head.startsWith("GIF8") || (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP")
    || head.startsWith("BM") && /\.bmp$/.test(n) || /^ftypavif/.test(latin1(u8, 4, 12))) return "image";
  if (/^image\//.test(type)) return "image";
  if ((u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0xfe && u8[1] === 0xff) || (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf)) return "txt";
  const sample = u8.subarray(0, 4096);
  if (!sample.includes(0) && (/\.(txt|md|text)$/.test(n) || /^text\//.test(type) || !/\.\w+$/.test(n) || printable(sample) > 0.9)) return "txt";
  return "unknown";
}
const printable = (u8) => { let ok = 0; for (const b of u8) if (b === 9 || b === 10 || b === 13 || b >= 32) ok++; return u8.length ? ok / u8.length : 0; };

// ---------- texto ----------
export function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder("utf-16le").decode(u8.subarray(2));
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder("utf-16be").decode(u8.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(u8).replace(/^\ufeff/, ""); }
  catch { return new TextDecoder("windows-1252").decode(u8); }
}

// Compostos que perdem o sentido sem hífen ("full-time" partido no fim da linha continua "full-time").
const KEEP_HYPHEN = /^(full|part|self|well|high|long|short|cross|multi|non|co|e|front|back|end|on|off|follow|hands|start|team|fast|award|fine|top|real|first|second|third|day|night|in|out|up|pre|post|re|anti|semi|sub|inter|ex)$/i;
/** Limpa o texto extraído: ligaduras, ícones de fonte, hifenização, espaços e marcadores. */
export function cleanText(t, { ocr = false } = {}) {
  let s = String(t || "").normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b-\u200d\u2060\ufeff\ufffd]/g, "")
    .replace(/[\ue000-\uf8ff]/g, " ") // ícones (Font Awesome etc.)
    .replace(/\u00a0|\u2009|\u202f/g, " ");
  // Hifenização de fim de linha: "manage-\nment" → "management".
  s = s.replace(/(^|[^\p{L}])(\p{L}+)-\n[ \t]*(\p{Ll})/gmu, (m, pre, a, b) => `${pre}${a}${KEEP_HYPHEN.test(a) ? "-" : ""}${b}`);
  // Marcadores: todos viram "• ".
  s = s.replace(/^[ \t]*[•·▪●◦■□➢►✓✔❖▸▹‣⁃○◆◇➤→][ \t]*/gmu, "• ");
  if (ocr) s = s.replace(/^[ \t]*(?:[«»*+¢©®@]{1,2}|e(?= [A-Z]))[ \t]+(?=\S)/gm, "• "); // o OCR troca o "•" por «, +, *, e
  if (ocr) {
    s = s
      // Ícone colado antes do texto: "(o ANA LIMA" (borda da foto), "| DATA ANALYST", "Q Phibsborough" (alfinete), "~ ana@…".
      .replace(/^[ \t]*(?:\(o\)?|\(e\)|[|Q~©®¢™])[ \t]+(?=\S)/gm, "")
      .replace(/^[ \t]*o[ \t]+(?=\p{Lu})/gmu, "• ") // "o HTML, CSS": o "◦" lido como "o"
      // "ana.lima&example.com", "ana.lima©example.com", "ana.lima @ example.com": o "@" lido errado.
      .replace(/([\p{L}\d._%+-]*\p{L}[\p{L}\d._%+-]*)\s?(?:[&©®]|\(@\)?|\s@\s)\s?((?:[a-z\d-]+\.)+[a-z]{2,})\b/giu, "$1@$2")
      // "| support the stockroom", "| am looking": o pronome "I" lido como barra.
      .replace(/(^|[\s.,;:(])\|(?=\s+[a-z])/gm, "$1I").replace(/(^|\s)\|(?='(?:m|ve|d|ll)\b)/gm, "$1I")
      .replace(/\bPower Bl\b/g, "Power BI")
      // E-mail: o OCR troca 0 por O ("lima06" → "limaO6"); e-mail é minúsculo, então "O" encostado em número é zero.
      .replace(/[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu, (m) => m.replace(/O(?=\d)|(?<=\d)O/g, "0").toLowerCase())
      // Linha só com 1 ou 2 sinais soltos ("9", "•", "|"): sujeira da foto, não texto.
      .replace(/^[ \t]*[^\p{L}\n]{1,2}[ \t]*$/gmu, "")
      // Linha com 3 sinais ou menos ("FA", "25,", "El", "—_—"): pedaço da foto ou de um ícone. Sigla conhecida fica.
      .replace(/^[ \t]*(?:• )?([^\n]*)$/gm, (m, t) => (t.replace(/\s/g, "").length <= 3 && !/^(c|r|go|ai|bi|ux|ui|qa|it|pr|hr|seo|sql|aws|gcp|php|css|vba|etl|crm|erp|sap|cnh|ppsn)$/i.test(t.replace(/[\s,.;]/g, "")) ? "" : m));
  }
  return s.split("\n").map((l) => l.replace(/[ ]{2,}/g, " ").replace(/[ \t]+$/g, "").replace(/^ +/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// OCR: palavra com cara de dado (e-mail, telefone, link, ano, o traço entre 2 anos) fica mesmo com pouca certeza: sem ela o
// perfil perde o contato ou a data do emprego, e tudo que vem de foto já vai para "Confira". Lixo com sinal no meio
// da palavra ("eviedacc)ma") sai.
const DATA_WORD = /@|https?:|www\.|\.(com|ie|br|net|org)\b|^[«(]?\+?\(?\d[\d().-]{5,}$|^[«(]?\+\d{2,3}\)?$|^\(?(19|20)\d{2}\)?[-–]?((19|20)\d{2})?$|^[-–—]$/i;
export function keepWord(w) {
  const t = String(w.text || "").trim();
  if (!t) return false;
  if (w.confidence < 60 && /\p{L}[()[\]<>=«»"“”]+\p{L}|[[\]<>=]/u.test(t)) return false;
  return w.confidence > 35 || DATA_WORD.test(t);
}

// ---------- PDF: ordem de leitura pela posição ----------
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const BULLET_CHAR = /^[•·▪●◦■□➢►✓✔❖▸▹‣⁃○◆◇➤→\-–*]\s*/u;

/** Agrupa itens {str,x,y,w,h} (y cresce para baixo, y = linha de base) em linhas. */
export function linesOf(items) {
  const its = items.filter((i) => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of its) {
    let L = null, dup = false;
    // Mesma altura e sem sobrepor outro pedaço na horizontal (foto torta: a linha de baixo encosta na de cima).
    const over = (a) => Math.min(a.x + a.w, it.x + it.w) - Math.max(a.x, it.x) > 0.5 * Math.min(a.w, it.w);
    for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
      if (Math.abs(lines[k].y - it.y) >= Math.max(1.5, 0.45 * Math.min(lines[k].h, it.h))) continue;
      const hit = lines[k].items.find(over);
      if (hit) { if (hit.str === it.str) { dup = true; break; } continue; } // negrito falso: o mesmo texto desenhado 2 vezes
      L = lines[k]; break;
    }
    if (dup) continue;
    if (L) { L.items.push(it); L.h = Math.max(L.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) { l.items.sort((a, b) => a.x - b.x); l.x0 = l.items[0].x; l.x1 = Math.max(...l.items.map((i) => i.x + i.w)); }
  return lines.sort((a, b) => a.y - b.y);
}
function joinLine(items) {
  let s = "", end = null;
  for (const it of items) {
    if (end != null) {
      const gap = it.x - end, fs = it.h || 10;
      s += gap > 1.8 * fs ? "\t" : gap > 0.15 * fs && !/\s$/.test(s) && !/^\s/.test(it.str) ? " " : "";
    }
    s += it.str; end = it.x + it.w;
  }
  return s.replace(/[ ]+\t|\t[ ]+/g, "\t");
}
const boxOf = (a) => ({ x0: Math.min(...a.map((i) => i.x)), x1: Math.max(...a.map((i) => i.x + i.w)), y0: Math.min(...a.map((i) => i.y - i.h)), y1: Math.max(...a.map((i) => i.y)) });
function widestGap(spans, min) {
  spans.sort((a, b) => a[0] - b[0]);
  let best = null, reach = spans[0][1];
  for (let k = 1; k < spans.length; k++) {
    const gap = spans[k][0] - reach;
    if (gap >= min && (!best || gap > best.gap)) best = { gap, at: reach + gap / 2 };
    reach = Math.max(reach, spans[k][1]);
  }
  return best;
}
// XY-cut recursivo. Guarda: se as linhas da esquerda têm par na mesma altura à direita, é coluna de rótulos
// (Europass, datas na margem, tabela "cargo | data") e a leitura segue por linha.
function xycut(items, mh, depth = 0) {
  if (items.length < 4 || depth > 14) return [items];
  const B = boxOf(items), H = B.y1 - B.y0;
  const v = widestGap(items.map((i) => [i.x, i.x + i.w]), 1.4 * mh);
  let okV = false, left, right;
  if (v) {
    left = items.filter((i) => i.x + i.w <= v.at); right = items.filter((i) => i.x >= v.at);
    const lb = left.length && boxOf(left), rb = right.length && boxOf(right);
    // Mesma linha: base, topo ou centro na mesma altura (rótulo menor que o valor muda só a base).
    const near = (a, b) => Math.min(Math.abs(a.y - b.y), Math.abs(a.y - a.h - b.y + b.h), Math.abs(a.y - a.h / 2 - b.y + b.h / 2)) < 0.3 * mh;
    const ll = linesOf(left), rl = linesOf(right), ly = ll, ry = rl;
    const aligned = ll.filter((a) => rl.some((b) => near(a, b))).length / Math.max(1, ll.length);
    // Coluna de rótulos é esparsa (um rótulo ou data para vários parágrafos); barra lateral é densa, com ritmo próprio.
    const sparse = ll.length / Math.max(1, rl.length) < 0.6;
    // Rótulos alinhados à direita (Europass) ou datas na margem também são coluna de rótulos.
    const x1s = ll.map((l) => l.x1), x0s = ll.map((l) => l.x0);
    const rightAligned = ll.length >= 3 && Math.max(...x1s) - Math.min(...x1s) < mh && Math.max(...x0s) - Math.min(...x0s) > 2 * mh;
    const dated = ll.filter((l) => /\b(19|20)\d{2}\b/.test(joinLine(l.items))).length / Math.max(1, ll.length) >= 0.3;
    // Rótulos acompanham o texto do começo ao fim; a barra lateral do LinkedIn acaba no meio da página.
    const spansAll = lb && rb && (lb.y1 - lb.y0) >= 0.7 * (rb.y1 - rb.y0);
    okV = left.length >= 3 && right.length >= 3 && !(aligned >= 0.5 && spansAll && (sparse || rightAligned || dated)) && lb.y1 - lb.y0 > 0.3 * H && rb.y1 - rb.y0 > 0.3 * H;
  }
  const h = widestGap(items.map((i) => [i.y - i.h, i.y]), 0.01);
  const splitH = (min) => {
    if (!h || h.gap < min) return null;
    const top = items.filter((i) => i.y <= h.at), bot = items.filter((i) => i.y > h.at);
    return top.length && bot.length ? [...xycut(top, mh, depth + 1), ...xycut(bot, mh, depth + 1)] : null;
  };
  // Faixa horizontal larga (cabeçalho em toda a largura) vem antes; depois as colunas.
  if (!okV) { const r = splitH(1.6 * mh); if (r) return r; }
  if (okV) return [...xycut(left, mh, depth + 1), ...xycut(right, mh, depth + 1)];
  return [items];
}
// Bullets sem glifo (o navegador desenha o "•" como figura): a linha recuada em relação à margem do bloco vira "• ".
// Linhas quebradas do mesmo parágrafo ou bullet voltam a ser uma linha só.
function blockText(items, mh) {
  const lines = linesOf(items);
  if (!lines.length) return "";
  const margin = Math.min(...lines.map((l) => l.x0));
  const width = Math.max(...lines.map((l) => l.x1)) - margin;
  const level = (x) => Math.round((x - margin) / (0.5 * mh));
  const counts = {}; for (const l of lines) counts[level(l.x0)] = (counts[level(l.x0)] || 0) + 1;
  const atMargin = counts[0] || 0;
  const out = [];
  let prev = null;
  for (const l of lines) {
    let text = joinLine(l.items).trim();
    const indent = l.x0 - margin, lv = level(l.x0);
    const glyph = BULLET_CHAR.test(text) && !/^[-–]\s*\d/.test(text);
    // Recuo de bullet: entre ~0,8 e ~6 corpos, num nível usado por 2+ linhas, num bloco que também tem linhas na margem.
    const indented = !glyph && !text.includes("\t") && !/^[\[(]?\s*(\d{1,2}[/.-])?(\d{1,2}[/.-])?(19|20)\d{2}/.test(text) && indent >= 0.8 * mh && indent <= 6 * mh && counts[lv] >= 2 && atMargin >= 1 && width > 12 * mh;
    if (prev) {
      const gap = l.y - prev.y, sameSize = Math.abs(l.h - prev.h) < 0.15 * mh;
      const prevFull = prev.x1 - margin >= 0.72 * width;
      const contX = Math.abs(l.x0 - prev.textX) < 0.7 * mh;
      const heading = /^[\p{Lu}0-9 ,&/–-]{4,}$/u.test(text);
      // Continua a linha de cima se começa com minúscula, ou se a de cima termina "pendurada" (vírgula, "and", "with a").
      const hanging = /(,|\(|&|\/|-|\b(and|or|of|the|a|an|with|to|for|in|on|at|by|from|as|into|across|e|ou|de|da|do|das|dos|com|para|em|no|na|por|um|uma))$/i.test(prev.text);
      const contact = (t) => /@|https?:|www\.|linkedin\.com|^\+?\(?\d[\d\s().-]{6,}$/i.test(t);
      const flows = (/^\p{Ll}/u.test(text) || hanging) && !contact(text) && !contact(prev.text) && !text.includes("\t") && !prev.text.includes("\t");
      if (!glyph && !heading && flows && sameSize && gap > 0 && gap < 1.75 * l.h && prevFull && contX) {
        const o = out.length - 1;
        out[o] = /\p{L}-$/u.test(out[o]) && /^\p{Ll}/u.test(text) ? `${out[o]}\n${text}` : `${out[o]} ${text}`; // hífen: o cleanText junta a linha
        prev = { ...prev, y: l.y, x1: l.x1, text };
        continue;
      }
    }
    if (indented && !glyph) text = `• ${text}`;
    if (glyph) text = text.replace(BULLET_CHAR, "• ");
    out.push(text);
    const textX = !glyph ? l.x0 : l.items.length > 1 && l.items[0].str.trim().length === 1 ? l.items[1].x : l.x0 + 0.9 * l.h;
    prev = { y: l.y, h: l.h, x1: l.x1, text, textX };
  }
  return out.join("\n");
}
/** Ordena itens soltos {str,x,y,w,h} (PDF ou palavras do OCR) em texto. */
export function orderItems(items) {
  const its = items.filter((i) => i.str && i.str.trim() && i.w >= 0 && i.h > 0);
  if (!its.length) return { text: "", columns: 0 };
  const mh = median(its.map((i) => i.h)) || 10;
  const blocks = xycut(its, mh);
  const xs = new Set(blocks.filter((b) => b.length >= 3).map((b) => Math.round(boxOf(b).x0 / (4 * mh))));
  return { text: blocks.map((b) => blockText(b, mh)).filter(Boolean).join("\n"), columns: Math.max(1, xs.size) };
}

const PAGE_NO = /^(page|página|pagina|p\.)?\s*\d{1,3}\s*((of|de|\/)\s*\d{1,3})?$/i;
/** pages: [{W,H,items:[{str,x,y,w,h}]}] → texto sem cabeçalho/rodapé repetido nem número de página. */
export function pagesToText(pages) {
  const key = (s) => s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  const edge = (pg, l) => l.y < pg.H * 0.08 || l.y - l.h > pg.H * 0.92;
  const perPage = pages.map((pg) => linesOf(pg.items).map((l) => ({ ...l, text: joinLine(l.items).trim() })));
  const counts = {};
  perPage.forEach((ls, i) => new Set(ls.filter((l) => edge(pages[i], l)).map((l) => key(l.text))).forEach((k) => (counts[k] = (counts[k] || 0) + 1)));
  let columns = 1;
  const text = pages.map((pg, i) => {
    const drop = new Set(perPage[i].filter((l) => (edge(pg, l) && PAGE_NO.test(l.text)) || (edge(pg, l) && pages.length > 1 && counts[key(l.text)] > 1 && counts[key(l.text)] >= Math.ceil(pages.length / 2))).flatMap((l) => l.items));
    const r = orderItems(pg.items.filter((it) => !drop.has(it)));
    columns = Math.max(columns, r.columns);
    return r.text;
  }).join("\n");
  return { text, columns };
}

async function pdfPages(pdf) {
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    for (const i of tc.items) {
      if (!("str" in i) || !i.str) continue;
      const [a, b, c, d, e, f] = i.transform;
      if (Math.abs(b) > Math.abs(a) + 0.01 && Math.abs(a) < 0.01) continue; // texto girado (enfeite de barra lateral)
      const [x, y] = vp.convertToViewportPoint(e, f);
      const h = Math.hypot(c, d) || i.height || 10;
      items.push({ str: i.str, x, y, w: i.width || i.str.length * h * 0.5, h });
    }
    pages.push({ W: vp.width, H: vp.height, items });
    page.cleanup?.();
  }
  return pages;
}

// ---------- ZIP, Word, OpenDocument, RTF ----------
// Teto do que um ZIP pode virar ao descomprimir: um .docx de 600 KB pode esconder gigabytes (bomba ZIP).
export const MAX_UNZIPPED = 25 * 1024 * 1024;
async function inflateRaw(u8, budget) {
  const reader = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    budget.left -= value.length;
    if (budget.left < 0) { reader.cancel().catch(() => {}); throw new CvReadError("too_big_inside", 413); }
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** Lê do ZIP só as entradas que `want(nome)` pedir. */
export async function unzip(u8, want) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new CvReadError("unknown");
  let p = dv.getUint32(eocd + 16, true);
  const n = dv.getUint16(eocd + 10, true), out = {}, td = new TextDecoder(), budget = { left: MAX_UNZIPPED };
  for (let k = 0; k < n && p + 46 <= u8.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const raw = u8.subarray(ds, ds + csize);
    out[name] = method === 0 ? raw : method === 8 ? await inflateRaw(raw, budget) : null;
  }
  return out;
}
const ent = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&");
const TAG = /<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;

/** word/document.xml (e cabeçalhos) → texto. Tabela: células de uma linha só viram "a ⇥ b"; senão, uma embaixo da outra. */
export function docxXmlToText(xml) {
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "").replace(/<w:(instrText|delText)\b[\s\S]*?<\/w:\1>/g, "").replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, "");
  const stack = [{ buf: "" }]; // pilha de células/linhas de tabela
  const top = () => stack[stack.length - 1];
  let inT = false, m;
  TAG.lastIndex = 0;
  while ((m = TAG.exec(xml))) {
    if (m[5] != null) { if (inT) top().buf += ent(m[5]); continue; }
    const [, close, n, , self] = m;
    if (n === "w:t") inT = !close && !self;
    else if (n === "w:tab" && !close) top().buf += "\t";
    else if ((n === "w:br" || n === "w:cr") && !close) top().buf += "\n";
    else if (n === "w:noBreakHyphen") top().buf += "-";
    else if (n === "w:numPr" && !close && !self) top().bullet = true;
    else if (n === "w:p" && !close && !self) top().pStart = top().buf.length;
    else if (n === "w:p" && (close || self)) {
      const t = top();
      if (t.bullet && t.pStart != null) t.buf = t.buf.slice(0, t.pStart) + "• " + t.buf.slice(t.pStart).replace(/^\s+/, "");
      t.bullet = false; t.buf += "\n";
    } else if (n === "w:tr" && !close) stack.push({ row: true, cells: [], buf: "" });
    else if (n === "w:tc" && !close) stack.push({ buf: "" });
    else if (n === "w:tc" && close) { const c = stack.pop(); top().cells?.push(c.buf.trim()); }
    else if (n === "w:tr" && close) {
      const r = stack.pop(), cells = (r.cells || []).filter(Boolean);
      top().buf += (cells.every((c) => !c.includes("\n")) ? cells.join("\t") : cells.join("\n")) + "\n";
    }
  }
  return stack[0].buf;
}
/** content.xml do ODT → texto. */
export function odtXmlToText(xml) {
  const body = xml.slice(Math.max(0, xml.indexOf("<office:body")));
  let out = "", item = 0, m;
  const cells = [];
  TAG.lastIndex = 0;
  while ((m = TAG.exec(body))) {
    if (m[5] != null) { out += ent(m[5]); continue; }
    const [, close, n, attrs, self] = m;
    if (n === "text:list-item") item = close ? 0 : 1;
    else if ((n === "text:p" || n === "text:h") && !close && !self && item === 1) { item = 2; out += "• "; }
    else if ((n === "text:p" || n === "text:h") && (close || self)) out += "\n";
    else if (n === "text:tab") out += "\t";
    else if (n === "text:line-break") out += "\n";
    else if (n === "text:s") out += " ".repeat(+(/text:c="(\d+)"/.exec(attrs)?.[1] || 1));
    else if (n === "text:note" && !close) cells.push(out.length);
    else if (n === "text:note" && close) out = out.slice(0, cells.pop()); // notas de rodapé fora
  }
  return out;
}
/** RTF → texto (Word, LibreOffice, TextEdit). */
export function rtfToText(rtf) {
  let out = "", depth = 0, skipAt = -1, uc = 1, skipN = 0;
  const ucs = [];
  const DEST = /^(fonttbl|colortbl|stylesheet|info|pict|header|footer|headerl|headerr|headerf|footerl|footerr|footerf|object|themedata|datastore|xmlnstbl|listtable|listoverridetable|rsidtbl|generator|latentstyles|pgdsctbl|filetbl|revtbl|pntxta|pntxtb|fldinst|shpinst|nonshppict|bkmkstart|bkmkend|footnote)$/;
  const dec = new TextDecoder("windows-1252");
  for (let i = 0; i < rtf.length; i++) {
    const c = rtf[i];
    if (c === "{") { ucs.push(uc); depth++; continue; }
    if (c === "}") { if (depth === skipAt) skipAt = -1; depth--; uc = ucs.pop() ?? 1; continue; }
    if (c === "\\") {
      const m = /^\\(?:([a-z]+)(-?\d+)? ?|'([0-9a-f]{2})|([^a-z]))/i.exec(rtf.slice(i, i + 40));
      if (!m) continue;
      i += m[0].length - 1;
      if (skipAt >= 0) continue;
      if (m[4] === "*") { skipAt = depth; continue; }
      if (m[4]) { if (m[4] === "~") out += " "; else if ("\\{}".includes(m[4])) out += m[4]; else if (m[4] === "\n" || m[4] === "\r") out += "\n"; continue; }
      if (m[3]) { if (skipN) { skipN--; continue; } out += dec.decode(new Uint8Array([parseInt(m[3], 16)])); continue; }
      const w = m[1], a = m[2];
      if (w === "listtext" || w === "pntext") { out += "• "; skipAt = depth; continue; } // marcador de lista: o glifo vem em fonte de símbolo
      if (DEST.test(w)) { skipAt = depth; continue; }
      if (w === "u") { out += String.fromCharCode((+a + 65536) % 65536); skipN = uc; continue; }
      if (w === "uc") { uc = +a; continue; }
      if (w === "par" || w === "line" || w === "row" || w === "sect" || w === "page") out += "\n";
      else if (w === "tab") out += "\t";
      else if (w === "cell") out += "\n";
      else if (w === "bullet") out += "•";
      else if (w === "emdash") out += "—"; else if (w === "endash") out += "–";
      else if (w === "lquote" || w === "rquote") out += "'"; else if (w === "ldblquote" || w === "rdblquote") out += '"';
      continue;
    }
    if (skipAt >= 0 || c === "\r" || c === "\n") continue;
    if (skipN) { skipN--; continue; }
    out += c;
  }
  return out.replace(/\t+\n/g, "\n");
}

// ---------- leitura completa ----------
const SECTION_HINT = /^(experience|work experience|employment|work history|professional experience|education|skills|experiência|experiencia|formação|formacao|habilidades|competências|summary|profile|resumo|perfil|languages|idiomas)\b/im;
const letterRatio = (t) => { const s = t.replace(/\s/g, ""); return s.length ? (s.match(/\p{L}/gu) || []).length / s.length : 0; };

/**
 * Lê o CV. bytes: Uint8Array. Opções:
 * - pdfjs: módulo do unpdf (getDocumentProxy). Obrigatório para PDF.
 * - ocr: async ({ kind: "image", bytes, type } | { kind: "pdf", pdf }, { onStep }) → { items:[{str,x,y,w,h}] por página em pages, confidence }.
 *   Sem ocr, foto vira erro "ocr_unavailable" e PDF sem texto vira "no_text".
 * - onStep(ev): { step: "open"|"pages"|"ocr-load"|"ocr"|"done", ... }.
 */
export async function readCv(bytes, { name = "", type = "", pdfjs = null, ocr = null, onStep = () => {} } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!u8.length) throw new CvReadError("empty", 400);
  if (u8.length > MAX_BYTES) throw new CvReadError("too_big", 413);
  const kind = sniffCv(u8, name, type);
  if (["doc", "pages", "heic", "unknown", "zip"].includes(kind)) throw new CvReadError(kind === "doc" ? "doc_legacy" : kind === "zip" ? "unknown" : kind, 415);
  onStep({ step: "open", kind, name });
  let text = "", pages = 1, columns = 1, usedOcr = false, confidence = null;
  const runOcr = async (input) => {
    if (!ocr) throw new CvReadError(kind === "pdf" ? "no_text" : "ocr_unavailable");
    let r;
    try { r = await ocr(input, { onStep }); } catch (e) { throw e instanceof CvReadError ? e : new CvReadError("ocr_failed"); }
    const parts = (r.pages || []).map((pg) => orderItems(pg.items || []));
    usedOcr = true; confidence = r.confidence ?? null;
    columns = Math.max(1, ...parts.map((p) => p.columns));
    return parts.map((p) => p.text).join("\n");
  };
  if (kind === "pdf") {
    if (!pdfjs) throw new CvReadError("reader_unavailable", 500);
    let pdf;
    try { pdf = await pdfjs.getDocumentProxy(new Uint8Array(u8)); }
    catch (e) { throw new CvReadError(/password/i.test(`${e?.name} ${e?.message}`) ? "pdf_locked" : "pdf_broken", 422); }
    pages = pdf.numPages;
    onStep({ step: "pages", pages });
    const r = pagesToText(await pdfPages(pdf));
    text = r.text; columns = r.columns;
    // Sem camada de texto (escaneado) ou com fonte sem mapa (texto vira símbolos): lê como foto.
    const clean = cleanText(text);
    if (clean.replace(/\s/g, "").length < 50 * Math.min(pages, 2) || letterRatio(clean) < 0.45) text = await runOcr({ kind: "pdf", pdf });
    await pdf.destroy?.();
  } else if (kind === "image") {
    text = await runOcr({ kind: "image", bytes: u8, type });
  } else if (kind === "docx") {
    const z = await unzip(u8, (f) => f === "word/document.xml" || /^word\/header\d*\.xml$/.test(f));
    if (!z["word/document.xml"]) throw new CvReadError("unknown", 415);
    const td = new TextDecoder();
    const heads = Object.keys(z).filter((f) => f !== "word/document.xml").sort().map((f) => docxXmlToText(td.decode(z[f])).trim()).filter(Boolean);
    const body = docxXmlToText(td.decode(z["word/document.xml"]));
    text = [...new Set(heads)].filter((h) => !body.includes(h)).join("\n") + "\n" + body; // nome e contato no cabeçalho do Word
  } else if (kind === "odt") {
    const z = await unzip(u8, (f) => f === "content.xml");
    if (!z["content.xml"]) throw new CvReadError("unknown", 415);
    text = odtXmlToText(new TextDecoder().decode(z["content.xml"]));
  } else if (kind === "rtf") {
    text = rtfToText(latin1(u8));
  } else {
    text = decodeText(u8);
  }
  text = cleanText(text, { ocr: usedOcr });
  if (text.replace(/\s/g, "").length < 50) throw new CvReadError(usedOcr ? "ocr_failed" : kind === "pdf" ? "no_text" : "too_short");
  const warnings = [];
  if (usedOcr) warnings.push(warn("ocr"));
  if (usedOcr && confidence != null && confidence < 75) warnings.push(warn("ocr_low"));
  if (!SECTION_HINT.test(text)) warnings.push(warn("few_sections"));
  onStep({ step: "done", kind, pages, ocr: usedOcr });
  return {
    text, kind, pages, columns, ocr: usedOcr, confidence, warnings,
    confirm: usedOcr ? ["personal.name", "personal.email", "personal.phone", "experience.dates"] : [],
  };
}
