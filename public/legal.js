// Preenche nome, endereço e e-mail do responsável nas páginas legais, a partir da configuração do site
// (site-config.js na versão do navegador; /api/config na versão com servidor).
(function () {
  const put = (c) => {
    const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
    if (c.legalName) document.querySelectorAll('[data-legal="name"]').forEach((el) => (el.textContent = c.legalName));
    if (c.legalAddress) document.querySelectorAll('[data-legal="address"]').forEach((el) => (el.textContent = `, ${c.legalAddress}`));
    // Aviso de demonstração: some quando quem opera o serviço e o contato estão publicados.
    if (c.legalName && c.contactEmail) document.querySelectorAll('[data-legal="demo"]').forEach((el) => (el.hidden = true));
    // Garantia de resposta: a seção dos termos só aparece quando o dono liga (guarantee: true).
    document.querySelectorAll('[data-legal="guarantee"]').forEach((el) => (el.hidden = c.guarantee !== true));
    if (c.contactEmail) document.querySelectorAll('[data-legal="email"]').forEach((el) => (el.innerHTML = `<a href="mailto:${esc(c.contactEmail)}">${esc(c.contactEmail)}</a>`));
  };
  const site = window.JOBPILOT_SITE || {};
  put(site);
  if (!window.JOBPILOT_LOCAL) fetch("api/config").then((r) => r.json()).then((c) => put({ ...site, ...c })).catch(() => {});
})();
