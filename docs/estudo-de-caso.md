# Estudo de caso — JobPilot Ireland

Documento de produto: para quem é, contra o que compete, o que cobrar e por que a interface é do jeito que é.

## 1. Quem compra

| Persona | Situação | O que trava | O que paga por |
|---|---|---|---|
| **Estudante Stamp 2** (maioria dos brasileiros recém-chegados) | Inglês em evolução, precisa de part-time (20h/sem) rápido: hospitality, retail, cleaning, customer service | Não sabe o "padrão irlandês" de CV, manda o mesmo CV para tudo, não acompanha nada | Conseguir o primeiro emprego antes do dinheiro acabar |
| **Graduado Stamp 1G / profissional** | Quer sair do part-time e entrar na área (TI, finanças, customer success, saúde) | Precisa de 50–150 candidaturas; cada CV adaptado leva 30–60 min | Tempo, e saber o que está funcionando |
| **Stamp 4 / EU** | Troca de emprego com calma | Organização e qualidade | Conveniência |

Traço comum: **leigos em tecnologia e em recrutamento**, muitos usando só o celular, lendo em português e escrevendo o CV em inglês. A busca de emprego é **temporária** (semanas ou meses), então assinatura longa assusta; passe de curto prazo vende melhor.

## 2. O que já existe (e a brecha)

| Tipo | Exemplos | O que fazem bem | Onde falham para este público |
|---|---|---|---|
| Rastreadores de candidaturas | Teal, Huntr | Kanban, extensão que salva vagas | Em inglês, genéricos (EUA), não entendem visto irlandês |
| Otimizadores de CV | Jobscan, Rezi, Kickresume | Comparação de palavras-chave com a vaga (ATS) | Cobram por análise, não acompanham a candidatura depois |
| "Auto-apply" em massa | LazyApply e similares | Volume | Contas do LinkedIn suspensas, candidaturas genéricas que recrutador ignora, reputação ruim |
| Autofill | Simplify | Preenche formulários | Não adapta o conteúdo do CV |
| Grupos de Facebook/WhatsApp | "Brasileiros em Dublin" | Vagas e dicas locais | Caótico, sem método |

**Brecha:** ninguém junta *perfil completo (inclusive o que não está no CV) → CV irlandês adaptado por vaga → envio → acompanhamento → follow-up → entrevista*, **em português, com as regras de visto da Irlanda**, num app que um leigo usa pelo celular.

## 3. Padrões que funcionam nos melhores apps (e o que copiamos)

- **Duolingo / Headspace — um próximo passo por vez.** O painel mostra *uma* ação recomendada ("Envie as 2 candidaturas prontas"), não 12 gráficos.
- **Notion / Linear — onboarding com valor em 60 segundos.** Primeiro uso: enviar o CV em PDF (ou usar o exemplo) e ver um CV adaptado antes de qualquer formulário.
- **Jobscan — cota grátis que mostra o valor e cria o desejo.** Grátis com algumas candidaturas completas; o limite aparece *depois* de a pessoa ver o resultado.
- **Teal / Huntr — o rastreador grátis prende.** Os dados (candidaturas, histórico, painel) ficam no app; quanto mais a pessoa usa, mais caro é sair.
- **Stripe / Vercel — interface com personalidade, sem cara de template.** Tipografia forte, cor com significado, poucos elementos por tela.

## 4. Modelo de cobrança

Avaliamos três modelos:

1. **Tudo pago desde o início** (o que havia): a pessoa não vê valor antes de pagar → conversão baixa em público sensível a preço.
2. **Uso único completo e depois bloqueio total:** mostra o valor, mas quem não paga perde o acesso aos próprios dados → gera raiva e reclamação em grupo de Facebook (o canal de venda mais forte desse público).
3. **Freemium com teste do Pro (escolhido):**
   - **Grátis para sempre:** perfil mestre, busca de vagas, rastreador (kanban) ilimitado, painel, registrar candidaturas feitas por fora, backup/exportação.
   - **Teste do Pro incluído:** as **3 primeiras candidaturas completas** (`FREE_CREDITS`) usam *todos* os recursos: CV adaptado, carta, preparação de entrevista, follow-up.
   - **Pro:** candidaturas completas ilimitadas, preparação em lote, IA, entrevista e follow-up em todas.

   Por que converte: o usuário sente o "uau" (CV pronto em 10 s) três vezes, cria hábito, e no 4º CV o bloqueio aparece exatamente quando ele quer mais. Como o rastreador continua grátis, ele **não vai embora** e a oferta continua visível.

**Preço sugerido:** €9,90/mês (menos que 1 hora de trabalho no salário mínimo irlandês), com a mensagem "um mês costuma bastar para a primeira entrevista". Opcional: passe de 3 meses no Stripe por €24,90.

**Gatilhos de conversão já implementados:** medidor "2 de 3 candidaturas completas usadas" sempre visível; modal de upgrade no momento do bloqueio, com o que a pessoa já conseguiu ("você já preparou 3 CVs"); preços na página inicial; botão de pagamento com e-mail pré-preenchido; liberação automática pelo webhook.

## 5. Princípios de interface (para leigos)

1. **Linguagem simples, sem jargão.** "Kanban" virou "Minhas candidaturas"; "ghosting" virou "Sem resposta"; status em palavras do dia a dia ("Em contato", "Não passou").
2. **Um próximo passo sempre visível**: card "Seu próximo passo" no painel + lista de 5 etapas com progresso.
3. **Salvamento automático.** Ninguém perde o perfil por esquecer de clicar em "Salvar".
4. **Força do perfil (0–100%)** com dicas concretas ("adicione números aos resultados").
5. **Assistente de primeiro uso** em 3 telas: CV → visto e cargos → primeira busca.
6. **Celular primeiro:** barra de navegação inferior, candidaturas em lista no celular e kanban no computador.
7. **Explica antes de pedir.** Cada tela tem uma frase dizendo para que serve.

## 6. Identidade visual

- **Papel e tinta:** fundo creme (#F4F1EA), texto quase preto, cartões claros com borda fina. Foge do "SaaS azul/roxo com gradiente" que denuncia template de IA.
- **Verde-musgo irlandês** (#1F5C3E) como cor de ação, **laranja-sinal** (#E8582B) só para urgência e **dourado** (#E9B949) para o Pro.
- **Tipografia:** Bricolage Grotesque (títulos e números, com personalidade), Instrument Serif itálico (destaques editoriais), Geist (texto) e Geist Mono (rótulos). Hospedadas no próprio site: sem Google Fonts, sem problema de GDPR.
- **Ícones em linha** desenhados no próprio código, no lugar de emojis.

## 7. Como medir

- Ativação: % que prepara o 1º CV no primeiro dia (meta 60%).
- Conversão: % de contas grátis que assinam em 14 dias (meta 5–8%).
- Retenção: candidaturas enviadas por usuário por semana.
- O painel Admin mostra cadastros, quem tem Pro, candidaturas preparadas e enviadas por usuário.

## 8. Divulgação (canais baratos)

1. Grupos de Facebook/WhatsApp de brasileiros na Irlanda: post "antes e depois" do CV adaptado (print do app).
2. Instagram/TikTok: vídeo de 30 s "fiz 10 candidaturas sob medida no intervalo do almoço".
3. Parcerias com escolas de inglês e agências de intercâmbio (cupom no Stripe).
4. Indicação: 1 mês grátis para quem indicar (cupom manual do Stripe no início).
