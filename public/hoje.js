// "Novas de hoje": vagas publicadas há até 3 dias no cargo da pessoa, com CV e carta preparados pelo app,
// e um toque para mandar as marcadas para a fila da extensão (as 3 primeiras de cada plataforma continuam conferidas).
// Também: "Respondeu?" aos 7 e 14 dias e a configuração do resumo diário da extensão (ícone + notificação às 7h).
// Nada sai sem a pessoa tocar em Enviar. Contrato: agents5/hoje-contract.md. Recebe tudo do app.js por ctx.
import { feedAge } from "./attention.js";
const FRESH_DAYS = 3;
const NUDGE_DAYS = [7, 14];
const NKEY = "sw-nudged";
const nudgedOf = () => { try { return JSON.parse(localStorage.getItem(NKEY) || "{}"); } catch { return {}; } };
let rankP = null, PLACE = null; // PLACE: src/places.js (local curto no cartão)
const rankMod = () => (rankP ||= import("./rank.js").catch(() => null));
// Cargos: os que a tela "Pronto" contou (public/prefs.js), senão os do perfil (QA-01).
const rolesOf = async (ap, P) => (ap?.roles?.length ? ap.roles.slice(0, 5) : (await import("./prefs.js").catch(() => null))?.planRoles(P) || (P.targetRoles || []).slice(0, 5));
const posted = (j) => { const t = Date.parse(j?.posted_at || ""); return Number.isFinite(t) ? t : null; };

export function createHoje(ctx) {
  const { api, state, esc, icon, ring, pl, toast, fail, busy } = ctx;
  const H = {};
  let data = null, apps = new Map(), picked = new Set(), showAll = false; // showAll: no Início aparecem 5; "Ver todas (N)" abre o resto

  // Candidaturas enviadas, sem resposta e sem follow-up: o "Respondeu?" do app e da extensão.
  const waitingApps = (list) => {
    const out = [];
    for (const a of list || []) {
      if (a.status !== "applied" || !a.applied_at) continue;
      const t = ctx.toDate(a.applied_at).getTime();
      if (Number.isFinite(t)) out.push({ id: String(a.id), title: a.title || a.job?.title || "", company: a.company || a.job?.company || "", at: new Date(t).toISOString() });
    }
    return out;
  };
  const nudgesOf = (list, now = Date.now()) => {
    const done = nudgedOf(), out = [];
    for (const a of waitingApps(list)) {
      const days = Math.floor((now - Date.parse(a.at)) / 864e5);
      const stage = [...NUDGE_DAYS].reverse().find((d) => days >= d);
      if (stage && (done[a.id] || 0) < stage && days < 30) out.push({ ...a, days, stage });
    }
    return out;
  };

  H.load = async () => {
    const [ap, list] = await Promise.all([api("/api/autopilot").catch(() => null), api("/api/applications").catch(() => [])]);
    const P = state.profile || {};
    const roles = await rolesOf(ap, P);
    const location = ap?.location ?? ctx.homePlaces(P)[0] ?? "";
    const base = { roles, location, nudges: nudgesOf(list), fresh: [], ready: [], assist: [], site: [], needs: 0, pick: [], cost: { limited: false, left: null, need: 0 }, auto: false, updated: "" };
    if (!roles.length) return (data = { ...base, noRoles: true });
    const { jobs } = await ctx.turboScan(roles, location);
    const since = Date.now() - FRESH_DAYS * 864e5;
    // Só os lugares da pessoa (condados escolhidos, os vizinhos que ela aceitou e remoto/Irlanda toda).
    // A busca troca sozinha para a Irlanda toda quando há pouca vaga na cidade: aqui não (QA-16).
    const PL = await import("./places.js").catch(() => null), mine = new Set(ctx.homePlaces(P));
    PLACE = PL;
    const here = (j) => !mine.size || j.remote || !PL?.countiesOf || [...PL.countiesOf(j.location || "")].some((c) => c === "*" || mine.has(c));
    let fresh = jobs.filter((j) => posted(j) >= since && !ctx.offField(j) && here(j)).map((j) => ({ j, l: ctx.laneJob(j) })).filter((x) => !["done"].includes(x.l.lane) && !/fora da Irlanda/.test(x.l.why || ""));
    // Ordem: a mesma regra das outras telas (src/rank.js); sem ela, encaixe.
    const R = await rankMod();
    // "Não quero" (public/prefs.js) também vale aqui: a vaga escondida não volta no Início, e a ordem usa o que a pessoa ensinou.
    const PF = await import("./prefs.js").catch(() => null), owner = ctx.prefOwner?.() || "guest", prefs = PF?.loadPrefs(owner) || null;
    if (PF && prefs) fresh = fresh.filter((x) => !PF.isHidden(prefs, x.j));
    if (R?.rankJobs) { const order = R.rankJobs(fresh.map((x) => x.j), { profile: P, prefs }); const pos = new Map(order.map((j, i) => [j.id, i])); fresh.sort((a, b) => pos.get(a.j.id) - pos.get(b.j.id)); }
    else fresh.sort((a, b) => (b.j.match_score || 0) - (a.j.match_score || 0));
    apps = new Map(list.filter((a) => a.job_id != null).map((a) => [a.job_id, a]));
    const lane = (x) => (x.l.lane === "ready" || x.l.lane === "ext" ? "oneclick" : x.l.lane === "assist" ? "filled" : x.l.lane === "needs" ? "needs" : "site");
    fresh.forEach((x) => (x.lane = lane(x)));
    const ready = fresh.filter((x) => x.lane === "oneclick"), assist = fresh.filter((x) => x.lane === "filled");
    // O que "Preparar" usa: 1 clique e preenchidas, no máximo 2 por empresa (contando as do mês) e até o limite diário.
    const per = { ...(ctx.turbo.perCompany || {}) }, pick = [];
    for (const x of fresh) {
      if (!["oneclick", "filled"].includes(x.lane) || pick.length >= ctx.qCap()) continue;
      const c = ctx.companyKey(x.j.company);
      if ((per[c] || 0) >= 2) continue;
      per[c] = (per[c] || 0) + 1; pick.push(x.j);
    }
    const p = ctx.plan(), limited = ctx.isFree();
    const toMake = pick.filter((j) => !apps.get(j.id)?.cover_letter).length;
    data = { ...base, place: [...mine].join(", "), fresh: fresh.map((x) => x.j), rows: fresh, ready: ready.map((x) => x.j), assist: assist.map((x) => x.j), site: fresh.filter((x) => x.lane === "site").map((x) => x.j),
      needs: fresh.filter((x) => x.lane === "needs").length, pick,
      cost: { limited, left: limited ? p.creditsLeft ?? 0 : null, need: limited ? Math.min(toMake, p.creditsLeft ?? 0) : toMake },
      auto: !limited, updated: ctx.turbo.feedV || "", at: Date.now() };
    window.__swAttention?.({ newMatches: data.fresh.length });
    return data;
  };

  // Gera CV + carta (o mesmo do Turbo). Para quando os créditos acabam. Já preparadas não gastam de novo.
  H.prepare = async (jobs, onProgress = () => {}) => {
    const out = [];
    let i = 0;
    for (const j of jobs) {
      const have = apps.get(j.id);
      if (have?.cover_letter) { out.push(have); onProgress(++i, jobs.length, have); continue; }
      try { const a = await api(`/api/jobs/${j.id}/prepare`, { method: "POST" }); apps.set(j.id, a); out.push(a); onProgress(++i, jobs.length, a); }
      catch (e) { if (e.upgrade) break; onProgress(++i, jobs.length, null); }
    }
    await ctx.refreshMe().catch(() => {});
    return out;
  };

  // Manda pelo caminho do Turbo: lê o formulário, confere a qualidade e põe na fila da extensão.
  H.send = async (list, el) => {
    if (!el) return;
    el.id = "turbo";
    ctx.turbo.offOk = new Set(); ctx.turbo.apps = list;
    // A fila pega o encaixe e a data da vaga para a ordem.
    await ctx.turboSend(list);
  };

  H.nudge = async (id, yes) => {
    const n = data?.nudges?.find((x) => x.id === String(id));
    const done = nudgedOf(); done[id] = n?.stage || 14; localStorage.setItem(NKEY, JSON.stringify(done));
    if (data) data.nudges = data.nudges.filter((x) => x.id !== String(id));
    if (yes) { await api(`/api/applications/${id}`, { method: "PATCH", body: { status: "screening" } }); location.hash = `#/pipeline/${id}`; }
  };

  H.seen = () => { if (ctx.EXT.on && ctx.EXT.daily) ctx.extQ("q-daily-seen").catch(() => {}); };

  // Configuração do resumo diário da extensão: o cargo, os lugares e as candidaturas sem resposta (para o "Respondeu?").
  let lastSync = 0, lastKey = "";
  H.sync = async ({ force = false } = {}) => {
    const P = state.profile || {};
    // Mudou o cargo ou a cidade (ex.: logo depois do assistente): manda na hora; senão, no máximo a cada 5 min.
    const key = JSON.stringify([P.targetRoles || [], P.prefs?.plan?.terms || [], ctx.homePlaces(P)[0] || ""]);
    if (!ctx.EXT.on || !ctx.EXT.daily || (!force && key === lastKey && Date.now() - lastSync < 5 * 60e3)) return;
    lastSync = Date.now(); lastKey = key;
    const [ap, list] = await Promise.all([api("/api/autopilot").catch(() => null), api("/api/applications").catch(() => [])]);
    const roles = await rolesOf(ap, P);
    const places = [ap?.location ?? ctx.homePlaces(P)[0]].filter(Boolean);
    await ctx.extQ("q-daily", { on: H.dailyOn(), roles, places, apps: waitingApps(list) }).catch(() => {});
  };
  H.dailyOn = () => localStorage.getItem("sw-daily") !== "0";

  // Tela pronta (o Início pode usar só os dados). Classes hj-* (o design estiliza).
  H.render = async (el) => {
    if (!el) return;
    if (!el.querySelector(".hj-card")) el.innerHTML = `<div class="hj-list">${'<div class="hj-card sk"></div>'.repeat(3)}</div>`;
    let d;
    // O Início costuma chamar H.load() logo antes: usa o mesmo resultado (sem buscar duas vezes).
    try { d = data && Date.now() - (data.at || 0) < 15e3 ? data : await H.load(); } catch (e) { el.innerHTML = `<div class="hj-err">${icon("bulb")}<p>Não deu para carregar as vagas de hoje.</p><button class="btn sm" data-hj="retry">Tentar de novo</button></div>`; el.onclick = (ev) => ev.target.closest("[data-hj=retry]") && H.render(el); return; }
    H.seen();
    picked = new Set([...picked].filter((id) => d.pick.some((j) => j.id === id)));
    const nudge = (n) => `<div class="hj-nudge" data-n="${esc(n.id)}"><p><b>${esc(n.company || n.title)}</b> respondeu? <span class="muted small">Você enviou para ${esc(n.title)} há ${n.days} dias.</span></p>
      <div class="row"><button class="btn sm" data-hj="yes">Sim, responderam</button><button class="btn sm ghost" data-hj="no">Ainda não</button></div></div>`;
    // QA-M4: no celular a etiqueta diz onde acontece (o envio em 1 clique e o preenchimento são no computador, com a extensão).
    const tag = !ctx.autoHere() ? { oneclick: `${icon("bolt")} 1 clique no computador`, filled: `${icon("eye")} preenchida no computador`, needs: `${icon("bulb")} falta 1 resposta`, site: "no site da empresa" }
      : { oneclick: `${icon("bolt")} 1 clique`, filled: `${icon("eye")} preenchida para você`, needs: `${icon("bulb")} falta 1 resposta`, site: "no site da empresa" };
    const card = (x) => {
      const j = x.j, a = apps.get(j.id), can = d.pick.some((p) => p.id === j.id);
      return `<div class="hj-card" data-j="${j.id}">${ring(j.match_score, 44)}<div class="hj-b"><button type="button" class="hj-t linklike" data-open="${j.id}">${esc(j.title)}</button>
        <div class="hj-c">${esc(j.company || "")}${j.location ? " · " + esc(PLACE?.placeLabel?.(j.location) || j.location) : ""}</div>
        <div class="hj-tags"><span class="hj-lane" data-lane="${x.lane === "needs" ? "site" : x.lane}">${tag[x.lane]}</span><span class="hj-new">Nova</span>${a?.cover_letter ? `<span class="tag ok">${icon("check")} CV pronto</span>` : ""}${a ? "" : `<button type="button" class="hj-skip" data-skip="${j.id}" aria-label="Não quero: ${esc(j.title)}">Não quero</button>`}</div></div>
        ${can ? `<label class="selhit"><input type="checkbox" class="hj-sel" aria-label="Escolher ${esc(j.title)}" ${picked.has(j.id) ? "checked" : ""}></label>` : "<span></span>"}</div>`;
    };
    const ext = ctx.EXT.on && ctx.EXT.queue;
    const ownHead = !!el.closest(".hj")?.querySelector(":scope > .hj-head"); // o Início já tem o título da seção
    const cap = () => (showAll ? Infinity : ownHead ? 5 : 20);
    const costTxt = () => { const n = picked.size, make = [...picked].filter((id) => !apps.get(id)?.cover_letter).length;
      return !n ? "Marque as vagas que você quer." : d.cost.limited ? (make ? `Usa ${pl(make, "crédito")} dos seus ${d.cost.left}.` : "Já preparadas: não gasta crédito.") : "Sem custo no seu plano."; };
    const age = feedAge(d.updated); // QA-19: feed parado mostra a data, não "atualiza todo dia"
    const html = () => `
      ${d.nudges.slice(0, 3).map(nudge).join("")}
      ${ownHead ? "" : `<div class="hj-head"><h3>${d.fresh.length ? `${pl(d.fresh.length, "vaga nova", "vagas novas")} no seu cargo` : "Novas de hoje"}</h3><a class="small" href="#/search">Ver todas</a></div>`}
      ${ownHead && d.fresh.length ? `<p class="small muted hj-sum">${pl(d.fresh.length, "vaga nova", "vagas novas")} no seu cargo nos últimos ${FRESH_DAYS} dias${d.ready.length ? `, ${d.ready.length} em 1 clique` : ""}${d.assist.length ? `, ${d.assist.length} preenchida${d.assist.length > 1 ? "s" : ""} para você` : ""}${ctx.MOBILE && (d.ready.length || d.assist.length) ? " no computador" : ""}.</p>` : ""}
      ${d.noRoles ? `<div class="hj-empty">${icon("search")}<p>Diga o cargo que você procura e o StampWise traz as vagas novas todo dia.</p><a class="btn sm primary" href="#/profile">Dizer o cargo</a></div>`
        : !d.fresh.length ? `<div class="hj-empty">${icon("check")}<p>${age && !age.fresh ? `As vagas são de ${age.date}.${age.late ? " A atualização diária atrasou." : ""} Quando o feed voltar, as novas do seu cargo aparecem aqui.` : `Nenhuma vaga nova no seu cargo${d.place ? ` em ${esc(d.place)}` : ""} nos últimos ${FRESH_DAYS} dias${age ? " (feed de hoje)" : ""}.`}</p><a class="btn sm" href="#/search">Ver a Irlanda toda</a></div>`
          : `<div class="hj-list">${d.rows.slice(0, cap()).map(card).join("")}</div>${d.rows.length > cap() ? `<button type="button" class="linkbtn hj-more" data-hj="more">Ver todas (${d.rows.length})</button>` : ""}
      ${d.pick.length ? `<div class="hj-bar${picked.size ? " live" : ""}"><button class="btn sm ghost" data-hj="all">Marcar as ${d.pick.length} prontas para sair</button><span class="spacer"></span>
        <span class="hj-cost">${costTxt()}</span><button class="btn primary" data-hj="go" ${picked.size ? "" : "disabled"}>${icon("send")} ${ext ? "Preparar e enviar" : "Preparar"} as marcadas (${picked.size})</button></div>
        <p class="tiny muted">${ext ? "Nada sai sem esse toque. As 3 primeiras de cada site você confere antes. Nas preenchidas para você, quem clica em Enviar é você." : !ctx.autoHere() ? "Aqui você prepara. O envio sai do computador, no Chrome com a extensão." : `Para enviar sozinho, instale a extensão do StampWise. <a href="#/help">Como instalar</a>`}</p>` : ""}`}
      ${ctx.EXT.on && ctx.EXT.daily ? `<label class="check tiny muted hj-daily"><input type="checkbox" data-hj="daily" ${H.dailyOn() ? "checked" : ""}> Resumo diário às 7h no ícone da extensão (só avisa, nunca envia)</label>` : ""}
      <div id="hj-run"></div>`;
    el.innerHTML = html();
    // "Não quero" em 1 toque, com "Por quê?" e Desfazer na própria linha (public/prefs.js). Os números da lista acompanham.
    const skip = async (btn) => {
      const PF = await import("./prefs.js").catch(() => null); if (!PF) return;
      const id = +btn.dataset.skip, x = d.rows.find((r) => r.j.id === id); if (!x) return;
      const at = { rows: d.rows.indexOf(x), fresh: d.fresh.indexOf(x.j), pick: d.pick.indexOf(x.j) };
      PF.nopeInline(ctx.prefOwner?.() || "guest", x.j, btn.closest(".hj-card"), { esc, toast }, (hidden) => {
        if (hidden) { d.rows = d.rows.filter((r) => r !== x); d.fresh = d.fresh.filter((j) => j !== x.j); d.pick = d.pick.filter((j) => j !== x.j); picked.delete(id); }
        else { d.rows.splice(at.rows, 0, x); if (at.fresh >= 0) d.fresh.splice(at.fresh, 0, x.j); if (at.pick >= 0) d.pick.splice(at.pick, 0, x.j); }
        window.__swAttention?.({ newMatches: d.fresh.length });
        const all = el.querySelector("[data-hj=all]"); if (all) all.textContent = `Marcar as ${d.pick.length} prontas para sair`;
        sync();
      });
    };
    // PWA-1: no celular a barra só gruda no pé da tela quando há vaga marcada; sem marcar, fica no lugar dela (não cobre o resumo nem os cartões).
    const sync = () => { const hb = el.querySelector(".hj-bar"); if (hb) { hb.classList.toggle("live", picked.size > 0); document.documentElement.style.setProperty("--hj-bar-h", hb.offsetHeight + "px"); } const b = el.querySelector("[data-hj=go]"); if (b) { b.disabled = !picked.size; b.lastChild.textContent = ` ${ext ? "Preparar e enviar" : "Preparar"} as marcadas (${picked.size})`; } const c = el.querySelector(".hj-cost"); if (c) c.textContent = costTxt(); };
    el.onchange = async (e) => {
      const box = e.target.closest(".hj-sel");
      if (box) { const id = +box.closest("[data-j]").dataset.j; box.checked ? picked.add(id) : picked.delete(id); return sync(); }
      if (e.target.matches("[data-hj=daily]")) { localStorage.setItem("sw-daily", e.target.checked ? "1" : "0"); await H.sync({ force: true }); toast(e.target.checked ? "Resumo diário ligado." : "Resumo diário desligado."); }
    };
    el.onclick = async (e) => {
      const sk = e.target.closest("[data-skip]");
      if (sk) return skip(sk);
      const b = e.target.closest("[data-hj], [data-open]");
      // Toque em qualquer parte do cartão (fora dos botões e da caixa) abre a vaga.
      const cardEl = !b && e.target.closest(".hj-card[data-j]");
      if (cardEl && !e.target.closest("button, a, input, label, .nope-row")) return ctx.openJob(+cardEl.dataset.j);
      if (!b) return;
      if (b.dataset.open) return ctx.openJob(+b.dataset.open);
      const k = b.dataset.hj;
      if (k === "yes" || k === "no") { const id = b.closest("[data-n]").dataset.n; try { await H.nudge(id, k === "yes"); b.closest(".hj-nudge").remove(); if (k === "no") toast("Combinado. Perguntamos de novo mais para frente."); } catch (err) { fail(err); } return; }
      if (k === "more") { showAll = true; el.innerHTML = html(); return sync(); }
      if (k === "all") { d.pick.forEach((j) => picked.add(j.id)); if (!showAll && d.pick.some((j) => !el.querySelector(`[data-j="${j.id}"]`))) { showAll = true; el.innerHTML = html(); } el.querySelectorAll(".hj-sel").forEach((x) => (x.checked = picked.has(+x.closest("[data-j]").dataset.j))); return sync(); }
      if (k === "go") {
        if (!ctx.termsGate(b)) return;
        const list = d.pick.filter((j) => picked.has(j.id));
        await busy(b, async () => {
          const run = el.querySelector("#hj-run");
          run.innerHTML = `<div class="tprog"><div class="row"><b>Preparando CV e carta</b><span class="spacer"></span><span class="muted small"><b id="hj-done">0</b> de ${list.length}</span></div><div class="meter big"><i id="hj-bar" class="w-0"></i></div></div>`;
          const made = await H.prepare(list, (i, n) => { const x = el.querySelector("#hj-done"); if (x) x.textContent = i; const bar = el.querySelector("#hj-bar"); if (bar) bar.style.width = (i / n) * 100 + "%"; });
          if (!made.length) { run.innerHTML = ""; return ctx.showUpgrade?.("Os créditos grátis acabaram. Com o Pro o StampWise prepara todas."); }
          if (made.length < list.length) toast(`${pl(made.length, "pronta", "prontas")} de ${list.length}. Os créditos grátis acabaram.`);
          picked.clear();
          if (!ext) { run.innerHTML = `<p class="small">${icon("check")} ${pl(made.length, "candidatura pronta", "candidaturas prontas")}. <a href="#/pipeline">Ver em Candidaturas</a></p>`; return; }
          run.className = "turbo card"; await H.send(made, run);
        });
      }
    };
  };
  return H;
}

// Esta semana, seg a dom: o quadradinho fica cheio no dia em que saiu pelo menos uma candidatura. Só dado real.
const plw = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function weekCard(apps) {
  const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return d; });
  const key = (d) => d.toDateString(), today = key(new Date());
  const per = new Map();
  apps.forEach((a) => { if (a.applied_at) { const k = key(new Date(a.applied_at)); per.set(k, (per.get(k) || 0) + 1); } });
  const total = days.reduce((t, d) => t + (per.get(key(d)) || 0), 0);
  return `<div class="card week"><h3>Esta semana</h3><div class="wk" role="img" aria-label="${plw(total, "candidatura enviada", "candidaturas enviadas")} esta semana">${days.map((d) => {
    const n = per.get(key(d)) || 0;
    return `<i class="${n ? "f" : ""}${key(d) === today ? " t" : ""}" title="${d.toLocaleDateString("pt-BR", { weekday: "long" })}: ${n}"><span>${d.toLocaleDateString("pt-BR", { weekday: "narrow" })}</span></i>`;
  }).join("")}</div><p class="tiny muted">${total ? `${plw(total, "enviada", "enviadas")} esta semana.` : "Nenhuma enviada esta semana ainda."}</p></div>`;
}
