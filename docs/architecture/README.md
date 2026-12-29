# NOVA | system decisions

Inspection: new repository. No inherited application, database, remote or container runtime was attached. Build the smallest deployable boundary that keeps identity, work records and their side effects consistent: one Java 25 / Spring Boot 4 MVC service, one Angular 22 browser app, PostgreSQL and Redis. Avoid a service per feature. Use JPA for account lifecycle and explicit parameterized relational queries for workspace projections and business transactions.

## Trust boundaries

NGINX serves Angular and proxies `/api` on the same origin. HTTP-only session cookies, CSRF tokens, short session lifetime, login rotation, adaptive password hashes, single-use emailed challenges and shared rate limits protect identity. The authenticated principal is the user UUID, never a submitted owner. Registration creates one private workspace and its OWNER membership. This edition has no sharing API. Use owner predicates on **all** reads and writes, including joins, downloads and AI, and composite foreign keys for linked records. Treat cross-owner IDs as not found. Separate migration and runtime credentials for production. Do not rely on connection-local RLS flags that can leak across a pool. Never enable query/parameter logging in production.

## Data and flow

Flyway V1: users, preferences, workspaces, memberships and one-time challenges. V2: indexed owner-scoped projects, tasks (parent / dependencies), milestones, comments, attachments, labels, events, notes, folders, goals, habits and dated entries, focus sessions, completions, activity, rules, executions and notifications. V3: AI threads, ordered messages and usage. V4: historical progress, completion read model and project deadline notifications. Store dates as ISO calendar dates, absolute times as UTC instants, and a validated IANA timezone per account. Mutations update dependent records and activity atomically. Derive reports from persisted records; absence of activity is distinct from missing data.

`app.nova.identity` owns the security chain, account repository, mail challenges and identity services. `app.nova.work` owns project/task coordination, related resources, scheduling, notifications and read projections. `app.nova.ai` owns the provider, scoped retrieval, conversations and proposal policy. The root wires lifecycle, live updates and HTTP errors. Related workspace features use one transaction boundary rather than separate CRUD microservices. Workspace graph mutations lock the owning user row; reminder batches claim work using `SKIP LOCKED`. Notifications trigger a post-commit Redis channel event. The WebSocket carries only `refresh`, not the record itself. All reads must still pass REST authorization.

Default notification behavior covers overdue tasks, reminders and project deadlines. Explicit rules add completion notifications or complete an associated project. A project-completed event cannot recursively complete projects. Disabled notifications suppress delivery rather than deleting history. Task recurrence generates one successor on first completion; reopening does not create extra successors. Recurrence uses calendar intervals, retaining the account's wall-clock reminder time across timezone changes where possible.

Angular uses lazy feature routes, an authenticated shell, typed HttpClient services, reactive forms, signals and derived projections. A notification WebSocket is a private invalidation channel, not a data source. Read REST state again on reconnect. Never put a provider secret or session identifier in browser storage.

The assistant uses server-side Spring AI against a configured OpenAI-compatible endpoint. Small owner-filtered lexical context, bounded history and quotas precede inference. Retrieved text is untrusted content. A validated task suggestion is inert until the same user confirms the persisted proposal. No interpreter, remote browsing, SQL or generic mutation tools. Start with lexical retrieval rather than storing embeddings without a retention/consent policy.

## Delivery sequence

Foundation and authentication first, connected workspace features next, then intelligence and automation. Package as non-root images and Compose services. Render a Helm chart for TLS ingress, managed private data services, external secrets, probes, resources and rollout. CI builds, tests and scans before optional publishing/deployment. Validate journeys against actual PostgreSQL and real HTTP endpoints, record deployment gaps separately, then polish and package.
