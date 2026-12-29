# This repository's own checks for the agents-assemble gate (`npm run check:task`), sourced after its generic checks.
# shellcheck shell=bash disable=SC2154

# Sensitive paths (the one list; .claude/repo-profile.md points here), named on the gate's TIER-REASONS line.
for p in "${changed[@]}"; do
  case "$p" in
    prisma/* | app/api/* | lib/storage.ts | lib/db.ts | lib/trip.ts | lib/join.ts | lib/sharedTrip.ts | lib/balances.ts | lib/membership.ts | lib/sharedExpenses.ts | lib/tripAccess.ts | lib/tripApi.ts | lib/tripErrors.ts | lib/tripLedger.ts | lib/tripLock.ts | package.json | prisma.config.ts) high_paths+=("$p") ;;
  esac
done

# A merged migration may already have run on the real database, so an edit to it would never be applied.
edited="$(git diff --name-only --no-renames --diff-filter=MDT "origin/${AA_BASE_BRANCH:-master}" -- 'prisma/migrations/*.sql')"
if [ -n "$edited" ]; then
  while IFS= read -r f; do fail MIGRATION "$f is already merged; add a new migration instead"; done <<< "$edited"
else
  pass MIGRATION "no merged migration was changed"
fi
