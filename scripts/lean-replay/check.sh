#!/usr/bin/env bash
# Run from a shared filesystem visible to the Docker daemon (Cloud Build uses /workspace).
set -euo pipefail
if [[ $# != 4 ]]; then
  echo "Usage: check.sh IMAGE@sha256:DIGEST FULL_THEOREM FIXED_CHALLENGE.lean SOLUTION.lean" >&2
  exit 2
fi
image=$1
target=$2
[[ $image =~ ^[a-zA-Z0-9._:/-]+@sha256:[a-f0-9]{64}$ && $target =~ ^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$ ]] || exit 2
stage=$(mktemp -d "$PWD/.atlas-proof.XXXXXXXX")
chmod 755 "$stage"
name="atlas-proof-${stage##*.}"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf -- "$stage"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
for src in "$3" "$4"; do
  [[ -f "$src" && $(wc -c < "$src") -le 2097152 ]] || exit 2
done
cp -- "$3" "$stage/challenge.lean"
cp -- "$4" "$stage/solution.lean"
chmod 444 "$stage/"*.lean
locked=(--rm --name "$name" --network none --user 65534:65534 --read-only --cap-drop ALL
  --security-opt no-new-privileges --pids-limit 128 --memory 3g --cpus 2
  --ulimit fsize=134217728:134217728 --tmpfs /tmp:rw,mode=1777,size=512m)
hash() { sha256sum "$1" | cut -d' ' -f1; }
# Each producer sees one source file. Its only output consumed by the judge is a Lean export.
# The pinned Lake comparator also expects these builtins in a precomputed export.
builtins=(propext Quot.sound Classical.choice Quot Quot.mk Quot.lift Quot.ind
  Nat.add Nat.sub Nat.mul Nat.pow Nat.gcd Nat.div Nat.mod Nat.beq Nat.ble Nat.land Nat.lor Nat.xor Nat.shiftLeft Nat.shiftRight
  String.ofList Char.ofNat List eagerReduce Nat String String.mk Char optParam autoParam semiOutParam outParam)
for side in challenge solution; do
  (
    ulimit -f 131072
    timeout 240 docker run "${locked[@]}" \
      --mount "type=bind,src=$stage/$side.lean,dst=/input.lean,readonly" \
      "$image" sh -ec 'cd /tmp; cp /input.lean Proof.lean; lean -o Proof.olean Proof.lean >&2; LEAN_PATH=/tmp exec leanexport Proof -- "$@"' sh "$target" "${builtins[@]}" \
      > "$stage/$side.ndjson"
  )
  test -s "$stage/$side.ndjson"
  chmod 444 "$stage/$side.ndjson"
done
printf '{"challenge_module":"Challenge","solution_module":"Solution","theorem_names":["%s"],"definition_names":[],"permitted_axioms":["propext","Quot.sound","Classical.choice"],"external_kernels":{"nanoda":["/opt/lean/bin/nanoda_bin"]}}\n' "$target" > "$stage/config.json"
# The judge reads only the two data exports. Docker enforces the isolation for
# this process and both producers. No submitted Lean module runs in the judge.
if timeout 300 docker run "${locked[@]}" \
    --mount "type=bind,src=$stage/challenge.ndjson,dst=/challenge.ndjson,readonly" \
    --mount "type=bind,src=$stage/solution.ndjson,dst=/solution.ndjson,readonly" \
    --mount "type=bind,src=$stage/config.json,dst=/config.json,readonly" \
    "$image" sh -ec 'cd /tmp; printf "name = \"atlas_replay\"\n" > lakefile.toml; lake update >&2; exec lake comparator --inadvisably-no-sandbox --config=/config.json --challenge-from-export=/challenge.ndjson --solution-from-export=/solution.ndjson' >&2; then
  printf '{"state":"checked","theorem":"%s","toolchain_image":"%s","challenge_sha256":"%s","solution_sha256":"%s","challenge_export_sha256":"%s","solution_export_sha256":"%s","config_sha256":"%s","kernels":["Lean","Nanoda"]}\n' \
    "$target" "$image" "$(hash "$stage/challenge.lean")" "$(hash "$stage/solution.lean")" "$(hash "$stage/challenge.ndjson")" "$(hash "$stage/solution.ndjson")" "$(hash "$stage/config.json")"
else
  exit "$?"
fi
