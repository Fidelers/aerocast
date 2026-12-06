#!/bin/sh
set -e

mkdir -p /app/data
chown -R node:node /app/data 2>/dev/null || true

exec setpriv --reuid=node --regid=node --init-groups "$@"
