#!/usr/bin/env bash
# One-shot deploy for Port Flow on infra-01.
# Works whether run as root or as the deploy user.
#
# Build à côté, bascule ensuite :
#   - la prod sert .next-a ou .next-b (nommé dans .next-active ; .next avant
#     le premier déploiement de ce type) ;
#   - le build va dans l'autre dossier ; s'il échoue, le site n'est pas touché ;
#   - après la bascule, si le site ne répond pas, retour au build précédent.
#
# Usage:
#   bash scripts/deploy.sh              # pull, build, bascule
#   bash scripts/deploy.sh --no-pull    # rebuild sans git pull
#   bash scripts/deploy.sh --rollback   # ressert le build précédent
#
# La dernière ligne du log dit toujours le résultat : "Deployed at ...",
# "Rolled back ..." ou "Deploy FAILED ...". Une migration de base ne se défait
# pas.
#
# Failure modes this script handles (each one has bitten us):
#   * git "dubious ownership" when running as root over a deploy-owned repo
#   * build dirs left root-owned by a prior root-run build: EACCES on unlink
#   * pm2 reload <name> NOT re-reading ecosystem.config.js
#   * a failed build (Google Fonts down) leaving a half-empty .next in service
#   * npm ci wiping node_modules under the running process for nothing

set -Eeuo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
APP=port-flow-web
DEPLOY_USER=deploy
ECOSYSTEM="$REPO/ecosystem.config.js"
ACTIVE_FILE="$REPO/.next-active"
PREVIOUS_FILE="$REPO/.next-previous"
BASE_URL="${BASE_URL:-http://localhost:3000}"
HEALTH_WAIT_S="${HEALTH_WAIT_S:-240}"
MODE="${1:-}"
cd "$REPO"

log() { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }
ok()  { printf "\033[1;32m✓ %s\033[0m\n" "$*"; }
warn(){ printf "\033[1;33m⚠ %s\033[0m\n" "$*"; }

STEP="start"
failed() {
  trap - ERR
  printf "\n\033[1;31m✗ Deploy FAILED at step '%s' (%s)\033[0m\n" "$STEP" "$(date -u +%FT%TZ)"
  exit 1
}
trap failed ERR

# Un seul déploiement à la fois. Le verrou n'est pas transmis à pm2 (9>&-).
STEP="lock (another deploy is running)"
exec 9>"/tmp/portflow-deploy.$(id -u).lock"
flock -n 9 || failed

CURRENT_USER="$(id -un)"
log "Running as: $CURRENT_USER (target deploy user: $DEPLOY_USER)"
RUN=()
STEP="ownership"
if [[ "$CURRENT_USER" == "root" ]]; then
  git config --global --add safe.directory "$REPO" >/dev/null
  chown -R "$DEPLOY_USER":"$DEPLOY_USER" "$REPO"/.next* "$REPO/.git" 2>/dev/null || true
  RUN=(sudo -u "$DEPLOY_USER")
fi
as_deploy() { "${RUN[@]}" "$@" 9>&-; }

active() {
  if [[ -s "$ACTIVE_FILE" ]]; then tr -d '[:space:]' < "$ACTIVE_FILE"; else printf '.next'; fi
}

# Écriture atomique : jamais de pointeur à moitié écrit.
write_file() {
  as_deploy bash -c 'printf "%s\n" "$1" > "$2.tmp" && mv "$2.tmp" "$2"' _ "$1" "$2"
}

reload() { pm2 startOrReload "$ECOSYSTEM" --update-env 9>&-; }

# La santé seule ne suffit pas : l'ancien processus pourrait encore répondre.
# On demande aussi un fichier statique propre au build servi.
healthy() {
  local dir="$1" own end
  own="$(cat "$REPO/$dir/BUILD_ID")/_buildManifest.js" || return 1
  end=$((SECONDS + HEALTH_WAIT_S))
  while (( SECONDS < end )); do
    if curl -sf -m 15 -o /dev/null "$BASE_URL/api/health" &&
      curl -sf -m 15 -o /dev/null "$BASE_URL/_next/static/$own" &&
      curl -sf -m 30 -o /dev/null "$BASE_URL/"; then
      return 0
    fi
    sleep 3
  done
  return 1
}

if [[ "$MODE" == "--rollback" ]]; then
  STEP="rollback"
  CUR="$(active)"
  PREV="$(cat "$PREVIOUS_FILE" 2>/dev/null || true)"
  if [[ -z "$PREV" || ! -f "$REPO/$PREV/BUILD_ID" ]]; then
    warn "No previous build on disk"
    failed
  fi
  write_file "$PREV" "$ACTIVE_FILE"
  write_file "$CUR" "$PREVIOUS_FILE"
  reload
  pm2 save >/dev/null
  healthy "$PREV" || failed
  ok "Rolled back to $PREV at $(date -u +%FT%TZ)"
  exit 0
fi

STEP="setup"
if [[ ! -f "$REPO/.env.local" ]]; then
  log "No .env.local — running setup wizard"
  as_deploy npm run setup
fi

# Un fichier suivi qui n'appartient pas à l'utilisateur de déploiement fait
# échouer git pull à mi-chemin (03/12/2026) : on le rend, ou on s'arrête avant.
STEP="file ownership"
if [[ "$CURRENT_USER" != "root" ]]; then
  # `|| true` : sous pipefail, un find qui bute sur un fichier absent ou un
  # head qui coupe le tube ne doit pas passer pour un problème de droits.
  foreign="$(git ls-files -z | xargs -0 -r find 2>/dev/null ! -user "$CURRENT_USER" -print | head -n 20 || true)"
  foreign+="$(find src migrations scripts public -type d ! -user "$CURRENT_USER" -print 2>/dev/null | head -n 20 || true)"
  if [[ -n "$foreign" ]]; then
    if sudo -n true 2>/dev/null; then
      log "Giving back files owned by another user"
      sudo -n chown -R "$CURRENT_USER":"$CURRENT_USER" src migrations scripts public docs tests 2>/dev/null || true
    else
      warn "Files not owned by $CURRENT_USER:"; printf '%s
' "$foreign"
      failed
    fi
  fi
fi

if [[ "$MODE" != "--no-pull" ]]; then
  STEP="git pull"
  log "Pulling latest"
  as_deploy git -C "$REPO" fetch --tags --prune
  as_deploy git -C "$REPO" pull --ff-only
fi

STEP="npm ci"
LOCK_SHA="$({ sha256sum < package-lock.json; node -v; } | sha256sum | cut -d' ' -f1)"
STAMP="$REPO/node_modules/.portflow-lock"
if [[ "$(cat "$STAMP" 2>/dev/null || true)" == "$LOCK_SHA" ]]; then
  log "Dependencies unchanged: npm ci skipped"
else
  log "Installing dependencies (npm ci)"
  as_deploy npm ci --no-audit --no-fund
  write_file "$LOCK_SHA" "$STAMP"
fi

CUR="$(active)"
if [[ "$CUR" == ".next-a" ]]; then NEXT=.next-b; else NEXT=.next-a; fi

STEP="build"
log "Building into $NEXT (site keeps serving $CUR)"
# Les types générés des autres builds ne servent pas à l'exécution, mais
# feraient échouer la vérification si une page a été supprimée depuis.
as_deploy rm -rf "$NEXT" .next/types .next/dev .next-a/types .next-b/types
# Si ce build a déjà servi, il n'existe plus : pas de retour vers lui.
if [[ "$(cat "$PREVIOUS_FILE" 2>/dev/null || true)" == "$NEXT" ]]; then as_deploy rm -f "$PREVIOUS_FILE"; fi
as_deploy env NODE_ENV=production NEXT_DIST_DIR="$NEXT" npm run build

STEP="build check"
for f in BUILD_ID server/pages/500.html server/app-paths-manifest.json; do
  if [[ ! -s "$REPO/$NEXT/$f" ]]; then
    warn "missing $NEXT/$f"
    failed
  fi
done

# Cloudflare et les onglets ouverts gardent des pages du build précédent, qui
# demandent ses fichiers. On les garde quelques jours dans le nouveau (avant le
# démarrage : Next dresse la liste des fichiers statiques à ce moment-là).
STEP="keep previous static files"
keep_static() {
  local from="$1" to="$2" f src
  (cd "$to/static" && find . -type f -printf '%P\n' | sort) > "$to/static-own.txt"
  [[ -d "$from/static" ]] || return 0
  while IFS= read -r f; do
    [[ -e "$to/static/$f" ]] && continue
    src="$from/static/$f"
    mkdir -p "$(dirname "$to/static/$f")"
    if [[ ! -f "$from/static-own.txt" ]] || grep -qxF -- "$f" "$from/static-own.txt"; then
      cp "$src" "$to/static/$f"      # du build remplacé : datés de maintenant
    elif [[ -n "$(find "$src" -mtime -7)" ]]; then
      cp -p "$src" "$to/static/$f"   # plus anciens : gardés une semaine
    fi
  done < <(cd "$from/static" && find . -type f -printf '%P\n')
}
as_deploy bash -c "set -e; $(declare -f keep_static); keep_static \"\$1\" \"\$2\"" _ "$REPO/$CUR" "$REPO/$NEXT"

STEP="switch"
log "Switching $CUR -> $NEXT"
write_file "$CUR" "$PREVIOUS_FILE"
write_file "$NEXT" "$ACTIVE_FILE"
reload || true

STEP="health check"
log "Health check"
if ! healthy "$NEXT"; then
  warn "The new build does not answer: going back to $CUR"
  write_file "$CUR" "$ACTIVE_FILE"
  as_deploy rm -f "$PREVIOUS_FILE"
  reload || true
  pm2 save >/dev/null || true
  STEP="health check (site back on $CUR)"
  healthy "$CUR" || STEP="health check (and $CUR does not answer either)"
  failed
fi
pm2 save >/dev/null || true
ok "Health, home page and static files answer"

log "Status after deploy"
pm2 show "$APP" 2>/dev/null | grep -E 'status|uptime|restarts|unstable' || true

echo
ok "Deployed at $(date -u +%FT%TZ)"
