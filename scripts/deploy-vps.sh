#!/usr/bin/env bash
set -euo pipefail

target=${DEPLOY_SSH:-root@mimatricula.cl}
cd "$(dirname "$0")/.."

commit=$(git rev-parse HEAD)
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Antes de desplegar, confirma los cambios con git commit y súbelos con git push." >&2
  exit 1
fi

pnpm install --frozen-lockfile
pnpm exec ng build --base-href / --output-hashing=all
pnpm exec tsc -p tsconfig.api.json

if [[ "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain)" ]]; then
  echo "El checkout cambió durante la compilación. Vuelve a ejecutar el despliegue." >&2
  exit 1
fi

stage=$(ssh "$target" 'mktemp -d /home/repositories/enrollment-system/.deploy.XXXXXXXX')
if [[ ! "$stage" =~ ^/home/repositories/enrollment-system/\.deploy\.[a-zA-Z0-9]+$ ]]; then
  echo "El VPS devolvió una ruta temporal inesperada." >&2
  exit 1
fi
cleanup() {
  ssh "$target" "test -e '$stage/previous' || rm -rf -- '$stage'" || true
}
trap cleanup EXIT

rsync -rlt ./dist ./pnpm-lock.yaml "$target:$stage/"
ssh "$target" bash -s -- "$stage" <<'REMOTE'
set -euo pipefail
stage=$1
cd /home/repositories/enrollment-system

exec 9>.deploy.lock
flock 9
if ! cmp -s pnpm-lock.yaml "$stage/pnpm-lock.yaml" || [[ ! -d node_modules ]]; then
  echo "Las dependencias del VPS requieren actualización. Sigue el paso de dependencias en DEPLOY.md." >&2
  exit 1
fi
test -f "$stage/dist/web/browser/index.html"
test -f "$stage/dist/api/api/main.js"
test -d dist
chmod -R a+rX "$stage/dist"

ready() {
  local response
  for attempt in {1..15}; do
    if curl --max-time 2 -fsS http://127.0.0.1:3100/ -o /dev/null &&
       response=$(curl --max-time 2 -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/api/me) &&
       [[ "$response" == 401 ]]; then
      return 0
    fi
    sleep 1
  done
  return 1
}

mv -- dist "$stage/previous"
if mv -- "$stage/dist" dist; then
  if systemctl restart matriculas && ready; then
    rm -rf -- "$stage/previous"
    echo "Despliegue verificado en el puerto 3100."
    exit 0
  fi
  mv -- dist "$stage/failed"
fi

mv -- "$stage/previous" dist
systemctl restart matriculas
echo "El despliegue falló y se restauró la compilación anterior. Revisa journalctl -u matriculas." >&2
exit 1
REMOTE
