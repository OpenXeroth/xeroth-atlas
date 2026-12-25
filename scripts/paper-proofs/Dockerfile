# Where a proof that is recorded with a paper can be checked again (judge.py). Two versions of Lean: the one in which the
# proofs were written, with its Mathlib and lean4export, and the later one that has the comparator and Nanoda.
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git zstd && rm -rf /var/lib/apt/lists/*
RUN set -e; get() { curl -fsSL --retry 3 "https://github.com/leanprover/lean4/releases/download/v$1/lean-$1-linux.tar.zst" -o /tmp/lean.tar.zst; \
      echo "$2  /tmp/lean.tar.zst" | sha256sum --check; mkdir "/opt/lean-$1"; tar --use-compress-program=zstd -xf /tmp/lean.tar.zst --strip-components=1 -C "/opt/lean-$1"; rm /tmp/lean.tar.zst; }; \
    get 4.33.1 890afd185370f85666025b883914ab4f4b339136f8c96167b69cfb62aecaf235; get 4.35.0 7289597a44543246c9227b8cae501767e095ce17f6d448b95fc4a8dc97268f6d; test -x /opt/lean-4.35.0/bin/nanoda_bin
ENV PATH="/opt/lean-4.33.1/bin:${PATH}" HOME=/tmp
RUN set -e; fetch() { mkdir "$1"; cd "$1"; git init -q; git remote add origin "$2"; git fetch -q --depth 1 origin "$3"; git checkout -q --detach FETCH_HEAD; test "$(git rev-parse HEAD)" = "$3"; }; \
    fetch /opt/mathlib https://github.com/leanprover-community/mathlib4 0df444a360eaa60ab8c11dca51a86af692955474; \
    lake exe cache get; lake env printenv LEAN_PATH > /opt/lean-path; rm -rf /tmp/.cache /opt/mathlib/.lake/build/ir; \
    fetch /opt/lean4export https://github.com/leanprover/lean4export cd26dd8cde59abdaac66874e05bbfd4131d8452b; lake build; \
    chmod -R a+rX /opt/mathlib/.lake /opt/lean4export; test -r /opt/mathlib/.lake/build/lib/lean/Mathlib.olean
COPY judge.py /opt/judge.py
ENV ATLAS_LEAN=/opt/lean-4.33.1/bin ATLAS_JUDGE=/opt/lean-4.35.0/bin ATLAS_EXPORT=/opt/lean4export/.lake/build/bin/lean4export
USER nobody:nogroup
WORKDIR /tmp
ENTRYPOINT ["sh", "-c", "ATLAS_PATH=\"$(cat /opt/lean-path)\" exec python3 /opt/judge.py \"$@\"", "judge"]
