# Development and verification

## Native workstation

Use JDK 25, Maven 3.9+, Node 24.15+ on the 24.x line, npm 11, PostgreSQL 17 and Redis 8. Use an empty private database and password-protected loopback Redis, not a shared production instance. The Maven build and Angular application do not read `.env` directly. Inject environment variables into the backend process. For example, in PowerShell, starting with `DB_PASSWORD` and `REDIS_PASSWORD` already supplied by your local secret manager:

```powershell
$env:DB_URL = 'jdbc:postgresql://127.0.0.1:5432/nova'
$env:DB_USER = 'nova'
$env:REDIS_HOST = '127.0.0.1'
$env:REDIS_PORT = '6379'
$env:PUBLIC_ORIGIN = 'http://localhost:4200'
$env:COOKIE_SECURE = 'false'
$env:REQUIRE_VERIFICATION = 'false'
$env:SERVER_ADDRESS = '127.0.0.1'
$env:MANAGEMENT_SERVER_ADDRESS = '127.0.0.1'
Set-Location backend
mvn spring-boot:run
```

In another terminal from the repository root:

```powershell
Set-Location frontend
npm ci
npm start
```

The dev server forwards `/api/**` and WebSocket upgrades to port 8080. Visit `http://localhost:4200` using the exact configured hostname. The API defaults to secure cookies and mandatory verification outside Compose. The management port is 9090, with `/actuator/health/liveness`, `/actuator/health/readiness` and `/actuator/prometheus`; never publish this port through the public proxy. `API_DOCS=true` enables authenticated `/v3/api-docs` and `/swagger-ui/index.html` on the backend directly. Use a local same-host login cookie. Public NGINX only forwards `/api/`.

Flyway applies V1–V4 on startup; Hibernate validates mappings, it does not own DDL. Do not edit applied migrations. V1 registers users and one owner membership; V2 establishes the normalized workspace graph, V3 adds conversations and retrieval, V4 adds a completion view, progress snapshots and deadline claims. Schema changes must remain compatible with older replicas during rollouts.

## Configuration

| Setting | Behavior |
|---|---|
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | Required for native and Helm. Compose constructs the URL and username. `DB_POOL` defaults to 12 connections per API replica. |
| `MIGRATION_USER`, `MIGRATION_PASSWORD` | Optional separate Flyway identity. Default is the runtime database role, appropriate only for local development. |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS` | Authenticated Redis. Port defaults to 6379. `SESSION_NAMESPACE` gives each deployment distinct keys and a notification channel. Use a dedicated trust boundary for session storage. |
| `PUBLIC_ORIGIN`, `COOKIE_SECURE`, `REQUIRE_VERIFICATION` | Exact external scheme, host and optional port without a trailing slash. Cookies are HTTP-only except the CSRF cookie. Allow insecure cookies only on loopback. |
| `SPRING_MAIL_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Configure together for email links. Authenticated STARTTLS on port 587 by default. The sender must be allowed by the relay. Do not send real credentials without TLS. |
| `AI_ENABLED`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` | Default off. Set all four on the **server**. Use an OpenAI-compatible chat-completions base URL including its version prefix, e.g. `https://api.openai.com/v1`. Select a model supporting streaming tool calls, usage chunks and `max_completion_tokens`. HTTP is restricted to loopback. |
| `AI_DAILY_LIMIT` | Default 40 attempts per rolling 24 hours per account, one active turn per owner; failures also count. Up to 2,048 output tokens. A stale reservation is reclaimable after two minutes. |
| `TRACING_ENABLED`, `OTLP_ENDPOINT`, `TRACE_SAMPLE` | Optional OTLP HTTP traces. Default sampling 0.1. See deployment instructions. |

The development Compose file forwards the settings in `.env.example`; for other overrides add a local Compose override or pass variables to the native process. Regenerate containers after configuration changes. Never place application secrets in `frontend`, Angular environment files, build arguments, CLI history or committed Helm values.

**Provider behavior.** Chat uses bounded recent history (8 messages), up to 12 relevant open tasks, 8 calendar events, 6 projects, 5 goals and 4 matching note excerpts, depending on the question. The model is not a trusted authority. Only `propose_task` is recognized; confirmation rechecks the owner, referenced project and payload and uses the ordinary transactional task service. A fresh conversation sends no other thread history. Note shortcuts prefill editable excerpts. Review them before sending. No external search, filesystem, shell or SQL execution is provided. Retrieval is lexical; it can miss synonyms or non-English prompts. No hidden calls run on page load.

**Email.** Register with verification enabled, open the delivered link and confirm before signing in. Recovery and verification links expire after 30 minutes and are single use. New challenges replace previous ones of the same purpose. A password reset invalidates prior sessions on the next protected request. If SMTP is absent, email-dependent operations return 503; there is no logged or API-returned recovery token.

## Verification

From `backend`, `mvn test` runs business unit tests. `mvn clean verify` also runs repository/MVC and real HTTP integration tests. JUnit Jupiter uses the version managed by Spring Boot 4 (JUnit 6, the successor to JUnit 5); no incompatible platform downgrade. Mockito intercepts outbound email in tests and a loopback HTTP fixture exercises the Spring AI client. Testcontainers provisions PostgreSQL and Redis by default and needs a working Docker-compatible engine.

Without Docker, supply **all** of `NOVA_IT_DB_URL`, `NOVA_IT_DB_USER`, `NOVA_IT_DB_PASSWORD`, `NOVA_IT_REDIS_HOST`, `NOVA_IT_REDIS_PORT`, `NOVA_IT_REDIS_PASSWORD` for disposable standalone services. The database must permit schema creation. Tests create accounts and persistent records. Do not reuse your development database. Missing infrastructure fails the suite rather than skipping it.

```powershell
mvn clean verify
mvn com.github.spotbugs:spotbugs-maven-plugin:4.9.8.3:check "-Dspotbugs.threshold=High"
```

From `frontend`, run `npm ci`, `npm run build`, `npm test -- --watch=false`, `npx playwright install chromium` and `npm run e2e`. The last command requires an already-running isolated application with optional verification. Set `BASE_URL` and `PUBLIC_ORIGIN` consistently. The focus workflow takes a real minute. With no configured provider, the browser verifies the unavailable state; with one, it sends a real request. Use only test data.

For login failures, check both origins and the Secure flag first; a fresh CSRF cookie must be fetched after login/logout. For readiness failures check PostgreSQL connectivity, migration rights and Redis authentication before restarting. If the development database volume predates a password change, restore the correct secret or rotate it in PostgreSQL; do not delete the volume to troubleshoot.
