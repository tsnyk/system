#!/usr/bin/env bash
# Build the app and every helper image for local use: ./scripts/build-images.sh [version]
# Run them with SYSTEM_REGISTRY=local and SYSTEM_VERSION=<version> (default "local") in .env.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
VERSION="${1:-local}"

docker build -t "local/system:$VERSION" .
for file in helpers/apps/*.sh; do
  app="$(basename "$file" .sh)"
  docker build --build-arg "APP=$app" -t "local/system-$app-helper:$VERSION" helpers
done
docker build -t "local/system-infrastructure-helper:$VERSION" helpers/infrastructure
