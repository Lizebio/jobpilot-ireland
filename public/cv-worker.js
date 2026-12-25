// Lê o CV em PDF fora da tela (public/cv-file.js manda o arquivo para cá). O pdf.js tem 1,4 MB de código e, na
// página, travava a tela por mais de 1 s num celular barato enquanto a animação "Lendo seu CV" rodava.
// PDF escaneado (precisa de OCR, que desenha a página num canvas): responde { main: true } e a página lê, como antes.
// Mensagem: { bytes: ArrayBuffer, name, type } → { step } (vários), depois { ok: resultado } | { err: { code, status } } | { main: true }.
// { warm: true } → { warm: true | false }: só baixa e prepara o pdf.js (pré-carga com rede boa).
import { readCv, CvReadError } from "./cvread.js";

const VENDOR = new URL("./vendor/", self.location.href);
let pdfjsP = null;
// addEventListener, não onmessage: o pdf.js, carregado num worker, também escuta mensagens (e manda um "ready" seu).
self.addEventListener("message", async (e) => {
  if (!e.data || e.data.sourceName) return; // mensagem interna do pdf.js
  const { bytes, name, type, warm } = e.data;
  pdfjsP ||= import(new URL("unpdf/index.mjs", VENDOR).href).catch((err) => { pdfjsP = null; throw err; });
  // Pré-carga: baixa o pdf.js e o prepara (getDocumentProxy importa o pdfjs.mjs de 1,4 MB na 1ª vez).
  if (warm) return pdfjsP.then((m) => m.getResolvedPDFJS?.()).then(() => self.postMessage({ warm: true }), () => self.postMessage({ warm: false }));
  try {
    const pdfjs = await pdfjsP.catch(() => { throw new CvReadError("reader_unavailable", 503); });
    const ocr = async () => { throw new CvReadError("__main"); };
    const r = await readCv(new Uint8Array(bytes), { name, type, pdfjs, ocr, onStep: (step) => self.postMessage({ step }) });
    self.postMessage({ ok: r });
  } catch (err) {
    if (err instanceof CvReadError && err.code === "__main") self.postMessage({ main: true });
    else if (err instanceof CvReadError) self.postMessage({ err: { code: err.code, status: err.status } });
    else self.postMessage({ main: true }); // erro do worker (pdf.js sem algo que ele precisa): tenta na página
  }
});
