FROM node:22.15.0-alpine3.21 AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY services ./services

RUN npm run build

FROM node:22.15.0-alpine3.21 AS runtime

ENV NODE_ENV=production

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build --chown=node:node /app/dist/services/ingestion-service ./dist/services/ingestion-service

USER node

EXPOSE 3101

CMD ["node", "dist/services/ingestion-service/src/index.js"]
