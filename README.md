# 🫀 PulseWat

> **Monitor the pulse of your infrastructure.**

PulseWat is a lightweight, real-time infrastructure monitoring and observability platform built with Docker Compose, Prometheus, Grafana, Node Exporter, cAdvisor, and a sample Nginx service.

---

## 📋 Overview & Objectives

- **Problem Statement**: Setting up host metrics, Docker container visibility, alert rules, and auto-provisioned dashboards across local or single-node environments often involves scattered manual configuration.
- **Objectives**:
  - Provide a zero-bloat monitoring stack orchestrated via `docker compose up -d`.
  - Collect host-level (CPU, RAM, disk, filesystem, network, uptime) and container-level (per-container CPU, memory, network I/O, restarts) telemetry every **5 seconds**.
  - Auto-provision Grafana datasources and dashboards with persistent Docker volumes across restarts.
  - Externalize credentials and host ports cleanly via environment configuration (`.env`).

---

## 🧰 Technology Stack

| Component | Image / Version | Role | Default Host Port |
| :--- | :--- | :--- | :--- |
| **Prometheus** | `prom/prometheus:v2.53.0` | Time-series metrics scraping & alert rule evaluation | `9090` |
| **Grafana** | `grafana/grafana:11.1.0` | Dark-themed visualization & auto-provisioned dashboards | `3001` |
| **Node Exporter** | `prom/node-exporter:v1.8.1` | Host OS & hardware metrics exporter | `9100` |
| **cAdvisor** | `gcr.io/cadvisor/cadvisor:v0.49.1` | Docker container resource & restart exporter | `8081` |
| **Nginx Sample App** | `nginx:1.27-alpine` | Monitored sample web service (`/health`, `/nginx_status`) | `8888` |
| **Docker Compose** | v2+ | Multi-container orchestration, networking & volumes | — |

---

## 🏗️ Architecture

![PulseWat Architecture](docs/architecture.png)

```text
┌─────────────────────────── Docker Bridge Network (pulsewat-network) ───────────────────────────┐
│                                                                                                │
│  ┌─────────────────┐       ┌─────────────────┐                                                 │
│  │  Node Exporter  │       │    cAdvisor     │                                                 │
│  │    :9100        │       │    :8080        │                                                 │
│  └────────┬────────┘       └────────┬────────┘                                                 │
│           │                         │                                                          │
│           └───────────┬─────────────┘                                                          │
│                       │ Scrapes every 5s (+ self-scrape :9090)                                 │
│                       ▼                                                                        │
│            ┌────────────────────┐        Auto-provisioned datasource (`uid: prometheus`)       │
│            │     Prometheus     │◄────────────────────────────────────┐                        │
│            │  (TSDB & Alerts)   │                                     │                        │
│            └──────────┬─────────┘                                     │                        │
│                       │ PromQL queries                                │                        │
│                       ▼                                               │                        │
│            ┌────────────────────┐                                     │                        │
│            │      Grafana       ├─────────────────────────────────────┘                        │
│            │   (3 Dashboards)   │                                                              │
│            └────────────────────┘                                                              │
│                                                                                                │
│  ┌─────────────────┐                                                                           │
│  │   Sample App    │  Monitored container on pulsewat-network (:80 -> host :8888)              │
│  │ (Nginx Alpine)  │  Endpoints: `/`, `/health`, `/nginx_status`                               │
│  └─────────────────┘                                                                           │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Prerequisites & Setup

### 1. Prerequisites
- [Docker](https://docs.docker.com/get-docker/) & [Docker Compose](https://docs.docker.com/compose/) v2+ (Linux container mode / WSL2 on Windows).
- [Node.js](https://nodejs.org/) v18+ (only required if running the configuration validation test suite locally).

### 2. Environment Configuration
Create a local `.env` file from `.env.example` and set a strong Grafana password (`.env` is excluded from Git by `.gitignore`):

```bash
git clone https://github.com/Sharique002/PulseWat.git
cd PulseWat

# Linux / macOS / Git Bash
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Edit `.env` before starting the stack:
- `GF_SECURITY_ADMIN_USER`: Grafana admin username (default: `admin`).
- `GF_SECURITY_ADMIN_PASSWORD`: **Required** Grafana admin password (`docker-compose.yml` fails fast if unset).
- `GRAFANA_PORT`, `PROMETHEUS_PORT`, `NODE_EXPORTER_PORT`, `CADVISOR_PORT`, `SAMPLE_APP_PORT`: Optional host port overrides.

> **Security Note**: Never commit `.env` or real credentials. If running an existing Grafana installation upgraded from an earlier revision, rotate the Grafana admin password inside Grafana as well.

### 3. Local Execution
```bash
# Start all 5 containers in detached mode
docker compose up -d

# Check container health and port bindings
docker compose ps
```

### 4. Service Endpoints

| Service | Default URL | Port (`Host:Container`) | Access / Notes |
| :--- | :--- | :--- | :--- |
| **Grafana** | http://localhost:3001 | `${GRAFANA_PORT:-3001}:3000` | Credentials from `GF_SECURITY_ADMIN_USER` / `GF_SECURITY_ADMIN_PASSWORD` in `.env` |
| **Prometheus** | http://localhost:9090 | `${PROMETHEUS_PORT:-9090}:9090` | Expression browser, `/targets`, and `/alerts` |
| **cAdvisor** | http://localhost:8081 | `${CADVISOR_PORT:-8081}:8080` | Container resource analytics UI |
| **Sample App** | http://localhost:8888 | `${SAMPLE_APP_PORT:-8888}:80` | Sample Nginx page (`/`), `/health`, `/nginx_status` |
| **Node Exporter** | http://localhost:9100 | `${NODE_EXPORTER_PORT:-9100}:9100` | Host `/metrics` endpoint |

---

## 📊 Pre-configured Dashboards

Grafana automatically loads its Prometheus datasource (`uid: prometheus`) and three dark-themed dashboards (32 metric panels total) from `grafana/dashboards/`:

1. **Infrastructure Overview** (`infrastructure-overview.json`, 12 panels):
   - Stat panels: CPU %, Memory %, Disk %, System Uptime, Total Memory, Available Memory.
   - Time series: CPU usage breakdown (Total/System/User), Memory usage breakdown, Network RX/TX traffic, Disk Read/Write I/O.
   - Filesystem gauge & detail table per mount point.
2. **Docker Container Monitoring** (`docker-monitoring.json`, 9 panels):
   - Stat panels: Running containers, Total Container CPU %, Total Container Memory, Total Network RX.
   - Time series & resource summary table per container via cAdvisor.
3. **Alerts & Health** (`alerts-health.json`, 11 panels):
   - UP/DOWN indicators for Prometheus, Node Exporter, and cAdvisor.
   - Scrape duration, samples scraped, active alert rule counters, TSDB head series, and Prometheus RSS memory.

---

## 🚨 Pre-configured Alert Rules

Prometheus evaluates **13 alert rules** across 3 rule groups every 5 seconds in [prometheus/alert.rules.yml](prometheus/alert.rules.yml):

| Group | Alert | Condition | Duration | Severity |
| :--- | :--- | :--- | :--- | :--- |
| `host_alerts` | `HighCpuUsage` | CPU usage > 80% | `2m` | `warning` |
| `host_alerts` | `CriticalCpuUsage` | CPU usage > 95% | `1m` | `critical` |
| `host_alerts` | `HighMemoryUsage` | Memory usage > 85% | `2m` | `warning` |
| `host_alerts` | `CriticalMemoryUsage` | Memory usage > 95% | `1m` | `critical` |
| `host_alerts` | `HighDiskUsage` | Non-tmpfs/overlay disk > 85% | `5m` | `warning` |
| `host_alerts` | `DiskAlmostFull` | Non-tmpfs/overlay disk > 95% | `1m` | `critical` |
| `host_alerts` | `HostDown` | `up{job="node-exporter"} == 0` | `1m` | `critical` |
| `container_alerts` | `ContainerDown` | `up{job="cadvisor"} == 0` | `1m` | `critical` |
| `container_alerts` | `ContainerHighCpu` | Container CPU > 80% | `2m` | `warning` |
| `container_alerts` | `ContainerHighMemory` | Container memory > 85% of spec limit | `2m` | `warning` |
| `container_alerts` | `ContainerRestarting` | Container restarts > 3 in 15m | `0m` | `warning` |
| `prometheus_alerts` | `PrometheusTargetDown` | Any target `up == 0` | `2m` | `critical` |
| `prometheus_alerts` | `PrometheusConfigReloadFailed` | Config reload status `== 0` | `1m` | `warning` |

---

## 📂 Project Structure

```text
PulseWat/
├── .env.example                            # Sanitized environment template
├── .gitignore                              # Ignores volumes, .env*, keys, IDE/temp files
├── docker-compose.yml                      # 5-service orchestration, volumes & bridge network
├── docs/
│   └── architecture.png                    # System architecture diagram
├── grafana/
│   ├── provisioning/
│   │   ├── dashboards/
│   │   │   └── dashboards.yml              # Auto-loads dashboard JSON files
│   │   └── datasources/
│   │       └── datasource.yml              # Auto-registers Prometheus datasource (uid: prometheus)
│   └── dashboards/
│       ├── alerts-health.json              # Alerts & Prometheus health dashboard
│       ├── docker-monitoring.json          # cAdvisor container monitoring dashboard
│       └── infrastructure-overview.json    # Node Exporter host overview dashboard
├── prometheus/
│   ├── alert.rules.yml                     # Alert rule groups & thresholds
│   └── prometheus.yml                      # Scrape targets (5s interval)
├── sample-app/
│   ├── Dockerfile                          # Nginx 1.27-alpine image with 127.0.0.1 healthcheck
│   ├── index.html                          # Sample landing page
│   └── nginx.conf                          # Static, /nginx_status, and /health endpoints
├── screenshots/                            # Local directory reserved for screenshots (untracked)
├── tests/
│   └── validate-config.test.mjs            # Zero-dependency configuration & security test suite
└── README.md                               # Project documentation
```

---

## 🧪 Validation & Testing

Run the built-in configuration, JSON schema/UID, and secret-hygiene validation suite:

```bash
# Run structural, datasource UID, and credential-hygiene tests (Node 18+)
node --test tests/validate-config.test.mjs

# Validate Docker Compose syntax & variable interpolation without starting containers
docker compose --env-file .env.example config --quiet
```

---

## 🛠️ Management & Persistence

- **Start Stack**: `docker compose up -d`
- **Rebuild Sample App**: `docker compose up -d --build sample-app`
- **Stop Stack (Preserve Metrics & Dashboards)**: `docker compose down`
- **Full Reset (Delete Persistent Volumes `prometheus_data` & `grafana_data`)**: `docker compose down -v`
- **View Service Logs**: `docker compose logs -f`

---

## 🔧 Troubleshooting

- **Missing `GF_SECURITY_ADMIN_PASSWORD` error on startup**: Copy `.env.example` to `.env` and set a strong value for `GF_SECURITY_ADMIN_PASSWORD`.
- **Port conflict (`port is already allocated`)**: Override `GRAFANA_PORT`, `CADVISOR_PORT`, `PROMETHEUS_PORT`, `NODE_EXPORTER_PORT`, or `SAMPLE_APP_PORT` in `.env`.
- **Sample app fails container healthcheck**: `sample-app/Dockerfile` targets `http://127.0.0.1/` rather than `localhost` to avoid Alpine IPv6 `::1` resolution mismatches against Nginx IPv4 bindings.
- **Host metrics on Windows**: Docker Desktop must run in **Linux containers** (WSL2) mode for Node Exporter and cAdvisor volume mounts (`/proc`, `/sys`, `/var/lib/docker`) to report metrics.
