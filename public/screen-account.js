// Tela do StampWise: Meus dados / Conta e Admin. Carregada sob demanda pelo app.js (screen("account")).
// Saiu do app.js sem mudar comportamento; o que é comum a várias telas fica no app.js.
import {
  $, $$, GUARANTEE, LOCAL, PREFS, SITE, api, app, applyTheme, backupNow, billing, busy, cfg, daysLeft, esc, fail, fmtDay, goAuth, guaranteeOn, icon, layout, local, offline, onboardKey, openModal, pl, plan, prefOwner, price, rankReady, renderLanding, route, shareP, state, themeNow, toast,
} from "./app.js";

// ---------- alertas de vagas por e-mail (opcional) ----------
// No servidor: lista, cria e apaga os alertas da conta. Na versão do navegador: só funciona com um servidor
// configurado em site-config.js (alertsApi), que manda o e-mail de confirmação.
const alertsApi = () => (SITE.alertsApi || SITE.appUrl || "").replace(/\/$/, "");
const alertsOn = () => (LOCAL ? Boolean(alertsApi()) : Boolean(state.me?.mail));
function alertForm(withEmail) {
  const pr = state.profile || {};
  const kw = (pr.targetRoles || []).slice(0, 3).join(", "), loc = pr.preferences?.locations?.[0] || "";
  return `<form id="alertf" class="grid g3 alertf ai-end">
      ${withEmail ? `<div><label for="al-email">Seu e-mail</label><input id="al-email" name="email" type="email" required autocomplete="email" value="${esc(pr.personal?.email && !/example\./.test(pr.personal.email) ? pr.personal.email : "")}"></div>` : ""}
      <div><label for="al-kw">Que vagas?</label><input id="al-kw" name="keywords" required maxlength="160" placeholder="barista, customer service" value="${esc(kw)}"></div>
      <div><label for="al-loc">Onde? <span class="opt">(opcional)</span></label><input id="al-loc" name="location" maxlength="60" placeholder="Dublin" value="${esc(loc)}"></div>
      <div><button class="btn primary w-100">${icon("bell")} Criar alerta</button></div></form>
    <p class="small muted mx-0 mt-10 mb-0">No máximo um e-mail por dia, só quando houver vaga nova. Todo e-mail tem um link para parar.</p>`;
}
// O que a ordem das vagas aprendeu (public/prefs.js). Só neste aparelho; dá para apagar.
const prefsCard = () => rankReady().then(() => (PREFS ? PREFS.prefsCardHtml(prefOwner(), { esc, icon }) : ""));
async function alertsCard() {
  if (!alertsOn()) return "";
  if (LOCAL) return `<div class="card" id="alertsc"><h3>${icon("bell")} Vagas novas no seu e-mail</h3>
      <p class="muted mt-0">Receba as vagas novas que combinam com você. Pedimos confirmação por e-mail antes de mandar qualquer coisa.</p>${alertForm(true)}</div>`;
  const list = await api("/api/alerts/mine").catch(() => []);
  const verified = state.me.emailVerified !== false;
  return `<div class="card" id="alertsc"><h3>${icon("bell")} Vagas novas no seu e-mail</h3>
    ${verified ? "" : `<div class="callout gold mb-14">${icon("mail")}<div>Confirme seu e-mail para ativar os alertas e o envio de candidaturas. O link foi para <b>${esc(state.me.email)}</b>. <button class="btn sm" id="reverify" type="button">Enviar de novo</button></div></div>`}
    ${list.length ? `<ul class="alerts">${list.map((a) => `<li><div><b>${esc(a.keywords)}</b>${a.location ? ` <span class="muted">· ${esc(a.location)}</span>` : ""}
        <div class="tiny muted">${a.verified_at ? (a.last_sent_at ? `Último envio ${fmtDay(a.last_sent_at.replace(" ", "T") + "Z")}` : "Ativo: o primeiro e-mail sai quando houver vaga nova") : "Esperando confirmação por e-mail"}</div></div>
        <button class="btn sm ghost" data-delalert="${a.id}" aria-label="Apagar alerta ${esc(a.keywords)}">${icon("trash")}</button></li>`).join("")}</ul>` : `<p class="muted mt-0">Receba por e-mail as vagas novas que combinam com você. Opcional, e dá para parar quando quiser.</p>`}
    ${list.length < 5 ? alertForm(false) : `<p class="small muted">Você chegou ao limite de 5 alertas. Apague um para criar outro.</p>`}</div>`;
}
function wireAlerts(reload) {
  const f = $("#alertf");
  if (f) f.onsubmit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    busy(e.submitter, async () => {
      if (LOCAL) {
        const r = await fetch(alertsApi() + "/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Não deu para criar o alerta agora.");
        f.outerHTML = `<div class="callout">${icon("mail")}<div>Quase lá: enviamos um link para <b>${esc(body.email)}</b>. Confirme por lá para começar a receber.</div></div>`;
        return;
      }
      const r = await api("/api/alerts", { method: "POST", body });
      toast(r.confirmed ? "Alerta criado." : "Enviamos um link de confirmação para o seu e-mail");
      reload();
    });
  };
  $$("[data-delalert]").forEach((b) => (b.onclick = () => busy(b, async () => { await api(`/api/alerts/${b.dataset.delalert}`, { method: "DELETE" }); toast("Alerta apagado"); reload(); })));
  const rv = $("#reverify");
  if (rv) rv.onclick = () => busy(rv, async () => { await api("/api/auth/resend-verify", { method: "POST" }); toast("Link enviado. Veja sua caixa de entrada (e o spam)."); });
}

// ---------- aparência (claro, escuro ou igual ao aparelho) ----------
// Uma linha só, como o controle segmentado do sistema. "Automático" segue o claro/escuro do aparelho.
const THEMES = [["auto", "Automático", "Automático, igual ao aparelho"], ["light", "Claro"], ["dark", "Escuro"]];
const themeCard = () => `<div class="card"><h3>${icon("moon")} Aparência</h3><div class="seg seg-wide seg-track" role="radiogroup" aria-label="Aparência">${THEMES.map(([k, l, a]) => `<label><input type="radio" name="theme" value="${k}"${a ? ` aria-label="${a}"` : ""} ${themeNow() === k ? "checked" : ""}><span>${l}</span></label>`).join("")}</div><p class="tiny muted mb-0 mt-8">Automático segue o modo claro ou escuro do aparelho.</p></div>`;
const bindTheme = () => $$('input[name="theme"]').forEach((r) => (r.onchange = () => { localStorage.setItem("sw-theme", r.value); applyTheme(r.value); }));

// ---------- conta / meus dados ----------
async function viewAccount() {
  if (LOCAL) {
    app.addEventListener("click", function guestAct(e) {
      if (e.target.closest("#gsave")) { localStorage.setItem("jp-started", "1"); goAuth("register"); }
      if (e.target.closest("#gwipe") && confirm("Apagar seu perfil e tudo o que fez neste navegador? Não dá para desfazer.")) { const gone = state.me?.email || ""; local.wipe(); import("./safe.js").then((m) => m.wipeLeftovers(gone, { othersLeft: local.hasAccounts() })).catch(() => {}); state.me = null; state.profile = null; location.hash = ""; renderLanding(); toast("Tudo apagado deste navegador."); }
      if (!$("#guestcard")) app.removeEventListener("click", guestAct);
    });
    layout("account", `<div class="pagehead"><div><span class="eyebrow">Meus dados</span><h1 class="mt-6">Seus dados ficam neste navegador.</h1>
        <p class="sub">Nada vai para servidor nenhum. Faça um backup de vez em quando. Ele também serve para levar tudo para outro computador.</p></div></div>
      ${state.me.guest ? `<div class="card gold" id="guestcard"><h3>${icon("lock")} Guarde com uma senha</h3><p class="mt-0">Você entrou sem conta. Com e-mail e senha, ninguém que usar este navegador abre os seus dados, e você pode ter mais de um perfil aqui.</p><button class="btn primary" id="gsave">${icon("lock")} Criar senha</button></div>` : ""}
      ${billing() ? `<div class="card gold"><h3>${icon("star")} Plano grátis</h3><p class="mt-0">${plan().creditsLeft} de ${plan().freeCredits} candidaturas completas restantes.</p><button class="btn primary" data-upgrade>Conhecer o Pro</button></div>` : ""}
      ${themeCard()}
      ${await alertsCard()}
      ${await prefsCard()}
      <div class="card"><h3>${icon("download")} Backup</h3><p class="small muted mx-0 mt-n4 mb-8" id="stinfo"></p><p class="muted mt-0">Um arquivo com o perfil, as vagas e as candidaturas.</p><p class="small mx-0 mt-n4 mb-8" id="bklast"></p>
        <div class="row"><button class="btn primary" id="bexp">${icon("download")} Baixar backup</button><label class="btn m-0">${icon("upload")} Restaurar backup<input type="file" id="bimp" accept=".json,application/json" hidden></label><button class="btn ghost" id="btransfer">${icon("laptop")} Levar para o computador</button></div></div>
      <div class="card"><h3>${icon("offline")} Usar sem internet</h3><p class="muted mt-0">Baixe a descrição de todas as vagas do feed de hoje (cerca de 1,5 MB). Depois, a busca e o “Preparar CV” funcionam mesmo sem conexão.</p>
        <button class="btn" id="dlall">${icon("download")} Baixar vagas para usar sem internet</button></div>
      ${state.me.guest
        // Convidado: apagar fica só aqui, no fim, longe de "Criar senha".
        ? `<div class="card danger-zone"><h3>${icon("trash")} Apagar tudo</h3><p class="muted mt-0">Remove o perfil, as vagas e as candidaturas deste navegador. Não dá para desfazer, a não ser com um backup.</p><button class="btn danger" id="gwipe">Apagar tudo deste navegador</button></div>`
        : `<div class="card danger-zone"><h3>${icon("trash")} Apagar conta</h3><p class="muted mt-0">Remove a conta ${esc(state.me.email || "")}, o perfil, as vagas e as candidaturas deste navegador. Não dá para desfazer, a não ser com um backup.</p><button class="btn danger" id="wipe">Apagar conta e dados</button></div>`}`);
    bindTheme();
    if ($("#prefs-reset")) $("#prefs-reset").onclick = () => { PREFS.resetPrefs(prefOwner()); toast("Preferências apagadas. As vagas escondidas voltam a aparecer."); route(); };
    offline?.storageInfo?.().then((i) => { if (!i || !$("#stinfo")) return; const mb = (kb) => (kb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 }); $("#stinfo").innerHTML = `Espaço usado: ${mb(i.localKB ?? i.usedKB)} MB${i.localPercent != null ? ` (${Math.round(i.localPercent)}% do limite deste navegador)` : ""}.${i.localPercent >= 70 ? " <b>Está quase cheio: baixe um backup e apague vagas antigas.</b>" : ""}`; }).catch(() => {});
    $("#btransfer").onclick = (e) => busy(e.currentTarget, async () => {
      const sh = await shareP; if (!sh?.exportTransfer) throw new Error("Não disponível neste navegador.");
      const { file, code } = await sh.exportTransfer(local.exportData(), { name: state.profile?.personal?.name || "" });
      openModal(`<h2>${esc(sh.STRINGS.transferButton)}</h2><p class="sub">${esc(sh.STRINGS.transferCodeHelp)}</p><p class="xfer-code" id="xcode">${esc(code)}</p><div class="row"><button class="btn primary" id="xsend">${icon("send")} Enviar o arquivo</button></div>`, { narrow: true, refresh: false });
      $("#xsend").onclick = (ev) => busy(ev.currentTarget, async () => { const how = await sh.sendFile(file, { title: "StampWise" }); if (how === "downloaded") toast("Arquivo baixado. Mande para você mesmo e solte no StampWise do computador."); });
    });
    // Última cópia e, no iPhone/Safari, o porquê (o navegador apaga em 7 dias sem uso): public/persist.js.
    const bkLast = () => import("./persist.js").then((P) => { const el = $("#bklast"); if (!el) return; const t = P.lastBackup(), p = P.platform(), r = P.risk(p);
      el.textContent = `${t ? `Última cópia: ${new Date(t).toLocaleDateString("pt-BR")}.` : "Você ainda não guardou nenhuma cópia."}${r === "itp" ? ` ${p.ios ? "No iPhone, o navegador" : "O Safari"} apaga os dados de um site que fica 7 dias sem ser aberto: guarde uma cópia toda semana${p.ios ? " ou instale o app na Tela de Início" : ""}.` : ""}`; }).catch(() => {});
    bkLast();
    $("#bexp").onclick = () => backupNow().then(bkLast);
    $("#dlall").onclick = (e) => busy(e.currentTarget, async () => {
      if (!navigator.onLine) throw new Error("Sem internet agora. Tente quando a conexão voltar.");
      const r = await (await import("./search.js")).downloadAllJobs();
      toast(r?.shards ? "Vagas baixadas. A busca funciona sem internet." : "As vagas já estavam baixadas.");
    });
    $("#bimp").onchange = async (e) => {
      try { local.importData(await e.target.files[0].text()); state.profile = await api("/api/profile"); state.me = await api("/api/me"); toast("Backup restaurado."); location.hash = "#/dashboard"; }
      catch (x) { fail(x); }
    };
    wireAlerts(viewAccount);
    if ($("#wipe")) $("#wipe").onclick = async () => { if (confirm("Apagar sua conta e TODOS os dados dela deste navegador? Não dá para desfazer.")) { const gone = state.me?.email || ""; local.wipe(); import("./safe.js").then((m) => m.wipeLeftovers(gone, { othersLeft: local.hasAccounts() })).catch(() => {}); localStorage.removeItem(onboardKey()); state.me = null; state.profile = null; toast("Conta e dados apagados"); goAuth("register"); } };
    return;
  }
  const [me, gs] = await Promise.all([api("/api/me"), api("/api/stats").catch(() => null)]);
  state.me = me;
  const p = me.plan;
  if (location.hash.endsWith("/confirmado")) { history.replaceState(null, "", "#/account"); toast("E-mail confirmado."); }
  const alerts = await alertsCard();
  const src = { stripe: "pago pelo Stripe", invite: "código de acesso", manual: "liberado pelo suporte", legacy: "conta antiga", admin: "administrador", open: "acesso livre" }[p.source] || "";
  layout("account", `<div class="pagehead"><div><span class="eyebrow">Conta</span><h1 class="mt-6">${esc(me.name)}</h1><p class="sub">${esc(me.email)}</p></div></div>
    ${themeCard()}
    ${me.billing ? `<div class="card ${p.tier === "pro" ? "" : "gold"}"><div class="row"><h3 class="m-0">Seu plano</h3><span class="spacer"></span>${p.tier === "pro" ? `<span class="pro-badge">${icon("star")} Pro</span>` : `<span class="free-badge">Grátis</span>`}</div>
      ${p.tier === "pro" ? (p.passUntil
          ? `<p class="mb-6">Passe ativo até <b>${fmtDay(p.passUntil)}</b>, ${daysLeft(p.passUntil)} dia${daysLeft(p.passUntil) === 1 ? "" : "s"} restante${daysLeft(p.passUntil) === 1 ? "" : "s"}. Sem renovação automática: depois volta ao grátis, sem perder nada.</p>
             <div class="row"><button class="btn sm" data-upgrade>${icon("star")} Somar mais dias</button>${cfg().contactEmail ? `<a class="btn sm ghost" href="mailto:${esc(cfg().contactEmail)}?subject=${encodeURIComponent("Reembolso do passe StampWise")}&body=${encodeURIComponent(`E-mail da conta: ${me.email}\nMotivo (opcional): `)}">Pedir reembolso</a>` : ""}<a class="btn sm ghost" href="terms.html#5" target="_blank">Regras de reembolso</a></div>`
          : `<p class="mb-0">Pro ativo${src ? ` (${src})` : ""}. Candidaturas completas ilimitadas.</p>${p.source === "stripe" ? `<p class="small muted mb-0">Assinatura antiga: para cancelar, use o link do recibo do Stripe${cfg().contactEmail ? ` ou escreva para ${esc(cfg().contactEmail)}` : ""}.</p>` : ""}`)
        : `${p.expiredAt ? `<p class="small muted mx-0 mt-0 mb-6">Seu passe terminou em ${fmtDay(p.expiredAt)}. Tudo o que você fez continua aqui.</p>` : ""}<p>${p.creditsLeft} de ${p.freeCredits} candidaturas completas grátis restantes. Perfil, busca e quadro continuam grátis para sempre.</p><button class="btn primary" data-upgrade>${icon("star")} Ver passes: ${esc(price())}</button>`}</div>` : ""}
    ${me.billing && p.tier === "pro" && gs && guaranteeOn() ? guaranteeCard(gs) : ""}
    ${alerts}
    ${me.replyTracking ? `<div class="card"><h3>${icon("mail")} Respostas das empresas</h3><p class="muted m-0">Candidaturas enviadas pelo StampWise usam um endereço de resposta próprio: quando a empresa responde, a mensagem chega na hora no seu e-mail e o quadro se atualiza sozinho (entrevista, recusa, proposta). Você recebe também uma cópia de cada candidatura enviada.</p></div>` : ""}
    <form class="card" id="pwf"><h3>${icon("lock")} Trocar senha</h3><div class="grid g2"><div><label>Senha atual</label><input type="password" name="current" required autocomplete="current-password"></div>
      <div><label>Nova senha <span class="opt">(8 ou mais caracteres)</span></label><input type="password" name="password" required minlength="8" autocomplete="new-password"></div></div>
      <div class="row mt-14"><button class="btn primary">Salvar nova senha</button></div></form>
    <div class="card"><h3>${icon("upload")} Trazer dados da versão gratuita</h3><p class="muted mt-0">Usou o StampWise no navegador (versão sem conta)? Lá em <i>Meus dados → Baixar backup</i>, baixe o arquivo e envie aqui. Perfil, vagas e candidaturas vêm junto.</p>
      <label class="btn m-0">${icon("upload")} Enviar arquivo de backup<input type="file" id="impl" accept=".json,application/json" hidden></label></div>
    <div class="card"><h3>${icon("download")} Seus dados (GDPR)</h3><p class="muted mt-0">Baixe uma cópia de tudo o que guardamos sobre você.</p><a class="btn" href="/api/account/export">${icon("download")} Baixar meus dados</a>
      <p class="small muted mb-0"><a href="terms.html" target="_blank">Termos e reembolso</a> · <a href="privacy.html" target="_blank">Privacidade</a></p></div>
    <div class="card"><h3>${icon("trash")} Excluir conta</h3><p class="muted mt-0">Apaga a conta e todos os dados, na hora e para sempre. ${p.source === "stripe" ? "Isso não cancela a cobrança: cancele a assinatura pelo link do recibo." : ""}</p><button class="btn danger" id="delacc">Excluir minha conta</button></div>`);
  wireAlerts(viewAccount);
  $("#pwf").onsubmit = (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(e.target));
    busy(e.submitter, async () => { await api("/api/account/password", { method: "POST", body }); e.target.reset(); toast("Senha alterada."); }); };
  $("#impl").onchange = (e) => busy(e.target.parentElement, async () => {
    const data = JSON.parse(await e.target.files[0].text());
    const r = await api("/api/account/import-local", { method: "POST", body: { data } });
    state.profile = await api("/api/profile");
    toast(`Importado: ${pl(r.applications, "candidatura")}, ${pl(r.jobs, "vaga")}${r.profile ? " e o perfil" : ""}.`);
  });
  bindTheme();
  $("#delacc").onclick = () => {
    openModal(`<h2>Excluir conta</h2><p>Digite sua senha para confirmar. <b>Não há como desfazer.</b></p><input type="password" id="delpw" autocomplete="current-password"><div class="row mt-14"><span class="spacer"></span><button class="btn danger" id="delgo">Excluir definitivamente</button></div>`, { narrow: true, refresh: false });
    $("#delgo").onclick = (e) => busy(e.target, async () => { await api("/api/account", { method: "DELETE", body: { password: $("#delpw").value } }); state.me = null; $("#modal").hidden = true; document.body.style.overflow = ""; location.hash = ""; renderLanding(); toast("Conta excluída"); });
  };
}

// ---------- administração ----------
async function viewAdmin() {
  const d = await api("/api/admin/users");
  const t = d.totals;
  layout("admin", `<div class="pagehead"><div><span class="eyebrow">Administração</span><h1 class="mt-6">Seu negócio</h1>
    <p class="sub">${d.accessControl ? `Plano grátis com ${d.freeCredits} candidaturas completas.` : "<b>Cobrança desligada</b>: todos usam tudo. Configure PAYMENT_LINK_URL e STRIPE_WEBHOOK_SECRET para vender."}</p></div></div>
    <div class="grid g4 mb-16">
      <div class="kpi"><span class="eyebrow">Contas</span><div class="v" data-count="${t.users}">${t.users}</div></div>
      <div class="kpi"><span class="eyebrow">Pro</span><div class="v" data-count="${t.active}">${t.active}</div><div class="h">${t.users ? Math.round((t.active / t.users) * 100) : 0}% das contas</div></div>
      <div class="kpi"><span class="eyebrow">Usaram o grátis todo</span><div class="v" data-count="${t.freeOut}">${t.freeOut}</div><div class="h">prontos para assinar</div></div>
      <div class="kpi"><span class="eyebrow">Candidaturas</span><div class="v" data-count="${t.prepared}">${t.prepared}</div><div class="h">${t.applied} enviadas</div></div></div>
    <form class="card row" id="grantf"><div class="flex-1 minw-220"><input name="email" type="email" required placeholder="email@cliente.com" aria-label="E-mail"></div><select name="days" aria-label="Duração" class="w-auto"><option value="30">30 dias</option><option value="7">7 dias</option><option value="90">90 dias</option><option value="0">Sem prazo</option></select><button class="btn primary">Liberar o Pro</button><span class="small muted">Funciona antes ou depois de a pessoa criar a conta (ex.: pagou por Pix ou Revolut).</span></form>
    <div class="card ox-auto"><table><tr><th>Nome</th><th>E-mail</th><th>Desde</th><th>Plano</th><th>Grátis usado</th><th>Preparadas</th><th>Enviadas</th><th></th></tr>
      ${d.users.map((u) => `<tr><td>${esc(u.name)}${u.isAdmin ? ' <span class="tag moss">admin</span>' : ""}</td><td>${esc(u.email)}</td><td>${esc((u.created_at || "").slice(0, 10))}</td>
        <td>${u.access ? `<span class="pro-badge">Pro</span> <span class="tiny muted">${esc(u.entitlement?.source || "")}${u.entitlement?.expires_at ? ` · até ${fmtDay(u.entitlement.expires_at.replace(" ", "T") + "Z")}` : ""}</span>` : '<span class="free-badge">Grátis</span>'}</td><td>${u.access ? "—" : `${u.credits_used}/${d.freeCredits}`}</td><td>${u.prepared}</td><td>${u.applied}</td>
        <td><div class="row nowrap gap-6">${u.isAdmin ? "" : u.access ? `<button class="btn sm" data-revoke="${esc(u.email)}">Tirar o Pro</button>` : `<button class="btn sm" data-grant="${esc(u.email)}">Dar o Pro</button>`}<button class="btn sm ghost" data-reset="${esc(u.email)}">Nova senha</button></div></td></tr>`).join("")}</table></div>
    ${d.pendingEntitlements.length ? `<div class="card"><h3>Pagaram ou foram liberados, mas ainda sem conta</h3>${d.pendingEntitlements.map((e) => `<div>${esc(e.email)}: ${esc(e.status)} (${esc(e.source)})</div>`).join("")}</div>` : ""}`);
  $("#grantf").onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { const fd = new FormData(e.target); await api("/api/admin/grant", { method: "POST", body: { email: fd.get("email"), days: +fd.get("days") } }); toast("Pro liberado."); viewAdmin(); }); };
  $("#main").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.grant) busy(b, async () => { await api("/api/admin/grant", { method: "POST", body: { email: b.dataset.grant } }); viewAdmin(); });
    if (b.dataset.revoke && confirm(`Tirar o Pro de ${b.dataset.revoke}?`)) busy(b, async () => { await api("/api/admin/revoke", { method: "POST", body: { email: b.dataset.revoke } }); viewAdmin(); });
    if (b.dataset.reset && confirm(`Gerar nova senha para ${b.dataset.reset}?`)) busy(b, async () => {
      const r = await api("/api/admin/reset-password", { method: "POST", body: { email: b.dataset.reset } });
      openModal(`<h2>Nova senha</h2><p>Envie para <b>${esc(b.dataset.reset)}</b> e peça para trocar em Conta → Trocar senha:</p><pre class="desc fs-xl mono">${esc(r.tempPassword)}</pre>`, { narrow: true });
    });
  });
}
function guaranteeCard(all) {
  const s = all.guarantee || all; // janela de 30 dias, sem vagas de exemplo
  const pct = Math.min(100, Math.round((s.applied / GUARANTEE.apps) * 100));
  const got = s.responded > 0;
  return `<div class="card guar"><div class="row"><span class="seal">${icon("shield", "lg")}</span><div class="flex-1 minw-220"><h3 class="m-0">Garantia de resposta</h3>
      <p class="small muted mx-0 mt-4 mb-0">Envie ${GUARANTEE.apps} candidaturas pelo StampWise em ${GUARANTEE.days} dias. Se nenhuma empresa responder, nem com um “não”, devolvemos 100% do valor.</p></div></div>
    ${got ? `<p class="small mx-0 mt-14 mb-0">${icon("check")} <b>Você já recebeu ${s.responded} resposta${s.responded > 1 ? "s" : ""}.</b> O método está funcionando: siga no ritmo.</p>`
      : `<div class="meter mt-14"><i style="width:${pct}%"></i></div><p class="tiny muted mx-0 mt-6 mb-0"><b>${s.applied}</b> de ${GUARANTEE.apps} candidaturas enviadas nos últimos ${GUARANTEE.days} dias. Registre no quadro cada resposta que chegar.${s.applied >= GUARANTEE.apps ? ` Chegou a ${GUARANTEE.days} dias sem nenhuma resposta? ${cfg().contactEmail ? `<a href="mailto:${esc(cfg().contactEmail)}?subject=Garantia%20de%20resposta">Peça o reembolso</a>` : "Fale com o suporte para o reembolso"}.` : ""}</p>`}</div>`;
}

export { viewAccount, viewAdmin };
