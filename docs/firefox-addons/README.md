# Publicar a extensão no Firefox (computador e Android)

É assim que o envio em 1 clique chega ao celular Android: o Chrome do Android não aceita extensões, mas o Firefox do
Android aceita. A loja da Mozilla (addons.mozilla.org, "AMO") é **grátis**.

## Passo a passo

1. Crie a conta em https://addons.mozilla.org/developers/ (grátis) e aceite o acordo de distribuição.
2. Baixe o pacote: https://lizebio.github.io/jobpilot-ireland/stampwise-firefox.zip (o build do site gera a cada
   publicação; ou rode `node scripts/zip-extension.mjs --firefox stampwise-firefox.zip`).
3. Em **Submit a New Add-on**, escolha **On this site** (listada na loja) e envie o zip.
4. Em **Compatibility**, marque **Firefox** e **Firefox for Android**.
5. Quando pedir o código-fonte: não precisa. O pacote não é minificado nem gerado por ferramenta; é o próprio código.
6. Preencha a página da loja com os textos de `docs/chrome-web-store/README.md` (mesmo nome, resumo e descrição).
   Categoria: *Shopping* ou *Other*. Política de privacidade: https://lizebio.github.io/jobpilot-ireland/privacy.html
7. Envie para revisão. A revisão automática sai em minutos; a humana pode levar alguns dias.
8. Quando estiver publicada, coloque o link da página da extensão em `public/site-config.js`, no campo
   `firefoxAddonUrl`. A partir daí:
   - a Ajuda mostra, no Android, o cartão **“Envio em 1 clique no Android”** com os 3 passos;
   - a página inicial diz que o envio automático também funciona no Android pelo Firefox.

Ao publicar uma versão nova, aumente `version` em `extension/manifest.json` (a mesma versão vale para Chrome e Firefox).

## O que já está pronto no pacote

- `browser_specific_settings.gecko.id`: `stampwise@lizebio.github.io` (não mude depois de publicar).
- Versão mínima: Firefox 140 no computador e 142 no Android (as que aceitam a declaração de dados abaixo).
- `data_collection_permissions` declarado: **informações de identificação pessoal** (nome, e-mail, telefone, guardados
  só no navegador para preencher formulários) e **conteúdo de sites** (texto da vaga, só quando a pessoa toca em
  “Capturar vaga”). Nada vai para servidor do StampWise na versão do navegador.
- Sem janelas no Android: a fila abre cada formulário numa aba, na frente, um por vez (a pessoa vê o envio).
- `web-ext lint` (ferramenta oficial da Mozilla): 0 erros. Os 3 avisos de `innerHTML` são de texto montado pela
  própria extensão, sempre escapado.

## No celular, a pessoa faz

1. Instala o Firefox pela Play Store.
2. Abre a página da extensão no Firefox e toca em **Adicionar ao Firefox**.
3. Abre o StampWise no Firefox. Na versão do navegador, leva os dados do Chrome para o Firefox com
   **Ajuda › Levar meus dados** (arquivo trancado com código, não passa por servidor).
4. Na primeira vez em cada site de candidatura, o Firefox pergunta se a extensão pode acessar o site: toca em
   **Permitir**.

## iPhone

O Safari do iPhone só aceita extensão publicada na App Store, com a conta de desenvolvedor da Apple (US$ 99 por ano)
e um app para Mac. Até lá, no iPhone a pessoa envia pelo site da empresa com as respostas prontas para copiar
(Candidaturas › Candidatar pelo celular).
