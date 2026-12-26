#!/usr/bin/env bash
# Liga o app da Meta (Facebook + Instagram) ao Chatwoot.
# Uso: bash /opt/atendimento/app/infra/meta.sh
# Pede o ID do app e a Chave secreta (a chave não aparece na tela nem fica no histórico).
set -e
cd "$(dirname "$0")"
DOMINIO=$(grep '^DOMINIO=' .env | cut -d= -f2)
read -rp "ID do app da Meta (só números): " APPID
read -rsp "Chave secreta do app (cole com botão direito e Enter, não aparece): " SECRET; echo
[[ "$APPID" =~ ^[0-9]{8,20}$ ]] || { echo "ID inválido"; exit 1; }
[ ${#SECRET} -ge 20 ] || { echo "Chave secreta parece incompleta"; exit 1; }
definir() { grep -q "^$1=" .env && sed -i "s|^$1=.*|$1=$2|" .env || echo "$1=$2" >> .env; }
definir FB_APP_ID "$APPID"
definir FB_APP_SECRET "$SECRET"
grep -q '^FB_VERIFY_TOKEN=.\+' .env || definir FB_VERIFY_TOKEN "mstech-$(openssl rand -hex 8)"
grep -q '^IG_VERIFY_TOKEN=.\+' .env || definir IG_VERIFY_TOKEN "mstech-$(openssl rand -hex 8)"
definir FACEBOOK_API_VERSION v22.0
definir ENABLE_MESSENGER_CHANNEL_HUMAN_AGENT true
echo "== Reiniciando o Chatwoot (1 minuto)"
docker compose up -d rails sidekiq >/dev/null
echo
echo "PRONTO. Use estes dados no painel da Meta (developers.facebook.com):"
echo
echo "  MESSENGER > Webhooks"
echo "    URL de retorno:        https://$DOMINIO/bot"
echo "    Token de verificação:  $(grep '^FB_VERIFY_TOKEN=' .env | cut -d= -f2)"
echo
echo "  WEBHOOKS > Instagram"
echo "    URL de retorno:        https://$DOMINIO/webhooks/instagram"
echo "    Token de verificação:  $(grep '^IG_VERIFY_TOKEN=' .env | cut -d= -f2)"
echo
echo "  CONFIGURAÇÕES DO APP > Básico"
echo "    Domínios do app:       $DOMINIO"
