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

COPY --from=build --chown=node:node /app/dist/services/alert-service ./dist/services/alert-service

USER node

EXPOSE 3103

CMD ["node", "dist/services/alert-service/src/index.js"]
