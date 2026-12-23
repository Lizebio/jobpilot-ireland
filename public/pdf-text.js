// Compatibilidade: lê o texto de um PDF no navegador com o leitor novo (colunas em ordem, bullets, sem rodapé).
// Prefira readCvFile de ./cv-file.js, que lê qualquer formato e diz o que aconteceu.
import { readCvFile } from "./cv-file.js";
export async function pdfToText(file) {
  return (await readCvFile(file, { ocr: false })).text;
}
