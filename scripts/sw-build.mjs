// Grava a versão e a lista de arquivos no sw.js do site estático. Roda no fim do build (scripts/build-pages.sh).
// Uso: node scripts/sw-build.mjs <pasta do site>
import { writeFile } from "node:fs/promises";
import { buildServiceWorker } from "../src/swbuild.js";

const dir = process.argv[2] || "_site";
const { version, files, source } = await buildServiceWorker(dir);
await writeFile(`${dir}/sw.js`, source);
console.log(`Service worker: versão ${version}, ${files.length} arquivos para usar offline.`);
