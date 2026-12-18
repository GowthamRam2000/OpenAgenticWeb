# Disposable runtime for unseen repositories. Interpreters and build tools are
# baked in here because the install phase may only reach package registries.
FROM ghcr.io/astral-sh/uv:0.12.6@sha256:88bc6eb1ccd4b82efd0e1b530caffabddf50dc2bf612e66c14ea25b8ee8a4d3d AS uv

FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_PYTHON_INSTALL_DIR=/opt/uv-python
RUN uv python install 3.10 3.11 3.12 3.13 3.14 && chmod -R a+rX /opt/uv-python
COPY bridge.py proxy.py /opt/oaw/
# Prebuilt native addons come from hosts outside the allowlist, so node-gyp
# builds from source against the headers already in this image.
ENV OAW_SANDBOX=1 \
    UV_PYTHON_DOWNLOADS=never \
    UV_LINK_MODE=copy \
    UV_CACHE_DIR=/tmp/uv-cache \
    npm_config_nodedir=/usr/local \
    npm_config_build_from_source=true \
    npm_config_cache=/tmp/npm-cache \
    npm_config_update_notifier=false \
    HOME=/tmp/home
USER 10001:10001
WORKDIR /work/app
