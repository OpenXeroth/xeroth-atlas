#!/usr/bin/env bash
set -euo pipefail
repo=$(git rev-parse --show-toplevel)
cd "$repo/site"
npm ci --include=dev
npm test
release=$(mktemp -d)
configs=$(mktemp -d)
trap 'rm -rf "$release" "$configs"' EXIT
for target in worker owner-rehearsal sepolia-worker; do
  node --input-type=module - "$target" "$configs" <<'JS'
import fs from 'node:fs';
import path from 'node:path';
const [target, dir] = process.argv.slice(2);
const {compatibility_date} = JSON.parse(fs.readFileSync('wrangler.json'));
fs.writeFileSync(path.join(dir,target+'.json'),JSON.stringify({
  name:'atlas-release-build',main:path.resolve(target+'.mjs'),compatibility_date
}));
JS
  node_modules/.bin/wrangler deploy --config "$configs/$target.json" --dry-run --outdir "$release/$target"
done
cp -R assets "$release/assets"
cd "$release"
printf '%s\n' "$ATLAS_TAG" > tag
printf '%s\n' "$ATLAS_COMMIT" > commit
printf '%s\n' "$ATLAS_BUILD_ID" > cloud-build
find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > "$configs/files.sha256"
cp "$configs/files.sha256" .
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -czf /workspace/release.tar.gz .
cd /workspace
sha256sum release.tar.gz > release.sha256
