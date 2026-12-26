#!/usr/bin/env bash
# Backup diário: banco do Chatwoot + anexos. Guarda os últimos 7 dias em /opt/atendimento/backups.
set -euo pipefail
cd /opt/atendimento/app/infra
DEST=/opt/atendimento/backups; mkdir -p "$DEST"; D=$(date +%F)
docker compose exec -T postgres pg_dump -U chatwoot chatwoot | gzip > "$DEST/banco-$D.sql.gz"
docker run --rm -v atendimento_storage:/s -v "$DEST":/b alpine tar czf "/b/anexos-$D.tgz" -C /s .
find "$DEST" -type f -mtime +7 -delete
echo "Backup $D ok"
