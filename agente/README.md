# Agente MS Tech (WhatsApp + Instagram, 24h)

Responde sozinho quem chama a MS Tech no **WhatsApp** e no **Instagram**, pelas APIs oficiais da Meta.
O **Chatwoot** (grátis, instalado no seu servidor) junta os dois apps numa caixa só; este agente é o
"robô" dentro dele. Quando o cliente quer preço, quer contratar, pede uma pessoa ou o agente não sabe,
a conversa passa para você na caixa do Chatwoot, com um recado 🔥 explicando o motivo.

```
Cliente (WhatsApp/Instagram) → Meta → Chatwoot → este agente (Claude) → resposta
                                              ↘ passa para o Maurício quando precisa
```

O que ele sabe está em `conhecimento.md`. Edite esse arquivo para ensinar coisas novas.

## Passo a passo (no servidor da Oracle)

1. **Chatwoot** (precisa de uns 4 GB de RAM livres): siga o guia oficial "Docker" do Chatwoot.
   Crie um subdomínio `chat.mstechsolucoes.com.br` (registro A → IP do servidor) com https.
2. **Caixas de entrada no Chatwoot:**
   - WhatsApp → "WhatsApp Cloud" (precisa do app na Meta: ID do número, ID da conta e token permanente).
   - Instagram → conecte a conta **profissional** da MS Tech.
3. **Agent Bot:** em Configurações → Bots → Adicionar bot. URL do webhook:
   `http://IP-INTERNO:3005/webhook/` + o valor de `WEBHOOK_SEGREDO`. Copie o token de acesso do bot.
   Depois, em cada caixa de entrada → Bot → escolha esse bot.
4. **Este agente:**
   ```bash
   cd zapbot/agente
   cp config.example.json config.json && nano config.json   # endereço do Chatwoot, horário
   cp .env.example .env && nano .env                        # token do bot, chave do Claude, segredo
   chmod 600 .env
   pm2 start index.js --name agente --node-args="--env-file=.env" && pm2 save
   ```
   Teste: `curl localhost:3005/saude` deve responder `ok`.

## Regras do agente
- Nunca fala preço, prazo nem desconto: chama você.
- Só responde conversas que estão com o robô ("pendente"). Quando você assume (conversa "aberta"), ele para.
- Junta mensagens seguidas (espera 4 s) e responde uma vez só.
- Limite de 30 respostas por conversa; depois disso, passa para você.
- Se der qualquer erro (Claude fora do ar, por exemplo), passa a conversa para você em vez de ficar mudo.

Senhas e chaves ficam só no `.env` do servidor (já está no `.gitignore`), nunca no código nem no chat.
