#!/usr/bin/env bash
# Instala o atendimento MS Tech num Ubuntu 24.04 novo (Contabo, Hostinger...).
# Uso (como root):  bash instalar.sh atendimento.mstechsolucoes.com.br
set -euo pipefail
DOMINIO="${1:?Informe o domínio. Ex.: bash instalar.sh atendimento.mstechsolucoes.com.br}"
BASE=/opt/atendimento

echo "== 1/6 Atualizando o sistema"
apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
apt-get install -y ca-certificates curl git openssl
[ -f /etc/iptables/rules.v4 ] || apt-get install -y ufw

echo "== 2/6 Firewall: só SSH, http e https"
if [ -f /etc/iptables/rules.v4 ]; then
  # Imagem da Oracle: já vem com iptables fechado (só SSH). Abre 80 e 443 sem usar ufw,
  # que na Oracle pode brigar com essas regras e trancar o SSH.
  for p in 80 443; do
    iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p tcp --dport $p -m state --state NEW -j ACCEPT
  done
  netfilter-persistent save
else
  ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp
  ufw --force enable
fi

echo "== 3/6 Docker"
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi

echo "== 4/6 Código"
mkdir -p "$BASE"
if [ -d "$BASE/app/.git" ]; then git -C "$BASE/app" pull; else git clone https://github.com/Mauricio777466/atendimento-mstech "$BASE/app"; fi
cd "$BASE/app/infra"

echo "== 5/6 Senhas (arquivo .env, só o root lê)"
if [ ! -f .env ]; then
  cat > .env <<CONF
DOMINIO=$DOMINIO
FRONTEND_URL=https://$DOMINIO
SECRET_KEY_BASE=$(openssl rand -hex 64)
POSTGRES_PASSWORD=$(openssl rand -hex 24)
REDIS_PASSWORD=$(openssl rand -hex 24)
ENABLE_ACCOUNT_SIGNUP=false
# --- robô (preencha depois de criar o bot no Chatwoot) ---
WEBHOOK_SEGREDO=$(openssl rand -hex 16)
CHATWOOT_BOT_TOKEN=
CHATWOOT_ACCOUNT_ID=1
ANTHROPIC_API_KEY=
CONF
  chmod 600 .env
fi
# o Chatwoot usa REDIS_PASSWORD; o agente e o banco leem do mesmo .env

echo "== 6/6 Subindo Chatwoot"
docker compose pull
docker compose up -d postgres redis
sleep 15
docker compose run --rm rails bundle exec rails db:chatwoot_prepare
docker compose up -d rails sidekiq caddy

# backup automático todo dia às 3h
chmod +x backup.sh
( crontab -l 2>/dev/null | grep -v backup.sh; echo "0 3 * * * $BASE/app/infra/backup.sh >> $BASE/backup.log 2>&1" ) | crontab -

echo
echo "Pronto! Abra https://$DOMINIO e crie a conta de administrador."
echo "Depois siga o README (infra/README.md) para ligar o WhatsApp, o Instagram e o robô."
