FROM oven/bun:1.3.3-alpine

# sharp needs libstdc++; qpdf/zip for Split PDF; poppler for PDF cover thumbs
RUN apk add --no-cache libstdc++ qpdf zip poppler-utils

WORKDIR /app

COPY package.json bun.lockb ./
RUN bun install --production --frozen-lockfile

COPY tsconfig.json drizzle.config.ts bunfig.toml ./
COPY src ./src
COPY drizzle ./drizzle

ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001

CMD ["sh", "-c", "bun run src/db/migrate.ts && bun run src/index.ts"]
