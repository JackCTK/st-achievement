FROM oven/bun:1.1.26-alpine

# sharp prebuilds need libstdc++ on Alpine
RUN apk add --no-cache libstdc++

WORKDIR /app

COPY package.json ./
RUN bun install --production

COPY tsconfig.json drizzle.config.ts bunfig.toml ./
COPY src ./src
COPY drizzle ./drizzle

ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001

CMD ["sh", "-c", "bun run src/db/migrate.ts && bun run src/index.ts"]
