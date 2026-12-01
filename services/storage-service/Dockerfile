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

COPY --from=build --chown=node:node /app/dist/services/storage-service ./dist/services/storage-service

USER node

EXPOSE 3102

CMD ["node", "dist/services/storage-service/src/index.js"]
