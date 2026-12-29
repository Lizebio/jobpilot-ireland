// Empacota a pasta extension/ num .zip (sem compressão, sem dependências) para baixar pelo site.
// Uso: node scripts/zip-extension.mjs <arquivo.zip>   (o servidor usa zipDir direto)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  .flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.join(dir, e.name)]).map((f) => (f.startsWith(base) ? f : f));

export function zipDir(dir, prefix = "stampwise-extension/") {
  const files = walk(dir).map((f) => ({ name: prefix + path.relative(dir, f).split(path.sep).join("/"), data: fs.readFileSync(f) }));
  const local = [], central = [];
  let offset = 0;
  // Data fixa (1/1/2026): o mesmo conteúdo gera sempre o mesmo arquivo.
  const time = 0, date = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const name = Buffer.from(f.name), crc = crc32(f.data), size = f.data.length;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(size, 18); h.writeUInt32LE(size, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, name, f.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(size, 20); c.writeUInt32LE(size, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + size;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

// Pacote do Firefox (computador e Android, addons.mozilla.org): o manifesto na raiz do .zip, sem localhost (é a versão
// da loja) e com host_permissions iguais aos sites dos scripts (no Firefox MV3 o acesso aos sites é pedido à pessoa).
export function firefoxZip(dir) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "sw-ff-"));
  try {
    fs.cpSync(dir, tmp, { recursive: true });
    const m = JSON.parse(fs.readFileSync(path.join(tmp, "manifest.json"), "utf8"));
    const local = (u) => /^http:\/\/(localhost|127\.0\.0\.1)\//.test(u);
    m.content_scripts = m.content_scripts.map((c) => ({ ...c, matches: c.matches.filter((u) => !local(u)) })).filter((c) => c.matches.length);
    m.host_permissions = [...new Set(m.content_scripts.flatMap((c) => c.matches))].sort();
    delete m.background.service_worker; // o Firefox usa background.scripts
    fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify(m, null, 2) + "\n");
    return zipDir(tmp, "");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv[2] === "--firefox") { const out = process.argv[3] || "stampwise-firefox.zip"; fs.writeFileSync(out, firefoxZip(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../extension"))); console.log(`Extensão do Firefox em ${out}`); process.exit(0); }
  const out = process.argv[2] || "stampwise-extension.zip";
  fs.writeFileSync(out, zipDir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../extension")));
  console.log(`Extensão empacotada em ${out}`);
}
