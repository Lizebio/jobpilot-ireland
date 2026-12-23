// CV em PDF gerado no servidor (para anexar no e-mail e para baixar com 1 clique).
// Layout ATS-friendly: uma coluna, texto real, fonte padrão (Helvetica), A4.
import PDFDocument from "pdfkit";

const VISA = {
  stamp4: "Stamp 4 – full permission to work in Ireland",
  eu: "EU/EEA citizen – full right to work in Ireland",
  stamp1g: "Stamp 1G – full-time permission to work",
  stamp1: "Stamp 1 – employment permit holder",
  stamp2: "Stamp 2 – student (20h/week term, 40h holidays)",
  stamp3: "Stamp 3 – dependant",
};
// As fontes padrão do PDF só têm o alfabeto latino (WinAnsi): troca o resto por equivalentes simples.
const safe = (s) => String(s ?? "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, "–")
  .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–•€]/g, "");

export function cvPdf(cv, profile) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margins: { top: 46, bottom: 46, left: 50, right: 50 }, info: { Title: `CV - ${safe(profile.personal?.name)}` } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    const p = profile.personal || {}, ACC = "#0f5a45", W = doc.page.width - 100;
    const h2 = (t) => {
      doc.moveDown(0.6).font("Helvetica-Bold").fontSize(10).fillColor(ACC).text(t.toUpperCase(), { characterSpacing: 1 });
      const y = doc.y + 1; doc.moveTo(50, y).lineTo(50 + W, y).lineWidth(0.8).strokeColor(ACC).stroke(); doc.moveDown(0.35);
      doc.fillColor("#111").font("Helvetica").fontSize(10);
    };
    doc.font("Helvetica-Bold").fontSize(20).fillColor(ACC).text(safe(p.name));
    if (cv.headline) doc.font("Helvetica").fontSize(11.5).fillColor("#333").text(safe(cv.headline));
    const contact = [p.location, p.phone, p.email, p.linkedin, p.github, p.website].filter(Boolean).map(safe).join("  ·  ");
    doc.moveDown(0.2).fontSize(9.5).fillColor("#333").text(contact);
    const visa = VISA[profile.ireland?.visaStatus];
    if (visa) doc.font("Helvetica-Bold").text("Work authorisation: ", { continued: true }).font("Helvetica").text(safe(visa));
    doc.fillColor("#111").fontSize(10);
    if (cv.summary) { h2("Profile"); doc.text(safe(cv.summary), { lineGap: 1.5 }); }
    if (cv.skills?.length) { h2("Key Skills"); doc.text(cv.skills.map(safe).join("  ·  "), { lineGap: 1.5 }); }
    const exp = (cv.experience || []).filter((e) => e.bullets?.length || e.role);
    if (exp.length) {
      h2("Professional Experience");
      for (const e of exp) {
        const when = e.start ? `${e.start} – ${e.end || "Present"}` : e.end || "";
        const y = doc.y;
        doc.font("Helvetica-Bold").text(safe(e.role), { continued: true, width: W - 120 }).font("Helvetica").text(` — ${safe(e.company)}${e.location ? `, ${safe(e.location)}` : ""}`);
        if (when) doc.fontSize(9).fillColor("#555").text(safe(when), 50, y, { width: W, align: "right" }).fontSize(10).fillColor("#111");
        doc.x = 50;
        for (const b of e.bullets || []) doc.text(`•  ${safe(b)}`, 58, doc.y, { width: W - 8, lineGap: 1 });
        doc.x = 50; doc.moveDown(0.4);
      }
    }
    if (cv.projects?.length) { h2("Projects"); for (const pr of cv.projects) { doc.font("Helvetica-Bold").text(safe(pr.name), { continued: !!pr.link }); if (pr.link) doc.font("Helvetica").text(` — ${safe(pr.link)}`); doc.font("Helvetica").text(safe(pr.description)).moveDown(0.3); } }
    if (cv.additional?.length) { h2("Volunteering & Other Experience"); for (const x of cv.additional) { if (x.title) doc.font("Helvetica-Bold").text(safe(x.title)); doc.font("Helvetica").text(safe(x.text)).moveDown(0.3); } }
    if (cv.education?.length) { h2("Education"); for (const e of cv.education) doc.font("Helvetica-Bold").text(safe(e.degree), { continued: true }).font("Helvetica").text(` — ${safe(e.school)}${e.start || e.end ? `  (${safe([e.start, e.end].filter(Boolean).join(" – "))})` : ""}`); }
    if (cv.certifications?.length) { h2("Certifications"); for (const c of cv.certifications) doc.text(`•  ${safe(c)}`); }
    if (cv.languages?.length) { h2("Languages"); doc.text(cv.languages.map((l) => safe(typeof l === "string" ? l : l.level ? `${l.name} (${l.level})` : l.name)).join("  ·  ")); }
    doc.moveDown(1).fontSize(9).fillColor("#555").text("References available on request.");
    doc.end();
  });
}
export const pdfName = (name) => `${(safe(name).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "CV")}_CV.pdf`;
