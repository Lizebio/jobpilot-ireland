// Aviso de vagas novas no celular, sem servidor: o que o service worker usa para contar as vagas que chegaram no
// feed do dia e batem com a pessoa. Script comum (não módulo): o sw.js carrega com importScripts e os testes com vm.
// O app grava no Cache "stampwise-watch" só cargos e lugares (offline.js › syncWatch): nada do CV, nome ou contato.
// Contrato em test/platform-notify.test.js.
(function (root) {
  const STOP = new Set(["and", "of", "the", "for", "in", "de", "da", "do", "e", "a", "o", "em", "com", "to", "at", "-", "&"]);
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const words = (s) => norm(s).split(" ").filter((w) => w.length > 1 && !STOP.has(w));

  // Cargo no título: todas as palavras do cargo aparecem (plural e "healthcare" ⊃ "care" valem).
  function roleHit(title, role) {
    const t = words(title), r = words(role);
    if (!r.length || !t.length) return false;
    return r.every((w) => t.some((x) => x === w || x === `${w}s` || `${x}s` === w || (w.length >= 4 && x.includes(w))));
  }
  // Lugar: cidade ou condado da pessoa (towns vem do app, de src/places.js › TOWN), remoto, ou "Ireland" sem cidade.
  function placeHit(job, towns) {
    if (!towns || !towns.length || job.remote) return true;
    const loc = ` ${norm(job.location)} `;
    if (towns.some((t) => loc.includes(` ${norm(t)} `))) return true;
    const known = /\b(dublin|cork|galway|limerick|waterford|kilkenny|wexford|sligo|athlone|drogheda|dundalk|kildare|meath|wicklow|kerry|clare|mayo|donegal|louth|tipperary|westmeath|carlow|laois|offaly|cavan|monaghan|roscommon|leitrim|longford)\b/;
    return /\b(ireland|remote|anywhere)\b/.test(loc) && !known.test(loc);
  }
  const matches = (job, watch) => Boolean(job && job.title && (watch.roles || []).some((r) => roleHit(job.title, r)) && placeHit(job, watch.towns));

  // Vagas do feed novo que não estavam no velho e batem com a pessoa. Sem cargo: nenhuma (nada de aviso genérico).
  function fresh(oldIndex, newIndex, watch) {
    if (!watch || !watch.on || !(watch.roles || []).length || !newIndex || !Array.isArray(newIndex.jobs)) return [];
    if (oldIndex && oldIndex.updated_at && oldIndex.updated_at === newIndex.updated_at) return [];
    const before = new Set(((oldIndex && oldIndex.jobs) || []).map((j) => j.id));
    const seen = new Set(watch.seen || []);
    return newIndex.jobs.filter((j) => !before.has(j.id) && !seen.has(j.id) && matches(j, watch));
  }

  // Texto da notificação. Conta só o que viu no título e no lugar: "no seu cargo", nunca "perfeitas para você".
  function notice(list) {
    const n = list.length;
    if (!n) return null;
    const first = list.slice(0, 2).map((j) => `${j.title}${j.company ? ` (${j.company})` : ""}`).join(", ");
    return {
      title: n === 1 ? "1 vaga nova no seu cargo" : `${n} vagas novas no seu cargo`,
      body: `${first}${n > 2 ? ` e mais ${n - 2}` : ""}. Toque para ver e preparar o CV.`,
      tag: "stampwise-new-jobs",
    };
  }

  root.StampWatch = { norm, roleHit, placeHit, matches, fresh, notice };
})(typeof self !== "undefined" ? self : globalThis);
