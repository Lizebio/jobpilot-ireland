// Pinpoint: feed JSON público de vagas para sites de carreira.
// GET https://{empresa}.pinpointhq.com/postings.json -> { data: [...] }
// Traz jornada (employment_type), modelo (workplace_type) e salário só quando a empresa deixa visível.
import { slugOk, stripHtml, joinLoc, hoursOf, toIso } from "./util.js";

export const pinpoint = {
  id: "pinpoint", label: "Pinpoint",
  feedUrl: (s) => `https://${slugOk(s)}.pinpointhq.com/postings.json`,
  async list(get, s, name) {
    const slug = slugOk(s);
    const d = await get(pinpoint.feedUrl(slug));
    const rows = Array.isArray(d?.data) ? d.data : Array.isArray(d) ? d : [];
    return rows.filter((j) => j && j.id != null && j.title).map((j) => {
      const l = j.location || {};
      const location = joinLoc(l.city, l.province, l.country) || String(l.name || "");
      const sal = j.compensation_visible !== false && typeof j.compensation === "string" && /\d/.test(j.compensation) ? j.compensation.trim() : null;
      const desc = [j.description, j.key_responsibilities && `<p>Responsibilities</p>${j.key_responsibilities}`, j.skills_knowledge_expertise && `<p>Skills</p>${j.skills_knowledge_expertise}`, j.benefits && `<p>Benefits</p>${j.benefits}`];
      return {
        id: `pp-${slug}-${j.id}`, title: String(j.title).trim(), company: name || slug, location,
        url: /^https?:\/\//.test(j.url || "") ? j.url : `https://${slug}.pinpointhq.com/postings/${encodeURIComponent(j.id)}`,
        description: stripHtml(desc.filter(Boolean).join("\n")), remote: j.workplace_type === "remote",
        posted_at: toIso(j.published_at || j.created_at || null), ats: "pinpoint",
        ...(hoursOf(j.employment_type) ? { hours: hoursOf(j.employment_type) } : {}),
        ...(sal ? { salary: sal } : {}),
      };
    });
  },
};
