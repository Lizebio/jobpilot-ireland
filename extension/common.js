// Funções usadas pela página da vaga e pela captura (carregado antes de page.js).
(() => {
  if (globalThis.SW) return;
  const SW = (globalThis.SW = {});
  SW.APP_DEFAULT = "https://lizebio.github.io/jobpilot-ireland/";

  // Texto limpo a partir de HTML (a descrição das vagas costuma vir em HTML).
  // Alguns sites publicam o HTML da descrição escapado duas vezes (&lt;p&gt;): limpa de novo quando sobra tag.
  const toText = (html) => { const t = toText1(html); return /<\/?[a-z][^>]*>/i.test(t) ? toText1(t) : t; };
  const toText1 = (html) => {
    const d = new DOMParser().parseFromString(String(html || ""), "text/html");
    d.querySelectorAll("br,p,li,div,h1,h2,h3,h4,tr").forEach((n) => n.append("\n"));
    d.querySelectorAll("li").forEach((n) => n.prepend("• "));
    return (d.body.textContent || "").replace(/[ \t\u00a0]+/g, " ").replace(/\n /g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const findPosting = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const n of node) { const r = findPosting(n); if (r) return r; } return null; }
    const t = node["@type"];
    if (t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"))) return node;
    return findPosting(node["@graph"]);
  };

  // Lê a vaga da página: primeiro os dados estruturados (JSON-LD "JobPosting", que IrishJobs, Indeed, Greenhouse,
  // Lever e muitos outros publicam para o Google), depois os seletores conhecidos de LinkedIn e Indeed.
  SW.extractJob = (doc = document, url = location.href) => {
    let jp = null;
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { jp = findPosting(JSON.parse(s.textContent)); } catch { /* JSON inválido na página */ }
      if (jp) break;
    }
    const q = (...sels) => { for (const s of sels) { const t = doc.querySelector(s)?.textContent?.replace(/\s+/g, " ").trim(); if (t) return t; } return ""; };
    let job;
    if (jp) {
      const org = jp.hiringOrganization, loc = [].concat(jp.jobLocation || [])[0]?.address || {};
      const country = typeof loc.addressCountry === "string" ? loc.addressCountry : loc.addressCountry?.name;
      job = {
        title: toText(jp.title), company: typeof org === "string" ? org : org?.name || "",
        location: typeof loc === "string" ? loc : [loc.addressLocality, loc.addressRegion, country].filter(Boolean).join(", ") || (jp.jobLocationType === "TELECOMMUTE" ? "Remote" : ""),
        description: toText(jp.description), posted_at: jp.datePosted || null, remote: jp.jobLocationType === "TELECOMMUTE",
      };
    } else {
      const desc = doc.querySelector("#job-details, .jobs-description__content, .jobs-box__html-content, #jobDescriptionText, [data-testid='jobDescriptionText'], .job-description, [class*='job-description'], [class*='jobDescription']");
      job = {
        title: q(".job-details-jobs-unified-top-card__job-title", ".jobs-unified-top-card__job-title", ".top-card-layout__title", "[data-testid='jobsearch-JobInfoHeader-title']", ".jobsearch-JobInfoHeader-title", desc ? "h1" : "__none__"),
        company: q(".job-details-jobs-unified-top-card__company-name", ".jobs-unified-top-card__company-name", ".topcard__org-name-link", "[data-testid='inlineHeader-companyName']", "[data-company-name]"),
        location: q(".job-details-jobs-unified-top-card__primary-description-container .tvm__text", ".topcard__flavor--bullet", "[data-testid='inlineHeader-companyLocation']", "[data-testid='job-location']"),
        description: desc ? (desc.innerText || desc.textContent || "").trim() : "", posted_at: null, remote: false,
      };
    }
    job.description = String(job.description || "").slice(0, 15000);
    job.apply_email = (job.description.match(/[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,}/i) || [""])[0];
    let canonical = doc.querySelector('link[rel="canonical"]')?.href || "";
    // No LinkedIn, a vaga aberta na lista fica em currentJobId.
    const cur = new URL(url).searchParams.get("currentJobId");
    if (cur && /linkedin\.com/.test(url)) canonical = `https://www.linkedin.com/jobs/view/${cur}/`;
    job.url = canonical && /^https?:/.test(canonical) ? canonical : url;
    job.found = Boolean(job.title && job.description.length > 120);
    return job;
  };

  SW.b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
})();
