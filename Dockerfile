# docker build -t checkride . && docker run -p 8080:8080 --env-file .env -v checkride:/data checkride
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY index.html ./
COPY content ./content
COPY server ./server
COPY assets ./assets
RUN mkdir -p /data && chown node:node /data
USER node
# Accounts, progress, payments and certificates live here. Back it up.
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
