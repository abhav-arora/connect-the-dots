# Connect the Dots — Infrastructure Integration

A fully containerized, highly scaled, production-ready infrastructure system integrating a metadata API, file storage, database, caching layer, and frontend — all dynamically load-balanced and routed through a Traefik v3 edge router.

## Architecture Overview

```text
Client (browser)
      │
      ▼ :80
┌─────────────┐     ┌────────────────┐
│   Traefik   │ ──► │  Traefik Dash  │ (:8080)
│ Edge Router │     └────────────────┘
└──────┬──────┘
       │
       ├─── /          ──► React Frontend (ctd-frontend)
       ├─── /api/*     ──► Express Backend (Round-robin across 4 Replicas)
       └─── /storage/* ──► MinIO Storage (ctd-minio)

Internal Docker Network (not exposed):
  Backend Replicas ──► MongoDB (ctd-mongo:27017)
  Backend Replicas ──► Redis Cache (ctd-redis:6379)
  Backend Replicas ──► MinIO internal (ctd-minio:9000)
```

## Services

| Service | Image | Role |
|---|---|---|
| `traefik` | `traefik:latest` | Reverse proxy, Gateway, and Load Balancer |
| `backend` | Custom (Node.js) | REST API (Scaled to 4 default replicas for 10k+ load handling, with local file persistence mapped to `./downloads`) |
| `frontend` | Custom (React + Vite) | UI served via highly tuned Nginx |
| `mongo` | `mongo:7` | Metadata database persistence |
| `redis` | `redis:7-alpine` | High-speed read cache for metadata endpoints |
| `minio` | `minio/minio` | S3-compatible file storage blob |

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) ≥ 24
- [Docker Compose](https://docs.docker.com/compose/) v2 (bundled with Docker Desktop)
- Ports **80** and **8080** must be free on your machine

## Setup & Running

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd ctd
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env if you want custom MinIO or Redis credentials (optional)
```

### 3. Start all services

```bash
docker compose up -d --build
```

Docker Compose will:
1. Build the backend and frontend image configurations
2. Pull Traefik, MongoDB, Redis, and MinIO images
3. Start all services with automated health checks
4. Automatically load-balance frontend and backend requests upon startup

### 4. Verify the system is running

```bash
docker compose ps
```

### 5. Access the system

| URL | What you'll see |
|---|---|
| `http://localhost` | React dashboard UI |
| `http://localhost/api/health` | `{"instance":"...", "status":"ok"}` (hostname cycles on refresh) |
| `http://localhost:8080` | Traefik UI Dashboard containing routing and health info |

---

## API Endpoints

All routed through `http://localhost` via Traefik.

### Health Check (Load Balancing Verification)
```text
GET /api/health
→ 200 { "status": "ok", "instance": "748efb...", "ts": 170000000 }
```

### Metadata

```text
POST /api/metadata
Content-Type: application/json
{ "title": "...", "description": "...", "filePath": "..." }
→ 201 { "_id": "...", "title": "...", ... }

GET /api/metadata
→ 200 [ { "title": "...", "description": "...", "filePath": "..." }, ... ]
```

### File Storage

```text
POST /api/upload-file
Content-Type: multipart/form-data; field name = "file"
→ 201 { "filename": "...", "size": 1234, "url": "/storage/ctd-files/..." }

GET /api/get-file?filename=<name>
→ 200 (file download)

POST /api/download-to-disk
Content-Type: application/json
{ "filename": "..." }
→ 200 { "success": true, "message": "File stored in ctd/downloads/..." }
```

### Object Storage (Direct)
```text
GET /storage/<bucket>/<object>   ← direct MinIO access via proxy
```

---

## Stopping the System

```bash
docker compose down          # stop containers (data persists in Docker volumes)
docker compose down -v       # stop AND delete all data volumes
```

---

## Architecture Advancements

1. **Traffic Scalability**: The backend is configured to spawn 4 independent replicas. Along with connections pooling tuning in Mongo and tuning file limits inside Traefik (`ulimits.nofile: 65536`), the infrastructure can handle 10,000+ simultaneous connection requests. Container constraint limits (like Docker Memory ceilings) have been removed for maximum host-hardware utilization during high-concurrency stress tests.
2. **Caching**: A Redis node speeds up repeated metadata reads bypassing MongoDB overhead lockups.
3. **Optimized Transfers**: The UI remains lightweight because it is containerized natively in an embedded, fully cache-optimized nginx, while the backend utilizes unique concurrent buffering to handle massive `download-to-disk` workloads seamlessly.
