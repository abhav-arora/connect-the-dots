# ── Build stage ────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# ── Serve stage ────────────────────────────────────────────────
FROM nginx:1.27-alpine

# Remove default placeholders
RUN rm -rf /usr/share/nginx/html/* /etc/nginx/conf.d/default.conf

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

# High-performance nginx config tuned for serving a static SPA
# behind Traefik at high concurrency
RUN printf '\
worker_processes auto;\n\
worker_rlimit_nofile 65536;\n\
\n\
events {\n\
    worker_connections 8192;\n\
    use epoll;\n\
    multi_accept on;\n\
}\n\
\n\
http {\n\
    include       mime.types;\n\
    default_type  application/octet-stream;\n\
\n\
    sendfile           on;\n\
    tcp_nopush         on;\n\
    tcp_nodelay        on;\n\
    keepalive_timeout  65;\n\
    keepalive_requests 1000;\n\
    reset_timedout_connection on;\n\
\n\
    # Gzip compression — reduces bandwidth by ~70%% for text assets\n\
    gzip              on;\n\
    gzip_vary         on;\n\
    gzip_comp_level   4;\n\
    gzip_min_length   256;\n\
    gzip_proxied      any;\n\
    gzip_types        text/plain text/css application/json\n\
                      application/javascript text/javascript\n\
                      image/svg+xml application/xml;\n\
\n\
    # Security headers\n\
    add_header X-Frame-Options SAMEORIGIN;\n\
    add_header X-Content-Type-Options nosniff;\n\
    add_header Referrer-Policy strict-origin-when-cross-origin;\n\
\n\
    server {\n\
        listen 3000;\n\
        root /usr/share/nginx/html;\n\
        index index.html;\n\
\n\
        # SPA fallback\n\
        location / {\n\
            try_files $uri $uri/ /index.html;\n\
        }\n\
\n\
        # Long-term cache for hashed Vite assets\n\
        location /assets/ {\n\
            expires 1y;\n\
            add_header Cache-Control "public, immutable";\n\
        }\n\
\n\
        # No cache for index.html (always fresh)\n\
        location = /index.html {\n\
            expires -1;\n\
            add_header Cache-Control "no-store";\n\
        }\n\
    }\n\
}\n' > /etc/nginx/nginx.conf

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
