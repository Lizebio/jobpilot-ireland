import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// Sobe o servidor num diretório de dados temporário e devolve um cliente HTTP com cookies.
export async function startServer(env = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jobpilot-test-"));
  const proc = spawn(process.execPath, ["src/server.js"], {
    env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dataDir, DEMO_JOBS: "1", FEED: "0", NODE_ENV: "test", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(base + "/healthz")).ok) break; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 50));
    if (i === 199) throw new Error("servidor não subiu:\n" + log);
  }
  return {
    base,
    client: () => newClient(base),
    stop: () => { proc.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); },
    log: () => log,
  };
}

export function newClient(base) {
  let cookie = "";
  return async function req(method, p, body, headers = {}, opts = {}) {
    const raw = typeof body === "string";
    const res = await fetch(base + p, {
      method, headers: { ...(raw ? {} : { "Content-Type": "application/json" }), cookie, ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body), ...opts,
    });
    const sc = res.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, json, text, headers: res.headers };
  };
}

// PDF mínimo válido com as linhas de texto dadas (para testar a importação de CV).
export function makePdf(lines) {
  const esc = (t) => t.replace(/[\\()]/g, (c) => "\\" + c);
  const stream = "BT /F1 11 Tf 50 780 Td 14 TL\n" + lines.map((l) => `(${esc(l)}) Tj T*`).join("\n") + "\nET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

export const sampleProfile = (p) => ({
  ...p,
  targetRoles: ["Customer Support", "Developer"],
  summary: "Bilingual customer-focused professional with 5 years in support and web development.",
  skills: ["Zendesk", "CRM", "Node.js", "TypeScript", "React", "PostgreSQL", "Communication"].map((name) => ({ name })),
  ireland: { ...p.ireland, visaStatus: "stamp4" },
  experience: [{ role: "Customer Support Agent", company: "TechCo Brasil", location: "São Paulo", start: "2020", end: "2023",
    bullets: ["Handled 60+ tickets/day in Zendesk with 95% CSAT", "Trained 4 new agents"],
    hidden: ["Built a Node.js script that automated weekly CRM reports"], tech: ["Zendesk", "Node.js"] }],
  education: [{ degree: "BSc Information Systems", school: "USP", start: "2015", end: "2019" }],
  knowledgeBank: [{ text: "Volunteered running AWS workshops for the Brazilian community in Dublin", tags: ["aws"] }],
});
