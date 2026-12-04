# ---- Image du frontend TaskFlow (Nginx) ----
FROM nginx:1.27-alpine

# L'image officielle Nginx remplace automatiquement les ${VARIABLES}
# des fichiers *.template au démarrage (envsubst).
# NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 : récupère le serveur DNS du conteneur
# dans ${NGINX_LOCAL_RESOLVERS}.
ENV BACKEND_URL=http://backend:3000 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

# Le site statique
COPY public/ /usr/share/nginx/html/

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1
