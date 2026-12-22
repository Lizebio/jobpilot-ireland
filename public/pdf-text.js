// Lê o texto de um PDF no navegador (versão estática, GitHub Pages).
// Usa o mesmo leitor do servidor (unpdf + pdf.js), copiado para vendor/unpdf/ por scripts/build-pages.sh.
// O arquivo é processado no próprio aparelho: nada é enviado para fora.
export async function pdfToText(file) {
  const { getDocumentProxy, extractText } = await import("./vendor/unpdf/index.mjs");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: true });
  return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
