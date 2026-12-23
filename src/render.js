// CV em HTML A4, compatível com ATS (texto real, uma coluna, sem tabelas/imagens).
// O usuário salva como PDF pelo diálogo de impressão do navegador.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const link = (u) => (u ? `<a href="${esc(/^https?:/.test(u) ? u : "https://" + u)}">${esc(u.replace(/^https?:\/\/(www\.)?/, ""))}</a>` : "");

const VISA_LABEL = {
  stamp4: "Stamp 4 – full permission to work in Ireland",
  eu: "EU/EEA citizen – full right to work in Ireland",
  stamp1g: "Stamp 1G – full-time permission to work",
  stamp1: "Stamp 1 – employment permit holder",
  stamp2: "Stamp 2 – student (20h/week term, 40h holidays)",
  needs_sponsorship: "",
};

const STYLES = {
  classic: { font: "Georgia, 'Times New Roman', serif", accent: "#1f2937" },
  modern: { font: "'Helvetica Neue', Arial, sans-serif", accent: "#1d5439" },
};

const page = (title, body, st) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page { size: A4; margin: 16mm 16mm; }
* { box-sizing: border-box; }
body { font-family: ${st.font}; color: #111; font-size: 10.5pt; line-height: 1.38; max-width: 190mm; margin: 0 auto; padding: 12mm 0; }
h1 { font-size: 21pt; margin: 0; color: ${st.accent}; letter-spacing: .3px; }
.headline { font-size: 11.5pt; margin: 2px 0 6px; color: #333; }
.contact { font-size: 9.5pt; color: #333; }
.contact span + span::before { content: " · "; color: #999; }
h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: 1.2px; color: ${st.accent}; border-bottom: 1.2px solid ${st.accent}; padding-bottom: 2px; margin: 14px 0 6px; }
.row { display: flex; justify-content: space-between; gap: 12px; }
.role { font-weight: bold; } .meta { color: #444; font-size: 9.5pt; white-space: nowrap; }
ul { margin: 3px 0 8px 18px; padding: 0; } li { margin: 1.5px 0; }
.item { break-inside: avoid; margin-bottom: 4px; }
a { color: inherit; text-decoration: none; }
.toolbar { position: fixed; top: 10px; right: 10px; font-family: system-ui; }
.toolbar button, .toolbar a { background: #1d5439; color: #fff; border: 0; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 6px; }
@media print { .toolbar { display: none; } body { padding: 0; } }
</style></head><body>
<div class="toolbar"><button onclick="tpl('classic')">Clássico</button><button onclick="tpl('modern')">Moderno</button><button onclick="print()">Salvar PDF</button></div>
<script>function tpl(t){const u=new URL(location.href);u.searchParams.set("template",t);location.href=u}</script>
${body}</body></html>`;

export function renderCV(cv, profile, template = "modern") {
  const st = STYLES[template] || STYLES.modern;
  const p = profile.personal || {};
  const visa = VISA_LABEL[profile.ireland?.visaStatus] || "";
  const contact = [p.location, p.phone, p.email, link(p.linkedin), link(p.github), link(p.website)].filter(Boolean)
    .map((c) => `<span>${c.startsWith("<a") ? c : esc(c)}</span>`).join("");

  const sec = (title, html) => (html ? `<h2>${title}</h2>${html}` : "");
  const body = `
<h1>${esc(p.name)}</h1>
<div class="headline">${esc(cv.headline)}</div>
<div class="contact">${contact}</div>
${visa ? `<div class="contact" style="margin-top:3px"><strong>Work authorisation:</strong> ${esc(visa)}</div>` : ""}
${sec("Profile", cv.summary ? `<p style="margin:0">${esc(cv.summary)}</p>` : "")}
${sec("Key Skills", cv.skills?.length ? `<p style="margin:0">${cv.skills.map(esc).join(" · ")}</p>` : "")}
${sec("Professional Experience", (cv.experience || []).filter((e) => e.bullets?.length || e.role).map((e) => `
<div class="item"><div class="row"><div><span class="role">${esc(e.role)}</span> — ${esc(e.company)}${e.location ? `, ${esc(e.location)}` : ""}</div>
<div class="meta">${e.start ? `${esc(e.start)} – ${esc(e.end || "Present")}` : esc(e.end)}</div></div>
<ul>${(e.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>`).join(""))}
${sec("Projects", (cv.projects || []).map((pr) => `<div class="item"><span class="role">${esc(pr.name)}</span>${pr.link ? ` — ${link(pr.link)}` : ""}<div>${esc(pr.description)}</div></div>`).join(""))}
${sec("Volunteering & Other Experience", (cv.additional || []).map((x) => `<div class="item"><span class="role">${esc(x.title)}</span><div>${esc(x.text)}</div></div>`).join(""))}
${sec("Education", (cv.education || []).map((e) => `<div class="item row"><div><span class="role">${esc(e.degree)}</span> — ${esc(e.school)}</div><div class="meta">${esc(e.start)}${e.start || e.end ? " – " : ""}${esc(e.end)}</div></div>`).join(""))}
${sec("Certifications", cv.certifications?.length ? `<ul>${cv.certifications.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : "")}
${sec("Languages", cv.languages?.length ? `<p style="margin:0">${cv.languages.map(esc).join(" · ")}</p>` : "")}
<p style="font-size:9pt;color:#555;margin-top:14px">References available on request.</p>`;
  return page(`CV - ${p.name}`, body, st);
}

export function renderLetter(letter, profile, job) {
  const p = profile.personal || {};
  const today = new Date().toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric" });
  const body = `
<div style="text-align:right" class="contact">${esc(p.name)}<br>${esc(p.location)}<br>${esc(p.email)}<br>${esc(p.phone)}</div>
<p>${today}</p>
<p><strong>${esc(job?.company || "")}</strong><br>Re: ${esc(letter.subject)}</p>
${esc(letter.body).split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`).join("")}`;
  return page(`Cover letter - ${p.name}`, body, STYLES.classic);
}
