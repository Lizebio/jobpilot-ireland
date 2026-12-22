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

**Resumo (até 132 caracteres):**
Preenche candidaturas de emprego com o seu perfil, CV e carta em PDF do StampWise, e salva vagas do LinkedIn, Indeed e IrishJobs.

**Descrição:**

> O StampWise ajuda quem procura emprego na Irlanda a se candidatar mais rápido, sem perder a qualidade.
>
> Com a extensão:
>
> • Preenche o formulário por você: nome, e-mail, telefone, LinkedIn e cidade entram sozinhos nos sites de candidatura (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday e outros).
> • Anexa o CV e a carta em PDF que o StampWise fez para aquela vaga.
> • Captura vagas com um clique no LinkedIn, Indeed, IrishJobs, Jobs.ie, Publicjobs, Glassdoor e outros, e leva para o seu painel no StampWise.
>
> Você continua no controle:
>
> • A extensão nunca clica em Enviar. Você confere tudo e envia.
> • Perguntas sobre salário, data de início, visto, diversidade e consentimentos ficam em branco e destacadas para você responder.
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
Ajudar a pessoa a se candidatar a vagas de emprego: preencher formulários de candidatura com o perfil dela no StampWise e salvar vagas no painel do StampWise.

**Justificativa das permissões:**

| Permissão | Por quê |
|---|---|
| `storage` | Guardar no navegador o perfil da pessoa (nome, contato, links) e a candidatura que ela pediu para preencher, para usar quando o formulário abrir. |
| `activeTab` | Quando a pessoa clica em "Preencher" ou "Capturar vaga" no botão da extensão, ler e preencher só a aba aberta naquele momento. |
| `scripting` | Junto com `activeTab`, colocar o preenchimento na aba atual quando o site de vagas não está na lista fixa. |
| Acesso a sites (content scripts) | Os sites de candidatura e de vagas da lista (Greenhouse, Lever, LinkedIn Jobs, IrishJobs…) para mostrar o botão e preencher o formulário; o site do StampWise para receber o perfil e o CV que a pessoa escolheu enviar. |

**Código remoto:** Não. Todo o código está no pacote.

**Dados coletados (marque):**
- Informações de identificação pessoal (nome, e-mail, telefone): sim, guardadas só no navegador para preencher formulários a pedido da pessoa.
- Conteúdo do site (texto da vaga): sim, só quando a pessoa clica em "Capturar vaga", enviado para a conta dela no StampWise.

**Confirme:**
- Não vendo dados a terceiros.
- Não uso nem transfiro dados para fins que não sejam a finalidade única.
- Não uso dados para avaliar crédito ou conceder empréstimos.

**Política de privacidade:** https://lizebio.github.io/jobpilot-ireland/privacy.html
