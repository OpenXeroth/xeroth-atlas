#!/usr/bin/env bash
# Run from a shared filesystem visible to the Docker daemon (Cloud Build uses /workspace).
set -euo pipefail
if [[ $# != 4 && $# != 6 ]]; then
  echo "Usage: check.sh IMAGE@sha256:DIGEST FULL_THEOREM FIXED_CHALLENGE.lean SOLUTION.lean [TRUSTED_MODULE_NAME TRUSTED_MODULE.lean]" >&2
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
case "${ATLAS_LEAN_PROFILE:-standard}" in
  standard) export_kib=131072; memory=3g; cpus=2; producer_time=240; judge_time=300 ;;
  mathlib) export_kib=1048576; memory=12g; cpus=4; producer_time=900; judge_time=1200 ;;
  *) echo "Unknown proof resource profile" >&2; exit 2 ;;
esac
export_bytes=$((export_kib * 1024))
locked=(--rm --name "$name" --network none --user 65534:65534 --read-only --cap-drop ALL
  --security-opt no-new-privileges --pids-limit 128 --memory "$memory" --cpus "$cpus"
  --ulimit "fsize=$export_bytes:$export_bytes" --tmpfs /tmp:rw,mode=1777,size=512m)
hash() { sha256sum "$1" | cut -d' ' -f1; }
support=()
module=""
support_hash=null
if [[ $# == 6 ]]; then
  module=$5
  [[ $module =~ ^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$ && $module != Proof ]] || exit 2
  [[ -f "$6" && $(wc -c < "$6") -le 2097152 ]] || exit 2
  cp -- "$6" "$stage/support.lean"
  chmod 444 "$stage/support.lean"
  support_hash=$(printf '"%s"' "$(hash "$stage/support.lean")")
  support=(--mount "type=bind,src=$stage/support.lean,dst=/support.lean,readonly")
fi
# Each producer sees one source file. Its only output consumed by the judge is a Lean export.
# The pinned Lake comparator also expects these builtins in a precomputed export.
builtins=(propext Quot.sound Classical.choice Quot Quot.mk Quot.lift Quot.ind
  Nat.add Nat.sub Nat.mul Nat.pow Nat.gcd Nat.div Nat.mod Nat.beq Nat.ble Nat.land Nat.lor Nat.xor Nat.shiftLeft Nat.shiftRight
  String.ofList Char.ofNat List eagerReduce Nat String String.mk Char optParam autoParam semiOutParam outParam)
docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image" >&2
for side in challenge solution; do
  (
    ulimit -f "$export_kib"
    timeout "$producer_time" docker run "${locked[@]}" \
      --mount "type=bind,src=$stage/$side.lean,dst=/input.lean,readonly" \
      "${support[@]}" "$image" sh -ec '
        cd /tmp
        if test -r /opt/mathlib/lean-path; then export LEAN_PATH="$(cat /opt/mathlib/lean-path)"; fi
        export LEAN_PATH="/tmp${LEAN_PATH:+:$LEAN_PATH}"
        module=$1
        shift
        if test -n "$module"; then
          src=$(printf %s "$module" | tr . /)
          mkdir -p "$(dirname "$src")"
          cp /support.lean "$src.lean"
          lean -o "$src.olean" "$src.lean" >&2
        fi
        cp /input.lean Proof.lean
        lean -o Proof.olean Proof.lean >&2
        exec leanexport Proof -- "$@"
      ' sh "$module" "$target" "${builtins[@]}" \
      > "$stage/$side.ndjson"
  )
  test -s "$stage/$side.ndjson"
  printf '%s export: %s bytes\n' "$side" "$(wc -c < "$stage/$side.ndjson")" >&2
  chmod 444 "$stage/$side.ndjson"
done
printf '{"challenge_module":"Challenge","solution_module":"Solution","theorem_names":["%s"],"definition_names":[],"permitted_axioms":["propext","Quot.sound","Classical.choice"],"external_kernels":{"nanoda":["/opt/lean/bin/nanoda_bin"]}}\n' "$target" > "$stage/config.json"
# The judge reads only the two data exports. Docker enforces the isolation for
# this process and both producers. No submitted Lean module runs in the judge.
exports=(--mount "type=bind,src=$stage/challenge.ndjson,dst=/challenge.ndjson,readonly"
         --mount "type=bind,src=$stage/solution.ndjson,dst=/solution.ndjson,readonly")
if timeout "$judge_time" docker run "${locked[@]}" "${exports[@]}" \
    --mount "type=bind,src=$stage/config.json,dst=/config.json,readonly" \
    "$image" sh -ec 'cd /tmp; printf "name = \"atlas_replay\"\n" > lakefile.toml; lake update >&2; exec lake comparator --inadvisably-no-sandbox --config=/config.json --challenge-from-export=/challenge.ndjson --solution-from-export=/solution.ndjson' >&2; then
  inspector=$(cd "$(dirname "$0")" && pwd)/Dependencies.lean
  if ! timeout "$judge_time" docker run "${locked[@]}" "${exports[@]}" \
      --mount "type=bind,src=$inspector,dst=/Dependencies.lean,readonly" \
      "$image" lean --run /Dependencies.lean "$target" /challenge.ndjson /solution.ndjson > "$stage/references.json"; then
    # Preserve the independent proof verdict if supplementary inspection failed.
    printf '%s\n' '{"schema":"atlas.direct-lean-references/1","status":"unavailable"}' > "$stage/references.json"
  fi
  printf '{"state":"checked","theorem":"%s","toolchain_image":"%s","challenge_sha256":"%s","solution_sha256":"%s","challenge_export_sha256":"%s","solution_export_sha256":"%s","config_sha256":"%s","trusted_module_sha256":%s,"kernels":["Lean","Nanoda"],"direct_references":%s}\n' \
    "$target" "$image" "$(hash "$stage/challenge.lean")" "$(hash "$stage/solution.lean")" "$(hash "$stage/challenge.ndjson")" "$(hash "$stage/solution.ndjson")" "$(hash "$stage/config.json")" "$support_hash" "$(cat "$stage/references.json")"
else
  exit "$?"
fi
