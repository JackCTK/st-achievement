#!/bin/sh
# Starts the API as the unprivileged "bun" user instead of root.
#
# Volumes arrive owned by root (Fly volumes, Docker named volumes), so this starts as root
# just long enough to hand the upload folder to the app user, then drops privileges:
# su-exec replaces this process, so the server runs as "bun" and gets the stop signals.
set -e

UPLOAD_DIR="${UPLOAD_DIR:-./data/uploads}"
START="bun run src/db/migrate.ts && bun run src/index.ts"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$UPLOAD_DIR"
  # Walk the folder only when its owner is wrong (the first start after this change);
  # later starts check one directory and move on.
  if [ "$(stat -c %u "$UPLOAD_DIR")" != "$(id -u bun)" ]; then
    echo "Giving $UPLOAD_DIR to the bun user (one time)"
    chown -R bun:bun "$UPLOAD_DIR"
  fi
  exec su-exec bun:bun env HOME=/home/bun sh -c "$START"
fi

# Already unprivileged (for example `docker run --user`): just start.
exec sh -c "$START"
