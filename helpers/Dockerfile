# syntax=docker/dockerfile:1.7

# Helper image of one app: prepares its data folder, backs it up and restores it.
#
#   docker build --build-arg APP=books -t system-books-helper helpers
#
# Same PostgreSQL version as the `db` service, so pg_dump always matches the server.
FROM postgres:18.7-alpine

ARG APP
RUN test -n "$APP"
LABEL org.opencontainers.image.title="system-${APP}-helper" \
      org.opencontainers.image.licenses="UNLICENSED"

COPY --chmod=755 helper.sh /usr/local/bin/helper
COPY apps/${APP}.sh /helper/app.sh

HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=3 CMD ["test", "-e", "/tmp/ready"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["helper"]
CMD ["run"]
