# Phase-2 Wisp gateway (context: repo root)
FROM node:24-alpine
WORKDIR /app/phase2
COPY phase2/package.json phase2/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && rm -rf node_modules/unkernel/dist /root/.npm
COPY phase2/gateway ./gateway
USER node
EXPOSE 8090
CMD ["node", "gateway/server.mjs"]
