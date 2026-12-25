// Abas "Entrevista" e "Oferta" da candidatura (carregadas só quando a pessoa abre).
// A lógica fica em src/interview.js (sem IA, sem fatos novos). Aqui: tela, rascunhos editáveis, checklist,
// e-mails prontos, lembrete no calendário e a conferência da oferta. Tudo o que a pessoa escreve vai em
// application.iv (PATCH /api/applications/:id { iv }), no aparelho no modo do navegador.
import { esc, icon } from "./ui.js";
import { interviewKit, dayChecklist, emailsFor, applicationFollowUp, checkOffer, parsePay, gapCount, groupOf, IE } from "./interview.js";
import { analyzeJob } from "./jobtext.js";

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ivOf = (a) => (a._iv ??= structuredClone(a.iv || a.prep?.iv || {}));
const timers = new WeakMap();
function persist(ctx) {
  const a = ctx.app;
  clearTimeout(timers.get(a));
  timers.set(a, setTimeout(() => ctx.api(`/api/applications/${a.id}`, { method: "PATCH", body: { iv: ivOf(a) } })
    .catch(() => ctx.toast("Não deu para salvar a entrevista. Tente de novo.", true)), 450));
}
const gapTag = (n) => (n ? `<span class="tag warn">${n === 1 ? "1 lacuna" : `${n} lacunas`}</span>` : `<span class="tag ok">${icon("check")} pronta</span>`);
const marked = (s) => esc(s).replace(/\[[^\]]+\]/g, (m) => `<mark>${m}</mark>`);
async function copy(text, toast) {
  const n = gapCount(text);
  try { await navigator.clipboard.writeText(text); toast(n ? `Copiado. Ainda há ${n === 1 ? "1 lacuna" : `${n} lacunas`} entre colchetes: complete antes de mandar.` : "Copiado.", n > 0); }
  catch { toast("Não deu para copiar. Selecione o texto e copie.", true); }
}

// ---------- Quando é a entrevista ----------
const pad = (n) => String(n).padStart(2, "0");
const localInput = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export function countdown(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "";
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((day(d) - day(now)) / 86400000);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d < now) return n === 0 ? `Foi hoje às ${hm}` : "Já passou";
  return n === 0 ? `Hoje às ${hm}` : n === 1 ? `Amanhã às ${hm}` : `Em ${n} dias, ${d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} às ${hm}`;
}
// Arquivo .ics com lembrete 2 horas antes (abre no Calendário do iPhone, Google Agenda, Outlook).
export function icsFor({ when, kind, who }, job, id = 0) {
  const d = new Date(when);
  if (isNaN(d)) return "";
  const utc = (x) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const tx = (s) => String(s || "").replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const how = { video: "Vídeo", phone: "Telefone", in_person: "Presencial" }[kind] || "";
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//StampWise//Entrevista//PT", "BEGIN:VEVENT", `UID:iv-${id}-${d.getTime()}@stampwise`, `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(d)}`, "DURATION:PT1H", ...(kind !== "video" && kind !== "phone" && job.location ? [`LOCATION:${tx(job.location)}`] : []), `SUMMARY:${tx(`Entrevista: ${job.title || ""}${job.company ? ` (${job.company})` : ""}`)}`,
    `DESCRIPTION:${tx([how, who ? `Com ${who}` : "", job.url || ""].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Entrevista em 2 horas", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

// ---------- E-mails ----------
function mountMails(box, ctx, list) {
  const iv = ivOf(ctx.app);
  iv.mails ??= {};
  const to = ctx.job.apply_email || "";
  const cur = (m) => ({ subject: iv.mails[m.id]?.subject ?? m.subject, body: iv.mails[m.id]?.body ?? m.body });
  const draw = (id) => {
    const m = list.find((x) => x.id === id) || list[0], c = cur(m), n = gapCount(c.body) + gapCount(c.subject);
    box.innerHTML = `<div class="tabs iv-mtabs" role="tablist">${list.map((x) => `<button type="button" role="tab" aria-selected="${x.id === m.id}" class="${x.id === m.id ? "on" : ""}" data-mail="${x.id}">${esc(x.label)}</button>`).join("")}</div>
      <label for="iv-ms">Assunto</label><input id="iv-ms" value="${esc(c.subject)}">
      <label for="iv-mb">E-mail <span class="opt">(em inglês, pronto para mandar)</span></label><textarea id="iv-mb" rows="11">${esc(c.body)}</textarea>
      <p class="small iv-gapnote" ${n ? "" : "hidden"}>${icon("edit")} Complete o que está entre [colchetes] antes de mandar.</p>
      <div class="row mt-10"><button type="button" class="btn" id="iv-mcopy">${icon("copy")} Copiar</button><a class="btn" id="iv-mopen" href="#">${icon("mail")} Abrir no e-mail</a>
        ${m.id === "thanks" ? `<span class="tiny muted">Mande até 24 horas depois da entrevista.</span>` : m.id === "chase" ? `<span class="tiny muted">Uma semana depois, se não tiver resposta.</span>` : ""}</div>`;
    const sub = $("#iv-ms", box), body = $("#iv-mb", box), open = $("#iv-mopen", box);
    const link = () => (open.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub.value)}&body=${encodeURIComponent(body.value)}`);
    link();
    const upd = () => { iv.mails[m.id] = { subject: sub.value, body: body.value }; $(".iv-gapnote", box).hidden = !(gapCount(sub.value) + gapCount(body.value)); link(); persist(ctx); };
    sub.oninput = upd; body.oninput = upd;
    $("#iv-mcopy", box).onclick = () => copy(`${sub.value}\n\n${body.value}`, ctx.toast);
    $$("[data-mail]", box).forEach((b) => (b.onclick = () => draw(b.dataset.mail)));
  };
  draw(list[0]?.id);
}

// ---------- Aba Entrevista ----------
export function mountPrep(el, ctx) {
  const { app: a, job: j, profile } = ctx;
  const iv = ivOf(a);
  iv.answers ??= {}; iv.check ??= {};
  const kit = interviewKit(profile || {}, j || {});
  const all = kit.sections.flatMap((s) => s.items);
  const text = (q) => iv.answers[q.id] ?? q.draft ?? "";
  const ready = () => all.filter((q) => text(q).trim() && !gapCount(text(q))).length;
  const checks = () => dayChecklist(iv.kind || "in_person", kit.group);
  const when = () => (iv.when ? `<span class="tag ${new Date(iv.when) < new Date() ? "" : "gold"}">${icon("calendar")} ${esc(countdown(iv.when))}</span>` : "");

  el.innerHTML = `<div class="iv">
    <div class="card flat iv-when"><div class="grid g3">
      <div><label for="iv-date">Quando</label><input id="iv-date" type="datetime-local" value="${esc(iv.when ? localInput(iv.when) : "")}"></div>
      <div><label for="iv-kind">Como</label><select id="iv-kind">${[["in_person", "Presencial"], ["video", "Por vídeo"], ["phone", "Por telefone"]].map(([v, l]) => `<option value="${v}" ${iv.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div><label for="iv-who">Com quem <span class="opt">(opcional)</span></label><input id="iv-who" autocomplete="off" placeholder="Ex.: Sarah Byrne" value="${esc(iv.who || "")}"></div></div>
      <div class="row mt-10"><span id="iv-cd">${when()}</span><span class="spacer"></span><button type="button" class="btn sm" id="iv-ics" ${iv.when ? "" : "hidden"}>${icon("calendar")} Pôr no calendário</button></div></div>
    <div class="row iv-prog"><div class="flex-1 minw-200"><b id="iv-ready">${ready()} de ${all.length}</b> respostas prontas
      <div class="iv-bar" aria-hidden="true"><i style="width:${Math.round((ready() / all.length) * 100)}%"></i></div></div>
      <button type="button" class="btn primary" id="iv-train">${icon("mic")} Treinar em voz alta</button></div>
    <p class="small muted">Perguntas comuns em ${esc(kit.area)} e desta vaga. Os rascunhos em inglês usam só o que está no seu perfil. O que está entre <mark>[colchetes]</mark> só você sabe: complete com fatos reais. Fica salvo aqui.</p>
    ${kit.sections.map((s) => `<h3 class="iv-h">${esc(s.title)}</h3>${s.items.map((q) => `<details class="qa iv-q" data-q="${esc(q.id)}"><summary><b>${esc(q.en)}</b><span class="iv-st">${gapTag(gapCount(text(q)))}</span></summary>
      <div class="why">${esc(q.why)}</div><div class="small">${icon("bulb")} ${esc(q.tip)}</div>
      ${q.star ? `<div class="tiny muted iv-from">Exemplo tirado do seu perfil: ${esc(q.star.from)}${q.star.pt ? " (em português: escreva em inglês)" : ""}</div>` : ""}
      <label class="sr-only" for="iv-a-${esc(q.id)}">Sua resposta</label><textarea id="iv-a-${esc(q.id)}" data-ans="${esc(q.id)}" rows="5">${esc(text(q))}</textarea>
      ${q.draft && iv.answers[q.id] !== undefined && iv.answers[q.id] !== q.draft ? `<button type="button" class="btn ghost sm" data-reset="${esc(q.id)}">${icon("refresh")} Voltar ao rascunho</button>` : ""}</details>`).join("")}`).join("")}
    <h3 class="iv-h">Perguntas para você fazer no final</h3><ul class="iv-ask">${kit.ask.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
    <h3 class="iv-h">No dia</h3><div id="iv-day"></div>
    <h3 class="iv-h">E-mails prontos</h3><div id="iv-mails"></div></div>`;

  const day = () => {
    const list = checks();
    $("#iv-day", el).innerHTML = list.map((t, i) => `<label class="iv-check"><input type="checkbox" data-ck="${esc(t)}" ${iv.check[t] ? "checked" : ""}><span>${esc(t)}</span></label>`).join("");
    $$("[data-ck]", el).forEach((c) => (c.onchange = () => { iv.check[c.dataset.ck] = c.checked; persist(ctx); }));
  };
  day();
  const mails = () => mountMails($("#iv-mails", el), ctx, emailsFor(profile || {}, j || {}, iv, { status: a.status }).filter((m) => ["confirm", "thanks", "chase", "decline"].includes(m.id)));
  mails();
  const progress = () => { const n = ready(); $("#iv-ready", el).textContent = `${n} de ${all.length}`; $(".iv-bar i", el).style.width = `${Math.round((n / all.length) * 100)}%`; };
  el.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.ans) { iv.answers[t.dataset.ans] = t.value; t.closest(".iv-q").querySelector(".iv-st").innerHTML = gapTag(gapCount(t.value)); progress(); persist(ctx); }
  });
  const setWhen = () => {
    const v = $("#iv-date", el).value;
    iv.when = v ? new Date(v).toISOString() : "";
    $("#iv-cd", el).innerHTML = when(); $("#iv-ics", el).hidden = !iv.when; persist(ctx); mails();
  };
  $("#iv-date", el).onchange = setWhen;
  $("#iv-kind", el).onchange = (e) => { iv.kind = e.target.value; persist(ctx); day(); mails(); };
  $("#iv-who", el).onchange = (e) => { iv.who = e.target.value.trim().slice(0, 80); persist(ctx); mails(); };
  $("#iv-ics", el).onclick = () => {
    const blob = new Blob([icsFor(iv, j, a.id)], { type: "text/calendar" }), u = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement("a"), { href: u, download: "entrevista.ics" });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    // iPhone: o Safari guarda o .ics em Arquivos › Downloads; não abre o Calendário sozinho.
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    ctx.toast(ios ? "Salvo em Arquivos › Downloads. Abra lá e toque em “entrevista.ics” para pôr no Calendário. Ele avisa 2 horas antes." : "Abra o arquivo para pôr no calendário. Ele avisa 2 horas antes.");
  };
  el.onclick = (e) => {
    const r = e.target.closest("[data-reset]");
    if (r) { delete iv.answers[r.dataset.reset]; persist(ctx); const q = all.find((x) => x.id === r.dataset.reset); const ta = $(`[data-ans="${CSS.escape(q.id)}"]`, el); ta.value = q.draft; ta.dispatchEvent(new Event("input", { bubbles: true })); delete iv.answers[q.id]; r.remove(); }
  };
  $("#iv-train", el).onclick = () => train(el, ctx, all, text);
}

// Treino: uma pergunta por vez, em voz alta. A resposta só aparece quando a pessoa pede.
function train(el, ctx, all, text) {
  let i = 0, shown = false;
  const back = () => mountPrep(el, ctx);
  const draw = () => {
    const q = all[i];
    el.innerHTML = `<div class="iv iv-train" aria-live="polite"><div class="row"><span class="eyebrow">Pergunta ${i + 1} de ${all.length}</span><span class="spacer"></span><button type="button" class="btn ghost sm" id="iv-tx">Sair do treino</button></div>
      <p class="iv-tq" lang="en">${esc(q.en)}</p><p class="small muted">Responda em voz alta, em inglês, antes de olhar. Tente ficar entre 1 e 2 minutos.</p>
      ${shown ? `<div class="card flat iv-ta" lang="en">${marked(text(q)) || "<span class=muted>Sem rascunho. Responda com um exemplo real.</span>"}</div>` : ""}
      <div class="row mt-12">${i ? `<button type="button" class="btn" id="iv-tp">${icon("back")} Anterior</button>` : ""}<span class="spacer"></span>
        ${shown ? "" : `<button type="button" class="btn" id="iv-ts">${icon("eye")} Ver minha resposta</button>`}
        ${i < all.length - 1 ? `<button type="button" class="btn primary" id="iv-tn">Próxima ${icon("arrow")}</button>` : `<button type="button" class="btn primary" id="iv-tx2">${icon("check")} Terminei</button>`}</div></div>`;
    $("#iv-tx", el).onclick = back;
    if ($("#iv-tx2", el)) $("#iv-tx2", el).onclick = () => { ctx.toast("Treino feito. Repita amanhã: fica mais natural a cada vez."); back(); };
    if ($("#iv-ts", el)) $("#iv-ts", el).onclick = () => { shown = true; draw(); };
    if ($("#iv-tn", el)) $("#iv-tn", el).onclick = () => { i++; shown = false; draw(); };
    if ($("#iv-tp", el)) $("#iv-tp", el).onclick = () => { i--; shown = false; draw(); };
    $("#iv-tn, #iv-tx2", el)?.focus();
  };
  draw();
}

// ---------- Aba Oferta ----------
export function mountOffer(el, ctx) {
  const { app: a, job: j, profile } = ctx;
  const iv = ivOf(a);
  const A = analyzeJob(j || {});
  const ad = parsePay(j?.salary);
  iv.offer ??= { amount: ad?.amount ?? "", unit: ad?.unit || "hour", hours: A.hours?.perWeek ?? "", contract: "unknown", written: "unknown", start: "" };
  const o = iv.offer, visa = profile?.ireland?.visaStatus || "", group = groupOf(j || {});
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(v) === k ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  el.innerHTML = `<div class="iv">
    <p class="small muted mt-0">Antes de aceitar, confira o que a lei da Irlanda garante. Cada item tem a fonte oficial. Nada aqui sai do seu aparelho.</p>
    <div class="grid g3 iv-of">
      <div><label for="of-amt">Valor oferecido (€)</label><input id="of-amt" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(o.amount)}"></div>
      <div><label for="of-unit">Por</label>${sel("of-unit", [["hour", "hora"], ["week", "semana"], ["month", "mês"], ["year", "ano (bruto)"]], o.unit)}</div>
      <div><label for="of-hrs">Horas por semana</label><input id="of-hrs" type="number" inputmode="numeric" min="0" max="80" value="${esc(o.hours)}"></div>
      <div><label for="of-ct">Contrato</label>${sel("of-ct", [["unknown", "Ainda não sei"], ["permanent", "Permanente"], ["fixed", "Temporário (prazo fixo)"], ["casual", "Horas variáveis"]], o.contract)}</div>
      <div><label for="of-wr">Recebeu por escrito?</label>${sel("of-wr", [["unknown", "Ainda não"], ["yes", "Sim"], ["no", "Disseram que não vão mandar"]], o.written)}</div>
      <div><label for="of-st">Começa em <span class="opt">(opcional)</span></label><input id="of-st" type="date" value="${esc(o.start || "")}"></div>
    </div>
    ${ad ? `<p class="tiny muted">O anúncio dizia: ${esc(j.salary)}.</p>` : ""}
    <div id="of-res" aria-live="polite"></div>
    <h3 class="iv-h">E-mails prontos</h3><div id="of-mails"></div></div>`;
  const res = () => {
    const r = checkOffer(o, { visa, job: j, group });
    $("#of-res", el).innerHTML = `${r.bad ? `<div class="callout warn">${icon("alert")}<div><b>${r.bad === 1 ? "1 ponto pede atenção" : `${r.bad} pontos pedem atenção`}</b> antes de aceitar.</div></div>` : ""}
      <div class="iv-checks">${r.items.map((x) => `<div class="iv-ck ${x.ok === true ? "ok" : x.ok === false ? "bad" : ""}">${icon(x.ok === true ? "check" : x.ok === false ? "alert" : "info")}<div><b>${esc(x.title)}</b><div class="small">${esc(x.detail)}</div>${x.source ? `<a class="tiny" href="${esc(x.source)}" target="_blank" rel="noopener">Fonte oficial ${icon("external")}</a>` : ""}</div></div>`).join("")}</div>
      <p class="tiny muted">Regras conferidas em ${esc(IE.minWage.checked.split("-").reverse().join("/"))}. Isto não é aconselhamento jurídico. Em caso de dúvida: Workplace Relations Commission (WRC) ou Citizens Information.</p>`;
  };
  const mails = () => mountMails($("#of-mails", el), ctx, emailsFor(profile || {}, j || {}, iv, { status: "offer" }).filter((m) => ["written", "accept", "decline"].includes(m.id)));
  res(); mails();
  const bind = (id, k, num) => ($(id, el).onchange = $(id, el).oninput = (e) => { o[k] = num ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value; res(); persist(ctx); if (k === "start") mails(); });
  bind("#of-amt", "amount", true); bind("#of-unit", "unit"); bind("#of-hrs", "hours", true); bind("#of-ct", "contract"); bind("#of-wr", "written"); bind("#of-st", "start");
}

// Follow-up da candidatura (uma semana sem resposta). A API confere o limite do plano e registra o envio.
export async function followUp(box, ctx) {
  const { app: a, job: j, profile } = ctx;
  await ctx.api(`/api/applications/${a.id}/followup`, { method: "POST" });
  const f = applicationFollowUp(profile || {}, j || {}, a);
  box.innerHTML = `<label for="fus">Assunto</label><input id="fus" value="${esc(f.subject)}"><label for="fub">E-mail <span class="opt">(responda o e-mail da candidatura ou envie ao recrutador)</span></label><textarea id="fub" rows="10">${esc(f.body)}</textarea>
    <div class="row mt-10"><button type="button" class="btn" id="fucopy">${icon("copy")} Copiar</button><a class="btn" id="fuopen" href="#">${icon("mail")} Abrir no e-mail</a><span class="spacer"></span><button type="button" class="btn primary" id="fusent">${icon("check")} Marquei que enviei</button></div>`;
  const s = $("#fus", box), b = $("#fub", box), open = $("#fuopen", box);
  const link = () => (open.href = `mailto:${encodeURIComponent(j?.apply_email || "")}?subject=${encodeURIComponent(s.value)}&body=${encodeURIComponent(b.value)}`);
  link(); s.oninput = link; b.oninput = link;
  $("#fucopy", box).onclick = () => copy(`${s.value}\n\n${b.value}`, ctx.toast);
  $("#fusent", box).onclick = (ev) => ctx.busy(ev.target, async () => { await ctx.api(`/api/applications/${a.id}/followup`, { method: "POST", body: { sent: true } }); ctx.toast("Follow-up registrado."); ctx.reopen(); });
}

// Ponto de entrada usado por app.js: mount("prep" | "offer", elemento, { app, job, profile, api, toast }).
export async function mount(kind, el, ctx) {
  if (!el) return;
  if (kind === "offer") return mountOffer(el, ctx);
  // Primeira vez: registra no histórico e respeita o limite do plano grátis (quando houver).
  if (!ctx.app.prep && !ctx.app.iv) { try { ctx.app.prep = await ctx.api(`/api/applications/${ctx.app.id}/interview-prep`, { method: "POST" }); } catch (e) { if (e?.upgrade) throw e; } }
  if (!el.isConnected) return;
  mountPrep(el, ctx);
}
