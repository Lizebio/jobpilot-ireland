# StampWise

![StampWise](public/og.png)

Assistente de candidaturas para quem mora (ou vai morar) na Irlanda. Você cadastra **tudo o que sabe uma única vez** e o StampWise monta um **CV sob medida para cada vaga**, escreve a carta, organiza as candidaturas e mostra seu funil: quantas enviou, quantas responderam, entrevistas e ofertas.

Feito para ser vendido: página inicial com preços, **plano grátis** que mostra o valor (3 candidaturas completas para testar) e **Pro por passes** de 7, 30 ou 90 dias no Stripe (pagamento único, sem renovação automática), liberado automaticamente. O raciocínio por trás do produto, do preço e do visual está em [`docs/estudo-de-caso.md`](docs/estudo-de-caso.md).

## Para quem é leigo

- **Página inicial** explicando o produto, com preços e perguntas frequentes.
- **Tela de entrar/criar conta animada**: o painel da ilustração atravessa o cartão com a borda ondulando, com validação clara, mostrar senha, aviso de Caps Lock e medidor de força da senha. Funciona no celular (a troca vira uma onda que cruza a tela).
- **Animações em todo o site**: seções que aparecem ao rolar, números que sobem, gráficos que crescem e telas que entram em cascata. Quem prefere menos movimento no sistema recebe tudo sem animação.
- **Assistente de 3 passos** no primeiro acesso: enviar o CV (ou começar do zero, ou ver um exemplo) → visto e vagas que procura → primeira busca já feita.
- **"Seu próximo passo"** sempre visível no início, e uma lista de 5 primeiros passos com progresso.
- **Salva sozinho** enquanto a pessoa escreve. **Força do perfil** de 0 a 100% com dicas do que falta.
- Palavras simples ("Enviada", "Em contato", "Não passou"), **4 passos numerados** para enviar cada candidatura e navegação inferior no celular.

## O que já funciona

| Módulo | O que faz |
|---|---|
| **Perfil mestre** | Dados pessoais, situação de visto (EU, Stamp 1/1G/2/3/4, precisa de sponsorship), cargos-alvo, skills, experiências, formação, projetos, idiomas, certificações |
| **"O que você fez mas não está no CV"** | Cada experiência tem um campo extra, e existe um **Banco de conhecimento** (cursos, voluntariado, freelas, ferramentas). A IA usa o que for relevante para cada vaga |
| **Importar CV** | Envia o **PDF** do CV atual (ou cola o texto) e ele vira perfil estruturado, sem apagar o que já estava preenchido. Há também um **perfil de exemplo** para testar em 1 clique |
| **Modo Turbo (envio em 1 clique)** | Até 5 cargos de uma vez. Só entram as vagas que o StampWise **envia sozinho**: formulários Greenhouse que ele preenche inteiros (lidos na API pública `?questions=true`, classificados por `src/oneclick.js`) e, com servidor, vagas que pedem CV por e-mail. As que dependem de uma resposta sua aparecem agrupadas ("Pretensão salarial · libera 7 vagas"); as outras ficam de fora com o motivo. Gera CV + carta para cada uma, passa pela checagem de qualidade (`qualityGate`) e entrega à extensão, que envia numa janela separada. Acompanhamento ao vivo, "1 passo seu" no Início e prova (página de confirmação) guardada na candidatura |
| **Respostas prontas** | Aba do perfil com ~25 respostas (visto e sponsorship, aviso prévio, salário, escritório, turnos, como soube da vaga, escolaridade, declarações, autorizações). Respondidas uma vez, valem para todo formulário. Autorizações começam desligadas; diversidade é sempre "prefiro não informar" e marketing sempre "não". Nada é chutado: sem resposta, a vaga espera a pessoa |
| **Fila de envio na extensão** | `extension/queue.js` (regras puras, testadas) e `extension/runner.js` (formulário): preenche pelo nome do campo da API, confere lendo de volta, verifica que nenhum obrigatório ficou vazio e envia uma vez. As 3 primeiras a pessoa confere e clica em Submit. Captcha, código por e-mail (o app pede o código), pergunta nova ou validação = para e pede ajuda. "Enviada" só com a página de confirmação; `submittedAt` é gravado antes do clique e um registro permanente impede enviar a mesma vaga duas vezes. Até 15 por dia (máx. 30), 2 por empresa por mês, nunca o mesmo cargo na mesma empresa em 90 dias. Chave de segurança remota em `feed/index.json` (`auto.greenhouse`) |
| **Nota do CV** | `src/review.js`: nota de 0 a 100 em 6 áreas (padrão irlandês, ATS, impacto, inglês, palavras das vagas, coerência), pontos fortes, o que ajustar com correção em 1 clique, o que as vagas reais da área pedem (`feed/market.json`) e "você tem isso e não colocou?" |
| **Garantia de resposta** | **Desligada por padrão** (`guarantee: false` em `public/site-config.js`; o texto some da página inicial, do convite ao Pro, da Conta e dos termos). Ligada: Pro, 30 candidaturas em 30 dias sem nenhuma resposta (nem um "não") = reembolso de 100%. A página Conta mostra o progresso. O reembolso é feito pelo Stripe e encerra o passe sozinho. Nada de respostas falsas: veja `docs/pesquisa.md` |
| **Piloto automático** | Ligado uma vez, busca todo dia (`AUTOPILOT_HOURS`) os cargos escolhidos em todas as fontes, guarda as vagas novas e prepara CV + carta para as de maior encaixe (até `AUTOPILOT_MAX_PREPARE` por vez; no grátis, usa os créditos e depois convida para o Pro). Manda um resumo por e-mail. Na versão do navegador roda quando o app é aberto |
| **Busca agregada** | **Páginas de carreira de empresas na Irlanda** (Greenhouse, Lever e Ashby, sem chave), Jooble IE (agrega IrishJobs, Jobs.ie…), Careerjet IE, Remotive (remoto Europa) e vagas demo. Tudo ordenado por **% de compatibilidade**; vagas novas ganham um aviso no menu |
| **E-mails automáticos** | Com `SMTP_URL`: boas-vindas, **confirmação do e-mail** (exigida para enviar candidaturas), **recuperar senha sozinho** (link de uso único, 1 hora) e resumo diário do piloto |
| **Alertas de vagas por e-mail** | Opcionais, com confirmação dupla: no máximo 1 e-mail por dia, só com vagas novas do feed, até 5 alertas por e-mail e descadastro em 1 clique (com `List-Unsubscribe`, que Gmail e Outlook mostram). Funcionam também na versão do navegador, apontando `alertsApi` em `site-config.js` para o servidor |
| **Extensão do navegador** (`extension/`) | Chrome/Edge (Manifest V3). Aprende o perfil quando você abre o StampWise; no botão **Abrir e preencher** da candidatura, abre o site da vaga e preenche nome, contato, LinkedIn, cidade e carta, e anexa CV e carta em PDF (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday e formulários comuns; campos React incluídos). Perguntas de salário, data de início e diversidade, e consentimentos, ficam para a pessoa, destacados. Não sobrescreve o que a pessoa digitou e **nunca clica em Enviar**. Em LinkedIn, Indeed, IrishJobs, Jobs.ie, Publicjobs e outros, **Capturar vaga** lê a vaga (JSON-LD ou a página) e salva no StampWise. Baixe em Ajuda → Extensão (`stampwise-extension.zip`, gerado de `extension/`) |
| **Respostas das empresas** | Com `INBOUND_DOMAIN` e `INBOUND_SECRET`, cada candidatura enviada leva um endereço de resposta assinado. A resposta da empresa atualiza o quadro sozinha (entrevista, recusa, proposta; respostas automáticas de férias são ignoradas) e é repassada na hora ao candidato, que responde direto para quem escreveu. O candidato recebe cópia de cada candidatura enviada |
| **Candidatura enviada sozinha** | Vagas que pedem “mande o CV para fulano@empresa”: o piloto (com “Enviar sozinho” ligado) ou o botão “Enviar agora” manda o e-mail como “Nome via StampWise”, carta no corpo, **CV em PDF anexado** e Responder-para no e-mail da pessoa; marca como enviada. Travas: só e-mails de recrutamento (nada de no-reply/privacy), nunca repete, 1 por empresa a cada 30 dias, `AUTOSEND_MAX` por dia, perfil com nome/e-mail/telefone. LinkedIn e Indeed não são automatizados (proíbem nos termos); formulários Greenhouse saem pelo Modo Turbo com a extensão |
| **CV em PDF de verdade** | `/cv/:id.pdf` gera o PDF no servidor (pdfkit, uma coluna, compatível com ATS): download com 1 clique e o mesmo arquivo do anexo |
| **Importar por link** | Qualquer anúncio (LinkedIn público, IrishJobs, Indeed, Publicjobs, Greenhouse, Lever, Workday…) via JobPosting schema.org, ou colar a descrição |
| **Detector de visto** | Marca vagas que oferecem sponsorship ou exigem permissão de trabalho; com "preciso de sponsorship", as que exigem permissão caem no ranking |
| **CV adaptado** | Seleciona, reordena e reescreve só fatos verdadeiros do perfil (**proibido inventar**); mostra palavras da vaga que você tem e as que faltam, com dicas. Padrão irlandês: 2 páginas, sem foto ou data de nascimento, ATS-friendly, linha de *work authorisation*. 2 modelos, PDF pelo navegador |
| **Carta / proposta** | Carta de apresentação (ou proposta freelance) editável, com botão de copiar, PDF e `mailto:` quando a vaga tem e-mail |
| **Fila em lote** | Marca várias vagas e prepara CV + carta para todas (3 em paralelo) |
| **Kanban de candidaturas** | Pronta → Aplicada → Triagem → Entrevista → Oferta / Recusada / Sem resposta / Desisti, arrastando os cartões. Notas e linha do tempo por vaga |
| **Follow-up** | Depois de 7 dias sem resposta (`FOLLOWUP_DAYS`) a candidatura ganha o selo ✉️ e o app escreve o e-mail de follow-up (copiar ou abrir no e-mail) |
| **Preparação para entrevista** | Perguntas prováveis da vaga (incluindo direito de trabalho na Irlanda) com respostas a partir de exemplos reais do perfil, em formato STAR, e perguntas para fazer ao recrutador |
| **Ghosting automático** | Aplicada há mais de 21 dias (`GHOST_DAYS`) sem resposta vira "Sem resposta" |
| **Painel** | Enviadas, enviadas na semana, taxa de resposta, entrevistas, dias até resposta, gráfico semanal, funil, resposta por fonte e **resposta por faixa de match** |
| **Freelance** | Busca no Freelancer.com e gera propostas. SideShift, Upwork e Fiverr: cadastro manual ou por link (não têm API pública de busca) |
| **Multiusuário** | Cadastro e login (scrypt + cookie httpOnly), dados isolados por usuário |
| **Plano grátis + Pro** | Grátis para sempre: perfil, busca, quadro de candidaturas, painel e registrar candidaturas feitas por fora. As primeiras `FREE_CREDITS` (padrão 3) candidaturas completas têm tudo do Pro; depois, o convite para assinar aparece na hora certa |
| **Venda do acesso** | Link de pagamento do Stripe com e-mail pré-preenchido, liberação automática via webhook e **painel admin** (contas, quem é Pro, quem esgotou o grátis, dar/tirar o Pro, redefinir senha) |
| **Conta e GDPR** | Trocar senha, baixar todos os dados (JSON), excluir a conta e página de privacidade/termos |

## O que funciona para quem (hoje)

O envio em 1 clique do Modo Turbo existe para formulários Greenhouse e Workable (e, no modo servidor, vagas que pedem o CV por e-mail). Nas vagas do SmartRecruiters, onde estão quase todas as de hotelaria, varejo e limpeza, a extensão abre o formulário, preenche com o perfil e anexa o CV feito para a vaga; a pessoa confere e clica em Enviar ("preenchida para você"). Essas não contam como 1 clique e nunca saem sozinhas. O modo "preenchida para você" ainda não foi conferido num envio real: faça o piloto antes de divulgar (veja a lista do dono).

Números do feed montado em 24/12/2026 com o código atual (2.769 vagas de 392 empresas, muda todo dia; vagas de fora da Irlanda, de mais de 1 ano e de "banco de talentos" já saem do feed). "Preenchidas para você" são SmartRecruiters e Ashby: a extensão preenche e anexa, e a pessoa confere e clica em Enviar:

| Área | Vagas no feed | Saem em 1 clique (Turbo) | Preenchidas para você |
|---|---|---|---|
| Tecnologia | 725 | 312 | 330 |
| Gestão | 365 | 129 | 202 |
| Vendas | 296 | 136 | 88 |
| Hotelaria (barista, cozinha, café, cabin crew) | 175 | 9 | 160 |
| Finanças | 167 | 73 | 77 |
| Cuidados e saúde | 142 | 44 | 37 |
| Marketing | 98 | 30 | 58 |
| Construção | 98 | 40 | 54 |
| Escritório | 93 | 41 | 44 |
| Indústria | 94 | 40 | 45 |
| Suporte ao cliente | 74 | 28 | 28 |
| Logística | 74 | 17 | 53 |
| Varejo | 68 | 24 | 42 |
| Limpeza | 36 | 1 | 32 |
| Segurança | 10 | 5 | 5 |
| Outras | 254 | 80 | 116 |
| **Total** | **2.769** | **1.009 (36%)** | **1.371 (50%)** |

No feed de 23/12 antes da limpeza (1.065 vagas de formulário), o perfil de exemplo (Stamp 1G, Dublin) deixava 431 prontas depois de 2 toques ("Confirmar todas" + autorizar o aviso de privacidade). Sem essas respostas, nenhuma vai.

| Onde a pessoa usa | O que dá para fazer |
|---|---|
| Computador com Chrome ou Edge e a extensão | Tudo, inclusive o Turbo |
| Computador sem a extensão | Perfil, busca, CV e carta, PDF, quadro de candidaturas. Envio manual |
| Celular | Perfil, busca, CV e carta, PDF, quadro. Sem extensão, então sem Turbo. Na versão do navegador, os dados ficam só no celular (para levar ao computador: Meus dados → backup) |
| Sem internet | O app abre e busca nas vagas já baixadas (Meus dados → "Baixar vagas para usar sem internet" baixa todas). Preparar CV de uma vaga que só tem o resumo pede internet |

## Rodar

```bash
npm install
npm start            # http://localhost:3000
```

Requer Node.js 22.9+ (usa o SQLite nativo do Node, sem compilar nada). Os dados ficam em `./data/jobpilot.db`.

### Variáveis de ambiente (todas opcionais)

| Variável | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | **Opcional.** O app funciona inteiro sem IA (monta o CV escolhendo e reordenando o que é mais relevante para cada vaga, sem custo por uso). Com a chave, ele também reescreve os textos |
| `APP_URL` | Endereço público do site, usado nos links dos e-mails |
| `INBOUND_DOMAIN`, `INBOUND_SECRET` | Respostas das empresas: domínio (ou subdomínio) de recebimento e um segredo longo. No provedor (Postmark, Mailgun, SendGrid…), aponte o recebimento desse domínio para `https://SEU-SITE/api/inbound/email/<INBOUND_SECRET>` |
| `ALERT_ORIGINS` | Sites que podem criar alertas pelo navegador (padrão: `https://lizebio.github.io`) |
| `SMTP_URL`, `MAIL_FROM` | Envio de e-mails (ex.: `smtp://usuario:senha@smtp-relay.brevo.com:587`). Sem isso, recuperar senha é pelo suporte |
| `AUTOPILOT_HOURS`, `AUTOPILOT_MAX_PREPARE` | Intervalo do piloto automático (padrão 24 h) e quantas candidaturas ele prepara por vez (padrão 5) |
| `AUTOSEND_MAX` | Máximo de candidaturas enviadas por e-mail por pessoa a cada 24 h (padrão 30). Para entregar bem, use `MAIL_FROM` num domínio seu com SPF e DKIM |
| `FEED_URL` | Pasta do feed de vagas reais (padrão: o feed publicado no GitHub Pages, atualizado todo dia por `scripts/fetch-jobs.mjs`). `FEED=0` desliga |
| `JOOBLE_API_KEY` | Chave grátis em jooble.org/api/about. É a melhor cobertura da Irlanda |
| `CAREERJET_AFFID` | ID de afiliado grátis do Careerjet |
| `DEMO_JOBS=1` | Mostra vagas de exemplo fictícias (só para testes; desligado por padrão) |
| `JOB_SOURCES` | Liga só as fontes listadas, ex. `feed,jooble,careerjet` (vazio = todas) |
| `GHOST_DAYS` | Dias até marcar "Sem resposta" (padrão 21) |
| `INVITE_CODES` | Códigos de acesso exigidos no cadastro (vazio = cadastro aberto) |
| `PASSES` | Passes de acesso: `dias|preço|link do Stripe`, separados por `;`. Ligado, o plano grátis tem limite e o Pro é vendido por passe |
| `STRIPE_WEBHOOK_SECRET` | Segredo do webhook do Stripe (`whsec_…`): libera o passe sozinho após o pagamento e encerra em caso de reembolso |
| `PRICE_LABEL` | Opcional: texto do preço (padrão: “a partir de” o passe mais barato) |
| `LEGAL_NAME`, `LEGAL_ADDRESS` | Quem opera o serviço, mostrado na privacidade e nos termos (obrigatório antes de cobrar) |
| `ADMIN_EMAILS` | E-mails (separados por vírgula) que veem o painel **Admin** |
| `ADMIN_SETUP_TOKEN` | Só sem SMTP: um código longo e secreto. Crie a conta de admin abrindo `https://seu-site/?admin=CÓDIGO#/register`. Sem ele (e sem SMTP), ninguém vira admin: evita que outra pessoa cadastre o seu e-mail primeiro |
| `CONTACT_EMAIL` | E-mail de suporte exibido no login e na página de privacidade |
| `FOLLOWUP_DAYS` | Dias até sugerir o follow-up (padrão 7) |
| `FREE_CREDITS` | Candidaturas completas no plano grátis (padrão 3; `0` = só o rastreador é grátis) |
| `PORT`, `DATA_DIR`, `NODE_ENV=production` | Servidor. Em produção o cookie sai com `Secure` |

## Versão de demonstração (GitHub Pages)

**https://lizebio.github.io/jobpilot-ireland/**

A cada push na `main`, o workflow `.github/workflows/pages.yml` roda `scripts/build-pages.sh` e publica uma versão que funciona inteira no navegador:

- mesma página inicial, assistente e visual da versão com servidor;
- com login: cada conta e seus dados ficam guardados neste navegador (a senha vira um hash, nunca é salva); várias pessoas podem usar o mesmo computador. Menu **Meus dados** para baixar, restaurar ou apagar;
- importação de CV em **PDF** (lido no próprio navegador com o mesmo leitor do servidor, `unpdf`; o arquivo não sai do aparelho), .txt ou texto colado, inclusive arrastando o arquivo para a página; perfil de exemplo, follow-up e preparação para entrevista funcionam;
- CV e carta pelo modo heurístico, sem IA (uma chave de API num site estático ficaria exposta);
- busca nas vagas reais do feed diário (as mesmas do servidor) e "Colar vaga". Importação por link, outras fontes (Jooble, Careerjet) e busca de freelas precisam do servidor.

Serve para divulgar e para uso gratuito. Para vender, use a versão com servidor abaixo e ligue as duas: edite **`public/site-config.js`** direto no GitHub e coloque o endereço do site Pro em `appUrl`. **Enquanto `appUrl`, `contactEmail` e `legalName` não estiverem todos preenchidos, a página inicial não mostra preço, Stripe, passe, reembolso nem garantia: diz "Grátis durante o lançamento", e privacidade e termos mostram um aviso de versão de demonstração.** Os preços voltam sozinhos quando os três estão preenchidos (no servidor: um passe com link em `PASSES`, mais `CONTACT_EMAIL` e `LEGAL_NAME`). A partir daí a versão do navegador passa a ter o limite do plano grátis, e o botão "Assinar o Pro" leva para o site com servidor; a pessoa baixa o backup e importa na conta (Conta → Trazer dados da versão gratuita). Ali também se ajustam `priceLabel`, `contactEmail` e `freeCredits`.

O workflow tenta ativar o Pages sozinho. Se o primeiro deploy falhar, ative uma vez em **Settings → Pages → Source: GitHub Actions** e rode o workflow de novo (aba **Actions → Publicar no GitHub Pages → Run workflow**).

Para testar localmente: `npm ci` (o leitor de PDF vem de `node_modules/unpdf`), depois `bash scripts/build-pages.sh` e sirva a pasta `_site/` com qualquer servidor estático.

## Colocar no ar como site (versão completa, com servidor)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Lizebio/jobpilot-ireland)

1. Crie uma conta em **render.com** (pode entrar com o GitHub).
2. Clique no botão acima. O Render lê o `render.yaml` e cria o site em Frankfurt (mais perto da Irlanda), com um disco de 1 GB para o banco de dados.
3. Ele vai pedir as chaves: `ANTHROPIC_API_KEY` (para a IA; crie em console.anthropic.com), `JOOBLE_API_KEY` e `CAREERJET_AFFID`. Pode deixar alguma em branco e preencher depois em **Environment**.
4. Clique em **Apply**. Em alguns minutos o site fica no ar num endereço `https://stampwise.onrender.com` (ou parecido).
5. **Domínio próprio** (ex.: `stampwise.ie`): em Settings → Custom Domains, adicione o domínio e copie os registros DNS indicados para onde você comprou o domínio. O HTTPS é automático.

Custo: plano Starter (US$ 7/mês) + disco (US$ 0,25/GB/mês). O plano gratuito não serve porque apaga o banco a cada atualização. A IA é cobrada à parte pela Anthropic, por uso.

### Vender o acesso

**Automático com Stripe (recomendado)**

1. No Stripe, crie três produtos de **pagamento único** (ex.: Sprint 7 dias €4,90, Passe 30 dias €12,90, Passe 90 dias €29,90) e um **Payment Link** para cada. Em *After payment*, coloque o endereço do seu site.
2. Em **Developers → Webhooks → Add endpoint**, use `https://SEU-SITE/api/stripe/webhook` com os eventos `checkout.session.completed`, `charge.refunded` e `charge.dispute.created`. Copie o *Signing secret*.
3. No Render (Environment), preencha `PASSES` (veja abaixo), `STRIPE_WEBHOOK_SECRET`, `ADMIN_EMAILS` (seu e-mail), `CONTACT_EMAIL`, `LEGAL_NAME` e `LEGAL_ADDRESS`.

```
PASSES=7|€4,90|https://buy.stripe.com/aaa;30|€12,90|https://buy.stripe.com/bbb;90|€29,90|https://buy.stripe.com/ccc
```

Fluxo do cliente: cria a conta grátis → monta o perfil → prepara 3 candidaturas completas → na 4ª aparece o convite com os três passes → paga no Stripe → o webhook libera e **o app atualiza sozinho** (confere a cada 4 segundos), mostrando “Passe ativo até…”. O link leva o e-mail e uma referência da conta (`client_reference_id`), então o passe cai na conta certa mesmo que a pessoa pague com outro e-mail. Comprar de novo antes de acabar **soma os dias**. Quando o passe vence, a conta volta ao plano grátis sozinha: nada é apagado. **Reembolso ou contestação** no Stripe encerram o passe na hora. Cada aviso do Stripe é processado uma vez só. Quem já tinha conta antes de ligar a cobrança fica com o Pro; `PAYMENT_LINK_URL` (antigo) ainda funciona como um passe único de 30 dias.

**Painel Admin** (menu, para os e-mails em `ADMIN_EMAILS`): números do negócio (contas, Pro, **quem já usou todo o grátis** — os mais prontos para assinar), dar o Pro manualmente (Pix, Revolut, cortesia, mesmo antes da pessoa criar a conta), tirar o Pro e gerar senha temporária para quem esqueceu.

**Sem Stripe:** use `INVITE_CODES` (vários separados por vírgula). Só cria conta quem tem um código válido; você envia o código depois de receber o pagamento.

Outras proteções já ativas em produção: cookie de sessão `Secure` + `HttpOnly`, limite de 20 tentativas de login por IP a cada 15 min, cabeçalhos de segurança e `/healthz` para monitoramento.

**Backup:** o banco é um arquivo em `/var/data/jobpilot.db`. O Render faz snapshot diário do disco (Disks → Snapshots).

Também há um `Dockerfile` para hospedar em qualquer outro lugar (Railway, Fly.io, VPS). Monte um volume em `/data`.

As chamadas à IA usam *structured outputs* (JSON validado com Zod) e *fallback* automático de modelo caso a requisição seja recusada.

## O que o StampWise envia sozinho, e o que não

LinkedIn e Indeed proíbem nos termos de uso robôs que raspam vagas ou se candidatam sozinhos. As contas são suspensas, e um produto pago que depende disso pode ser derrubado de um dia para o outro. Recrutadores irlandeses também filtram candidaturas genéricas em massa. Por isso o StampWise nunca automatiza LinkedIn nem Indeed. O envio automático acontece só nos formulários das próprias empresas (Greenhouse), no navegador da pessoa, com os dados dela, quando ela manda, com limite diário e sem truques contra captcha. O ganho de volume continua (dezenas de candidaturas de qualidade por hora) e a conta da pessoa não corre risco.

## Testes

```bash
npm test
```

Testa a lógica (visto, match, CV adaptado, entrevista, follow-up, assinatura do Stripe, escape de HTML) e a API de ponta a ponta: cadastro, isolamento entre usuários, importação de PDF, pagamento e webhook, painel admin, GDPR, limite de tentativas e cabeçalhos de produção. Roda a cada push pelo workflow `.github/workflows/ci.yml`.

Testes num Chrome de verdade, com a extensão carregada (precisam do Playwright: `npm i --no-save playwright`):

```bash
node test/e2e/run.mjs        # fluxo completo nas duas versões; termina com "Tudo certo."
node test/e2e/personas.mjs   # Ana (Stamp 2, Cork, CV em português, celular) e Rafael (Stamp 1G, CV do LinkedIn)
node test/e2e/dados.mjs      # duas contas em duas abas, armazenamento cheio, sem internet, troca rápida de tela
node test/e2e/primeira-vez.mjs   # primeira vez: solta o CV e pronto (10 CVs reais, toques, rede, sem internet)
E2E_FULL=1 node test/e2e/run.mjs   # os três juntos
```

`personas.mjs` e `dados.mjs` descrevem o comportamento certo; enquanto houver bug aberto, eles falham e dizem o dono de cada falha. Entram no CI (`E2E_FULL=1`) quando passarem. Os CVs de teste ficam em `test/fixtures/cvs/` e as vagas em `test/e2e/fixtures/personas-feed/` (vagas reais do feed, com uma barista movida para Cork). Nada sai para a internet nos testes.

### Primeira vez (`primeira-vez.mjs`)

Mede o que a pessoa vive ao chegar com o CV: soltar o arquivo na página inicial (ou escolher no celular), responder só o que o CV não diz e ver as vagas prontas. Tem três partes:

- **A. Leitura** de 10 CVs, sem navegador: PDF do LinkedIn, Canva em 2 colunas, Word, Europass, português, escaneado, `.docx` com caixa de texto, sem contato, barista e engenheiro de 2 páginas. Cada CV tem um gabarito (`test/e2e/fixtures/cvs/*.json`). Os PDFs são gerados na hora a partir do HTML ao lado, sem binário no repositório.
- **B. firstRun** (`src/firstrun.js`) sobre o feed congelado de `test/e2e/fixtures/feed/`: o que tem pouca certeza vai para "Confira", e os números batem.
- **C. Navegador**, no build do Pages: desktop 1440x900 com a extensão, iPhone 15 com CPU 4x e uma passada sem internet.

O que o teste exige:

| Critério | Meta |
|---|---|
| Toques do drop a "M vagas prontas" | Desktop: até 3, sem digitar. Celular: até 5 |
| Toques até o 1º envio (com extensão) | Até 7, contando o Submit que a pessoa confere |
| Cadastro | Nunca antes do valor: o convidado vê as vagas primeiro |
| Nada inventado | Todo cargo, empresa e bullet está no texto do CV; bullet nunca vira cargo ou empresa |
| Dados que não entram | Data de nascimento, nacionalidade, "Curriculum Vitae" como nome, rodapé "Page 1 of 2" |
| Pouca certeza | Visto sempre para confirmar; contato vazio ou lido por foto vai para "Confira" |
| Números | Os da tela vêm do mesmo plano (`firstRun`) |
| Rede (Pages) | Até a pessoa enviar: só GET da mesma origem, e nenhum dado do CV em pedido nenhum |
| Sem internet | Depois da 1ª visita, soltar o CV mostra perfil, vagas e CV |
| Tempo com CPU 4x | Até 1,5 s para o perfil e até 4 s para os números. Só aviso (⚠), para o CI não oscilar |

Para rodar menos: `PV_UI=0` pula o navegador, e `PV_ONLY=linkedin,canva` escolhe os CVs. Cada falha diz o papel dono, como nos outros testes.

## Estrutura

```
src/server.js           API REST, auth, acesso pago, admin, candidaturas, estatísticas
src/ai.js               Claude (structured outputs) com fallback heurístico
src/heuristic.js        Lógica sem IA (match, CV, carta, entrevista, follow-up); usada também no navegador
src/providers/index.js  Fontes de vagas + importação por link (JSON-LD)
src/feed.js             Vagas reais: APIs públicas (Greenhouse, Lever, Ashby, SmartRecruiters), busca e área
scripts/fetch-jobs.mjs  Robô diário que monta o feed publicado com o site
src/mail.js             E-mails (SMTP) com modelo visual
src/pdf.js              CV em PDF (download e anexo das candidaturas por e-mail)
src/render.js           CV/carta em HTML A4 (salvar PDF)
src/stripe.js           Verificação da assinatura do webhook do Stripe
src/cvfile.js           Extração de texto de CV em PDF
src/db.js               Esquema SQLite
public/app.js           Aplicativo (SPA sem build): assistente, perfil, busca, candidaturas, painel, conta, admin
public/landing.js       Página inicial de vendas
public/auth.js          Tela de entrar/criar conta (painel líquido)
public/liquid.js        Formas líquidas animadas (borda do painel, bolha da página inicial)
public/ui.js            Ícones (SVG) e utilidades
public/styles.css       Visual (fontes hospedadas em public/fonts, licença OFL)
public/site-config.js   Configuração da versão do navegador (appUrl, preço, contato)
public/local-api.js     "API" no navegador para a versão GitHub Pages
public/pdf-text.js      Lê o texto do CV em PDF no navegador (versão GitHub Pages)
public/privacy.html     Privacidade
public/terms.html       Termos, passes e reembolso
public/cv-pdf.js        CV e carta em PDF gerados no navegador
extension/              Extensão do navegador (preencher formulários, capturar vagas)
docs/estudo-de-caso.md  Público, concorrentes, modelo de cobrança e princípios de design
scripts/build-pages.sh  Monta a versão estática
scripts/fetch-jobs.mjs  Monta o feed diário de vagas reais
scripts/zip-extension.mjs  Empacota a extensão para baixar
test/                   Testes (node:test)
```

## Antes de lançar (depende de você)

Em ordem de risco. Nada disso se resolve com código.

1. **Extensão na Chrome Web Store.** Sem ela, o Turbo exige modo desenvolvedor, que quase ninguém consegue usar e que o Chrome fica pedindo para desligar. Conta de desenvolvedor (taxa única de US$ 5), formulário de privacidade e justificativa de cada permissão. Antes de enviar, tirar `http://localhost/*` e `http://127.0.0.1/*` do `manifest.json` do pacote da loja. Textos e imagens: [docs/chrome-web-store](docs/chrome-web-store/README.md). Depois, preencher `extensionStoreUrl` em `public/site-config.js`. A partir da 1.4.0 a extensão pede a permissão `notifications` (resumo diário das 7h); a justificativa está no mesmo documento. A loja do Edge é grátis e aceita o mesmo pacote.
2. **Quem opera o serviço.** `LEGAL_NAME`, `LEGAL_ADDRESS` e `CONTACT_EMAIL` estão vazios no site público e no servidor. A privacidade precisa dizer quem é o responsável pelos dados (GDPR, art. 13). Enquanto estiverem vazios, a página inicial não mostra preço e as páginas legais avisam que é demonstração; sem contato, o botão "Pedir reembolso" também não aparece. Confirmar também a forma jurídica (sole trader ou empresa) e se o seu visto permite vender o serviço.
3. **Advogado revisa termos e privacidade.** Pontos principais: o envio automático de candidaturas em nome da pessoa, a "garantia de resposta" com reembolso e o que acontece se uma empresa reclamar. Rever também o aviso de demonstração e a frase "Grátis durante o lançamento" antes de trocar para pago.
4. **Piloto real antes de abrir.** De 10 a 20 pessoas que aceitem participar, metade de hotelaria e varejo, metade de escritório. Medir quantas respostas as empresas dão. O formulário do Greenhouse tem um reCAPTCHA invisível: a página de confirmação aparece, mas só o retorno das empresas mostra se a candidatura foi lida. Nunca publicar depoimento ou número que não venha desse piloto.
5. **Piloto do modo "preenchida para você" (SmartRecruiters e Ashby).** Já está ligado: a extensão preenche e anexa, e a pessoa confere e clica em Enviar. São 1.371 vagas no feed de 24/12, SmartRecruiters (quase toda a hotelaria e o varejo) e Ashby. Os dois só foram testados com formulários simulados, montados a partir do HTML real lido pela sonda. Ler os termos das duas plataformas e testar com 3 a 5 vagas reais de cada uma antes de divulgar. O texto diz "preenchida para você", nunca "enviada", até a página de confirmação aparecer.
6. **Stripe em modo live.** Os três Payment Links dos passes (`PASSES`), o webhook (`STRIPE_WEBHOOK_SECRET`) e um teste de compra e de reembolso com cartão real.
7. **E-mail.** `SMTP_URL` e `MAIL_FROM` num domínio seu com SPF, DKIM e DMARC. Para ler as respostas das empresas: `INBOUND_DOMAIN` e `INBOUND_SECRET` no provedor (Postmark, Mailgun…).
8. **Backup do banco.** O snapshot do disco do Render fica no mesmo lugar que o banco. Fazer uma cópia diária de `jobpilot.db` para outro lugar (outro provedor ou um bucket) e testar uma restauração pelo menos uma vez.
9. **Hospedagem e domínio.** Servidor com disco persistente para `DATA_DIR`, `APP_URL` e domínio próprio (ex.: stampwise.ie). O domínio próprio também vale para a versão do navegador: em `lizebio.github.io` os dados guardados no aparelho dividem a origem com qualquer outro site do GitHub Pages da mesma conta; num domínio só do StampWise eles ficam isolados (GitHub Pages aceita domínio próprio em Settings → Pages → Custom domain). Depois, trocar o endereço em `SITE_URL` de `scripts/build-pages.sh` (sitemap e robots) e em `public/index.html` (canonical e prévias de link). Ver se o nome "StampWise" está livre como marca na Irlanda e na UE.
10. **Garantia de resposta.** Está desligada. Só ligue (`guarantee: true` em `public/site-config.js`) depois de decidir se dá para bancar os reembolsos e de o advogado revisar a seção 4 dos termos.
11. **Guia Irlanda.** `public/guia.js` foi escrito sem acesso aos sites oficiais. Confira cada item no link da fonte e atualize `GUIA_DATA`. O salário mínimo aparece em dois lugares, `public/guia.js` e `IE.minWage` em `src/interview.js` (aba Oferta); um teste falha se os dois ficarem diferentes. O valor de 2027 vale a partir de 1º de janeiro. Os links da aba Entrevista/Oferta também foram escritos sem acesso aos sites: clique em cada um uma vez.
12. **Mais vagas.** Chaves do Jooble e do Careerjet (`JOOBLE_API_KEY`, `CAREERJET_AFFID`).
13. **Fontes novas (Recruitee, Personio, Teamtailor, Pinpoint, Breezy).** O feed diário tenta sozinho os empregadores de `scripts/sources-candidates.json`. Um endereço adivinhado pode ser de outra empresa com o mesmo nome: confira no log do workflow quem entrou e passe os certos para `scripts/boards-ie.json`.

## Próximos passos sugeridos

1. Leitura da caixa do Gmail (para quem envia candidaturas por fora do StampWise) para mover o status sozinho.
2. Alertas também por WhatsApp; exportar DOCX; Postgres para escalar.
3. E-mails da primeira semana de quem paga (servidor): confirmação do passe (até quando e como pedir reembolso), aviso 2 dias antes do fim e lembrete de follow-up 7 dias depois de um envio sem resposta, agrupado, com descadastro.
4. Métricas do funil sem rastrear pessoas: só contagem por dia de poucos eventos (CV lido, primeiro CV, créditos grátis usados, passes vistos, pago), sem cookie, sem IP e sem identificador; painel admin com a semana.
5. Levar os dados da versão do navegador para o Pro em 1 clique (hoje: baixar backup, criar conta, importar), com origem conferida e pedido explícito da pessoa.
