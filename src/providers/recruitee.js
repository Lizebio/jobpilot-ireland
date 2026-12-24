// Recruitee: Careers Site API pública (JSON), a mesma que alimenta o site de carreiras da empresa.
// GET https://{empresa}.recruitee.com/api/offers/  -> { offers: [...] }. Sem chave, só vagas publicadas.
// Traz país, jornada (employment_type_code) e às vezes salário (quando a empresa publica).
import { slugOk, stripHtml, uniq, joinLoc, hoursOf, toIso, salaryText } from "./util.js";

export const recruitee = {
  id: "recruitee", label: "Recruitee",
  feedUrl: (s) => `https://${slugOk(s)}.recruitee.com/api/offers/`,
  async list(get, s, name) {
    const slug = slugOk(s);
    const d = await get(recruitee.feedUrl(slug));
    const offers = Array.isArray(d?.offers) ? d.offers : [];
    return offers.filter((o) => o && o.id != null && o.title && (!o.status || o.status === "published")).map((o) => {
      const locs = Array.isArray(o.locations) && o.locations.length ? o.locations : [o];
      const location = uniq(locs.map((l) => joinLoc(l.city, l.state_name || l.state, l.country || l.country_code))).join(" / ") || String(o.location || "");
      const sal = o.salary && typeof o.salary === "object" ? salaryText({ min: o.salary.min, max: o.salary.max, currency: o.salary.currency, period: o.salary.period }) : null;
      return {
        id: `rc-${slug}-${o.id}`, title: String(o.title).trim(), company: name || o.company_name || slug, location,
        url: o.careers_url || `https://${slug}.recruitee.com/o/${encodeURIComponent(o.slug || o.id)}`,
        description: stripHtml([o.description, o.requirements].filter(Boolean).join("\n")),
        remote: !!o.remote, posted_at: toIso(o.published_at || o.created_at), ats: "recruitee",
        ...(hoursOf(o.employment_type_code) ? { hours: hoursOf(o.employment_type_code) } : {}),
        ...(sal ? { salary: sal } : {}),
      };
    });
  },
};
