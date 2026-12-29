# Delivery runbook

## Local Compose and telemetry

Follow the root README to generate three different random hex passwords. `docker compose config --quiet` validates interpolation without printing credentials. `docker compose up --build --wait --wait-timeout 240` starts PostgreSQL, Redis, the API and NGINX serving the production Angular build. Database and Redis volumes persist across restarts, neither publishes a host port. Never use `down -v` on data you want to keep. The local database role bootstraps the cluster; use separate roles outside development.

Set `TRACING_ENABLED=true` and run `docker compose --profile monitoring up --build --wait` for the optional monitoring stack. Open `http://localhost:3000` as Grafana's initial admin with `GRAFANA_PASSWORD`. Open **NOVA / Service health** for request rate, latency, memory and scrape availability. Prometheus scrapes the internal backend port. The local collector emits basic trace batch information only, not a persistent trace store. For staging/production point `OTLP_ENDPOINT` at a private collector's `/v1/traces` endpoint, provision a real exporter and set sampling to an approved budget. Forward structured ECS logs to a controlled log sink; never log request bodies, mail URLs, cookies, authorization headers, provider payloads or SQL bindings.

## Kubernetes

Use Kubernetes 1.30+ with Helm 3, metrics-server, NetworkPolicy enforcement, cluster DNS and a maintained TLS ingress controller. Use a dedicated namespace per environment and one chart release per namespace, since the service names `backend` and `frontend` are stable. The chart assumes an NGINX-compatible ingress class and namespace by default. Set `ingressClass`, `ingressNamespace`, `monitoringNamespace` and `tlsSecret` for your installation. Other controllers must support 6 MiB requests, WebSocket upgrades, unbuffered SSE and at least a 120 second read timeout. Require HTTPS redirects and configure trusted proxy addresses and edge rate limits; do not rely solely on Post-login peer IP limits behind shared ingress.

1. Provision encrypted, persistent PostgreSQL 17 and Redis 8 on private endpoints. Use backups, tested point-in-time recovery, credential rotation, Redis authentication/TLS and a non-evicting session capacity policy. The app is stateless, including uploads (limited PostgreSQL `bytea`); no data PVC is required in the application namespace. Budget for HPA maximum replicas times `DB_POOL`, plus rollout and migration connections.
2. Create a database schema and a migration identity with DDL privileges. Use a separate runtime identity with schema usage and only required table DML and view access, with default privileges on future migration-owned tables. Use a verified server certificate (`sslmode=verify-full` in `DB_URL`) and install the CA in the client trust store. If using a custom schema, configure both the Flyway and runtime search paths identically.
3. Create the namespace with restricted pod security. `kubectl apply -f infrastructure/kubernetes/namespace.yaml` creates `nova`; for other namespaces apply the same labels. Create a TLS Secret matching your DNS hostname and, if needed, an image pull Secret. Provide `nova-runtime` from your secret manager, mounted only as backend environment variables. No secret material is templated into a Helm release.
4. Supply `DB_URL`, `DB_USER`, `DB_PASSWORD`, `MIGRATION_USER`, `MIGRATION_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `SPRING_MAIL_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`. Stage and production require verified email; provision SMTP before admitting users. Optionally provide `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` and set `config.AI_ENABLED` to the string `true`. Never override security-related ConfigMap keys accidentally via the Secret. For a manual bootstrap, use a file outside the repository containing only backend keys, with restrictive permissions:

```sh
kubectl -n nova create secret generic nova-runtime --from-env-file="$NOVA_PRIVATE_ENV_FILE"
```

5. Build and publish both images under the same registry prefix and immutable revision tag. Set `NOVA_REGISTRY`, `NOVA_TAG`, `NOVA_HOST` and optionally `NOVA_PULL_SECRET`. From the repo root:

```sh
profile=staging   # development, staging or production
chart=infrastructure/helm/nova
helm lint "$chart" --strict -f "$chart/values-$profile.yaml"
helm template nova "$chart" -n nova -f "$chart/values-$profile.yaml" \
  --set-string registry="$NOVA_REGISTRY",tag="$NOVA_TAG",host="$NOVA_HOST" \
  | kubectl -n nova apply --dry-run=server -f -
helm upgrade --install nova "$chart" -n nova -f "$chart/values-$profile.yaml" \
  --set-string registry="$NOVA_REGISTRY",tag="$NOVA_TAG",host="$NOVA_HOST",pullSecret="$NOVA_PULL_SECRET" \
  --atomic --wait --timeout 8m
kubectl -n nova rollout status deployment/backend
kubectl -n nova rollout status deployment/frontend
```

6. Verify TLS, cookie flags, registration/verification, notifications, mailbox delivery, the AI confirmation workflow (if enabled), readiness and a private Prometheus scrape. The chart allows API traffic from frontend pods and metrics from the monitoring namespace. Configure environment-specific backend egress restrictions for DNS, data stores, SMTP, telemetry and approved providers. For secret rotation roll backend pods after updating the Secret. For rollback, inspect `helm history nova -n nova`, then use `helm rollback nova REVISION -n nova --wait`. Helm rollback does not reverse Flyway. Use forward-compatible migrations and a tested database recovery plan.

## GitHub Actions

`verify.yml` runs Maven verification with Testcontainers, SpotBugs, Angular tests/build, dependency checks, Helm lint/render, a Compose browser suite and image scans. A manual run on `main` with **publish** enabled transfers the same scanned images to the packages-write job and tags both in GHCR with the commit SHA. Do not bypass failing jobs.

`deploy.yml` is separate and manual. Configure GitHub environments `development`, `staging`, `production` with required reviewers, environment-scoped `KUBE_CONFIG_BASE64` (a restricted deployment identity, never cluster-admin), `NOVA_NAMESPACE`, `NOVA_HOST` and optional `NOVA_PULL_SECRET`. The runner must be able to reach the cluster API. Supply a previously published SHA from the correct repository. Enforce immutable image tags and an admission policy for trusted images. No public deployment or hosted run is implied by these files.
