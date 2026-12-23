// Lê o CV que a pessoa solta ou escolhe, aqui no aparelho (os dois modos: GitHub Pages e servidor).
// PDF, Word (.docx), OpenDocument, RTF, TXT e foto. Nada sai do aparelho: no modo servidor, só o texto vai para a conta da pessoa.
// Foto ou PDF escaneado: leitor de fotos (tesseract.js, hospedado no próprio site em vendor/ocr/), baixado só na 1ª vez que precisa.
// Contrato: readCvFile(file, { onStep, ocr }) → { text, kind, pages, columns, ocr, confidence, confirm, warnings, name, size }.
// Erros: CvReadError { code, pt }; mostre e.pt. Se code === "reader_unavailable", mande o arquivo para /api/profile/import-file.
import { readCv, sniffCv, CvReadError, MESSAGES, WARNINGS, MAX_BYTES } from "./cvread.js";

export { CvReadError, MESSAGES, WARNINGS, sniffCv };

const VENDOR = new URL("./vendor/", import.meta.url);
const OCR_MAX_PAGES = 4, OCR_MAX_SIDE = 2400;

/** Tipo do arquivo, olhando o conteúdo (não só a extensão). */
export async function sniffFile(file) {
  const bytes = new Uint8Array(await file.slice(0, Math.min(file.size, MAX_BYTES)).arrayBuffer());
  return sniffCv(bytes, file.name, file.type);
}

export async function readCvFile(file, { onStep = () => {}, ocr = true } = {}) {
  if (!file || !file.size) throw new CvReadError("empty", 400);
  if (file.size > MAX_BYTES) throw new CvReadError("too_big", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffCv(bytes, file.name, file.type);
  let pdfjs = null;
  if (kind === "pdf") {
    try { pdfjs = await import(new URL("unpdf/index.mjs", VENDOR).href); }
    catch { throw new CvReadError("reader_unavailable", 503); }
  }
  const r = await readCv(bytes, { name: file.name, type: file.type, pdfjs, ocr: ocr ? runOcr : null, onStep });
  return { ...r, name: file.name, size: file.size };
}

// ---------- leitor de fotos (OCR) ----------
let workerP = null;
async function getWorker(onStep) {
  if (workerP) return workerP;
  workerP = (async () => {
    let T;
    try { T = await import(new URL("ocr/tesseract.esm.min.js", VENDOR).href); }
    catch { workerP = null; throw new CvReadError("ocr_unavailable", 503); }
    const createWorker = T.createWorker || T.default?.createWorker;
    let stage = "ocr-load";
    const w = await createWorker(["eng", "por"], 1, {
      workerPath: new URL("ocr/worker.min.js", VENDOR).href,
      corePath: new URL("ocr/", VENDOR).href,
      langPath: new URL("ocr/lang", VENDOR).href.replace(/\/$/, ""),
      gzip: true,
      workerBlobURL: false,
      logger: (m) => {
        if (/recogniz/i.test(m.status || "")) stage = "ocr";
        if (stage === "ocr-load") onStep({ step: "ocr-load", pct: Math.round((m.progress || 0) * 100) });
        else if (getWorker.cur) getWorker.cur(m.progress || 0);
      },
    }).catch(() => { workerP = null; throw new CvReadError("ocr_unavailable", 503); });
    return w;
  })();
  return workerP;
}

// Desenha a imagem num canvas de tamanho razoável (foto de celular tem 4000 px), já com a rotação da câmera.
async function imageCanvas(bytes, type) {
  let bmp;
  try { bmp = await createImageBitmap(new Blob([bytes], { type: type || "image/jpeg" }), { imageOrientation: "from-image" }); }
  catch { throw new CvReadError(/heic|heif/i.test(type) ? "heic" : "ocr_failed"); }
  const k = Math.min(1, OCR_MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}
async function pdfPageCanvas(pdf, n) {
  const page = await pdf.getPage(n);
  const vp1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(3, OCR_MAX_SIDE / Math.max(vp1.width, vp1.height)) });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return c;
}
// Linhas do OCR → itens {str,x,y,w,h} para o mesmo ordenador de colunas do PDF. Cada linha vira um item; se a linha
// atravessa um vão largo (o OCR juntou as duas colunas), ela é partida ali.
function wordsToItems(data) {
  const items = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const h = l.rowAttributes?.row_height || l.bbox.y1 - l.bbox.y0;
    let seg = null;
    for (const w of l.words || []) {
      if (!(w.confidence > 35 && w.text.trim())) continue;
      if (seg && w.bbox.x0 - seg.x1 > 1.5 * h) { items.push(seg); seg = null; }
      if (!seg) seg = { str: w.text, x: w.bbox.x0, x1: w.bbox.x1, y: l.bbox.y1, h };
      else { seg.str += " " + w.text; seg.x1 = w.bbox.x1; }
    }
    if (seg) items.push(seg);
  }
  return items.map(({ x1, ...i }) => ({ ...i, w: x1 - i.x }));
}
async function runOcr(input, { onStep }) {
  const w = await getWorker(onStep);
  const canvases = [];
  let total = 1;
  if (input.kind === "image") canvases.push(() => imageCanvas(input.bytes, input.type));
  else { total = Math.min(OCR_MAX_PAGES, input.pdf.numPages); for (let n = 1; n <= total; n++) canvases.push(() => pdfPageCanvas(input.pdf, n)); }
  const pages = [], confs = [];
  for (let i = 0; i < canvases.length; i++) {
    getWorker.cur = (p) => onStep({ step: "ocr", page: i + 1, pages: total, pct: Math.round(((i + p) / total) * 100) });
    onStep({ step: "ocr", page: i + 1, pages: total, pct: Math.round((i / total) * 100) });
    const c = await canvases[i]();
    const { data } = await w.recognize(c, {}, { blocks: true, text: false });
    pages.push({ items: wordsToItems(data) });
    confs.push(data.confidence || 0);
  }
  getWorker.cur = null;
  onStep({ step: "ocr", page: total, pages: total, pct: 100 });
  return { pages, confidence: Math.round(confs.reduce((a, b) => a + b, 0) / Math.max(1, confs.length)) };
}
