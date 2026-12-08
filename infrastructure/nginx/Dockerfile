FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY api-routes.conf /etc/nginx/snippets/api-routes.conf

COPY default.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/front-1/ || exit 1
