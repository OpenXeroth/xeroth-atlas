#!/usr/bin/env bash
# Keep all output, even when one check fails. Refuse to overwrite an earlier run.
set -euo pipefail
usage='Usage: scripts/rebuild_record.sh NEW_DIRECTORY [--every-proof]'
if [[ ${1:-} == --help ]]; then echo "$usage"; exit 0; fi
if [[ $# != 1 && ( $# != 2 || $2 != --every-proof ) ]]; then
    echo "$usage" >&2
    exit 2
fi
waiting=(--waiting)
if [[ $# == 2 ]]; then waiting=(); fi
mkdir -- "$1"
case $1 in /*) dest=$1 ;; *) dest=$PWD/$1 ;; esac
cd -- "$(dirname -- "$0")/.."
python=(uv run --locked python)
"${python[@]}" scripts/verify_archive.py --directory "$dest/copy" | tee "$dest/record.json"

failed=0
check() {
    local output=$1
    shift
    if ! "${python[@]}" -m atlas rerun "$@" --copy "$dest/copy" | tee "$dest/$output"; then
        echo "Check failed: $*" >&2
        failed=1
    fi
}
check quotations.json quotations 2009.02824
check calculation.json calculation
check proof.json proof
check proofs.jsonl proofs "${waiting[@]}"
exit "$failed"
