# NOVA development status

**Current state — 2026-12-27, 0.1.0**: runnable locally, not certified for production. The sections below are chronological checkpoints, not separate outstanding work lists. Section 8 supersedes earlier counts. This repository was created locally; it was not pushed, published or deployed.

## 1. Inspection

Greenfield: no configured repository or attached code. No files to migrate. Java 25, Maven, PostgreSQL 17 tools and Helm available. Host Node 22.20 below Angular 22 minimum; use Node 24. Docker CLI absent, installed Podman machine initially unreachable. No existing credentials or deployed environments verified.

## 2. Architecture

Decisions: [system design](docs/architecture/README.md), [API and schema contracts](docs/api/README.md). One Spring Boot service, one Angular app, private PostgreSQL records, Redis sessions, same-origin CSRF, explicit assistant confirmation. Planned migrations V1 identity, V2 workspace, V3 AI. No implemented endpoints or test results yet. Next: build foundation, implement and exercise workspace workflows, AI, infrastructure, integration tests and final review in sequence.

Configuration required: database and Redis credentials, public origin, SMTP and sender, AI endpoint/model/key, registry, cluster access, TLS and telemetry destinations. No production readiness claim.

## 3. Foundation

Java 25, Spring Boot 4.2.1, Maven, Spring Security, Redis-backed HTTP sessions, CSRF, BCrypt, role and membership checks, reset revocation, rate limits, identity audit and V1 are implemented. Angular 22 application scaffolded. All `/api/auth` endpoints in the contract implemented. Java HTTP integration test passed against local PostgreSQL 17 and Redis 8 with a mocked mail transport: registration, email challenge reuse rejection, verification gate, sign-in, settings persistence, protected OpenAPI, password recovery, session revocation and logout. Fixed a security configuration bean name collision discovered at startup. SMTP delivery remains unverified.

V2 workspace migration also applied to the disposable database. Next: verify authenticated core collection contracts, authorized links, message delivery and recurrence; integrate V3.

## 4. Core

V2 implements workspace collections in [the contract](docs/api/README.md), with self-referencing tasks, dependency edges, completion history, dates, attachment bytes, and text-array tags. The two-account HTTP integration test executed and passed on real PostgreSQL/Redis: project, task update and recurring completion without duplicate effects, pagination, sanitized notes, folder, habit entry, goal, focus, event, automation history, notification read state, rejection of foreign references/edits/deletes and isolated reads. Frontend journeys, attachment edge cases and reminder timing still need review. Next: assistant policy, V3 and provider contract testing.

## 5. Intelligence

V3 added conversations, messages, usage reservations and a note search index. Implemented `/api/ai` contract: bounded lexical retrieval and history, streamed content, one allowlisted structured task proposal, confirmation using the normal task service, quota and failure paths. Live Redis refreshes signal private notifications. Spring AI's real adapter passed a local HTTP fixture test, including foreign-note exclusion, denied foreign and duplicate confirmations, simulated upstream failure and quota enforcement. Fixed a runtime Okio linkage conflict with OpenTelemetry by converging on OkHttp JVM 5.5.1. No real-provider billing, quality or SMTP test. No autonomous actions, web browsing or embeddings. Next: package and validate delivery artifacts and run the integrated suites.

## 6. Infrastructure

Multi-stage images, NGINX proxy, four-service Compose stack plus opt-in metrics/tracing stack, Helm workloads, restricted namespace, three profiles, CI and manually gated release workflows added. Compose config, Helm lint/render, Kubernetes 1.34 schema checks (10 resources/profile plus namespace), local Actuator readiness and Prometheus scrape passed. No container daemon, registry push, CI execution or cluster rollout verified. Runtime Secret, TLS and managed storage required. Next: correct the Trivy action tag, verify final workflows and complete UI review.

## 7. Integration

Clean Maven verification passed 14 tests (5 unit, 6 PostgreSQL repository/MVC, 3 full HTTP) using external disposable local services, no skipped tests. SpotBugs high-confidence gate passed. The 17 Angular tests and all 3 initial Chromium journeys passed against running Java, Angular, Redis and PostgreSQL, including mobile navigation. Fixed independent identity operations sharing one rate bucket and three missing form submit handlers. AI-disabled state exercised in browser; provider stream tested at Java adapter level. Remaining review at this point: preserve historic analytics on task reopen, goal history, production CSP, and final build/package checks.

## 8. Final local review

- Implemented the shell and protected routes for Today, projects, tasks, calendar, knowledge, goals, habits, focus, analytics, assistant, automations, notifications and settings. Dark/light themes, dashboard layout, keyboard palette, task quick capture, comments, attachments and persisted histories are connected to the API. See the [complete endpoint inventory](docs/api/README.md).
- V4 introduced `GET /api/completions`, `goals[].history` (last 30 changes) and per-date project deadline claims. Weekly task statistics now count actual completion transitions even if tasks reopen. Fixed the deprecated Redis namespace setting and scoped live refreshes to the deployment. Added explicit dashboard planning with authorized calendar context, a local next-task view when AI is off, route scroll restoration, CSP-compatible stylesheet loading and a valid pinned scan action.
- Clean Maven verification and high-priority SpotBugs checks passed: **15 Java tests** (5 unit, 7 PostgreSQL/MVC, 3 full HTTP), no skips. PostgreSQL 17 and Redis 8 were temporary local processes, not containers. Four migrations applied, including a V3-to-V4 upgrade. Redis TTL and namespace checked in a regression test and a live session. The Spring AI HTTP fixture verified streaming, contextual selection, failure and confirmation, not live model quality. Mail was intercepted by Mockito.
- Optimized Angular build passed, initial bundle 308.92 kB raw / 84.40 kB estimated transfer. **17 Angular tests** and **4 Playwright journeys** passed. The production Angular bundle ran under Windows NGINX using loopback addresses and a local document root, with the Java JAR and real data services. Journeys covered registration, login/logout, owner separation, project and task changes, comments, notices, notes, goals, habits, calendar, theme persistence, an upload, a real one-minute focus session, analytics and unavailable-provider behavior. After the final namespace change, smoke checks reconfirmed session TTL, private live refresh delivery and no horizontal page overflow on 13 authenticated routes at 1366, 768 and 390 px. Screenshots use disposable **Demo Studio** records, not seeded product data.
- Compose parsing, actionlint, strict Helm lint and Kubernetes 1.34 schema validation passed for all three profiles and the restricted namespace. The host had no working Docker/Podman engine. A standalone Compose CLI validated configuration only. Neither container execution nor Testcontainers startup, hosted Actions, image scanning, publishing, monitor-stack ingestion, cluster policies or deployments were verified.

### Known limits and next work

No failing local automated checks remain. This is a private owner-only application, not shared-workspace collaboration. No RLS policy, embeddings, external web browsing, automatic multi-record AI execution, malware scanner or production storage quota is included. Research assistance uses the configured model and selected notes. AI providers must implement the OpenAI-compatible chat API. Search terms are heuristic and bounded. A provider failure leaves the user prompt and failed usage record, not an invented answer. The assistant shows up to 100 conversations and 200 messages per conversation. Notification preference is global. Automation history includes success/skipped; a failed transaction rolls back and is logged, not stored as a durable failed execution. Analytics reads paged collections into browser memory. Timers survive route changes, not full tab reloads. Spring Boot 4 uses its supported JUnit Jupiter 6 platform rather than forcing JUnit 5.

1. Run `mvn clean verify` with Docker and no `NOVA_IT_*` overrides. Build the Compose stack using the root README, rerun `npm run e2e` and confirm restart persistence and the monitoring profile.
2. Configure isolated staging SMTP, sender, public origin and a vendor-approved AI endpoint, model and key. Verify real delivery, reset, token usage, cancellation, model responses and confirmation with test records only.
3. Configure a registry, private PostgreSQL and Redis, restricted namespace, TLS, runtime Secret, ingress and collector. Run the protected CI pipeline and review actual scan results. Follow [deployment](docs/deployment/README.md) for dry-run, rollout and recovery drills.
4. Before public availability, assess accessibility across browsers, high-volume projections and scheduler load, concurrent writes, upload quarantine/quotas, failure retention, IP attribution behind the actual ingress, backup restore and independent security review. No production readiness claim until these gates pass.
