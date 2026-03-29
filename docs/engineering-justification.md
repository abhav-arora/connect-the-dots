# Engineering Justification Report (High Concurrency Edition)

## 1. Architecture Design

The system follows a **Scaled Gateway Architecture** pattern: all external traffic enters through a single dynamic load balancer (Traefik), which routes requests to isolated and horizontally scaled backend services (4 default replicas). Services communicate only on an internal Docker network — nothing is directly exposed externally except ports 80 and 8080 on Traefik.

```text
Internet → Traefik:80 →   [ Frontend (CDN-tuned) ]
                          [ Backend Replicas (x4) ] → [ Redis / Mongo / MinIO ]
                          [ MinIO Direct Proxy ] 
```

This mirrors real-world cloud production patterns where high-traffic microservices live behind smart auto-discovery routers.

---

## 2. Technology Choices

### Edge Router — Traefik v3
**Chosen over**: Nginx (Legacy), Caddy, HAProxy

- **Auto-discovery Validation**: Config-less operation. Routing automatically discovers and load-balances 4 backend replicas the second they launch using Docker labels. Nginx required manual upstreams and rebuilds.
- **Health Checks**: Traefik continuously monitors the health endpoints of all replicas and ejects misbehaving nodes instantly.
- **Metrics Dashboard**: It has a built-in UI for inspecting performance and routing metrics.

### Backend — Node.js + Express (Scaled)
**Design Adjustments for Scale**:
- Designed totally state-less, making horizontal scale safe.
- Native `maxPoolSize: 50` added to Mongoose to ensure database connections are reused properly rather than constantly spun-up.

### Caching — Redis
- Added for extreme read-acceleration. By throwing frequent dashboard read requests on `GET /api/metadata` to Redis, we bypassed MongoDB's native lockup mechanics and saved massive amounts of computing for other concurrent transactions.

### Database / Storage — MongoDB & MinIO
- `mongo:7` and `minio:latest`. Standard persistent data architectures.

### Frontend — React + Vite on Alpine Nginx
- Single-page Application prebuilt and served strictly with a heavily-tuned local Nginx instance: uses `epoll`, `worker_rlimit_nofile 65536`, and `worker_connections 8192`. All assets receive multi-year caching rules aside from `index.html`. 

---

## 3. Routing Decisions

| Prefix | Target | Reason |
|---|---|---|
| `/` | `frontend:3000` | SPA entry point; fallback routing for client-side pages. Traefik handles this as priority level 1 (catch-all). |
| `/api/` | `backend:5000` | Hits all REST endpoints across any of the 4 healthy replicas; priority level 10. |
| `/storage/` | `minio:9000` | Direct MinIO proxy. Traefik's `StripPrefix` middleware automatically changes `/storage/ctd-files/foo.txt` to the required `/ctd-files/foo.txt` expected by the S3 client. |

---

## 4. Networking Design

Two Docker networks defined:
| Network | Services | Notes |
|---|---|---|
| `internal` (`bridge`, internal=true) | backend, mongo, minio, redis | Cannot reach the internet; isolated data plane |
| `external` (`bridge`) | traefik, backend, frontend, minio | Routers and frontend |
- Traefik dynamically scans the `external` bridge for labels natively.

---

## 5. System Limits / ulimit Optims
Standard Docker limits cap out at roughly 1,024 file descriptors (open sockets), breaking Nginx and Mongo heavily under 10k connections.
- We deliberately assigned `ulimits: nofile: soft/hard=65536` to almost every active service inside the Docker-compose, essentially multiplying system overhead capacities by 60x.

---

## 6. Trade-offs

| Decision | Trade-off |
|---|---|
| Traefik Docker Socket map | Required for dynamic discovery, requires care in complex remote swarms/clouds. |
| In-memory Multer Uploads | Rapid saving to MinIO, but requires heavy RAM allocation for extreme concurrent multipart uploads. |
| Dropping Nginx edge proxy | Lost native static configuration simplicity but gained load balancing, failovers, and auto discovery natively out-of-the-box. |

---

## 7. Cost and Resource Optimization

| Service | Approx RAM |
|---|---|
| traefik | ~30 MB |
| backend (x4) | ~320 MB total (~80MB ea) |
| frontend | ~10 MB |
| mongo | ~150 MB idle |
| redis | ~10 MB |
| minio | ~80 MB |
| **Total** | **~600 MB** handling enterprise traffic |

**Optimizations applied:**
- Added Redis read-through caching pipeline for high efficiency reads.
- Docker labels map dynamic networking automatically inside Traefik.
- All dependencies strictly culled (`npm ci --omit=dev`).
