FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64 AS release
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl zstd && rm -rf /var/lib/apt/lists/*
ARG LEAN_VERSION=4.35.0
ARG LEAN_ARCHIVE_SHA256=7289597a44543246c9227b8cae501767e095ce17f6d448b95fc4a8dc97268f6d
RUN curl -fsSL --retry 3 "https://github.com/leanprover/lean4/releases/download/v${LEAN_VERSION}/lean-${LEAN_VERSION}-linux.tar.zst" -o /tmp/lean.tar.zst && \
    echo "${LEAN_ARCHIVE_SHA256}  /tmp/lean.tar.zst" | sha256sum --check && \
    mkdir /opt/lean && tar --use-compress-program=zstd -xf /tmp/lean.tar.zst --strip-components=1 -C /opt/lean && \
    test -x /opt/lean/bin/nanoda_bin && rm /tmp/lean.tar.zst
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
COPY --from=release /opt/lean /opt/lean
RUN apt-get update && apt-get install -y --no-install-recommends git bubblewrap && rm -rf /var/lib/apt/lists/*
ENV PATH="/opt/lean/bin:${PATH}" HOME=/tmp
USER nobody:nogroup
WORKDIR /tmp
