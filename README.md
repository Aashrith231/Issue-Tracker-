# IssueRadar

IssueRadar ranks open issues from GitHub repositories you choose. It reads public GitHub activity, identifies competing work and explains each score. It never posts to GitHub. It runs without paid AI services.

## Start locally

Use Node.js 22.18 or later with npm. The tested runtime is Node 22.20. Git is only required for optional local inspection. From the project directory run

```sh
npm ci
npm run build
npm start
```

Open [IssueRadar on localhost](http://127.0.0.1:4173). For development, run `npm run dev` instead of the build and start commands. On systems with PowerShell script restrictions use `npm.cmd`. Node 22 can print an experimental warning for its built-in SQLite module.

1. The dashboard opens your saved GitHub workspace. A new installation starts empty. Only repositories added to this installation are monitored. Fictional data is confined to isolated browser tests.
2. Click **Scan now** or **Repositories → Add repositories**. Enter public GitHub organization URLs, repository URLs or owner/repository pairs, separated by lines, commas or spaces. Organization discovery skips archived and disabled repositories. Review the selection before starting. Repository names are validated against GitHub by the worker.
3. **Add and scan** queues the selected repositories. Progress and retry times appear on the dashboard and in Repositories. Repository switches pause monitoring and hide the associated issues without deleting their history. Repeat organization discovery to pick up newly created repositories.
4. Start with **Recommended**. Use **All issues** to inspect excluded claims, uncertain evidence and other statuses. Click a card for the evidence, score breakdown, investigation roadmap and contribution rules. The bookmark saves the issue. The overflow menu tracks investigations and dismissals locally.
5. Use **Settings** in the live workspace to change weights and scan frequency. The main scan button queues an incremental scan after the initial sync. The adjacent menu offers a full scan. The download menu exports all filtered results across pages as CSV or JSON.
6. Use **Activity feed** for changes or new opportunities. GSoC mode adjusts the default ordering and highlights deeper work. Filter contribution scope to separate introductory and substantial issues.

## Configuration and privacy

Copy `.env.example` to `.env` next to package.json and restart the server after changing it. Existing process environment variables take precedence. Loopback-only use works with the defaults. Docker and remote access require an application password.

| Setting | Behavior |
| --- | --- |
| APP_PASSWORD | Required for Docker, a network listener or PUBLIC_HOST. Use a unique random password of at least 16 characters. The HTTP Basic username is `issueradar`. |
| GITHUB_TOKEN | Server-only personal access token. Use a minimally scoped, read-only token limited to public data. Enables batched GraphQL closing references and increases the available API budget. |
| DATA_DIR | SQLite directory, default `data`. Mount this directory on persistent storage when hosting. |
| HOST, PORT | Default `127.0.0.1` and `4173`. Keep the service on loopback for local use. |
| PUBLIC_HOST | Additional allowed hostname for an HTTPS reverse proxy, without a port. Preserve the original Host header. |
| PUBLIC_DASHBOARD | Set to `1` on a production deployment with `APP_PASSWORD` set to let anyone browse the dashboard at `/`. Sign in at `/admin` to manage the workspace. Defaults to private. |
| WEBHOOK_URL | Optional trusted HTTPS endpoint. After a live job, the server posts JSON containing repository, count and up to 50 recent change events. This shares issue metadata with that endpoint. |
| ALLOW_CLONE | Set to `1` to show the per-issue shallow clone action. Requires Git and temporary disk space. |

The API returns booleans for credential availability. No browser token entry or storage is required. Never put secrets in Vite variables, URLs or commits. Keep the environment file private. The database stores fetched content, issue history and bookmarks in plaintext. Use OS permissions and encrypted storage where appropriate. Backup the whole data directory with the service stopped, including any WAL files. Excluding a repository retains local data.

Each installation has one shared workspace. Anyone with its password can view and modify all tracked repositories and settings. Serve remote access through HTTPS because HTTP Basic sends credentials with requests. The production listener requires a password for non-loopback binds or a configured public hostname. The health endpoint is public. Development mode is loopback-only. The server validates Host and write origins, requires JSON mutations, restricts GitHub requests to fixed hosts, blocks redirects and validates source names. Repository content is rendered as text. If source inspection is enabled, a temporary bare clone is read without executing any project code or installing dependencies. Only enable it where network and disk usage are acceptable.

## Container deployment

On Railway, set `PUBLIC_DASHBOARD=1` on the IssueRadar service and redeploy to publish the dashboard. Keep the existing password, public hostname and SQLite volume. Visitors can browse and filter scanned issues or follow links to GitHub. Only the owner can change repositories, run scans, save bookmarks or change settings. Review the enabled repositories in the owner workspace before publishing. Results reflect the most recent completed scans, and Railway Free may pause scans while the service sleeps.

Use Docker Engine and Compose v2. Copy `.env.example` to `.env` and set `APP_PASSWORD` before starting. Generate a password locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set `GITHUB_TOKEN` for larger repositories. From this directory run

```sh
docker compose up --build --wait
docker compose logs -f issueradar
```

Open [the dashboard](http://127.0.0.1:4173) and sign in as `issueradar` with your application password. The Compose configuration binds the host port to loopback and mounts the named volume `radar-data`. The runtime uses an unprivileged Node user. The health check queries `/api/health`. Set environment values in the launching environment or a private `.env` file. The build context uses an allowlist and excludes credentials and runtime data. Stop with `docker compose down` to retain the volume. Avoid running multiple workers against the same database.

### Serving a domain

For a single Linux host, point your domain at the host, allow ports 80 and 443, and set `PUBLIC_HOST` to the exact hostname in `.env`. Keep the Compose port on loopback. Run Caddy on the host with the following site block, substituting your hostname and configured host port.

```caddyfile
radar.example.org {
    reverse_proxy 127.0.0.1:4173
}
```

After changing environment values, run `docker compose up -d --wait`. Verify the public HTTPS health endpoint returns `{"ok":true}` and an anonymous request to `/api/state` returns HTTP 401. Use a single always-on instance with writable persistent storage. Static hosting cannot run the Node worker or SQLite database. The GitHub Actions workflow runs tests, builds the image and checks startup and authentication on pushes and pull requests.

## Architecture

- **Browser** — React, TypeScript, Vite, Inter and Lucide. The client displays snapshots, filters and sorts locally, paginates in groups of 12, and polls more frequently during scans. Preferences and issue marks persist in SQLite. Theme and last-read feed position are browser-local.
- **Server** — Express and Zod handle inputs, source selection, settings, exports through the client, issue marks and inspection. The server serves the built frontend from the same origin. Shared types and the normalized ranking function live in `shared/model.ts`.
- **Storage and worker** — Node SQLite uses WAL, parameterized queries, unique repository/issue keys, saved marks, recent events, HTTP cache and scan state. A single asynchronous worker drains the durable queue while the process runs. Interrupted jobs are requeued on restart. Monitoring defaults to hourly. The server can run with the browser closed. Browser notifications require an open tab and permission. Webhook failures are logged without automatic delivery retries.
- **GitHub** — The initial scan paginates open issues and PRs separately. Incremental scans use the last successful scan start with a one-minute overlap, check changed and closed issues and revisit existing or newly referenced open PRs. Comments, timeline events and dependency details are fetched as needed. Token-backed GraphQL supplements REST with up to 30 closing PR links per issue. A failed GraphQL query falls back to REST. Full scans refresh recent commits, the default-branch tree, contribution guides and sampled history. Incremental scans refresh this profile daily while checking issue and PR changes on each pass. Read the [GitHub issue API](https://docs.github.com/en/rest/issues/issues) and [Octokit GraphQL schema](https://github.com/octokit/graphql-schema/blob/master/schema.graphql) for the underlying fields.
- **Recovery** — Conditional ETags reuse unchanged responses. Successful REST pages can be reused while resuming a paused job for up to seven days. Network errors and server faults get bounded retries. Rate-limit reset and retry headers schedule later work. Failed jobs show status in Repositories. The completed sync watermark advances only after success. Partial results can be visible while a job is running or waiting.
- **Investigation** — Paths, test files and similar merged changes are lexical matches. The optional inspection step reads up to four matching GitHub files or twelve files from a temporary clone. Recognized declarations are verified in source, and framework names come from manifest matches. Neither establishes causal relevance. The roadmap suggests investigation steps without generating changes.

## Reading the ranking

The 0–100 score is the rounded weighted mean of six bounded components. Weight sliders normalize automatically. Difficulty is independent. Scores do not measure acceptance probability.

| Component | Initial weight | Evidence |
| --- | ---: | --- |
| Availability | 30 | Assignment, public claims, approval, withdrawals, work reports, linked PRs, blockers and maintainer statements |
| Low competition | 25 | 100 minus the competition score |
| Clarity and actionability | 15 | Description substance, reproduction, expected behavior, code or link references and maintainer participation |
| Maintainer response | 15 | Observed median reply hours, discounted toward a baseline of 35 with fewer than five replies |
| Impact | 10 | Priority and impact terms, reactions and maintainer engagement |
| Recent relevance | 5 | Days since the last update, with a penalty for archived or long-inactive repositories |

Interest alone leaves an issue eligible. The competition score adds 12 per distinct interested contributor, 23 per active claim, 48 per open linked PR, 18 for approval, 14 for high attention, 25 for assignment and 25 for incomplete evidence, capped at 100. High attention means at least five interested people, 20 comments or 25 reactions. Claims and interest can overlap. The availability decision independently excludes unresolved work, missing evidence and blockers.

A quiet unapproved informal claim may be labeled **Possibly abandoned** after 60 days with over 45 days of issue inactivity. An assignment remains assigned regardless of age. An issue without recent activity for 180 days, or in a repository archived or quiet for more than a year, can be stale. **High potential** counts available issues scoring at least 80. GSoC mode adds an ordering bonus of eight for substantial scope and five per public signal. The displayed score remains unchanged. It never infers applicant identities.

The analytics page shows medians, sample sizes and a coarse sample-confidence label. Fewer than five observations are low confidence, 5–19 medium and 20 or more high. Empty samples show a dash. Maintainer activity is inferred from OWNER, MEMBER or COLLABORATOR association. First-response time includes observed replies to open issues and up to five recently updated closed issues with discussion. It excludes unanswered threads. The PR sample uses up to 50 recent closed PRs for merge times and first-timer outcomes, up to five recent closed PRs for reviews, and up to five open PRs quiet for 14 days for the unreviewed indicator. First-time author association is an imperfect proxy for newcomer status.

## Tests and limitations

```sh
npm run check
npm test
npm run build
npm run test:ui
npm run test:live -- pallets/itsdangerous
```

Browser tests use installed Chrome on Windows and Playwright Chromium on other platforms. Install the latter with `npx playwright install chromium` or choose an installed channel with BROWSER_CHANNEL. The browser tests use an isolated store. The opt-in public smoke test uses an in-memory database and consumes GitHub quota. It attempts incremental sync when budget permits. Add `--wait-for-reset` after the repository to wait for one retry. Supply a token through the process environment for this CLI test.

- Availability rules favor caution and primarily interpret English. Indirect claims, sarcasm, informal references, stale labels and private work can be missed. A related PR can be tangential. Verify links before starting.
- Public repositories only. Large organizations can take multiple rate windows, particularly without a token. A full scan is useful after significant changes. The dashboard loads the current open-issue snapshot into memory. Large installations may require server-side pagination and a separate worker.
- File and guideline discovery uses conventional paths. A truncated GitHub tree, unusually located policies, generated content or unconventional code can limit coverage. GSoC indicators use mentions in selected issues and inferred scope without external program verification.
- No external LLM is required. Optional notifications use browser notifications or a webhook. No emails, automatic comments, claims or pull requests are generated.

See [the implementation checklist](PROGRESS.md) for validation results.
