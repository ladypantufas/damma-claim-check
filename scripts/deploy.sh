#!/usr/bin/env bash
# Publishes the live site (Vercel, production) from this folder, only if it is safe:
#   npm run deploy            checks, tests, then publishes
#   npm run deploy -- --check checks and tests only, publishes nothing
# Until the GitHub repo is connected to the Vercel project, this is how the site is updated.
# The Vercel CLI uploads this folder as it is, so the checks make sure it equals origin/main.

set -euo pipefail
cd "$(dirname "$0")/.."

SCOPE="damma2"           # Vercel team "Damma"
SITE="https://damma-claim-check.vercel.app"
CHECK_ONLY=false
[[ "${1:-}" == "--check" ]] && CHECK_ONLY=true

fail() { echo "STOP: $1" >&2; exit 1; }
step() { echo "== $1"; }

step "Vercel project linked to this folder"
[[ -f .vercel/project.json ]] || fail "this folder is not linked to Vercel. Run: npx vercel link --scope $SCOPE --project damma-claim-check"
[[ -f .vercelignore ]] || fail ".vercelignore is missing: local data and .env files could be uploaded."

step "On main, up to date with GitHub, nothing uncommitted"
branch=$(git rev-parse --abbrev-ref HEAD)
[[ "$branch" == "main" ]] || fail "you are on '$branch'. Run: git switch main"
git fetch -q origin main
[[ -z "$(git status --porcelain)" ]] || { git status --short >&2; fail "there are uncommitted or untracked files (listed above). They would go live."; }
local_sha=$(git rev-parse HEAD)
remote_sha=$(git rev-parse origin/main)
if [[ "$local_sha" != "$remote_sha" ]]; then
  if git merge-base --is-ancestor HEAD origin/main; then
    fail "main is behind GitHub. Run: git pull"
  else
    fail "local main has commits that are not on GitHub. Push them through a pull request first."
  fi
fi
echo "   main = origin/main = $(git log --oneline -1)"

step "Dependencies match package-lock.json"
npm ci --silent

step "Tests"
npm test --silent >/tmp/damma-deploy-tests.log 2>&1 || { tail -30 /tmp/damma-deploy-tests.log >&2; fail "tests failed (above)."; }
grep -E '^ℹ (tests|pass|fail)' /tmp/damma-deploy-tests.log | sed 's/^/   /'

if $CHECK_ONLY; then
  echo "OK: ready to publish (nothing published: --check)."
  exit 0
fi

step "Publishing $(git rev-parse --short HEAD) to production"
npx vercel --prod --yes --scope "$SCOPE" >/tmp/damma-deploy-vercel.log 2>&1 || { tail -30 /tmp/damma-deploy-vercel.log >&2; fail "Vercel deploy failed (above)."; }

step "Site answers"
for p in / /check /post /verify; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE$p")
  echo "   $p $code"
  [[ "$code" == "200" ]] || fail "$SITE$p answered $code."
done
echo "OK: $SITE is on $(git rev-parse --short HEAD)."
