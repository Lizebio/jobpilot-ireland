// Extrai o texto de um CV enviado como arquivo: PDF (com colunas em ordem), Word (.docx), OpenDocument, RTF ou TXT.
// O mesmo leitor do navegador (src/cvread.js). Foto e PDF escaneado são lidos no navegador (OCR); aqui viram erro claro.
import * as unpdf from "unpdf";
import { readCv, CvReadError } from "./cvread.js";

export async function cvFileToText(buffer, filename = "") {
  const r = await readCv(new Uint8Array(buffer), { name: filename, pdfjs: unpdf });
  return r.text;
}
export { readCv, CvReadError };
