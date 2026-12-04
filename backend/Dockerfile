# ---- Image de l'API TaskFlow ----
FROM node:20-alpine

WORKDIR /app

# 1) Dépendances d'abord : cette couche reste en cache tant que package.json ne change pas
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2) Puis le code source
COPY src ./src

# La version est fixée au build : docker build --build-arg APP_VERSION=v2 ...
# Elle s'affiche dans l'appli, ce qui permet de voir le rolling update.
ARG APP_VERSION=v1
ENV NODE_ENV=production \
    PORT=3000 \
    APP_VERSION=${APP_VERSION}

# Sécurité : on ne tourne pas en root (l'utilisateur "node" existe dans l'image)
USER node

EXPOSE 3000

# Docker vérifie lui-même que l'API répond
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health/live || exit 1

CMD ["node", "src/server.js"]
