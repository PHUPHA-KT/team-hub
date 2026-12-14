#!/usr/bin/env bash
# Build with .env.production and publish dist/ to the gh-pages branch.
# GitHub Pages serves gh-pages via the built-in (legacy) Pages build.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then echo "Working tree not clean; commit first." >&2; exit 1; fi
npx vitest run
npm run build
SHA=$(git rev-parse --short HEAD)
OUT=$(mktemp -d)
cp -r dist/. "$OUT"
touch "$OUT/.nojekyll"
cp "$OUT/index.html" "$OUT/404.html"
cd "$OUT"
git init -q -b gh-pages
git config user.name "$(git -C "$OLDPWD" config user.name)"
git config user.email "$(git -C "$OLDPWD" config user.email)"
git add -A
git commit -qm "Deploy $SHA"
git push -q -f "$(git -C "$OLDPWD" remote get-url origin)" gh-pages
echo "Deployed $SHA -> gh-pages"
