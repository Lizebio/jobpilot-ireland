// Teamtailor: RSS público de vagas que todo site de carreiras Teamtailor publica.
// GET https://{empresa}.teamtailor.com/jobs.rss -> <rss><channel><item>…</item></channel></rss>
// Cada item traz título, link, descrição (HTML), data e os locais (tt:locations) com cidade e país.
import { slugOk, stripHtml, uniq, joinLoc, toIso, xmlBlocks, xmlText, getText as defaultGetText } from "./util.js";

export const teamtailor = {
  id: "teamtailor", label: "Teamtailor",
  feedUrl: (s) => `https://${slugOk(s)}.teamtailor.com/jobs.rss`,
  async list(_get, s, name, opts = {}) {
    const slug = slugOk(s);
    const xml = String(await (opts.getText || defaultGetText)(teamtailor.feedUrl(slug)) || "");
    if (!/<rss[\s>]|<channel[\s>]/i.test(xml)) throw new Error("resposta não é um RSS");
    return xmlBlocks(xml, "item").map((it) => {
      const title = xmlText(it, "title"), link = xmlText(it, "link");
      // Link da vaga: o site Teamtailor ou o domínio de carreiras da própria empresa. Só https.
      if (!title || !/^https:\/\/[^\s/]+\//i.test(link)) return null;
      const num = (link.match(/\/jobs\/(\d+)/) || xmlText(it, "guid").match(/(\d{3,})/) || [])[1];
      if (!num) return null;
      const locs = xmlBlocks(it, "location").map((l) => joinLoc(xmlText(l, "city"), xmlText(l, "country")) || xmlText(l, "name"));
      const remote = xmlText(it, "remoteStatus").toLowerCase();
      return {
        id: `tt-${slug}-${num}`, title, company: name || xmlText(xml, "title").replace(/\s*[-–|].*$/, "") || slug,
        location: uniq(locs).join(" / ") || (remote === "fully" ? "Remote" : ""), url: link,
        description: stripHtml(xmlText(it, "description")), remote: remote === "fully" || remote === "remote",
        posted_at: toIso(xmlText(it, "pubDate")), ats: "teamtailor",
      };
    }).filter(Boolean);
  },
};
