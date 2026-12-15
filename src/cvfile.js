// Extrai o texto de um CV enviado como arquivo (PDF ou TXT).
import { extractText, getDocumentProxy } from "unpdf";

export async function cvFileToText(buffer, filename = "") {
  const isPdf = buffer.subarray(0, 5).toString("latin1") === "%PDF-";
  if (isPdf) {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (/\.(txt|md)$/i.test(filename) || !buffer.includes(0)) return buffer.toString("utf8").trim();
  throw Object.assign(new Error("Formato não suportado. Envie PDF ou TXT (ou cole o texto)."), { status: 415 });
}
