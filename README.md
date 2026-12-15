# ☘ JobPilot Ireland

Assistente de candidaturas para quem mora (ou vai morar) na Irlanda. Você cadastra **tudo o que sabe uma única vez** e o JobPilot monta um **CV sob medida para cada vaga**, escreve a carta, organiza as candidaturas e mostra seu funil: quantas enviou, quantas responderam, entrevistas e ofertas.

## O que já funciona

| Módulo | O que faz |
|---|---|
| **Perfil mestre** | Dados pessoais, situação de visto (EU, Stamp 1/1G/2/3/4, precisa de sponsorship), cargos-alvo, skills, experiências, formação, projetos, idiomas, certificações |
| **"O que você fez mas não está no CV"** | Cada experiência tem um campo extra, e existe um **Banco de conhecimento** (cursos, voluntariado, freelas, ferramentas). A IA usa o que for relevante para cada vaga |
| **Importar CV** | Cola o texto do CV atual e ele vira perfil estruturado |
| **Busca agregada** | Jooble IE (agrega IrishJobs, Jobs.ie…), Careerjet IE, Remotive (remoto Europa) e vagas demo. Tudo ordenado por **% de compatibilidade** |
| **Importar por link** | Qualquer anúncio (LinkedIn público, IrishJobs, Indeed, Publicjobs, Greenhouse, Lever, Workday…) via JobPosting schema.org, ou colar a descrição |
| **Detector de visto** | Marca vagas que oferecem sponsorship ou exigem permissão de trabalho; com "preciso de sponsorship", as que exigem permissão caem no ranking |
| **CV adaptado** | Seleciona, reordena e reescreve só fatos verdadeiros do perfil (**proibido inventar**); mostra palavras da vaga que você tem e as que faltam, com dicas. Padrão irlandês: 2 páginas, sem foto ou data de nascimento, ATS-friendly, linha de *work authorisation*. 2 modelos, PDF pelo navegador |
| **Carta / proposta** | Carta de apresentação (ou proposta freelance) editável, com botão de copiar, PDF e `mailto:` quando a vaga tem e-mail |
| **Fila em lote** | Marca várias vagas e prepara CV + carta para todas (3 em paralelo) |
| **Kanban de candidaturas** | Pronta → Aplicada → Triagem → Entrevista → Oferta / Recusada / Sem resposta / Desisti, arrastando os cartões. Notas e linha do tempo por vaga |
| **Ghosting automático** | Aplicada há mais de 21 dias (`GHOST_DAYS`) sem resposta vira "Sem resposta" |
| **Painel** | Enviadas, enviadas na semana, taxa de resposta, entrevistas, dias até resposta, gráfico semanal, funil, resposta por fonte e **resposta por faixa de match** |
| **Freelance** | Busca no Freelancer.com e gera propostas. SideShift, Upwork e Fiverr: cadastro manual ou por link (não têm API pública de busca) |
| **Multiusuário** | Cadastro e login (scrypt + cookie httpOnly), dados isolados por usuário |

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
| `PORT`, `DATA_DIR`, `NODE_ENV=production` | Servidor. Em produção o cookie sai com `Secure` |

## Versão de demonstração (GitHub Pages)

**https://lizebio.github.io/jobpilot-ireland/**

A cada push na `main`, o workflow `.github/workflows/pages.yml` roda `scripts/build-pages.sh` e publica uma versão que funciona inteira no navegador:

- sem login: os dados ficam no navegador de cada pessoa (menu → **Backup dos dados** para baixar ou restaurar);
- CV e carta pelo modo heurístico, sem IA (uma chave de API num site estático ficaria exposta);
- vagas de exemplo + "Colar vaga". Busca real, importação por link e busca de freelas precisam do servidor.

Serve para mostrar o produto e para uso pessoal. Para vender o acesso, use a versão com servidor abaixo.

Ativação (uma vez): **Settings → Pages → Source: GitHub Actions**.

Para testar localmente: `bash scripts/build-pages.sh` e sirva a pasta `_site/` com qualquer servidor estático.

## Colocar no ar como site (versão completa, com servidor)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Lizebio/jobpilot-ireland)

1. Crie uma conta em **render.com** (pode entrar com o GitHub).
2. Clique no botão acima. O Render lê o `render.yaml` e cria o site em Frankfurt (mais perto da Irlanda), com um disco de 1 GB para o banco de dados.
3. Ele vai pedir as chaves: `ANTHROPIC_API_KEY` (para a IA; crie em console.anthropic.com), `JOOBLE_API_KEY` e `CAREERJET_AFFID`. Pode deixar alguma em branco e preencher depois em **Environment**.
4. Clique em **Apply**. Em alguns minutos o site fica no ar num endereço `https://jobpilot-ireland.onrender.com` (ou parecido).
5. **Domínio próprio** (ex.: `jobpilot.ie`): em Settings → Custom Domains, adicione o domínio e copie os registros DNS indicados para onde você comprou o domínio. O HTTPS é automático.

Custo: plano Starter (US$ 7/mês) + disco (US$ 0,25/GB/mês). O plano gratuito não serve porque apaga o banco a cada atualização. A IA é cobrada à parte pela Anthropic, por uso.

### Controle de acesso (vender o acesso)

`INVITE_CODES` define os códigos que permitem criar conta (vários separados por vírgula). O Render gera um código aleatório na criação; veja e altere em **Environment**. Sem código válido ninguém se cadastra, e quem já tem conta continua entrando normalmente. Enquanto não há pagamento automático, o fluxo é: a pessoa paga (Stripe Payment Link, Pix, Revolut…) → você envia o código → ela cria a conta. Para parar de vender um código, troque o valor.

Outras proteções já ativas em produção: cookie de sessão `Secure` + `HttpOnly`, limite de 20 tentativas de login por IP a cada 15 min, cabeçalhos de segurança e `/healthz` para monitoramento.

**Backup:** o banco é um arquivo em `/var/data/jobpilot.db`. O Render faz snapshot diário do disco (Disks → Snapshots).

Também há um `Dockerfile` para hospedar em qualquer outro lugar (Railway, Fly.io, VPS). Monte um volume em `/data`.

As chamadas à IA usam *structured outputs* (JSON validado com Zod) e *fallback* automático de modelo caso a requisição seja recusada.

## Por que o último clique é do usuário

LinkedIn e Indeed proíbem nos termos de uso robôs que raspam vagas ou se candidatam sozinhos. As contas são suspensas, e um produto pago que depende disso pode ser derrubado de um dia para o outro. Recrutadores irlandeses também filtram candidaturas genéricas em massa. Por isso o JobPilot automatiza **o trabalho pesado** (achar, avaliar, adaptar CV e carta, organizar, medir) e deixa o envio com um clique do usuário. O ganho de volume continua (dezenas de candidaturas de qualidade por hora) e a conta da pessoa não corre risco.

## Estrutura

```
src/server.js           API REST, auth, candidaturas, estatísticas
src/ai.js               Claude (structured outputs) + fallback heurístico
src/providers/index.js  Fontes de vagas + importação por link (JSON-LD)
src/render.js           CV/carta em HTML A4 (salvar PDF)
src/db.js               Esquema SQLite
public/                 Frontend (SPA sem build)
```

## Próximos passos sugeridos (para vender)

1. **Extensão de navegador** que preenche formulários de Greenhouse, Lever, Workday e LinkedIn Easy Apply com os dados do perfil e o CV gerado, com o usuário revendo e enviando. É o "auto-apply" seguro e o maior diferencial.
2. **Alertas diários** por e-mail/WhatsApp com as vagas novas de match alto (job agendado com buscas salvas).
3. **Pagamento** (Stripe): plano grátis com N CVs por mês e plano Pro ilimitado com IA. O custo de IA por CV é baixo, dá para medir pelos tokens de cada chamada.
4. **Leitura da caixa de e-mail** (Gmail API) para mover o status sozinho quando chega "Unfortunately…" ou um convite de entrevista.
5. Preparação para entrevista por vaga (perguntas prováveis + respostas a partir do perfil).
6. Exportar DOCX, LGPD/GDPR (exportar e apagar dados), Postgres para escalar.
