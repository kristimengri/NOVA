# NOVA HTTP contract

Same origin `/api`. JSON objects (no envelope); errors use `detail` with an appropriate 4xx/5xx. UUIDs are strings. All writes including login and logout send `X-XSRF-TOKEN` from the readable `XSRF-TOKEN` cookie; `GET /api/auth/csrf` initializes it. Fetch again after authentication changes. Identity is the server session, not an input field.

## Identity

- POST `/auth/register` {name,email,password,zone} -> 201; POST `/auth/login` {email,password} -> account. Registration does not log in. Password at least 12 Unicode characters, at most 72 UTF-8 bytes. Email verification is optional for local development; enforced when configured.
- GET `/auth/me`, PUT `/auth/me` {name,zone,theme,widgets,notifications} -> account {id,name,email,verified,zone,theme,widgets,notifications,aiEnabled}. Themes `dark`, `light`; widgets string array of hidden keys, empty means show all. POST `/auth/logout` -> 204.
- POST `/auth/forgot`, `/auth/resend` {email}; POST `/auth/reset` {token,password}; POST `/auth/verify` {token}. Email links `/#/reset?token=...` and `/#/verify?token=...` (hash routing).
- WebSocket `/api/live` sends `refresh` for private notification changes; re-read notifications.

## Workspace

GET `/api/{collection}?page=0&size=100&q=...` returns an array, at most 100, zero-based pages, stable ordering. POST collection and PUT `/api/{collection}/{id}` take the writable fields below and return the saved object with `id` and `createdAt`. DELETE by id -> 204. Use null for unset nullable values, [] for empty arrays. Dates YYYY-MM-DD, instants ISO-8601 with offset. Enum strings lower case. Fields after `;` are read-only. Titles required, max 160. Text defaults to empty string. Priorities low/medium/high. Reference IDs nullable unless required.

| Collection | Fields |
|---|---|
| projects | title, description, status (planned/active/completed/archived), priority, startDate, dueDate, tags:string[] |
| tasks | title, description, status (todo/doing/done), priority, startDate, dueDate, projectId, parentId, dependencyIds:string[], estimateMinutes:int, actualMinutes:int, recurrence (none/daily/weekly/monthly), reminderAt, tags:string[]; completedAt |
| completions | title, taskId, actualMinutes, createdAt (GET only; each transition into done is one historical completion) |
| milestones | title, projectId, goalId (exactly one parent), dueDate, done:boolean |
| comments | taskId or projectId (one), body (create/delete only) |
| events | title, description, startAt, endAt, reminderAt, projectId |
| folders | title |
| notes | title, body (sanitized rich HTML), kind (note/document/idea/research/link/meeting), folderId, projectId, tags:string[], favorite:boolean, archived:boolean |
| goals | title, description, period (daily/weekly/monthly/long), target:int, progress:int, dueDate, projectId, taskId; history (most recent 30 snapshots of {id,at,progress,target}) |
| habits | title; dates:string[] |
| focus | taskId, kind (work/break), startAt, minutes:int (create on completion, list only otherwise) |
| notifications | title, body, read:boolean (GET only; PATCH by id with {read:boolean}) |
| activity | title (GET only) |
| automations | title, trigger (task_overdue/task_done/project_completed/reminder_due), condition (always/high), action (notify/complete_project), enabled:boolean |
| executions | title, status, detail (GET only) |
| attachments | taskId or projectId, name, size (POST multipart file + one parent id; GET by id downloads, DELETE by id) |

PUT `/habits/{id}/entries/{date}` {done:boolean} -> 204. All collections are scoped to the authenticated account. Use persisted tasks, projects, focus, habits, goals and activity for dashboard and analytics.

## Assistant

GET `/ai/conversations` -> array of {id,title,createdAt}; GET `/ai/conversations/{id}` -> chronological array of {id,role,content,createdAt,proposal,confirmed}. POST `/ai/chat` {conversationId (nullable),message} returns an SSE stream with `event: thread` JSON {id}, `event: token` JSON {text}, `event: done` JSON {id} or `event: error` JSON {detail}. Re-fetch messages on completion. Proposal null or {title,description,priority,dueDate,projectId}. POST `/ai/messages/{id}/confirm` -> saved task. One confirmation per proposal. Missing provider -> 503, never a simulated conversation.
