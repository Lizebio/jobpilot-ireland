// Perfil fictício para quem quer experimentar o app sem preencher nada.
export const SAMPLE_PROFILE = {
  personal: {
    name: "Mariana Costa", headline: "Customer Success & Operations | Bilingual EN/PT", email: "mariana.costa@example.com",
    phone: "+353 83 000 0000", location: "Dublin 8, Ireland", linkedin: "linkedin.com/in/mariana-costa-example", github: "", website: "",
  },
  ireland: { visaStatus: "stamp1g", availableFrom: "Immediately", counties: ["Dublin"], remoteOk: true },
  targetRoles: ["Customer Success", "Customer Support", "Operations Analyst"],
  summary: "Bilingual (English/Portuguese) customer success professional with 6 years across fintech and e-commerce. Known for turning support data into process improvements, onboarding enterprise clients and keeping satisfaction above 95%. MSc in Business Analytics (Dublin) with hands-on SQL and Excel reporting.",
  skills: ["Customer Success", "Zendesk", "Salesforce", "CRM", "SQL", "Excel", "Power BI", "Onboarding", "Stakeholder Management", "Communication", "Problem Solving", "Agile"].map((name) => ({ name })),
  experience: [
    {
      role: "Customer Success Associate", company: "PayFlow (fintech)", location: "Dublin", start: "Feb 2024", end: "Present",
      bullets: [
        "Manage a portfolio of 40 SME clients across Ireland, Portugal and Brazil with 97% retention.",
        "Led onboarding for 12 new enterprise accounts, cutting average time-to-live from 21 to 12 days.",
        "Handle escalations in English and Portuguese via Zendesk and Salesforce.",
      ],
      hidden: [
        "Built a SQL + Power BI dashboard that flags churn risk weekly; adopted by the whole CS team.",
        "Wrote the Portuguese help-centre articles (30+), reducing PT tickets by 25%.",
        "Trained 3 new hires on the product and on the support playbook.",
      ],
      tech: ["Zendesk", "Salesforce", "SQL", "Power BI"],
    },
    {
      role: "Customer Support Specialist", company: "LojaMais (e-commerce)", location: "São Paulo, Brazil", start: "Mar 2019", end: "Dec 2022",
      bullets: [
        "Resolved 60+ tickets/day across chat, e-mail and phone with 95% CSAT.",
        "Promoted to team lead for Black Friday operations (team of 8).",
      ],
      hidden: [
        "Created an Excel macro that automated the daily refunds report (saved ~5h/week).",
        "Negotiated with 2 logistics partners to fix recurring delivery complaints.",
        "Ran weekly quality reviews and coached agents on tone and first-contact resolution.",
      ],
      tech: ["Zendesk", "Excel", "CRM"],
    },
  ],
  education: [
    { degree: "MSc Business Analytics", school: "Dublin Business School", start: "2023", end: "2024" },
    { degree: "BA Business Administration", school: "Universidade de São Paulo", start: "2014", end: "2018" },
  ],
  projects: [
    { name: "Dublin rent tracker", link: "", description: "Personal project analysing Daft.ie listings with Python and Power BI to compare rents by area.", tech: ["Python", "Power BI"] },
  ],
  certifications: ["Salesforce Administrator (in progress)", "Google Data Analytics Certificate (2023)", "Manual Handling (2024)"],
  languages: [{ name: "English", level: "C1 (IELTS 7.5)" }, { name: "Portuguese", level: "Native" }, { name: "Spanish", level: "B1" }],
  knowledgeBank: [
    { text: "Volunteer at the Brazilian community association in Dublin: organised events for 300+ people (logistics, budget, suppliers).", tags: ["event management", "logistics", "leadership"] },
    { text: "Comfortable with Jira and Notion from working alongside product teams.", tags: ["jira", "agile"] },
    { text: "Worked as a barista part-time during the MSc (Stamp 2): cash handling, HACCP training.", tags: ["hospitality", "haccp", "customer service"] },
  ],
};
