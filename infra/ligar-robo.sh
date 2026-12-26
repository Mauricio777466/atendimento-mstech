#!/usr/bin/env bash
# Cria o robô (Agent Bot) dentro do Chatwoot, guarda o token no .env e liga o robô.
# Uso: bash /opt/atendimento/app/infra/ligar-robo.sh   (rode depois de criar sua conta no Chatwoot)
set -e
cd "$(dirname "$0")"
DOMINIO=$(grep '^DOMINIO=' .env | cut -d= -f2)
SEGREDO=$(grep '^WEBHOOK_SEGREDO=' .env | cut -d= -f2)
URL="https://$DOMINIO/robo/webhook/$SEGREDO"
echo "== Criando o robô no Chatwoot"
TOKEN=$(docker compose exec -T -e URL="$URL" rails bundle exec rails runner '
b = AgentBot.find_or_initialize_by(name: "Assistente MS Tech", account_id: Account.first.id)
b.outgoing_url = ENV["URL"]
b.description = "Robô de atendimento da MS Tech"
b.save!
puts "TOKEN=" + b.access_token.token' 2>/dev/null | grep '^TOKEN=' | cut -d= -f2 | tr -d '\r')
[ -n "$TOKEN" ] || { echo "ERRO: não consegui criar o robô. Você já criou sua conta no Chatwoot?"; exit 1; }
sed -i "s|^CHATWOOT_BOT_TOKEN=.*|CHATWOOT_BOT_TOKEN=$TOKEN|" .env
echo "== Ligando o robô"
docker compose --profile robo up -d --build agente
sleep 8
docker compose logs --tail 5 agente
echo
echo "PRONTO: robô 'Assistente MS Tech' criado e ligado (token guardado no .env, não aparece aqui)."
echo "Agora, no Chatwoot: Configurações > Caixas de entrada > (sua caixa) > Bot > escolha 'Assistente MS Tech'."
