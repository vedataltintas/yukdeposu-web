# syntax=docker/dockerfile:1

# 1. Build stage: Vite + React SPA derlemesi
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

# 2. Production stage: Cloud Run'ın beklediği 8080 portunda Express + API + SPA yayını
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder /app/src ./src

EXPOSE 8080

CMD ["node", "--import", "tsx", "server.ts"]
