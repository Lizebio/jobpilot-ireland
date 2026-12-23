// Leitura de CV a partir do arquivo (src/cvread.js): PDF com colunas, Europass, tabela, rodapé, Word, ODT, RTF, erros e OCR simulado.
// Arquivos em test/fixtures/cv-files/: PDFs gerados com pdfkit (Canva com barra lateral, Canva "intercalado" como o Canva exporta,
// Europass com coluna de rótulos, clássico com tabela, escaneado) e o mesmo CV em .docx/.odt/.rtf/.doc salvo pelo LibreOffice.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as unpdf from "unpdf";
import { readCv, sniffCv, cleanText, orderItems, CvReadError } from "../src/cvread.js";
import { cvFileToText } from "../src/cvfile.js";
import { heuristicImport } from "../src/heuristic.js";

const fx = (f) => new Uint8Array(fs.readFileSync(new URL(`./fixtures/cv-files/${f}`, import.meta.url)));
const read = (f, o = {}) => readCv(fx(f), { name: f, pdfjs: unpdf, ...o });
const rows = (p) => p.experience.map((e) => [e.role, e.company, e.start, e.end]);
const rejects = (p, code) => assert.rejects(p, (e) => e instanceof CvReadError && e.code === code && e.pt.length > 10);

test("Canva intercalado: barra lateral e coluna principal não se misturam linha a linha", async () => {
  const r = await read("canva-interleaved.pdf");
  assert.equal(r.kind, "pdf");
  assert.equal(r.columns, 2);
  assert.ok(!r.text.split("\n").some((l) => /OLIVEIRA.*Prepared|labelled\.\s*Kitchen|CONTACT.*Brasserie/.test(l)), r.text);
  assert.ok(r.text.indexOf("SKILLS") < r.text.indexOf("ABOUT ME"));
  const p = heuristicImport(r.text);
  assert.equal(p.personal.name, "Rafael Oliveira"); // "RAFAEL" / "OLIVEIRA" em 2 linhas
  assert.equal(p.personal.location, "Galway, Ireland"); // vem da seção CONTACT
  assert.deepEqual(rows(p), [
    ["Commis Chef", "The Dough Bros", "2023", "Present"],
    ["Kitchen Porter", "Brasserie on the Corner", "2021", "2023"],
    ["Auxiliar de Cozinha", "Restaurante Sabor Mineiro", "2018", "2021"],
  ]);
  assert.equal(p.experience[0].bullets.length, 2); // "…following" + "HACCP standards." é um bullet só
  assert.ok(p.skills.some((s) => s.name === "Stock rotation"));
});

test("Canva com barra lateral: empresa na linha de baixo, hifenização, ícones e cidade da seção de contato", async () => {
  const r = await read("canva-2col.pdf");
  assert.ok(!/[\u0000\ue000-\uf8ff]/.test(r.text));
  const p = heuristicImport(r.text);
  assert.deepEqual(rows(p).map((x) => x.slice(0, 2)), [["Customer Service Agent", "Allied Irish Bank"], ["Sales Assistant", "Penneys"], ["Atendente de SAC", "Banco Itaú"]]);
  const b = p.experience[0].bullets;
  assert.equal(b.length, 3);
  assert.ok(b.some((x) => /96% satisfaction score/.test(x) && /^Resolved/.test(x)), b.join(" | "));
  assert.ok(b.some((x) => /efficient management of escalations/.test(x)), b.join(" | "));
  assert.match(p.personal.location, /Dublin/);
  assert.ok(!/Page 1/.test(r.text));
});

test("Europass com coluna de rótulos: lê por linha (datas ficam com o emprego), sem 'PERSONAL INFORMATION' no nome", async () => {
  const r = await read("europass-labels.pdf");
  const p = heuristicImport(r.text);
  assert.equal(p.personal.name, "Paulo Henrique Lima");
  assert.deepEqual(rows(p), [["Delivery Driver", "Just Eat", "Jan 2022", "Present"], ["Motorista", "Mercado Livre", "Mar 2019", "Dec 2021"]]);
  assert.equal(p.personal.location, "Limerick, Ireland");
  assert.ok(!(p.targetRoles || []).some((t) => /street/i.test(t)));
});

test("Tabela de habilidades vira itens separados; cabeçalho e número de página saem", async () => {
  const r = await read("classic-2pages.pdf");
  assert.ok(!/Page \d of/.test(r.text));
  const p = heuristicImport(r.text);
  for (const s of ["Reach truck", "Stock control", "Picking & packing"]) assert.ok(p.skills.some((x) => x.name === s), s);
  assert.equal(p.experience.length, 6);
});

for (const f of ["word-cv.docx", "word-cv.odt", "word-cv.rtf"]) {
  test(`Sem dependência: ${f} com tabela, bullets, acento e ligadura`, async () => {
    const r = await read(f);
    assert.equal(r.kind, f.split(".").pop());
    assert.match(r.text, /^• Prepared up to 400 drinks/m);
    assert.match(r.text, /final cleaning/); // "ﬁnal" (ligadura) normalizado
    const p = heuristicImport(r.text);
    assert.equal(p.personal.name, "Ana Beatriz Souza");
    assert.equal(p.personal.email, "ana.souza@example.com");
    assert.deepEqual(rows(p), [["Barista", "3fe Coffee", "Jan 2023", "Present"], ["Atendente", "Café do Mercado", "2020", "2022"]]);
    assert.deepEqual(p.education.map((e) => [e.degree, e.school]), [["Técnico em Administração", "SENAC Curitiba"]]);
    assert.deepEqual(p.languages.map((l) => [l.name, l.level]), [["Portuguese", "Native"], ["English", "B2"]]);
  });
}

test("Erros com mensagem que oferece saída (nada de 'cole o texto')", async () => {
  await rejects(read("scanned.pdf"), "no_text");
  await rejects(read("word-cv.doc"), "doc_legacy");
  await rejects(readCv(new Uint8Array(0)), "empty");
  await rejects(readCv(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), { name: "foto.jpg" }), "ocr_unavailable");
  await rejects(readCv(new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0]), { name: "IMG_0001.HEIC" }), "heic");
  await rejects(readCv(new TextEncoder().encode("curto")), "too_short");
  const e = await read("scanned.pdf").catch((x) => x);
  assert.match(e.pt, /PDF original|Word/);
  assert.doesNotMatch(e.pt, /Cole o texto/);
  // Servidor: mesma leitura, mesmo erro com status HTTP.
  assert.match(await cvFileToText(Buffer.from(fx("word-cv.docx")), "cv.docx"), /3fe Coffee/);
  await assert.rejects(cvFileToText(Buffer.from(fx("scanned.pdf")), "x.pdf"), (x) => x.status === 422 && x.code === "no_text");
});

test("sniffCv reconhece o formato pelo conteúdo", () => {
  assert.equal(sniffCv(fx("canva-2col.pdf"), "x.bin"), "pdf");
  assert.equal(sniffCv(fx("word-cv.docx"), "cv"), "docx");
  assert.equal(sniffCv(fx("word-cv.odt"), "cv"), "odt");
  assert.equal(sniffCv(fx("word-cv.rtf"), "cv"), "rtf");
  assert.equal(sniffCv(fx("word-cv.doc"), "cv.doc"), "doc");
  assert.equal(sniffCv(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10]), "a.png"), "image");
  assert.equal(sniffCv(new TextEncoder().encode("Ana Souza\nBarista"), "cv.txt"), "txt");
  assert.equal(sniffCv(new Uint8Array([0x50, 0x4b, 3, 4, ...new TextEncoder().encode("Index/Document.iwa")]), "cv.pages"), "pages");
});

test("TXT em UTF-16 e Windows-1252 também lê", async () => {
  const s = "Ana Souza\nana@example.com\nEXPERIENCE\nBarista — Café São Jorge, Dublin — 2022 – 2024\n• Served coffee";
  const u16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...s].map((c) => c.charCodeAt(0))).buffer)]);
  assert.match((await readCv(u16, { name: "cv.txt" })).text, /Café São Jorge/);
  const w1252 = new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  assert.match((await readCv(w1252, { name: "cv.txt" })).text, /Café São Jorge/);
});

test("OCR (simulado): palavras em colunas viram texto em ordem, marcado para conferir", async () => {
  const line = (str, x, y) => ({ str, x, y, w: str.length * 6, h: 11 });
  const items = [
    line("ANA SOUZA", 20, 30), line("ana@example.com", 20, 48), line("SKILLS", 20, 80), line("Latte art", 20, 96),
    line("EXPERIENCE", 220, 30), line("Barista — Café Central, Cork", 220, 48), line("2022 – 2024", 220, 64), line("Served 300 customers a day", 232, 80), line("Opened the shop daily", 232, 96),
  ];
  const ocr = async (input, { onStep }) => { onStep({ step: "ocr", page: 1, pages: 1, pct: 100 }); return { pages: [{ items }], confidence: 62 }; };
  const steps = [];
  const r = await readCv(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]), { name: "foto.jpg", ocr, onStep: (e) => steps.push(e.step) });
  assert.equal(r.ocr, true);
  assert.deepEqual(r.confirm, ["personal.name", "personal.email", "personal.phone", "experience.dates"]);
  assert.deepEqual(r.warnings.map((w) => w.code).slice(0, 2), ["ocr", "ocr_low"]);
  assert.deepEqual([...new Set(steps)], ["open", "ocr", "done"]);
  assert.ok(r.text.indexOf("Latte art") < r.text.indexOf("EXPERIENCE"), r.text);
  const p = heuristicImport(r.text);
  assert.deepEqual(rows(p), [["Barista", "Café Central", "2022", "2024"]]);
  assert.equal(p.experience[0].bullets.length, 2);
});

test("cleanText: ligaduras, ícones, hifenização (mantém full-time), marcadores", () => {
  assert.equal(cleanText("ﬁnance \uf0e0 mail"), "finance mail");
  assert.equal(cleanText("manage-\nment team"), "management team");
  assert.equal(cleanText("a full-\ntime role"), "a full-time role");
  assert.equal(cleanText("▪ item\n➢ outro"), "• item\n• outro");
  assert.equal(orderItems([]).text, "");
});

test("Nunca entram no perfil: data de nascimento, nacionalidade, estado civil; título do documento não é nome", () => {
  const p = heuristicImport(`europass
Pedro Alves
Date of birth: 14/03/1992 Nationality: Brazilian
Marital status\tSingle
Phone number:\t(+353) 851234567
pedro.alves@example.com
WORK EXPERIENCE
CHEF DE PARTIE The Shelbourne [ 05/2023 – Current ]
City: Dublin | Country: Ireland
• Ran the sauce section for 180 covers a night`);
  const dump = JSON.stringify({ ...p, _rawText: "" });
  for (const s of ["1992", "Brazilian", "Single", "Date of birth", "Nationality"]) assert.ok(!dump.includes(s), s);
  assert.equal(p.personal.name, "Pedro Alves");
  assert.deepEqual(rows(p)[0].slice(0, 2), ["Chef de Partie", "The Shelbourne"]);
  const q = heuristicImport("Curriculum Vitae\nEXPERIENCE\nCleaner, Bright Office Services, Dublin, 2023 – present\n• Cleaned 3 office floors\nKitchen Porter, Eddie Rockets, Dublin, 2022 – 2023\nSKILLS\nTeamwork");
  assert.equal(q.personal.name, "");
  assert.deepEqual(rows(q).map((x) => x.slice(0, 2)), [["Cleaner", "Bright Office Services"], ["Kitchen Porter", "Eddie Rockets"]]);
});

test("Bullet sem marcador nunca vira cargo do emprego seguinte", () => {
  const p = heuristicImport(`Ana Souza
EXPERIÊNCIA PROFISSIONAL
Barista - Starbucks Shopping Iguatemi, São Paulo
mar/2021 - dez/2023
Preparava cerca de 250 bebidas por turno
Abertura e fechamento de caixa
Vendedora - Renner
jan/2019 - fev/2021
Atendia clientes e organizava vitrine`);
  assert.deepEqual(rows(p).map((x) => x.slice(0, 2)), [["Barista", "Starbucks Shopping Iguatemi"], ["Vendedora", "Renner"]]);
  assert.ok(p.experience[0].bullets.includes("Abertura e fechamento de caixa"));
});

test("Visto: pista com a prova; gravado só com rótulo explícito; texto bruto guardado", () => {
  const a = heuristicImport("Ana Souza\nana@example.com\nRESUMO\nEstudante de inglês com Stamp 2, disponível 20h por semana.");
  assert.equal(a.ireland?.visaStatus, undefined);
  assert.deepEqual([a.hints.visa.value, a.hints.visa.confidence], ["stamp2", 0.6]);
  assert.match(a.hints.visa.evidence, /Stamp 2/);
  assert.match(a._rawText, /Estudante de inglês/);
  const b = heuristicImport("Bruna Ferreira\nbruna@example.com\nWork authorisation: Stamp 4\nPROFILE\nReceptionist.");
  assert.equal(b.ireland.visaStatus, "stamp4");
  assert.deepEqual([b.hints.visa.value, b.hints.visa.confidence], ["stamp4", 0.9]);
  assert.equal(heuristicImport("Sem visto\nx@y.com\nPROFILE\nBarista experiente em Dublin.").hints.visa, null);
});
