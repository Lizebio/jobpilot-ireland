// Personio: feed XML público de vagas, documentado pela Personio para sites de carreira e portais.
// GET https://{empresa}.jobs.personio.de/xml?language=en -> <workzag-jobs><position>…</position></workzag-jobs>
// O local vem só como nome do escritório ("Dublin"); o filtro de Irlanda do feed reconhece as cidades.
import { slugOk, stripHtml, uniq, hoursOf, toIso, xmlBlocks, xmlText, xmlTexts, getText as defaultGetText } from "./util.js";

// Marca de quem contrata quando o grupo publica por empresa (hotel dentro do grupo).
// Razão social do próprio grupo ("Example Group Ltd") fica com o nome conhecido.
const LEGAL = /\b(the|ltd|limited|dac|plc|uc|teo|group|holdings?|ireland|irl|gmbh|ag|se)\b|[.,&]/gi;
const bare = (s) => String(s || "").toLowerCase().replace(LEGAL, " ").replace(/\s+/g, " ").trim();
const employer = (sub, name, slug) => {
  const n = String(name || "").trim(), b = String(sub || "").trim();
  if (b && n && bare(b) && !bare(b).startsWith(bare(n)) && !bare(n).startsWith(bare(b))) return b;
  return n || b || slug;
};

export const personio = {
  id: "personio", label: "Personio",
  feedUrl: (s) => `https://${slugOk(s)}.jobs.personio.de/xml?language=en`,
  // get (JSON) não serve para XML: usa opts.getText (o robô passa o dele) ou a busca padrão.
  async list(_get, s, name, opts = {}) {
    const slug = slugOk(s);
    const xml = await (opts.getText || defaultGetText)(personio.feedUrl(slug));
    if (!/<workzag-jobs[\s>]/i.test(String(xml || ""))) throw new Error("resposta não é o feed XML da Personio");
    return xmlBlocks(xml, "position").map((pos) => {
      const descs = xmlBlocks(pos, "jobDescription").map((d) => {
        const t = xmlText(d, "name"), v = stripHtml(xmlText(d, "value"));
        return v ? (t ? `${t}\n${v}` : v) : "";
      }).filter(Boolean);
      const head = pos.replace(/<jobDescriptions\b[\s\S]*?<\/jobDescriptions\s*>/gi, "");
      const id = xmlText(head, "id"), title = xmlText(head, "name");
      if (!id || !title || !/^[\w-]+$/.test(id)) return null;
      const offices = uniq(xmlTexts(head, "office"));
      return {
        id: `pe-${slug}-${id}`, title, company: employer(xmlText(head, "subcompany"), name, slug), location: offices.join(" / "),
        url: `https://${slug}.jobs.personio.de/job/${id}?language=en`, description: descs.join("\n\n"),
        remote: /remote/i.test(offices.join(" ")), posted_at: toIso(xmlText(head, "createdAt")), ats: "personio",
        ...(hoursOf(xmlText(head, "schedule")) ? { hours: hoursOf(xmlText(head, "schedule")) } : {}),
      };
    }).filter(Boolean);
  },
};
