FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8790 DATA_DIR=/data TRUST_PROXY=1
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY --from=build /app/web/dist ./web/dist
VOLUME /data
EXPOSE 8790
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.ts"]
