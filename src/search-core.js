// Busca nas vagas do feed, feita no próprio aparelho (funciona sem internet).
// Puro e sem dependências externas: roda no worker de busca (public/search-worker.js), no navegador sem worker e nos testes.
// - tolera erro de digitação (distância de edição contra as palavras que existem nas vagas)
// - entende português (sinônimos de feed.js e cargos de lexicon.js)
// - completa a última palavra enquanto a pessoa digita ("barist" → barista)
// - filtros: cidade, área, remoto, envio em 1 clique, idade da vaga, meio período e sem experiência (src/worktype.js)
import { expandQuery } from "./feed.js";
import { workType } from "./worktype.js";
import { PT_TITLES } from "./lexicon.js";

const STOP = new Set(["de", "da", "do", "das", "dos", "em", "para", "and", "the", "of", "in", "na", "no", "e", "a", "o", "com", "for", "to", "at", "or"]);
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const split = (s) => norm(s).split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w));
const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Vaga com envio em 1 clique pelo StampWise (formulário Greenhouse que sai inteiro com o perfil).
export const isOneClick = (j) => j.oc === "form" && j.ats === "greenhouse" && !j.mm;

// Índice: textos já normalizados e o vocabulário (palavra → frequência; título pesa mais).
export function buildIndex(jobs = []) {
  const vocab = new Map();
  const add = (w, n) => vocab.set(w, (vocab.get(w) || 0) + n);
  const docs = jobs.map((j) => {
    const title = norm(j.title), text = norm(`${j.company || ""} ${j.snippet || ""}`);
    for (const w of split(j.title)) add(w, 3);
    for (const w of split(text)) add(w, 1);
    return { j, title, text, loc: norm(j.location), time: j.posted_at ? Date.parse(j.posted_at) || 0 : 0 };
  });
  // id → vaga: juntar as 2.779 descrições era O(n²) com docs.find (767 ms no desktop, segundos no celular).
  return { docs, vocab, byId: new Map(docs.map((d) => [d.j.id, d])) };
}
// Acrescenta a descrição completa ao texto pesquisável (quando ela já foi baixada).
export function addDescription(ix, id, description) {
  const d = ix.byId ? ix.byId.get(id) : ix.docs.find((x) => x.j.id === id);
  if (!d || d.full) return;
  d.text += " " + norm(description); d.full = true;
  for (const w of new Set(split(description))) if (w.length > 3) ix.vocab.set(w, (ix.vocab.get(w) || 0) + 1);
}

// Distância de edição com transposição, parando cedo quando passa do limite.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v); if (v < low) low = v;
    }
    if (low > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
// Palavra que não existe nas vagas → a mais parecida que existe (ou null).
export function correctWord(ix, w) {
  if (ix.vocab.has(w) || w.length < 4 || /\d/.test(w)) return null;
  const max = w.length <= 7 ? 1 : 2;
  let best = null, bd = max + 1, bf = 0;
  for (const [v, f] of ix.vocab) {
    if (Math.abs(v.length - w.length) > max || v[0] !== w[0] && v[1] !== w[1]) continue;
    const d = editDistance(w, v, max);
    if (d < bd || (d === bd && f > bf)) { best = v; bd = d; bf = f; }
  }
  return best;
}
// Últimas letras digitadas → palavras do vocabulário que começam assim (as mais comuns).
function completions(ix, w, n = 4) {
  if (w.length < 3) return [];
  const out = [];
  for (const [v, f] of ix.vocab) if (v.length > w.length && v.startsWith(w)) out.push([v, f]);
  return out.sort((a, b) => b[1] - a[1]).slice(0, n).map(([v]) => v);
}

// Lê a busca: termos (com sinônimos em inglês), áreas sugeridas e a correção mostrada para a pessoa.
export function parseQuery(ix, q, { typing = false } = {}) {
  const raw = String(q || "").trim();
  const words = split(raw);
  const terms = new Set(), sectors = new Set();
  const expanded = expandQuery(raw); // português → termos dos anúncios (feed.js)
  for (const t of expanded) terms.add(norm(t));
  expanded.sectors.forEach((s) => sectors.add(s));
  for (const [re, en] of PT_TITLES) if (re.test(raw)) en.forEach((t) => split(t).forEach((w) => terms.add(w)));
  let changed = false;
  const shown = words.map((w, i) => {
    if (typing && i === words.length - 1) { const c = completions(ix, w); c.forEach((x) => terms.add(x)); if (c.length || ix.vocab.has(w)) return w; }
    if (ix.vocab.has(w)) return w;
    // Sinônimo em português já resolveu a palavra: não corrige.
    if (expandQuery(w).length > 1 || PT_TITLES.some(([re]) => re.test(w))) return w;
    const c = correctWord(ix, w);
    if (c) { terms.delete(w); terms.add(c); changed = true; return c; }
    return w;
  });
  return { terms: [...terms].filter((t) => t.length > 1 && !STOP.has(t)), sectors, corrected: changed ? shown.join(" ") : null };
}

function placeOk(d, place) {
  if (!place) return true;
  if (place === "remote") return d.j.remote || /remote/.test(d.loc);
  return d.loc.includes(place) || /remote|anywhere in ireland/.test(d.loc);
}
// Tipo da vaga (meio período, sem experiência), refeito quando a descrição completa chega.
const wtOf = (d) => (d.wtLen === d.text.length ? d.wt : (d.wtLen = d.text.length, d.wt = workType({ title: d.j.title, description: d.text, hours: d.j.hours })));
const cleanPlace = (s) => norm(s).replace(/ireland|irlanda|county|co\.?/g, "").trim();

// Busca. Devolve { items: [{ j, s }], total, corrected, wide, facets }.
// Cargo que a pessoa digitou, como aparece no título: a frase dela e os cargos em inglês de PT_TITLES sem parênteses
// ("recepcionista" → receptionist; "pedreiro" → nenhum, porque "General Operative (Construction)" não é o mesmo cargo).
export function titlePhrases(q) {
  const raw = norm(q).replace(/\s+/g, " ").trim();
  const out = new Set(raw.length > 1 ? [raw] : []);
  for (const [re, en] of PT_TITLES) if (re.test(String(q || ""))) for (const t of en) if (!/[()]/.test(t)) t.split("/").forEach((x) => out.add(norm(x).trim()));
  return [...out].filter(Boolean);
}
const phraseRe = (p) => new RegExp(`(^|[^a-z0-9])${escRe(p)}(e?s)?([^a-z0-9]|$)`);

export function search(ix, q = "", { location = "", sector = "", remote = false, oneclick = false, part = false, entry = false, days = 0, limit = 40, typing = false, now = Date.now() } = {}) {
  const { terms, sectors, corrected } = parseQuery(ix, q, { typing });
  const res = terms.map((t) => [t, new RegExp(`(^|[^a-z0-9])${escRe(t)}(e?s)?([^a-z0-9]|$)`)]);
  const scored = [];
  for (const d of ix.docs) {
    let s = 0;
    if (res.length) {
      // Título primeiro (curto); o texto (até 5 mil letras com a descrição) só enquanto ainda dá para chegar a 9.
      // Mesmo resultado de antes, sem varrer a descrição das vagas que não podem entrar.
      let left = 0;
      for (const [, re] of res) if (re.test(d.title)) s += 10; else left++;
      if (s + left < 9) continue;
      for (const [t, re] of res) {
        if (!left || s + left < 9) break;
        if (re.test(d.title)) continue;
        left--; if (d.text.includes(t)) s += 1;
      }
      if (s < 9) continue;
      if (sectors.size) s += sectors.has(d.j.sector) ? 8 : -7;
      if (s < 9) continue;
    } else s = 1;
    const age = d.time ? (now - d.time) / 864e5 : 60;
    scored.push({ d, s: s + Math.max(0, 3 - age / 10), age });
  }
  const run = (place) => {
    const inPlace = scored.filter((x) => placeOk(x.d, place));
    const facets = { sector: {}, oneclick: 0, remote: 0, part: 0, entry: 0 };
    for (const { d } of inPlace) { facets.sector[d.j.sector] = (facets.sector[d.j.sector] || 0) + 1; if (isOneClick(d.j)) facets.oneclick++; if (d.j.remote) facets.remote++; const w = wtOf(d); if (w.part) facets.part++; if (w.entry) facets.entry++; }
    const list = inPlace.filter(({ d, age }) => (!sector || d.j.sector === sector) && (!remote || d.j.remote || /remote/.test(d.loc)) && (!oneclick || isOneClick(d.j)) && (!part || wtOf(d).part) && (!entry || wtOf(d).entry) && (!days || age <= days));
    return { list, facets };
  };
  const place = cleanPlace(location);
  let { list, facets } = run(place), wide = false;
  if (list.length < 5 && place && place !== "remote") { const all = run(""); if (all.list.length > list.length) { ({ list, facets } = all); wide = true; } }
  // O cargo buscado vem antes (QA-24): títulos com a frase digitada formam o 1º grupo; o encaixe ordena dentro dele.
  const phrases = titlePhrases(q).map(phraseRe); // montadas 1 vez (antes: 1 RegExp por vaga da lista)
  for (const x of list) x.hit = phrases.some((re) => re.test(x.d.title));
  list.sort((a, b) => b.hit - a.hit || b.s - a.s || b.d.time - a.d.time);
  const titleHits = list.filter((x) => x.hit).length;
  return { items: list.slice(0, limit).map(({ d, s, hit }) => ({ j: d.j, s, hit })), total: list.length, titleHits, corrected, wide, facets };
}
