// CV em PDF gerado no servidor (para anexar no e-mail e para baixar com 1 clique).
// Layout ATS-friendly: uma coluna, texto real, fonte padrão, A4. A ordem do texto no arquivo é a ordem de leitura
// (cargo, depois datas, depois itens), então um leitor de ATS nunca junta a data de um emprego com outro.
import PDFDocument from "pdfkit";

const VISA = {
  stamp4: "Stamp 4, full permission to work in Ireland",
  eu: "EU/EEA citizen, full right to work in Ireland",
  stamp1g: "Stamp 1G, full-time permission to work",
  stamp1: "Stamp 1, employment permit holder",
  stamp2: "Stamp 2, student (20h/week term, 40h holidays)",
  stamp3: "Stamp 3, dependant",
};
// Mesmos três layouts de src/render.js e public/cv-pdf.js (uma coluna, títulos padrão).
const LAYOUTS = [
  { reg: "Helvetica", bold: "Helvetica-Bold", accent: "#1d5439", upper: true, rule: true },
  { reg: "Times-Roman", bold: "Times-Bold", accent: "#1f2937", upper: false, rule: true },
  { reg: "Helvetica", bold: "Helvetica-Bold", accent: "#1f3b57", upper: true, rule: false },
];
const ORDER = ["summary", "skills", "experience", "projects", "additional", "education", "certifications", "languages"];
const additionalTitle = (xs) => (xs.some((x) => x.kind === "relevant") ? "Relevant Experience" : xs.every((x) => x.kind === "volunteer") ? "Volunteering" : xs.every((x) => x.kind === "work") ? "Additional Experience" : "Volunteering & Other Experience");
// As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): troca o resto por equivalentes simples. Travessão longo vira vírgula.
const safe = (s) => String(s ?? "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s*—\s*/g, ", ")
  .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–•€]/g, "");

export function cvPdf(cv, profile) {
  return new Promise((resolve, reject) => {
    const name = safe(profile.personal?.name || "").trim();
    const doc = new PDFDocument({ size: "A4", margins: { top: 46, bottom: 46, left: 50, right: 50 }, info: { Title: `${name} CV`.trim(), Author: name } });
    // Sem marca de gerador no arquivo: só título, autor e data.
    delete doc.info.Producer; delete doc.info.Creator;
    const chunks = [];
    doc.on("data", (c) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    const LY = LAYOUTS[cv?.layout?.variant ?? 0] || LAYOUTS[0];
    const p = profile.personal || {}, ACC = LY.accent, W = doc.page.width - 100, F = LY.reg, FB = LY.bold;
    const h2 = (t) => {
      doc.moveDown(0.6).font(FB).fontSize(LY.upper ? 10 : 11.5).fillColor(ACC).text(LY.upper ? t.toUpperCase() : t, 50, doc.y, { characterSpacing: LY.upper ? 1 : 0 });
      if (LY.rule) { const y = doc.y + 1; doc.moveTo(50, y).lineTo(50 + W, y).lineWidth(0.8).strokeColor(ACC).stroke(); }
      doc.moveDown(0.35);
      doc.fillColor("#111").font(F).fontSize(10);
    };
    doc.font(FB).fontSize(20).fillColor(ACC).text(safe(p.name));
    if (cv.headline) doc.font(F).fontSize(11.5).fillColor("#333").text(safe(cv.headline));
    const contact = [p.location, p.phone, p.email, p.linkedin, p.github, p.website].filter(Boolean).map(safe).join("  |  ");
    doc.moveDown(0.2).font(F).fontSize(9.5).fillColor("#333").text(contact);
    const visa = VISA[profile.ireland?.visaStatus];
    if (visa) doc.font(FB).text("Work authorisation: ", { continued: true }).font(F).text(safe(visa));
    doc.fillColor("#111").fontSize(10);
    const label = (x) => safe(typeof x === "string" ? x : x?.name || "");
    const parts = {
      summary: () => { if (cv.summary) { h2("Profile"); doc.text(safe(cv.summary), { lineGap: 1.5 }); } },
      skills: () => { if (cv.skills?.length) { h2("Key Skills"); doc.text(cv.skills.map(label).filter(Boolean).join("  |  "), { lineGap: 1.5 }); } },
      experience: () => {
        const exp = (cv.experience || []).filter((e) => e.bullets?.length || e.role);
        if (!exp.length) return;
        h2("Professional Experience");
        for (const e of exp) {
          const when = e.start ? `${e.start} – ${e.end || "Present"}` : e.end || "";
          if (doc.y > doc.page.height - 120) doc.addPage();
          doc.font(FB).fontSize(10).fillColor("#111").text(safe(e.role), 50, doc.y, { continued: !!(e.company || e.location), width: W })
          if (e.company || e.location) doc.font(F).text(`${e.company ? ` | ${safe(e.company)}` : ""}${e.location ? `, ${safe(e.location)}` : ""}`);
          if (when) doc.font(F).fontSize(9).fillColor("#555").text(safe(when), 50, doc.y, { width: W }).fontSize(10).fillColor("#111");
          for (const b of e.bullets || []) doc.text(`•  ${safe(b)}`, 58, doc.y, { width: W - 8, lineGap: 1 });
          doc.x = 50; doc.moveDown(0.4);
        }
      },
      projects: () => { if (cv.projects?.length) { h2("Projects"); for (const pr of cv.projects) { doc.font(FB).text(safe(pr.name), 50, doc.y, { continued: !!pr.link }); if (pr.link) doc.font(F).text(` | ${safe(pr.link)}`); doc.font(F).text(safe(pr.description)).moveDown(0.3); } } },
      additional: () => { if (cv.additional?.length) { h2(additionalTitle(cv.additional)); for (const x of cv.additional) { if (x.title) doc.font(FB).text(safe(x.title)); doc.font(F).text(safe(x.text)).moveDown(0.3); } } },
      education: () => { if (cv.education?.length) { h2("Education"); for (const e of cv.education) doc.font(FB).text(safe(e.degree), 50, doc.y, { continued: true }).font(F).text(`${e.school ? `, ${safe(e.school)}` : ""}${e.start || e.end ? ` (${safe([e.start, e.end].filter(Boolean).join(" – "))})` : ""}`); } },
      certifications: () => { if (cv.certifications?.length) { h2("Certifications"); for (const c of cv.certifications) doc.text(`•  ${label(c)}`); } },
      languages: () => { if (cv.languages?.length) { h2("Languages"); doc.text(cv.languages.map((l) => safe(typeof l === "string" ? l : l.level ? `${l.name} (${l.level})` : l.name)).join("  |  ")); } },
    };
    const order = [...(cv.sections || []).filter((k) => parts[k]), ...ORDER.filter((k) => !(cv.sections || []).includes(k))];
    for (const k of order) parts[k]();
    doc.moveDown(1).font(F).fontSize(9).fillColor("#555").text("References available on request.", 50, doc.y);
    doc.end();
  });
}
export const pdfName = (name) => `${(safe(name).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "CV")}_CV.pdf`;
