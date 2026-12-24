// CV e carta em PDF de verdade, gerados no navegador (sem servidor e sem bibliotecas).
// Mesmo layout do PDF do servidor: uma coluna, texto real (lido por sistemas ATS), Helvetica, A4.
// Usado para baixar o CV na versão do navegador e para a extensão anexar CV e carta nos formulários.

// Larguras da Helvetica e da Helvetica-Bold (métricas oficiais Adobe), caracteres 32 a 126.
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
// Times-Roman e Times-Bold (métricas oficiais Adobe), caracteres 32 a 126.
const W_TREG = [250,333,408,500,500,833,778,333,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541];
const W_TBOLD = [250,333,555,500,500,1000,833,333,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520];
// Codificação WinAnsi: o que não existe nela vira o equivalente mais próximo.
const SPECIAL = { "€": 128, "‚": 130, "„": 132, "…": 133, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151 };
const SPECIAL_W = { 128: 556, 130: 222, 132: 333, 133: 1000, 145: 222, 146: 222, 147: 333, 148: 333, 149: 350, 150: 556, 151: 1000 };
function encode(str) {
  let out = "";
  for (const ch of String(str ?? "")) {
    const c = ch.codePointAt(0);
    if (c === 9) out += " ";
    else if (c === 10) out += "\n";
    else if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) out += ch;
    else if (SPECIAL[ch]) out += String.fromCharCode(SPECIAL[ch]);
    else { const base = ch.normalize("NFD")[0]; if (base && base.codePointAt(0) < 127 && base.codePointAt(0) >= 32) out += base; }
  }
  return out;
}
function charW(code, bold, times) {
  const t = times ? (bold ? W_TBOLD : W_TREG) : bold ? W_BOLD : W_REG;
  if (code >= 32 && code <= 126) return t[code - 32];
  if (SPECIAL_W[code]) return times ? Math.round(SPECIAL_W[code] * 0.9) : SPECIAL_W[code];
  const base = String.fromCharCode(code).normalize("NFD").codePointAt(0);
  return base >= 32 && base <= 126 ? t[base - 32] : times ? 500 : 556;
}
const textW = (s, size, bold, times) => { let w = 0; for (let i = 0; i < s.length; i++) w += charW(s.charCodeAt(i), bold, times); return (w / 1000) * size; };
// Data no formato do PDF (D:AAAAMMDDHHmmSS).
const pdfDate = (d = new Date()) => `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}Z`;
const pdfStr = (s) => "(" + s.replace(/[\\()]/g, (c) => "\\" + c) + ")";
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(" "); };

// Documento A4 simples com quebra de linha e de página.
export function pdfDoc({ title = "", author = "", font = "Helvetica" } = {}) {
  const times = font === "Times";
  const PW = 595.28, PH = 841.89, L = 50, R = 50, T = 46, B = 50, W = PW - L - R;
  const pages = []; let ops = null, y = 0;
  const newPage = () => { ops = []; pages.push(ops); y = PH - T; };
  newPage();
  const ensure = (h) => { if (y - h < B) newPage(); };
  const api = {
    W, L,
    space(pt) { y -= pt; },
    // Parágrafo com trechos de estilos diferentes: [{ t, bold, color }]. Quebra por palavra.
    para(runs, { size = 10, gap = 1.6, indent = 0, color = "#111111", align = "left" } = {}) {
      if (typeof runs === "string") runs = [{ t: runs }];
      const lh = size * 1.22 + gap, maxW = W - indent;
      const words = [];
      for (const r of runs) {
        const parts = encode(r.t).split(/(\n| +)/);
        for (const p of parts) {
          if (p === "\n") words.push({ br: true });
          else if (p) words.push({ t: p, bold: !!r.bold, color: r.color || color, space: /^ +$/.test(p) });
        }
      }
      const lines = []; let line = [], lw = 0;
      for (const w of words) {
        if (w.br) { lines.push(line); line = []; lw = 0; continue; }
        const ww = textW(w.t, size, w.bold, times);
        if (w.space && !line.length) continue;
        if (lw + ww > maxW && line.length && !w.space) {
          while (line.length && line.at(-1).space) line.pop();
          lines.push(line); line = []; lw = 0;
        }
        if (w.space && !line.length) continue;
        line.push({ ...w, w: ww }); lw += ww;
      }
      lines.push(line);
      for (const ln of lines) {
        while (ln.length && ln.at(-1).space) ln.pop();
        ensure(lh);
        y -= size * 1.22;
        const total = ln.reduce((s, w) => s + w.w, 0);
        let x = L + indent + (align === "right" ? maxW - total : 0);
        for (const w of ln) {
          if (!w.space) ops.push(`BT /${w.bold ? "F2" : "F1"} ${size} Tf ${rgb(w.color)} rg ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(w.t)} Tj ET`);
          x += w.w;
        }
        y -= gap;
      }
    },
    rule(color = "#1d5439", width = 0.8) { ensure(4); y -= 1.5; ops.push(`${width} w ${rgb(color)} RG ${L} ${y.toFixed(2)} m ${(L + W).toFixed(2)} ${y.toFixed(2)} l S`); y -= 5; },
    keepTogether(h) { ensure(h); },
    bytes() {
      const objs = [];
      const add = (s) => { objs.push(s); return objs.length; };
      const catalog = add(""), pagesId = add("");
      const f1 = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${times ? "Times-Roman" : "Helvetica"} /Encoding /WinAnsiEncoding >>`);
      const f2 = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${times ? "Times-Bold" : "Helvetica-Bold"} /Encoding /WinAnsiEncoding >>`);
      const kids = [];
      for (const p of pages) {
        const content = p.join("\n");
        const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
        kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
      }
      objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
      objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
      // Metadados só com título, autor e data: sem marca de gerador.
      const info = add(`<< /Title ${pdfStr(encode(title))}${author ? ` /Author ${pdfStr(encode(author))}` : ""} /CreationDate (${pdfDate()}) >>`);
      let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"; const offs = [];
      objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
      out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
      return bytes;
    },
  };
  return api;
}

const VISA = {
  stamp4: "Stamp 4, full permission to work in Ireland",
  eu: "EU/EEA citizen, full right to work in Ireland",
  stamp1g: "Stamp 1G, full-time permission to work",
  stamp1: "Stamp 1, employment permit holder",
  stamp2: "Stamp 2, student (20h/week term, 40h holidays)",
};
const ACC = "#1d5439", INK = "#111111", SOFT = "#444444";
// Mesmos três layouts de src/render.js e src/pdf.js (uma coluna, títulos padrão); fixo por pessoa via cv.layout.variant.
const LAYOUTS = [
  { font: "Helvetica", accent: "#1d5439", upper: true, rule: true },
  { font: "Times", accent: "#1f2937", upper: false, rule: true },
  { font: "Helvetica", accent: "#1f3b57", upper: true, rule: false },
];
const ORDER = ["summary", "skills", "experience", "projects", "additional", "education", "certifications", "languages"];
const additionalTitle = (xs) => (xs.some((x) => x.kind === "relevant") ? "Relevant Experience" : xs.every((x) => x.kind === "volunteer") ? "Volunteering" : xs.every((x) => x.kind === "work") ? "Additional Experience" : "Volunteering & Other Experience");
// Travessão longo não entra no documento final.
const plain = (s) => String(s ?? "").replace(/\s*\u2014\s*/g, ", ");

export function cvPdfBytes(cv, profile) {
  const p = profile?.personal || {};
  const LY = LAYOUTS[cv?.layout?.variant ?? 0] || LAYOUTS[0];
  const name = String(p.name || "").trim();
  const d = pdfDoc({ title: `${name} CV`.trim(), author: name, font: LY.font });
  const A = LY.accent;
  const h2 = (t) => { d.keepTogether(48); d.space(9); d.para([{ t: LY.upper ? t.toUpperCase() : t, bold: true, color: A }], { size: LY.upper ? 10 : 11.5, gap: 0 }); if (LY.rule) d.rule(A); else d.space(4); };
  d.para([{ t: name, bold: true, color: A }], { size: 20, gap: 2 });
  if (cv.headline) d.para(plain(cv.headline), { size: 11.5, color: "#333333" });
  const contact = [String(p.location || "").replace(/\s*\((home|work|casa|trabalho)\)/gi, ""), p.phone, p.email, p.linkedin, p.github, p.website].filter(Boolean).join("  |  ");
  if (contact) { d.space(2); d.para(contact, { size: 9.5, color: "#333333" }); }
  const visa = VISA[profile?.ireland?.visaStatus];
  if (visa) d.para([{ t: "Work authorisation: ", bold: true }, { t: visa }], { size: 9.5, color: "#333333" });
  const label = (x) => plain(typeof x === "string" ? x : x?.name || "");
  const parts = {
    summary: () => { if (cv.summary) { h2("Profile"); d.para(plain(cv.summary)); } },
    skills: () => { if (cv.skills?.length) { h2("Key Skills"); d.para(cv.skills.map(label).filter(Boolean).join("  |  ")); } },
    experience: () => {
      const exp = (cv.experience || []).filter((e) => e.bullets?.length || e.role);
      if (!exp.length) return;
      h2("Professional Experience");
      for (const e of exp) {
        d.keepTogether(40);
        d.para([{ t: plain(e.role || ""), bold: true }, { t: `${e.company ? ` | ${plain(e.company)}` : ""}${e.location ? `, ${plain(e.location)}` : ""}` }], { gap: 0.5 });
        const when = e.start ? `${e.start} – ${e.end || "Present"}` : e.end || "";
        if (when) d.para(when, { size: 9, color: "#555555", gap: 1.5 });
        for (const b of e.bullets || []) d.para(`•  ${plain(b)}`, { indent: 8, gap: 1 });
        d.space(5);
      }
    },
    projects: () => { if (cv.projects?.length) { h2("Projects"); for (const pr of cv.projects) { d.para([{ t: plain(pr.name || ""), bold: true }, { t: pr.link ? ` | ${pr.link}` : "" }]); if (pr.description) d.para(plain(pr.description), { color: SOFT }); } } },
    additional: () => { if (cv.additional?.length) { h2(additionalTitle(cv.additional)); for (const x of cv.additional) { if (x.title) d.para([{ t: plain(x.title), bold: true }]); if (x.text) d.para(plain(x.text), { color: SOFT }); } } },
    education: () => { if (cv.education?.length) { h2("Education"); for (const e of cv.education) d.para([{ t: plain(e.degree || ""), bold: true }, { t: `${e.school ? `, ${plain(e.school)}` : ""}${e.start || e.end ? ` (${[e.start, e.end].filter(Boolean).join(" – ")})` : ""}` }]); } },
    certifications: () => { if (cv.certifications?.length) { h2("Certifications"); for (const c of cv.certifications) d.para(`•  ${label(c)}`, { indent: 8 }); } },
    languages: () => { if (cv.languages?.length) { h2("Languages"); d.para(cv.languages.map((l) => plain(typeof l === "string" ? l : l.level ? `${l.name} (${l.level})` : l.name)).join("  |  ")); } },
  };
  const order = [...(cv.sections || []).filter((k) => parts[k]), ...ORDER.filter((k) => !(cv.sections || []).includes(k))];
  for (const k of order) parts[k]();
  d.space(12); d.para("References available on request.", { size: 9, color: "#555555" });
  return d.bytes();
}

export function letterPdfBytes(letter, profile) {
  const p = profile?.personal || {};
  const name = String(p.name || "").trim();
  const d = pdfDoc({ title: `${name} Cover Letter`.trim(), author: name });
  d.para([{ t: p.name || "", bold: true, color: ACC }], { size: 16, gap: 2 });
  const contact = [String(p.location || "").replace(/\s*\((home|work|casa|trabalho)\)/gi, ""), p.phone, p.email, p.linkedin].filter(Boolean).join("  ·  ");
  if (contact) d.para(contact, { size: 9.5, color: "#333333" });
  d.space(6); d.rule(ACC); d.space(6);
  d.para(new Date().toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric" }), { size: 10, color: SOFT });
  d.space(10);
  for (const para of plain(letter?.body || "").split(/\n{2,}/)) { d.para(para.trim(), { size: 10.5, gap: 2.2, color: INK }); d.space(8); }
  return d.bytes();
}

export const pdfName = (name, kind = "CV") => `${(String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || kind)}_${kind}.pdf`;
export function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
