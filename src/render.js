// CV em HTML A4, compatível com ATS (texto real, uma coluna, sem tabelas/imagens).
// O usuário salva como PDF pelo diálogo de impressão do navegador.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const link = (u) => (u ? `<a href="${esc(/^https?:/.test(u) ? u : "https://" + u)}">${esc(u.replace(/^https?:\/\/(www\.)?/, ""))}</a>` : "");

const VISA_LABEL = {
  stamp4: "Stamp 4, full permission to work in Ireland",
  eu: "EU/EEA citizen, full right to work in Ireland",
  stamp1g: "Stamp 1G, full-time permission to work",
  stamp1: "Stamp 1, employment permit holder",
  stamp2: "Stamp 2, student (20h/week term, 40h holidays)",
  needs_sponsorship: "",
};

// Três layouts, todos de uma coluna com títulos padrão. Cada pessoa fica sempre com o mesmo (cv.layout.variant),
// para que dois candidatos do app não mandem CVs idênticos na forma. Mesmos valores em src/pdf.js e public/cv-pdf.js.
const LAYOUTS = [
  { font: "'Helvetica Neue', Helvetica, Arial, sans-serif", accent: "#1d5439", upper: true, rule: true },
  { font: "Georgia, 'Times New Roman', Times, serif", accent: "#1f2937", upper: false, rule: true },
  { font: "Arial, 'Helvetica Neue', Helvetica, sans-serif", accent: "#1f3b57", upper: true, rule: false },
];
const STYLES = { modern: LAYOUTS[0], classic: LAYOUTS[1], clean: LAYOUTS[2] };
const ORDER = ["summary", "skills", "experience", "projects", "additional", "education", "certifications", "languages"];
// Sem travessão longo no documento final.
const plain = (s) => String(s ?? "").replace(/\s*\u2014\s*/g, ", ");
const additionalTitle = (xs) => (xs.some((x) => x.kind === "relevant") ? "Relevant Experience" : xs.every((x) => x.kind === "volunteer") ? "Volunteering" : xs.every((x) => x.kind === "work") ? "Additional Experience" : "Volunteering & Other Experience");

// Página do CV/carta: nenhum script além da barra de modelos (pelo hash). Texto do CV que vire HTML não roda.
export const TOOLBAR_JS = 'document.querySelector(".toolbar").addEventListener("click",(e)=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.tpl){const u=new URL(location.href);u.searchParams.set("template",b.dataset.tpl);location.href=u}else print()})';
export const TOOLBAR_HASH = "sha256-6jhhBEU1iCyjBsZ0Ouc1eSTD0nioLLbney+ke5To+UA=";
export const CV_CSP = `default-src 'none'; script-src 'self' '${TOOLBAR_HASH}'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; base-uri 'none'; form-action 'none'`;
const page = (title, body, st, toolbar = true) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="${CV_CSP}"><title>${esc(title)}</title>
<style>
@page { size: A4; margin: 16mm 16mm; }
* { box-sizing: border-box; }
body { font-family: ${st.font}; color: #111; font-size: 10.5pt; line-height: 1.38; max-width: 190mm; margin: 0 auto; padding: 12mm 0; }
h1 { font-size: 21pt; margin: 0; color: ${st.accent}; letter-spacing: .3px; }
.headline { font-size: 11.5pt; margin: 2px 0 6px; color: #333; }
.contact { font-size: 9.5pt; color: #333; }
.contact span + span::before { content: " | "; color: #999; }
h2 { font-size: ${st.upper ? "10.5pt" : "12pt"}; ${st.upper ? "text-transform: uppercase; letter-spacing: 1.2px;" : ""} color: ${st.accent}; ${st.rule ? `border-bottom: 1.2px solid ${st.accent};` : ""} padding-bottom: 2px; margin: 14px 0 6px; }
.role { font-weight: bold; } .meta { color: #444; font-size: 9.5pt; }
ul { margin: 3px 0 8px 18px; padding: 0; } li { margin: 1.5px 0; }
.item { break-inside: avoid; margin-bottom: 4px; }
a { color: inherit; text-decoration: none; }
.toolbar { position: fixed; top: 10px; right: 10px; font-family: system-ui; }
.toolbar button, .toolbar a { background: #1d5439; color: #fff; border: 0; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-size: 13px; margin-left: 6px; }
@media print { .toolbar { display: none; } body { padding: 0; } }
/* Celular: o texto reflui para ler sem pinça (o PDF continua A4). */
@media screen and (max-width: 700px) {
  body { max-width: none; font-size: 15.5px; line-height: 1.5; padding: max(18px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) 28px max(18px, env(safe-area-inset-left)); overflow-wrap: anywhere; -webkit-text-size-adjust: 100%; }
  h1 { font-size: 26px; line-height: 1.2; } .headline { font-size: 16.5px; } .contact, .meta { font-size: 13.5px; }
  h2 { font-size: ${st.upper ? "13.5px" : "16px"}; margin: 22px 0 8px; } ul { margin-left: 20px; } li { margin: 4px 0; }
  .toolbar { position: static; display: flex; gap: 6px; overflow-x: auto; margin: 0 0 16px; } .toolbar button { margin: 0; min-height: 40px; flex: none; }
}
</style></head><body>
${toolbar ? `<div class="toolbar"><button data-tpl="modern">Moderno</button><button data-tpl="classic">Clássico</button><button data-tpl="clean">Limpo</button><button>Salvar PDF</button></div>
<script>${TOOLBAR_JS}</script>` : ""}
${body}</body></html>`;

// template: "modern" | "classic" | "clean" escolhe à mão; sem template, usa o layout fixo da pessoa (cv.layout).
export function renderCV(cv, profile, template) {
  const st = STYLES[template] || LAYOUTS[cv?.layout?.variant ?? 0] || LAYOUTS[0];
  const p = profile.personal || {};
  const visa = VISA_LABEL[profile.ireland?.visaStatus] || "";
  // Texto da pessoa sempre escapado; só os links montados aqui por link() entram como HTML.
  const contact = [String(p.location || "").replace(/\s*\((home|work|casa|trabalho)\)/gi, ""), p.phone, p.email].filter(Boolean).map(esc)
    .concat([link(p.linkedin), link(p.github), link(p.website)].filter(Boolean))
    .map((c) => `<span>${c}</span>`).join("");
  const sec = (title, html) => (html ? `<h2>${title}</h2>${html}` : "");
  const E = (x) => esc(plain(x));
  const parts = {
    summary: () => sec("Profile", cv.summary ? `<p style="margin:0">${E(cv.summary)}</p>` : ""),
    skills: () => sec("Key Skills", cv.skills?.length ? `<p style="margin:0">${cv.skills.map((x) => E(typeof x === "string" ? x : x?.name)).join(" | ")}</p>` : ""),
    experience: () => sec("Professional Experience", (cv.experience || []).filter((e) => e.bullets?.length || e.role).map((e) => `
<div class="item"><div><span class="role">${E(e.role)}</span>${e.company ? ` | ${E(e.company)}` : ""}${e.location ? `, ${E(e.location)}` : ""}</div>
<div class="meta">${e.start ? `${E(e.start)} – ${E(e.end || "Present")}` : E(e.end)}</div>
<ul>${(e.bullets || []).map((b) => `<li>${E(b)}</li>`).join("")}</ul></div>`).join("")),
    projects: () => sec("Projects", (cv.projects || []).map((pr) => `<div class="item"><span class="role">${E(pr.name)}</span>${pr.link ? ` | ${link(pr.link)}` : ""}<div>${E(pr.description)}</div></div>`).join("")),
    additional: () => sec(additionalTitle(cv.additional || []), (cv.additional || []).map((x) => `<div class="item">${x.title ? `<span class="role">${E(x.title)}</span>` : ""}<div>${E(x.text)}</div></div>`).join("")),
    education: () => sec("Education", (cv.education || []).map((e) => `<div class="item"><span class="role">${E(e.degree)}</span>${e.school ? `, ${E(e.school)}` : ""}${e.start || e.end ? ` <span class="meta">(${E([e.start, e.end].filter(Boolean).join(" – "))})</span>` : ""}</div>`).join("")),
    certifications: () => sec("Certifications", cv.certifications?.length ? `<ul>${cv.certifications.map((c) => `<li>${E(typeof c === "string" ? c : c?.name)}</li>`).join("")}</ul>` : ""),
    languages: () => sec("Languages", cv.languages?.length ? `<p style="margin:0">${cv.languages.map((l) => E(typeof l === "string" ? l : l.level ? `${l.name} (${l.level})` : l.name)).join(" | ")}</p>` : ""),
  };
  const order = [...(cv.sections || []).filter((k) => parts[k]), ...ORDER.filter((k) => !(cv.sections || []).includes(k))];
  const body = `
<h1>${E(p.name)}</h1>
${cv.headline ? `<div class="headline">${E(cv.headline)}</div>` : ""}
<div class="contact">${contact}</div>
${visa ? `<div class="contact" style="margin-top:3px"><strong>Work authorisation:</strong> ${esc(visa)}</div>` : ""}
${order.map((k) => parts[k]()).join("\n")}
<p style="font-size:9pt;color:#555;margin-top:14px">References available on request.</p>`;
  return page(`${p.name || ""} CV`, body, st);
}

export function renderLetter(letter, profile, job) {
  const p = profile.personal || {};
  const today = new Date().toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric" });
  const body = `
<div style="text-align:right" class="contact">${esc(p.name)}<br>${esc(p.location)}<br>${esc(p.email)}<br>${esc(p.phone)}</div>
<p>${today}</p>
<p><strong>${esc(job?.company || "")}</strong><br>Re: ${esc(plain(letter.subject))}</p>
${esc(plain(letter.body)).split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`).join("")}`;
  return page(`${p.name || ""} Cover Letter`, body, LAYOUTS[1], false);
}
