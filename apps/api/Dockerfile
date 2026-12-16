FROM oven/bun:1.3.3-alpine

# sharp needs libstdc++; qpdf/zip for Split PDF; poppler for PDF cover thumbs
# su-exec: the entrypoint drops from root to the unprivileged "bun" user
RUN apk add --no-cache libstdc++ qpdf zip poppler-utils su-exec

WORKDIR /app

COPY package.json bun.lockb ./
RUN bun install --production --frozen-lockfile

COPY tsconfig.json drizzle.config.ts bunfig.toml ./
COPY src ./src
COPY drizzle ./drizzle

ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001

# Starts as root only to fix ownership of the upload volume, then runs the API as "bun".
# The sed strips Windows line endings, which would break the script when built from a
# Windows checkout.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && chmod +x /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["docker-entrypoint.sh"]
