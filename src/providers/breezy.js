// Breezy HR: feed JSON público das vagas abertas (o mesmo que a Breezy oferece para sites de carreira).
// GET https://{empresa}.breezy.hr/json -> [ { id, friendly_id, name, url, type, location, published_date, salary } ]
// A lista não traz a descrição: a vaga entra com título, local e link (a pessoa abre no site para ler tudo).
import { slugOk, joinLoc, hoursOf, toIso } from "./util.js";

export const breezy = {
  id: "breezy", label: "Breezy HR",
  feedUrl: (s) => `https://${slugOk(s)}.breezy.hr/json`,
  async list(get, s, name) {
    const slug = slugOk(s);
    const d = await get(breezy.feedUrl(slug));
    return (Array.isArray(d) ? d : []).filter((j) => j && j.id && j.name).map((j) => {
      const locs = (Array.isArray(j.locations) && j.locations.length ? j.locations : [j.location || {}]);
      const location = [...new Set(locs.map((l) => joinLoc(l.city, l.state?.name, l.country?.name) || String(l.name || "")).filter(Boolean))].join(" / ");
      const remote = locs.some((l) => l.is_remote);
      return {
        id: `bz-${slug}-${j.id}`, title: String(j.name).trim(), company: name || j.company?.name || slug,
        location: location || (remote ? "Remote" : ""),
        url: /^https:\/\/[\w.-]+\.breezy\.hr\//.test(j.url || "") ? j.url : `https://${slug}.breezy.hr/p/${encodeURIComponent(j.friendly_id || j.id)}`,
        description: "", remote, posted_at: toIso(j.published_date), ats: "breezy",
        ...(hoursOf(j.type?.id || j.type?.name) ? { hours: hoursOf(j.type?.id || j.type?.name) } : {}),
        ...(typeof j.salary === "string" && /\d/.test(j.salary) ? { salary: j.salary.trim() } : {}),
      };
    });
  },
};
