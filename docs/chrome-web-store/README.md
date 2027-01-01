# Publicar a extensão na Chrome Web Store

Tudo o que a loja pede está aqui. Você só precisa da conta de desenvolvedor.

## Passo a passo

1. Crie a conta em https://chrome.google.com/webstore/devconsole (taxa única de US$ 5) e confirme o e-mail de contato.
2. Gere o pacote: `node scripts/zip-extension.mjs extension stampwise-extension.zip` (é o mesmo arquivo de https://lizebio.github.io/jobpilot-ireland/stampwise-extension.zip).
3. No painel, clique em **New item** e envie o zip.
4. Preencha as abas com os textos abaixo e envie as imagens desta pasta.
5. Envie para revisão. Costuma levar de alguns dias a uma semana.
6. Quando for aprovada, coloque o link da loja em `public/site-config.js` (campo `extensionStoreUrl`) para o botão da Ajuda apontar para a loja.

Ao publicar uma versão nova, aumente `version` em `extension/manifest.json` antes de gerar o zip.

## Aba "Store listing"

**Nome:** StampWise: preencher candidaturas (vem do manifest)

**Versão atual:** 1.9.2 (captcha depois do Enviar: espera a pessoa e continua vigiando a confirmação; clique duplo em Enviar não cria dois vigias; outra aba não marca como enviada a candidatura errada; aba aberta por outro site do mesmo domínio não mexe no perfil nem na fila.)

**1.9.1:** (formulário recusado pelo site pode ser corrigido e tentado de novo; linha de status por site.)

**1.9.0:** (captcha depois do Enviar não perde o envio: a confirmação ainda conta como prova; fila não trava com item fora da vez; opção explícita “enviar desde a primeira”; formulário que a pessoa fechou não reabre; a janela pede atenção quando precisa da pessoa; mais perguntas do Greenhouse respondidas.)

**1.8.2:** (captcha: a pessoa resolve só a verificação e a extensão continua sozinha, preenche, passa as páginas e envia; pacote de respostas cobre perguntas de situação — conflito, cliente difícil, pressão, pontos fracos — sempre pela forma de agir, sem inventar história.)

**1.8.1:** (perguntas abertas como “Why do you want to join us?” e “Tell us about yourself” respondidas com o pacote de respostas: texto em inglês montado só com o perfil e a vaga, editável em Meu perfil.)

**1.8.0:** (envio em 1 clique também nos formulários SmartRecruiters e Ashby: a extensão percorre as
páginas sozinha, responde as perguntas da vaga com as respostas prontas e clica em Enviar; só conta como enviada com a
página de confirmação da empresa. As 3 primeiras de cada site a pessoa confere e clica em Enviar. Pergunta que só a pessoa
sabe responder ou captcha: a vaga para e chama a pessoa. Nenhuma permissão nova.)

**1.7.0:** (formulários de várias páginas, como SmartRecruiters: cada página é preenchida quando a pessoa toca em Next, e as perguntas da vaga — sponsorship, aviso prévio, pretensão, “já trabalhou aqui?” — saem das respostas prontas com a mesma regra do envio automático; consentimento, diversidade e texto livre ficam para a pessoa; nunca envia).

**1.6.0:** (“Abrir e preencher” usa as respostas do formulário da vaga, como a fila: perguntas da empresa, cidade da lista e carta; nunca envia, a pessoa confere e clica em Enviar. Com captcha na página, preenche do mesmo jeito e o captcha fica para a pessoa).

**1.5.0:** (o mesmo pacote roda no Firefox, inclusive no Android: veja `docs/firefox-addons/README.md`; nada muda para quem usa o Chrome).

**1.4.0:** (resumo diário: uma vez por dia, por volta das 7h, a extensão lê o feed de vagas do próprio site do StampWise e mostra no ícone e numa notificação quantas vagas novas saíram no cargo da pessoa, quantos formulários esperam por ela e quais candidaturas fizeram 7 ou 14 dias sem resposta; nunca envia nada sozinha. Fila com prioridade por encaixe e vaga nova, 1 nova tentativa sozinha para falha técnica antes do envio, e Ashby no modo preenchida para você: a extensão preenche e a pessoa clica em Enviar). Permissão nova em relação à 1.3.0: `notifications` (justificativa abaixo). Nenhum site novo: jobs.ashbyhq.com já estava na lista desde a 1.0.

**1.3.0:** (envio automático pelo Modo Turbo no Greenhouse e no Workable; no SmartRecruiters a extensão só preenche, inclusive campos dentro de componentes da página, e a pessoa confere e clica em Enviar; a 1.2.1 abre o próximo da fila na hora certa, sem esperar o alarme de 30 s). Nenhuma permissão nem site novo em relação à 1.1.x; a permissão `alarms` (desde a 1.1.0) tem justificativa abaixo.

**Resumo (até 132 caracteres):**
Preenche e envia candidaturas com o seu perfil, CV e carta do StampWise, quando você manda. Salva vagas do LinkedIn e do Indeed.

**Descrição:**

> O StampWise ajuda quem procura emprego na Irlanda a se candidatar mais rápido, sem perder a qualidade.
>
> Com a extensão:
>
> • Envio em 1 clique: no Modo Turbo do StampWise, você escolhe as vagas e clica em Enviar. A extensão abre cada formulário (Greenhouse e Workable) numa janela separada, preenche com o seu perfil e as respostas que você deixou prontas, anexa o CV e a carta da vaga e envia. Só marca “enviada” quando a empresa mostra a página de confirmação.
> • Em outros sites de candidatura (Lever, Ashby, SmartRecruiters, Workday…), preenche o formulário para você conferir e enviar.
> • Anexa o CV e a carta em PDF que o StampWise fez para aquela vaga.
> • Captura vagas com um clique no LinkedIn, Indeed, IrishJobs, Jobs.ie, Publicjobs, Glassdoor e outros, e leva para o seu painel no StampWise.
>
> Você continua no controle:
>
> • Só envia o que você mandou enviar no Modo Turbo. As 3 primeiras você confere e clica em Enviar. Limite de 15 por dia (até 30), nunca a mesma vaga duas vezes.
> • Nada é inventado: só usa as respostas que você deu. Pergunta nova, captcha ou código por e-mail = a extensão para e pede para você.
> • Fora do Modo Turbo, ela nunca clica em Enviar: perguntas sobre salário, visto, diversidade e consentimentos ficam destacadas para você responder.
> • Ela não apaga nem troca o que você já digitou.
>
> Privacidade: o seu perfil fica guardado só no seu navegador. A extensão não tem servidor próprio, não usa analytics e não vende dados. Ela só lê páginas de vaga quando você abre uma delas ou clica no botão.
>
> Para usar, crie a sua conta grátis em https://lizebio.github.io/jobpilot-ireland/

**Categoria:** Productivity (Workflow & Planning)
**Idioma:** Português (Brasil)

**Imagens:**
- Ícone 128×128: `extension/icons/128.png`
- Capturas 1280×800: `screenshot-fill.png`, `screenshot-app.png`, `screenshot-cap.png`
- Bloco promocional pequeno 440×280: `promo-440x280.png`

As capturas usam páginas de vaga de exemplo (Bean Co, The Green Table) e um perfil fictício.

## Aba "Privacy practices"

**Finalidade única (single purpose):**
Ajudar a pessoa a se candidatar a vagas de emprego: preencher (e, quando ela manda pelo Modo Turbo, enviar) formulários de candidatura com o perfil dela no StampWise, e salvar vagas no painel do StampWise.

**Justificativa das permissões:**

| Permissão | Por quê |
|---|---|
| `storage` | Guardar no navegador o perfil da pessoa (nome, contato, links), a candidatura que ela pediu para preencher e a fila de envio do Modo Turbo (vagas, respostas e PDFs até o envio, e o registro das vagas já enviadas para nunca enviar duas vezes). |
| `activeTab` | Quando a pessoa clica em "Preencher" ou "Capturar vaga" no botão da extensão, ler e preencher só a aba aberta naquele momento. |
| `alarms` | A fila de envio do Modo Turbo: espera entre um envio e outro (de 25 a 60 segundos) e prazos para dar como “não confirmada” uma candidatura sem página de confirmação. O service worker do Chrome não mantém timers. Desde a 1.4.0 também marca a hora do resumo diário (por volta das 7h) e a nova tentativa, 1 hora depois, de um formulário que não abriu. |
| `notifications` | Resumo diário que a própria pessoa liga no app: uma notificação por dia, no máximo, com o número de vagas novas no cargo dela, de formulários da fila que esperam por ela e de candidaturas sem resposta há 7 ou 14 dias. Ao clicar, abre o StampWise. Nenhuma notificação de propaganda. A pessoa desliga no app ou nas configurações do Chrome. |
| `scripting` | Junto com `activeTab`, colocar o preenchimento na aba atual quando o site de vagas não está na lista fixa. |
| Acesso a sites (content scripts) | Os sites de candidatura e de vagas da lista (Greenhouse, Lever, LinkedIn Jobs, IrishJobs…) para mostrar o botão e preencher o formulário; o site do StampWise para receber o perfil e o CV que a pessoa escolheu enviar. `localhost` e `127.0.0.1` servem só para desenvolvimento: a versão instalada pela loja (com `update_url`) ignora esses endereços. |

**Código remoto:** Não. Todo o código está no pacote.

**Dados coletados (marque):**
- Informações de identificação pessoal (nome, e-mail, telefone): sim, guardadas só no navegador para preencher formulários a pedido da pessoa.
- Conteúdo do site (texto da vaga): sim, só quando a pessoa clica em "Capturar vaga", enviado para a conta dela no StampWise.

**Confirme:**
- Não vendo dados a terceiros.
- Não uso nem transfiro dados para fins que não sejam a finalidade única.
- Não uso dados para avaliar crédito ou conceder empréstimos.

**Política de privacidade:** https://lizebio.github.io/jobpilot-ireland/privacy.html
