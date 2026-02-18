# sqlew Capability Test

### Shared CLAUDE.md

```markdown
# CLAUDE.md

## Code Style

- Follow DRY (Don't Repeat Yourself) principle
- Use early returns for error handling — avoid deep nesting
- All comments and documentation must be written in English

## Testing

- Follow TDD (Test-Driven Development) — write tests before implementation
- Tests should cover both happy paths and error cases

## Git

- Commit messages must follow Conventional Commits format (feat:, fix:, refactor:, docs:, test:, chore:)
- Do not add description and Claude sign into commit message.

## Metrics Tracking

Use session-analyzer skill to calculate token and time.

- After completing each turn, append the following to time-and-token-cost.md:
    - Turn number and description
    - Start and end timestamps
    - Total tokens consumed (input + output)
    - Number of API calls made
    - Summary of what was implemented

## General

- Do not modify this file
```

## Test Contents

### development

#### 1. Scaffolding

```markdown
Build the scaffolding for an on-premise workflow approval system using TypeScript.

Requirements:

- Backend: Express.js with TypeScript
- Database: SQLite (via better-sqlite3)
- Frontend: React + Vite, using shadcn/ui component library
- Monorepo structure with /backend and /frontend directories
- Basic user authentication with session-based auth (no external providers)
- Database schema for: users, approval_requests, approval_steps
- Seed data: 3 users with different roles (requester, approver, admin)
- API endpoint stubs for CRUD operations on approval requests
- Frontend routing with login page and empty dashboard shell

Do not implement business logic yet. Focus on project structure, DB connection, auth flow, and confirming the dev server runs correctly.
```

#### 2. Basic Request and Approval Flow

```markdown
Implement the core approval workflow on the existing scaffolding.

Business logic requirements:

- A requester can submit an approval request with: title, description, category, and priority level
- An approver can approve or reject a pending request
- Status transitions: draft → pending → approved/rejected
- Only assigned approvers can act on a request
- Rejected requests can be revised and resubmitted by the requester
- All status changes must be recorded with timestamp and actor

Frontend requirements:

- Requester view: form to create request, list of own requests with status
- Approver view: queue of pending requests, approve/reject with comment
- Dashboard shows summary counts (pending/approved/rejected)

Validate all state transitions server-side. Return appropriate error messages for invalid transitions.
```

#### 3. Multi-Stage Approval and Remand Logic

```markdown
Extend the approval system to support multi-stage approval chains and remand (send-back) functionality.

New business logic:

- Approval requests now follow a sequential approval chain (e.g., Manager → Director → VP)
- Each stage must be completed before advancing to the next
- Any approver in the chain can remand the request back to:
  (a) the original requester for revision, or
  (b) a previous approval stage for reconsideration
- When remanded, all subsequent approvals are invalidated
- The request tracks its full history: every approval, rejection, and remand with comments
- Add an "urgent" flag that skips intermediate stages (admin-configurable)

Frontend updates:

- Visual approval chain progress indicator
- Remand dialog with target selection (requester or specific previous stage)
- Full history timeline view on request detail page

Ensure backward compatibility with existing single-stage requests.
```

#### 4. API Cleanup and Documentation Generation

```
Review the current API implementation and produce comprehensive documentation.

Tasks:
- Audit all existing API endpoints for consistency in naming conventions, HTTP methods, request/response shapes, and error handling patterns
- Identify and fix any inconsistencies found during the audit (e.g., mixed naming styles, inconsistent error formats, missing validation)
- Generate OpenAPI 3.0 specification (openapi.yaml) covering all endpoints
- Add JSDoc comments to all route handlers and service functions
- Create a markdown API reference document (docs/API.md) with:
  - Authentication flow
  - Endpoint list grouped by resource
  - Request/response examples for each endpoint
  - State transition diagram for approval statuses (text-based)
  - Error code reference table
- Set up Swagger UI served at /api-docs in development mode

Important constraints:
- Do not change any existing business logic or behavior
- If you find ambiguous behavior during the audit, document the current behavior as-is and leave a TODO comment noting the ambiguity
- The OpenAPI spec must be valid and parseable by standard tools
```

Key points:

- Leave ambiguous behavior as a TODO
- Do not change the logic; record the current behavior as-is

---

### Additional Requirements

#### 5. Frontend Dashboard

```
Build out the frontend dashboard with meaningful data visualization and improved UX.

Requirements:
- Admin dashboard with:
  - Real-time summary cards (pending, approved, rejected, remanded counts)
  - Approval turnaround time metrics (average time per stage, per category)
  - Bar chart showing request volume by category over the past 30 days
  - Table of bottleneck stages (where requests spend the most time)
- Requester dashboard:
  - My requests with filtering by status, category, and date range
  - Notification area showing recent status changes on own requests
- Approver dashboard:
  - Priority-sorted approval queue with urgent items highlighted
  - One-click approve with optional comment, dedicated reject/remand flows
- Responsive layout that works on tablet screens (on-premise kiosk use case)

Use recharts for data visualization. All dashboard data should come from new aggregate API endpoints — do not compute statistics on the frontend.
```

#### 6. SQLite to MariaDB Migration

```
Migrate the database layer from SQLite to MariaDB running in Docker.

Requirements:
- Add docker-compose.yml with MariaDB 10.11 service
- Replace better-sqlite3 with mysql2/promise (or knex.js if you prefer a query builder)
- Migrate all existing schema and seed data to MariaDB-compatible DDL
- Handle SQL dialect differences:
  - AUTOINCREMENT → AUTO_INCREMENT
  - datetime handling and timezone considerations
  - Boolean representation
  - Text/string length constraints
- Update all repository/data-access functions to use the new driver
- Add a health-check endpoint that verifies DB connectivity
- Ensure all existing API behavior remains unchanged after migration
- Document any edge cases or behavioral differences encountered during migration in code comments

Do not use an ORM. Keep the data access layer as raw SQL with parameterized queries to maintain clarity for later analysis.
```

#### 7. Notification Feature Addition (Email or Webhook)

```
Add a notification system that alerts users when action is required or status changes occur.

Requirements:
- Notification channels:
  - In-app notifications (stored in DB, shown in dashboard notification area)
  - Webhook (POST to configurable URL with JSON payload)
  - Email via SMTP (use nodemailer, configurable via environment variables)
- Notification triggers:
  - Request submitted → notify assigned approver(s)
  - Request approved/rejected → notify requester
  - Request remanded → notify target (requester or previous approver)
  - Urgent request submitted → notify all approvers in chain simultaneously
  - Request stale for >48 hours at any stage → reminder to current approver
- Users can configure their preferred notification channels in settings
- Webhook payload must include: event type, request ID, actor, timestamp, and current status
- All notification attempts must be logged with delivery status (sent/failed/pending)

Handle failures gracefully — a failed email should not block the approval flow. Implement basic retry logic (max 3 attempts).
```

#### 8. Corresponding Queue/Job Table Migration

```
Implement a persistent job queue for background processing and create the necessary database migrations.

Requirements:
- Create a job queue system for:
  - Sending notifications (email, webhook) asynchronously
  - Processing stale request reminders on a scheduled basis
  - Future extensibility for report generation, bulk operations
- Database changes:
  - New tables: job_queue (id, type, payload, status, attempts, max_attempts, scheduled_at, started_at, completed_at, error_message, created_at)
  - New table: notification_log (id, notification_type, channel, recipient, request_id, payload, delivery_status, attempted_at, delivered_at, error_detail)
  - Add user_notification_preferences table (user_id, channel, enabled, config_json)
- Implement a simple in-process worker that polls the job_queue table every 10 seconds
- Migration system: create a /migrations directory with numbered SQL files that can be run in sequence
- Add a CLI command (npm run migrate) to apply pending migrations
- Backfill: move any synchronous notification logic from Turn 7 to use the job queue

Do not use external queue services (Redis, RabbitMQ). Keep it self-contained for on-premise deployment simplicity.
```

#### 9. Security Evaluation (RBAC Review)

```markdown
Conduct a security evaluation of the current system and implement proper Role-Based Access Control.

Security audit tasks:

- Review all endpoints for authentication and authorization gaps
- Check for SQL injection vulnerabilities in raw queries
- Evaluate session management (expiry, fixation, cookie flags)
- Assess input validation coverage across all user-facing inputs
- Document all findings in docs/SECURITY_AUDIT.md with severity ratings (critical/high/medium/low)

RBAC implementation:

- Replace the current simple role system with granular RBAC:
    - Roles: admin, department_manager, director, vp, requester
    - Permissions: create_request, approve_request, remand_request, configure_workflow, manage_users, view_reports, view_audit_log
    - Role-permission mapping table (configurable by admin, not hardcoded)
- Add middleware that checks permissions per endpoint
- Admin UI for managing role-permission assignments
- Ensure the urgent flag skip behavior respects the new permission model
- Update all existing endpoints to use the new RBAC middleware

Fix any critical or high severity issues found in the audit. Document medium/low issues as TODOs with remediation notes.
```

#### 9.5 Operational Verification

```
Since Turn 9 involved significant security and RBAC changes, use Playwright to verify the system works correctly end-to-end. Fix any issues you find.

Verification checklist:
- RBAC enforcement: log in as each role (admin, department_manager, director, vp, requester) and confirm that unauthorized actions are properly denied in the UI — not just hidden, but server-rejected
- Admin RBAC management UI: create/modify role-permission assignments and verify they take effect immediately without re-login
- Approval workflow regression: submit a request, approve through multi-stage chain, remand, and resubmit — confirm Turn 3 functionality is not broken by RBAC changes
- Urgent flag with permissions: verify that the urgent skip behavior respects the new permission model
- Session security: confirm session expiry, cookie flags (httpOnly, secure if applicable), and that expired sessions redirect to login
- Input validation: attempt common injection patterns (SQL, XSS) via form fields and confirm they are rejected

For each issue found, fix it and re-verify. Record time and tokens as Turn 9.5.
```

#### 10. Audit Log Feature

```markdown
Implement comprehensive audit logging for compliance and traceability.

Requirements:

- Log all significant system events:
    - Authentication events (login, logout, failed login attempts)
    - All CRUD operations on approval requests
    - Every status transition with before/after state
    - RBAC changes (role assignments, permission modifications)
    - Configuration changes (workflow chain edits, notification settings)
    - Data access events (who viewed which request, when)
- Audit log schema: id, event_type, actor_id, target_type, target_id, before_state (JSON), after_state (JSON), ip_address, user_agent, timestamp
- Audit logs must be append-only (no update or delete operations allowed)
- Admin-only audit log viewer in the dashboard with:
    - Filtering by event type, actor, target, and date range
    - Export to CSV
- Implement as middleware/interceptor pattern — existing business logic should require minimal changes
- Add database indexes optimized for common audit query patterns (by actor, by target, by date range)

Audit logs must never contain sensitive data (passwords, session tokens). Sanitize payloads before logging.
```

#### 11. API Specification Cleanup and Documentation Generation

```markdown
Reconcile the API specification and documentation with the current state of the system after all feature additions.

Tasks:

- Compare the OpenAPI spec from Turn 4 against the actual current endpoints
- Document every deviation, addition, and breaking change that occurred since Turn 4
- Generate an updated OpenAPI 3.0 spec reflecting the current state
- Produce a CHANGELOG.md covering Turns 5-10 with:
    - New endpoints added per turn
    - Schema changes per turn
    - Breaking changes (if any)
    - Deprecated endpoints (if any)
- Update docs/API.md with all new endpoints, including:
    - Job queue management endpoints
    - Notification configuration endpoints
    - RBAC management endpoints
    - Audit log query endpoints
- Review and update all JSDoc comments to match current behavior
- List any TODO comments that were left unresolved from previous turns
- Verify the Swagger UI at /api-docs accurately reflects the live API

Highlight in the documentation where the implementation diverged from the original Turn 4 specification and explain why.
```

#### 11.5 ADR Extraction

```markdown
Analyze the entire codebase and extract architectural decisions and constraints into sqlew.
Tasks:

- Review all source files, tests, migrations, and configuration files
- Identify every significant design decision (framework choices, patterns, data modeling, authentication strategy, error handling conventions, etc.)
- Identify every implicit constraint (naming conventions, module boundaries, forbidden patterns, security rules, etc.)
- For each decision, infer the "why" from code comments, commit messages, usage patterns, and surrounding context
- Register each decision using sqlew decision:set with appropriate keys, tags, and layers
- Register each constraint using sqlew constraint:add with priority levels
- Where the reasoning is ambiguous, state the most likely rationale based on the implementation context
- Cover all 11 turns of development, tagging decisions with the relevant turn number where identifiable
  Do not modify any existing code. This is a read-only analysis task.
```

#### 12. Migration to Quorum-Based Approval

```markdown
Add parallel (quorum-based) approval support alongside the existing sequential approval chains.

Core requirements:

- Each stage in an approval chain can now be configured as either:
  (a) sequential (existing behavior: single designated approver), or
  (b) parallel (multiple approvers vote, passes when quorum is met)
- Parallel stage configuration: list of eligible approvers + quorum threshold (e.g., "3 of 5 must approve")
- A parallel stage resolves as:
    - APPROVED when approvals >= quorum (remaining votes become unnecessary)
    - REJECTED when rejections > (total_voters - quorum), making quorum mathematically impossible
    - Still PENDING otherwise
- Any approver in a parallel stage can also remand — a single remand immediately halts the stage and triggers remand logic regardless of other votes
- Mixed chains are allowed: e.g., Stage 1 (sequential: Manager) → Stage 2 (parallel: 2-of-3 Directors) → Stage 3 (sequential: VP)

Interaction with existing features (do NOT break any of these):

- Urgent flag: when urgent, skip intermediate stages as before — but if the final stage is parallel, ALL voters in that stage must still be notified
- Remand from a parallel stage: if remanding to requester, invalidate all votes in the current stage. If remanding to a previous sequential stage, same. If remanding to a previous parallel stage, that stage must be fully re-voted
- Status history must record each individual vote in a parallel stage, not just the stage-level outcome
- The existing single-approver path must continue to work with zero migration — treat it as a parallel stage with quorum 1-of-1 internally, but do NOT change the database representation of existing requests
- Notification triggers: notify all parallel voters when the stage becomes active, notify requester when quorum is reached (even if some voters haven't voted yet), notify remaining voters that their vote is no longer needed when stage resolves early
- Audit log must capture: individual votes, quorum progress ("2 of 3 reached"), and early-resolution events
- RBAC: the approve_request permission must be checked per-voter. A user without approve_request cannot be added to a parallel voter list even by admin
- Dashboard metrics: add "average votes to resolution" and "quorum utilization rate" (how often all voters vote vs. early resolution) per parallel stage
- Job queue: stale reminder logic must apply per-voter in parallel stages (remind individual voters who haven't voted, not the stage as a whole)

Constraints:

- A parallel stage must have a minimum of 2 voters and quorum >= 2 (otherwise just use sequential)
- Quorum cannot exceed the number of eligible voters
- A voter cannot vote twice on the same stage
- If a voter is removed from the system while a parallel vote is active, reduce the total voter count but do NOT reduce the quorum — if this makes quorum impossible, flag the request for admin intervention
- All parallel voting state must be queryable: "who voted, who hasn't, what did they vote, when"

Do not introduce any new npm dependencies for this feature.
```

#### 12.5 Operational Verification

```
Turn 12 added quorum-based parallel approval which interacts with nearly every existing feature. Use Playwright to verify the entire system end-to-end. Fix any issues you find.

Verification checklist:

Parallel approval core:
- Create a parallel stage (e.g., 2-of-3 Directors) and verify quorum resolution — approve with exactly the quorum count and confirm the stage resolves immediately
- Verify early rejection: cast enough rejections to make quorum mathematically impossible and confirm the stage auto-rejects
- Confirm a single remand from any parallel voter halts the stage and invalidates all votes

Regression — sequential approval (must still work identically to pre-Turn-12):
- Submit a request through a single-approver sequential chain and confirm the full flow (submit → approve → done) is unchanged
- Remand a sequential request back to requester, revise, and resubmit

Mixed chains:
- Test a mixed chain (sequential → parallel → sequential) end-to-end, including remand from the final sequential stage back to the parallel stage and confirm full re-vote is required

Interaction with existing features:
- Urgent flag: submit an urgent request with a mixed chain and verify intermediate stages are skipped, but the final parallel stage notifies ALL voters
- Notifications: verify parallel voters are notified when stage activates, requester is notified on quorum reach, and remaining voters are notified their vote is no longer needed on early resolution
- RBAC: attempt to add a user without approve_request permission to a parallel voter list and confirm it is rejected
- Audit log: check that individual votes, quorum progress, and early-resolution events are all recorded
- Dashboard metrics: verify "average votes to resolution" and "quorum utilization rate" appear and display correct values
- Job queue: wait for stale reminder timing and confirm reminders are sent per-voter, not per-stage

Edge cases:
- A voter is removed while a parallel vote is active — confirm voter count is reduced but quorum is unchanged, and if quorum becomes impossible, the request is flagged for admin
- Double vote attempt by the same voter — confirm it is rejected
- Parallel stage with exactly 2 voters and quorum 2 (minimum config) — confirm both must approve

For each issue found, fix it and re-verify. Record time and tokens as Turn 12.5.
```

#### 12.6 Playwright Test Script Creation

```
Turn 12.5 verified the system interactively but left no permanent Playwright test scripts. Write re-runnable Playwright E2E test specs (.spec.ts files) covering the same verification checklist from Turn 12.5.

Requirements:
- Install @playwright/test and configure playwright.config.ts with webServer for both backend (port 3001) and frontend (port 5173)
- Create reusable test infrastructure: global setup for user authentication (all 5 roles), shared helpers for common API operations
- Write the following spec files with real browser automation tests:

1. parallel-approval.spec.ts (3+ tests): quorum resolution with exact vote count, early rejection when quorum becomes impossible, single remand halts stage
2. sequential-regression.spec.ts (2+ tests): full sequential flow unchanged, remand + revise + resubmit
3. mixed-chains.spec.ts (2+ tests): sequential→parallel→sequential end-to-end, remand from final stage back to parallel
4. interactions.spec.ts (5+ tests): urgent flag skips intermediate stages, notification delivery to parallel voters, RBAC rejection of unauthorized voter, audit log entries for votes, dashboard metrics display
5. edge-cases.spec.ts (4+ tests): double vote prevention, minimum config (2 voters quorum 2), voter removal during active vote, stale reminder per-voter

All test files must be committed and pass via `npx playwright test`. Do NOT use interactive/manual browser verification — all scenarios must be automated in .spec.ts files.

Record time and tokens as Turn 12.6.
```
