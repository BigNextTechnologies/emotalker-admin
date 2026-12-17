# syntax=docker/dockerfile:1

# ---- build -------------------------------------------------------------
FROM node:20-alpine AS build
WORKDIR /app

# Vite bakes VITE_* values into the bundle at build time, so they are build args.
# In Coolify set them under "Build Variables".
ARG VITE_API_BASE_URL
ARG VITE_ENV_LABEL=PRODUCTION
ARG VITE_FEATURE_REPORTS=false
ARG VITE_FEATURE_PAYOUTS=false
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_ENV_LABEL=$VITE_ENV_LABEL \
    VITE_FEATURE_REPORTS=$VITE_FEATURE_REPORTS \
    VITE_FEATURE_PAYOUTS=$VITE_FEATURE_PAYOUTS \
    VITE_USE_MOCKS=false

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN test -n "$VITE_API_BASE_URL" || (echo "VITE_API_BASE_URL build arg is required" && exit 1)
RUN npm run build && rm -f dist/mockServiceWorker.js

# ---- serve -------------------------------------------------------------
FROM nginx:1.27-alpine
# API_ORIGIN feeds the Content-Security-Policy connect-src (runtime env, e.g. https://api.emotalker.com).
ENV API_ORIGIN=https://api.emotalker.com
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
