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
  // Foto HEIC do iPhone (vinda do Arquivos, do iCloud ou do e-mail; a Fototeca já entrega JPEG): o Safari 17+ abre HEIC.
  // Vira JPEG aqui no aparelho e segue para o leitor de fotos. Onde o navegador não abre, a mensagem "heic" explica.
  if (kind === "heic") {
    const jpg = await heicToJpeg(file).catch(() => null);
    if (!jpg) throw new CvReadError("heic", 415);
    return { ...(await readCvFile(jpg, { onStep, ocr })), name: file.name, size: file.size };
  }
  let pdfjs = null;
  if (kind === "pdf") {
    // 1º no worker (cv-worker.js): a tela não trava. Escaneado ou worker indisponível: segue aqui, como antes.
    const r = await readInWorker(bytes, file, onStep);
    if (r) return { ...r, name: file.name, size: file.size };
    try { pdfjs = await import(new URL("unpdf/index.mjs", VENDOR).href); }
    catch { throw new CvReadError("reader_unavailable", 503); }
  }
  const r = await readCv(bytes, { name: file.name, type: file.type, pdfjs, ocr: ocr ? runOcr : null, onStep });
  return { ...r, name: file.name, size: file.size };
}

// ---------- PDF fora da tela ----------
// Resultado do worker, ou null para ler na página (PDF escaneado, navegador sem worker de módulo, worker com erro).
// Erro de leitura do arquivo (senha, PDF estragado) volta como CvReadError, igual à leitura na página.
let cvWorker = null, warmP = null;
const spawn = () => new Worker(new URL("./cv-worker.js", import.meta.url), { type: "module" });
// Pré-carga (app.js › warmReader, só com rede boa): o worker já baixa e prepara o pdf.js e fica de reserva.
// Assim a leitura não baixa o pdf.js de novo (2 downloads ao mesmo tempo não se aproveitam do cache).
export function warmPdf() {
  if (warmP || cvWorker || typeof Worker === "undefined") return warmP || Promise.resolve();
  warmP = new Promise((done) => {
    let w;
    try { w = spawn(); } catch { return done(); }
    const t = setTimeout(() => end(false), 60000);
    const end = (ok) => { clearTimeout(t); w.onmessage = w.onerror = null; if (ok && !cvWorker) cvWorker = w; else w.terminate(); done(); };
    w.onerror = (e) => { e.preventDefault?.(); end(false); };
    w.onmessage = ({ data: d }) => { if (d && "warm" in d) end(d.warm); }; // o pdf.js manda mensagens suas: só a nossa vale
    w.postMessage({ warm: true });
  }).finally(() => { warmP = null; });
  return warmP;
}
function readInWorker(bytes, file, onStep) {
  if (typeof Worker === "undefined") return Promise.resolve(null);
  return (warmP || Promise.resolve()).then(() => new Promise((resolve, reject) => {
    let w;
    try { w = cvWorker || spawn(); }
    catch { return resolve(null); }
    cvWorker = null; // um arquivo por vez; o worker volta para a reserva quando termina bem
    const end = (fn, v, keep = false) => { clearTimeout(t); w.onmessage = w.onerror = null; if (keep) cvWorker = w; else w.terminate(); fn(v); };
    // Sem resposta (worker não carregou, celular sem memória): lê na página.
    const t = setTimeout(() => end(resolve, null), 60000);
    w.onerror = (e) => { e.preventDefault?.(); end(resolve, null); };
    w.onmessage = ({ data: d }) => {
      if (!d || d.sourceName) return; // mensagem interna do pdf.js
      if (d.step) return onStep(d.step);
      if (d.ok) return end(resolve, d.ok, true);
      if (d.err) return end(reject, new CvReadError(d.err.code, d.err.status), true);
      end(resolve, null, true);
    };
    const copy = bytes.slice().buffer; // cópia: a página ainda precisa dos bytes se o worker devolver para cá
    w.postMessage({ bytes: copy, name: file.name, type: file.type }, [copy]);
  }));
}

// ---------- leitor de fotos (OCR) ----------
let workerP = null;
async function getWorker(onStep) {
  getWorker.load = onStep; // quem lê agora recebe o progresso, mesmo com a pré-carga já em curso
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
        if (stage === "ocr-load") getWorker.load?.({ step: "ocr-load", pct: Math.round((m.progress || 0) * 100) });
        else if (getWorker.cur) getWorker.cur(m.progress || 0);
      },
    }).catch(() => { workerP = null; throw new CvReadError("ocr_unavailable", 503); });
    return w;
  })();
  return workerP;
}

// "Tirar foto do CV" tocado: o leitor de fotos (5,7 MB, o maior download do app) desce enquanto a câmera está aberta.
// Só para quem escolheu a foto. Antes a descida começava depois da foto e era a maior parte da espera no 4G lento.
export function warmOcr() {
  if (typeof document === "undefined" || workerP) return;
  getWorker(() => {}).catch(() => {}); // falhou (sem internet)? a leitura de verdade tenta de novo e explica
}
async function heicToJpeg(file) {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, OCR_MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  c.width = c.height = 0; // solta a memória do canvas já (iPhone: limite baixo para canvas)
  return blob?.size ? new File([blob], String(file.name || "foto").replace(/\.hei[cf]$/i, "") + ".jpg", { type: "image/jpeg" }) : null;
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
    c.width = c.height = 0; // solta já os ~16 MB do canvas (iPhone e Android barato têm pouca memória para canvas)
    pages.push({ items: wordsToItems(data) });
    confs.push(data.confidence || 0);
  }
  getWorker.cur = null;
  onStep({ step: "ocr", page: total, pages: total, pct: 100 });
  return { pages, confidence: Math.round(confs.reduce((a, b) => a + b, 0) / Math.max(1, confs.length)) };
}
