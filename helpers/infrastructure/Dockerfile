# syntax=docker/dockerfile:1.7

# Helper of the Infrastructure app: reads the machine it runs on and answers GET requests.
#
#   docker build -t system-infrastructure-helper helpers/infrastructure
#
# The rights it needs are explained at the service `infrastructure-helper` in compose.yaml.
FROM node:24.24.0-trixie-slim

LABEL org.opencontainers.image.title="system-infrastructure-helper" \
      org.opencontainers.image.licenses="UNLICENSED"

# systemd only for `systemctl`, which asks the host's systemd. It wants to see /run/systemd/system
# before it does anything; no systemd runs in here.
RUN apt-get update \
  && apt-get install -y --no-install-recommends smartmontools systemd \
  && rm -rf /var/lib/apt/lists/* /var/cache/debconf/* /var/log/* \
  && mkdir -p /run/systemd/system

WORKDIR /helper
COPY server.mjs ./
COPY lib ./lib

ENV NODE_ENV=production \
    HOST_ROOT=/host/root \
    LC_ALL=C.UTF-8 \
    TZ=UTC

EXPOSE 9100
# Bash instead of another Node process: it runs all day on small machines.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/9100 && printf 'GET /health HTTP/1.0\\r\\n\\r\\n' >&3 && head -n 1 <&3 | grep -q ' 200 '"]
STOPSIGNAL SIGTERM
CMD ["node", "--max-old-space-size=48", "--max-semi-space-size=2", "server.mjs"]
