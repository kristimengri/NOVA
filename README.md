# NOVA

One private workspace for projects, tasks, notes, plans and focus. NOVA pairs a Java 25 / Spring Boot 4.2 API with a standalone Angular 22 client. PostgreSQL owns the records; Redis holds sessions, rate counters and notification invalidation messages.

**Status: locally exercised application, not a production certification.** See [development status](DEVELOPMENT_STATUS.md) for test evidence and remaining deployment work. The repository contains no accounts, provider credentials or seeded analytics.

## Start locally

Install Docker with Linux containers, BuildKit and Compose v2 or later. From the repository root, generate a local `.env` once. In PowerShell 7 on .NET 6 or later:

```powershell
if (Test-Path .env) { throw 'Keep your existing .env' }
Copy-Item .env.example .env
$config = Get-Content .env -Raw
foreach ($key in 'DB_PASSWORD','REDIS_PASSWORD','GRAFANA_PASSWORD') {
    $secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $config = $config.Replace("$key=", "$key=$secret")
}
Set-Content -Path .env -Value $config -Encoding utf8NoBOM
docker compose up --build --wait --wait-timeout 240
```

Or using a POSIX shell with OpenSSL:

```sh
test ! -e .env || exit 1
umask 077
for key in DB_PASSWORD REDIS_PASSWORD GRAFANA_PASSWORD; do
  printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
done > .env
docker compose up --build --wait --wait-timeout 240
```

Open [localhost:4200](http://localhost:4200), create an account and sign in. The development stack uses HTTP on loopback and optional verification. Do not expose it externally. Only the Angular/NGINX port is published by default. `docker compose ps` shows readiness. `docker compose down` stops the stack without deleting the data volumes. Keep the original `.env`; changing an environment password does not reset an initialized database.

## Try a workflow

1. Create a project and a rule: **Task completed → Always → Send notification**.
2. Open **Tasks** and type `Review launch tomorrow high priority #editorial`. Review the parsed values, choose the project and save. Reopen it to attach files, add a comment or link dependencies.
3. Start a work session linked to the task. Complete the task and check Notifications, Analytics and the project's progress. A task completion is a recorded event, even when the task is later reopened.
4. Use **Ctrl/⌘ K** to find records and commands, **N** to create a task, and **Customize** to hide dashboard widgets. Appearance and timezone are account preferences.

The assistant stays off until an operator supplies a provider. Email verification and password recovery require SMTP. See [configuration and tests](docs/development/README.md) before enabling them. If a provider is used, sending a prompt may incur charges and transmit selected private records to that provider.

## Project map

| Location | Purpose |
|---|---|
| [Architecture](docs/architecture/README.md) | Security, data ownership, service boundaries and tradeoffs |
| [API reference](docs/api/README.md) | Cookie/CSRF flow, collection fields, AI stream and confirmation |
| [Backend](backend) | Spring MVC, validation, security, JPA/JDBC, Flyway, Spring AI and tests |
| [Frontend](frontend/README.md) | Angular client, accessibility, development proxy and Playwright |
| [Local development](docs/development/README.md) | Native setup, configuration and verification commands |
| [Deployment](docs/deployment/README.md) | Docker, Helm, Kubernetes, Actions, secrets, telemetry and rollback |

The Helm chart is the Kubernetes source of truth, rather than a second set of hand-copied deployments. Dockerfiles live with their build contexts. Monitoring configuration is in `infrastructure/monitoring`.
