# ☘ JobPilot Ireland

Assistente de candidaturas para quem mora (ou vai morar) na Irlanda. Você cadastra **tudo o que sabe uma única vez** e o JobPilot monta um **CV sob medida para cada vaga**, escreve a carta, organiza as candidaturas e mostra seu funil: quantas enviou, quantas responderam, entrevistas e ofertas.

## O que já funciona

| Módulo | O que faz |
|---|---|
| **Perfil mestre** | Dados pessoais, situação de visto (EU, Stamp 1/1G/2/3/4, precisa de sponsorship), cargos-alvo, skills, experiências, formação, projetos, idiomas, certificações |
| **"O que você fez mas não está no CV"** | Cada experiência tem um campo extra, e existe um **Banco de conhecimento** (cursos, voluntariado, freelas, ferramentas). A IA usa o que for relevante para cada vaga |
| **Importar CV** | Envia o **PDF** do CV atual (ou cola o texto) e ele vira perfil estruturado, sem apagar o que já estava preenchido. Há também um **perfil de exemplo** para testar em 1 clique |
| **Busca agregada** | Jooble IE (agrega IrishJobs, Jobs.ie…), Careerjet IE, Remotive (remoto Europa) e vagas demo. Tudo ordenado por **% de compatibilidade** |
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
| **Venda do acesso** | Link de pagamento do Stripe, liberação automática via webhook, tela de assinatura e **painel admin** (liberar/bloquear acesso, redefinir senha) |
| **Conta e GDPR** | Trocar senha, baixar todos os dados (JSON), excluir a conta e página de privacidade/termos |

## Rodar

```bash
npm install
npm start            # http://localhost:3000
```

Requer Node.js 22.9+ (usa o SQLite nativo do Node, sem compilar nada). Os dados ficam em `./data/jobpilot.db`.

### Variáveis de ambiente (todas opcionais)

| Variável | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | Liga a IA (Claude) para reescrever CV, carta, análise e importação de CV. Sem ela o app roda em **modo heurístico** (reordena bullets por relevância, sem reescrever) |
| `CLAUDE_MODEL` | Padrão `claude-opus-5-5`. Para baratear em escala, teste `claude-sonnet-5-5` |
| `JOOBLE_API_KEY` | Chave grátis em jooble.org/api/about. É a melhor cobertura da Irlanda |
| `CAREERJET_AFFID` | ID de afiliado grátis do Careerjet |
| `DEMO_JOBS=0` | Esconde as vagas de exemplo |
| `GHOST_DAYS` | Dias até marcar "Sem resposta" (padrão 21) |
| `INVITE_CODES` | Códigos de acesso exigidos no cadastro (vazio = cadastro aberto) |
| `PAYMENT_LINK_URL` | Link de pagamento do Stripe. Ligado, só quem paga (ou foi liberado) usa o app |
| `STRIPE_WEBHOOK_SECRET` | Segredo do webhook do Stripe (`whsec_…`), libera o acesso sozinho após o pagamento |
| `PRICE_LABEL` | Preço mostrado na tela, ex. `€9,90/mês` |
| `ADMIN_EMAILS` | E-mails (separados por vírgula) que veem o painel **Admin** |
| `CONTACT_EMAIL` | E-mail de suporte exibido no login e na página de privacidade |
| `FOLLOWUP_DAYS` | Dias até sugerir o follow-up (padrão 7) |
| `PORT`, `DATA_DIR`, `NODE_ENV=production` | Servidor. Em produção o cookie sai com `Secure` |

## Versão de demonstração (GitHub Pages)

**https://lizebio.github.io/jobpilot-ireland/**

A cada push na `main`, o workflow `.github/workflows/pages.yml` roda `scripts/build-pages.sh` e publica uma versão que funciona inteira no navegador:

- sem login: os dados ficam no navegador de cada pessoa (menu **Meus dados** para baixar, restaurar ou apagar);
- importação de CV por texto (.txt ou colado), perfil de exemplo, follow-up e preparação para entrevista funcionam;
- CV e carta pelo modo heurístico, sem IA (uma chave de API num site estático ficaria exposta);
- vagas de exemplo + "Colar vaga". Busca real, importação por link e busca de freelas precisam do servidor.

Serve para mostrar o produto e para uso pessoal. Para vender o acesso, use a versão com servidor abaixo.

O workflow tenta ativar o Pages sozinho. Se o primeiro deploy falhar, ative uma vez em **Settings → Pages → Source: GitHub Actions** e rode o workflow de novo (aba **Actions → Publicar no GitHub Pages → Run workflow**).

Para testar localmente: `bash scripts/build-pages.sh` e sirva a pasta `_site/` com qualquer servidor estático.

## Colocar no ar como site (versão completa, com servidor)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Lizebio/jobpilot-ireland)

1. Crie uma conta em **render.com** (pode entrar com o GitHub).
2. Clique no botão acima. O Render lê o `render.yaml` e cria o site em Frankfurt (mais perto da Irlanda), com um disco de 1 GB para o banco de dados.
3. Ele vai pedir as chaves: `ANTHROPIC_API_KEY` (para a IA; crie em console.anthropic.com), `JOOBLE_API_KEY` e `CAREERJET_AFFID`. Pode deixar alguma em branco e preencher depois em **Environment**.
4. Clique em **Apply**. Em alguns minutos o site fica no ar num endereço `https://jobpilot-ireland.onrender.com` (ou parecido).
5. **Domínio próprio** (ex.: `jobpilot.ie`): em Settings → Custom Domains, adicione o domínio e copie os registros DNS indicados para onde você comprou o domínio. O HTTPS é automático.

Custo: plano Starter (US$ 7/mês) + disco (US$ 0,25/GB/mês). O plano gratuito não serve porque apaga o banco a cada atualização. A IA é cobrada à parte pela Anthropic, por uso.

### Vender o acesso

**Automático com Stripe (recomendado)**

1. No Stripe, crie um produto (ex.: assinatura mensal) e um **Payment Link**. Em *After payment*, coloque o endereço do seu site.
2. Em **Developers → Webhooks → Add endpoint**, use `https://SEU-SITE/api/stripe/webhook` com os eventos `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated` e `customer.subscription.deleted`. Copie o *Signing secret*.
3. No Render (Environment), preencha `PAYMENT_LINK_URL`, `STRIPE_WEBHOOK_SECRET`, `PRICE_LABEL`, `ADMIN_EMAILS` (seu e-mail) e `CONTACT_EMAIL`.

Fluxo do cliente: cria a conta → vê a tela "Ative sua assinatura" → paga com **o mesmo e-mail** → o webhook libera o acesso → clica em "Já paguei — verificar". Se cancelar a assinatura, o acesso é bloqueado sozinho (os dados ficam guardados e ele pode baixar). Quem já tinha conta antes de ligar a cobrança continua com acesso.

**Painel Admin** (menu, para os e-mails em `ADMIN_EMAILS`): liberar acesso manualmente (Pix, Revolut, cortesia, mesmo antes da pessoa criar a conta), bloquear, e gerar senha temporária para quem esqueceu.

**Sem Stripe:** use `INVITE_CODES` (vários separados por vírgula). Só cria conta quem tem um código válido; você envia o código depois de receber o pagamento.

Outras proteções já ativas em produção: cookie de sessão `Secure` + `HttpOnly`, limite de 20 tentativas de login por IP a cada 15 min, cabeçalhos de segurança e `/healthz` para monitoramento.

**Backup:** o banco é um arquivo em `/var/data/jobpilot.db`. O Render faz snapshot diário do disco (Disks → Snapshots).

Também há um `Dockerfile` para hospedar em qualquer outro lugar (Railway, Fly.io, VPS). Monte um volume em `/data`.

As chamadas à IA usam *structured outputs* (JSON validado com Zod) e *fallback* automático de modelo caso a requisição seja recusada.

## Por que o último clique é do usuário

LinkedIn e Indeed proíbem nos termos de uso robôs que raspam vagas ou se candidatam sozinhos. As contas são suspensas, e um produto pago que depende disso pode ser derrubado de um dia para o outro. Recrutadores irlandeses também filtram candidaturas genéricas em massa. Por isso o JobPilot automatiza **o trabalho pesado** (achar, avaliar, adaptar CV e carta, organizar, medir) e deixa o envio com um clique do usuário. O ganho de volume continua (dezenas de candidaturas de qualidade por hora) e a conta da pessoa não corre risco.

## Testes

```bash
npm test
```

Testa a lógica (visto, match, CV adaptado, entrevista, follow-up, assinatura do Stripe, escape de HTML) e a API de ponta a ponta: cadastro, isolamento entre usuários, importação de PDF, pagamento e webhook, painel admin, GDPR, limite de tentativas e cabeçalhos de produção. Roda a cada push pelo workflow `.github/workflows/ci.yml`.

## Estrutura

```
src/server.js           API REST, auth, acesso pago, admin, candidaturas, estatísticas
src/ai.js               Claude (structured outputs) com fallback heurístico
src/heuristic.js        Lógica sem IA (match, CV, carta, entrevista, follow-up); usada também no navegador
src/providers/index.js  Fontes de vagas + importação por link (JSON-LD)
src/render.js           CV/carta em HTML A4 (salvar PDF)
src/stripe.js           Verificação da assinatura do webhook do Stripe
src/cvfile.js           Extração de texto de CV em PDF
src/db.js               Esquema SQLite
public/                 Frontend (SPA sem build) + privacy.html
public/local-api.js     "API" no navegador para a versão GitHub Pages
scripts/build-pages.sh  Monta a versão estática
test/                   Testes (node:test)
```

## Próximos passos sugeridos

1. **Extensão de navegador** que preenche formulários de Greenhouse, Lever, Workday e LinkedIn Easy Apply com os dados do perfil e o CV gerado, com o usuário revendo e enviando. É o "auto-apply" seguro e o maior diferencial.
2. **Alertas diários** por e-mail/WhatsApp com as vagas novas de match alto (job agendado com buscas salvas).
3. **Plano grátis limitado** (N CVs por mês) além do pago, medindo o custo de IA por usuário.
4. **Leitura da caixa de e-mail** (Gmail API) para mover o status sozinho quando chega "Unfortunately…" ou um convite de entrevista.
5. Exportar DOCX e Postgres para escalar.
