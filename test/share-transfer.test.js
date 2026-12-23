// Passagem do celular para o computador (.stampwise cifrado) e entrada de arquivos (public/share.js),
// mais a coerência entre share.js, manifest e sw.js. O fluxo no navegador fica em test/e2e/mobile.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as share from "../public/share.js";

const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const backup = JSON.stringify({ profile: { personal: { name: "Ana Souza", email: "ana@example.com" }, answers: { visa: "stamp1g" } }, jobs: [{ id: "j1" }], applications: [] });

test("passagem: ida e volta com o código certo", async () => {
  const { file, code } = await share.exportTransfer(backup, { name: "Ana Souza" });
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.match(file.name, /^stampwise-ana-souza-\d{4}-\d{2}-\d{2}\.stampwise$/);
  assert.equal(file.type, share.TRANSFER_TYPE);
  const raw = Buffer.from(await file.arrayBuffer());
  assert.equal(raw.subarray(0, 4).toString(), "SWX1");
  assert.ok(!raw.includes("Ana"), "o nome não aparece em claro");
  const out = await share.importTransfer(file, code);
  assert.equal(out.data, backup);
  assert.equal(out.name, "Ana Souza");
  assert.ok(out.created);
});

test("passagem: código errado, digitado de outro jeito e arquivo estragado", async () => {
  const { file, code } = await share.exportTransfer(backup);
  await assert.rejects(share.importTransfer(file, "ZZZZZ-ZZZZZ"), { message: share.STRINGS.transferWrongCode });
  await assert.rejects(share.importTransfer(file, "123"), { message: share.STRINGS.transferWrongCode });
  // minúsculas, espaços e sem hífen continuam valendo
  const loose = code.toLowerCase().replace("-", " ").replace(/0/g, "o").replace(/1/g, "l");
  assert.equal((await share.importTransfer(file, loose)).data, backup);
  const bytes = new Uint8Array(await file.arrayBuffer());
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(share.importTransfer(new File([bytes], file.name), code), { message: share.STRINGS.transferWrongCode });
  await assert.rejects(share.importTransfer(new File(["SWX1"], "x.stampwise"), code), { message: share.STRINGS.transferBadFile });
});

test("passagem em .txt (Compartilhar do Android) abre igual", async () => {
  const { file, code } = await share.exportTransfer(backup, { name: "Ana" });
  const txt = await share.armorTransfer(file);
  assert.match(txt.name, /\.stampwise\.txt$/);
  assert.equal(txt.type, "text/plain");
  assert.equal(await share.sniff(txt), "transfer");
  assert.equal((await share.importTransfer(txt, code)).data, backup);
});

test("códigos não se repetem e usam só o alfabeto sem letras confusas", () => {
  const seen = new Set(Array.from({ length: 300 }, () => share.newCode()));
  assert.equal(seen.size, 300);
  for (const c of seen) assert.doesNotMatch(c, /[ILOU]/);
});

test("sniff: CV, passagem, backup, foto (OCR) e desconhecido", async () => {
  const f = (bytes, name, type = "") => new File([bytes], name, { type });
  const { file } = await share.exportTransfer(backup);
  assert.equal(await share.sniff(file), "transfer");
  assert.equal(await share.sniff(f("%PDF-1.7\n...", "cv.pdf", "application/pdf")), "cv");
  assert.equal(await share.sniff(f("%PDF-1.4", "CV (1)")), "cv", "sem extensão, pelo conteúdo");
  assert.equal(await share.sniff(f(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), "cv.docx")), "cv");
  assert.equal(await share.sniff(f(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), "fotos.zip")), "unknown");
  assert.equal(await share.sniff(f(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1]), "cv.doc")), "cv");
  assert.equal(await share.sniff(f("{\\rtf1\\ansi Ana", "cv.rtf")), "cv");
  assert.equal(await share.sniff(f("Ana Souza\nCustomer Service", "cv.txt", "text/plain")), "cv");
  assert.equal(await share.sniff(f(backup, "stampwise-backup.json", "application/json")), "backup");
  assert.equal(await share.sniff(f('{"a":1}', "outra.json", "application/json")), "unknown");
  assert.equal(await share.sniff(f(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "IMG_0001.jpg")), "cv", "foto do CV vai para o OCR");
  assert.equal(await share.sniff(f(new Uint8Array([0x89, ...Buffer.from("PNG\r\n")]), "print.png")), "cv");
  assert.equal(await share.sniff(f(new Uint8Array([0, 0, 0, 24, ...Buffer.from("ftypheic")]), "IMG_0002.HEIC")), "cv", "o leitor de CV explica o HEIC");
  assert.equal(await share.sniff(f(Buffer.from("GIF89a"), "anim.gif", "image/gif")), "unknown");
  assert.equal(await share.sniff(f(new Uint8Array([1, 0, 2, 0]), "app.exe")), "unknown");
});

test("manifest: Compartilhar e Abrir com aceitam os mesmos tipos do share.js e ficam dentro do escopo", () => {
  const st = manifest.share_target;
  assert.equal(st.method, "POST");
  assert.equal(st.enctype, "multipart/form-data");
  assert.equal(st.action, "./share-target", "relativo: vale em /jobpilot-ireland/ e em /");
  const accept = st.params.files[0].accept;
  assert.deepEqual([...accept].sort(), share.ACCEPT.split(",").filter((a) => a !== "image/*").sort());
  assert.ok(share.ACCEPT.split(",").includes("image/*"), "no <input>, image/* abre a galeria do iPhone (e converte HEIC)");
  assert.equal(st.params.files[0].name, "cv");
  assert.ok(accept.includes("image/jpeg") && accept.includes("image/png"), "foto do CV (OCR)");
  assert.ok(!accept.some((a) => /heic|heif/i.test(a)), "HEIC fora: o iPhone converte para JPEG, o Chrome do PC não abre");
  const fh = manifest.file_handlers[0];
  assert.ok(fh.action.startsWith("./"));
  const { "application/x-stampwise": stw, ...cvTypes } = fh.accept;
  assert.deepEqual(stw, [".stampwise"]);
  assert.deepEqual(cvTypes, share.ACCEPT_TYPES);
  for (const base of ["https://lizebio.github.io/jobpilot-ireland/manifest.webmanifest", "http://localhost:3000/manifest.webmanifest"]) {
    const scope = new URL(manifest.scope, base).href;
    assert.ok(new URL(st.action, base).href.startsWith(scope));
    assert.ok(new URL(fh.action, base).href.startsWith(scope));
  }
  assert.ok(manifest.launch_handler.client_mode.includes("focus-existing"));
});

test("sw.js: recebe o POST do Compartilhar antes de ignorar o que não é GET, no mesmo endereço do share.js", () => {
  const post = sw.indexOf('rel === "share-target"'), getOnly = sw.indexOf('if (req.method !== "GET") return;');
  assert.ok(post > 0 && getOnly > post);
  assert.match(sw, /INBOX = "stampwise-inbox"/);
  assert.match(sw, /abs\("inbox\/item"\)/);
  assert.match(readFileSync(new URL("../public/share.js", import.meta.url), "utf8"), /new URL\("\.\/inbox\/item", import\.meta\.url\)/);
  assert.match(sw, /\?inbox=\$\{q\}#\/start/);
});
