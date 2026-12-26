# Servidor de atendimento (teste) — Chatwoot + robô MS Tech

Um comando instala tudo num **Ubuntu 24.04** novo: Docker, Chatwoot, https automático (Caddy),
firewall (só SSH, 80 e 443) e backup diário às 3h (últimos 7 dias em `/opt/atendimento/backups`).

## 0. Subdomínio (no registro.br) — não mexe no site nem no e-mail
Painel do registro.br → domínio **mstechsolucoes.com.br** → **Configurar zona DNS** → **Nova entrada**:

| Tipo | Nome | Dados |
|---|---|---|
| A | `atendimento` | IP da VPS |

Clique em **Adicionar** e depois em **Salvar alterações**. As outras linhas (site, www, painel, previa…)
ficam como estão. Espere alguns minutos até `atendimento.mstechsolucoes.com.br` apontar para a VPS.

## 1. Instalar (na VPS, como root)
```bash
apt-get update && apt-get install -y git
git clone https://github.com/Mauricio777466/atendimento-mstech /opt/atendimento/app
bash /opt/atendimento/app/infra/instalar.sh atendimento.mstechsolucoes.com.br
```

## 2. Primeiro acesso
Abra `https://atendimento.mstechsolucoes.com.br` e crie a conta de administrador.

## 3. Canais (primeiro com um NÚMERO DE TESTE)
- **WhatsApp:** Caixas de entrada → Adicionar → WhatsApp → WhatsApp Cloud (dados do app na Meta).
- **Instagram:** Caixas de entrada → Adicionar → Instagram (conta profissional da MS Tech).

## 4. Ligar o robô
1. Configurações → Bots → **Adicionar bot**. URL do webhook:
   `https://atendimento.mstechsolucoes.com.br/robo/webhook/` + o valor de `WEBHOOK_SEGREDO`
   (veja com `grep WEBHOOK /opt/atendimento/app/infra/.env`).
2. Copie o **token** do bot. Na VPS: `nano /opt/atendimento/app/infra/.env` e preencha
   `CHATWOOT_BOT_TOKEN` e `ANTHROPIC_API_KEY`.
3. Suba o robô:
   ```bash
   cd /opt/atendimento/app/infra && docker compose --profile robo up -d --build agente
   ```
4. Em cada caixa de entrada → **Bot** → escolha o bot. Mande "oi" do número de teste.

## Dia a dia
- Atualizar: `cd /opt/atendimento/app && git pull && cd infra && docker compose pull && docker compose --profile robo up -d --build`
- Ver o robô: `docker compose logs -f agente`
- Backup manual: `./backup.sh` · arquivos em `/opt/atendimento/backups`
- **Crescer depois:** é só trocar a VPS por um plano maior na Contabo; nada aqui muda.
  Para guardar backup fora do servidor, copie a pasta de backups para outro lugar (ex.: Google Drive).
