# Codebase Intelligence - System Risk Analyzer

The application consists of a React/Vite frontend and a Node.js/Express API backed by MongoDB.

## Authentication and authorization

- Public registration creates regular user accounts only.
- The first administrator is created from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` when the API starts. These values are never sent to the browser.
- Passwords are stored as bcrypt hashes. Sign-in uses an HTTP-only session cookie, with session data stored in MongoDB.
- The API checks the current user's role on protected requests. For example, `GET /api/admin/users` is restricted to administrators; hiding admin UI in the browser is not the access-control boundary.

## Run locally

Requirements: Node.js 20 or newer and a reachable MongoDB instance (local MongoDB or MongoDB Atlas).

1. In `backend`, copy `.env.example` to `.env` and replace its placeholder values. The server defaults to the local MongoDB URI `mongodb://localhost:27017/` if `MONGODB_URI` is omitted. Set a unique `SESSION_SECRET` of at least 32 characters and the bootstrap admin email and password. The bootstrap password must be at least 12 characters and no more than 72 UTF-8 bytes. Generate a session secret with:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   GitHub repository lookup works with public repositories without additional configuration. To access private repositories or increase the GitHub API rate limit, set `GITHUB_TOKEN` in `backend/.env` to a GitHub token with read-only repository contents access. The token stays on the backend and is never sent to the browser.

2. Start the API in a terminal:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

3. Start the frontend in a second terminal:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

4. Open the Vite URL shown in the frontend terminal. Create a regular user account at `/signup`, or sign in at `/login` using the bootstrap administrator credentials.

The frontend proxies `/api` requests to the API on port 4000. In production, serve both through the same HTTPS origin (or configure a trusted reverse proxy); production session cookies are marked secure.

## GitHub repository workspace

Signed-in users can connect a GitHub repository URL to open a dedicated page at `/repositories/{owner}/{repo}`. Repository metadata is saved in MongoDB per user and listed in the **Repositories** section across browser sessions. Each repository page shows its metadata, source LOC (physical lines in source files, including blank lines and comments, excluding documentation, generated/build/vendor directories, and binary files), file listing, and latest commit history. LOC is unavailable when GitHub truncates the file tree or source files cannot be fetched. Select a file to load its text preview; commit history can be paginated with **Load more commits**. Very large file trees may be shortened by GitHub, and binary files are not previewed.

## Code churn metrics

The **Risk Reports** page includes an independent Code Churn Metrics box. Its 0–100 **Code Churn Score** is activity coverage, not a risk score:

```text
Code Churn Score = tracked files modified in the selected period
                   / tracked files in the repository tree * 100
```

Click the box to inspect commit totals, file additions/deletions, churn trends, file history, contributor counts, and directory activity. The default period is the last 30 days; 7, 90, and 180 days or an inclusive custom UTC date range can be selected. Generated files and lockfiles are excluded by default and can be included in the details panel.

The backend uses GitHub's commit history and commit file statistics API (no filesystem timestamps or local clone). It excludes merge commits so a merged diff is not counted again, attaches rename history to the new path, and uses GitHub login or a normalized-email hash for contributor deduplication. Missing author identities are not counted as contributors. GitHub's reported zero line stats for binary files are retained while the file modification is still counted. Results are cached for up to 60 seconds under the current default-branch head and selected period; a new head invalidates the cache. History extraction is capped at 1,000 commits per request, and GitHub may truncate very large repository trees. Configure `GITHUB_TOKEN` to access private repositories and increase GitHub API rate limits.

API endpoints:

- `GET /api/github/:owner/:repo/churn` — repository, file, trend, contributor, and directory metrics. Optional query parameters: `period=7|30|90|180|custom`, `startDate`, `endDate`, `path`, `directory`, `includeGenerated=true`, and `includeLockfiles=true`.
- `GET /api/github/:owner/:repo/churn/file?path=...` — file metrics and commit history for the selected period; accepts the same period and inclusion parameters.

For custom periods, `startDate` and `endDate` must be `YYYY-MM-DD`. Churn rate is file modifications divided by the number of inclusive calendar days. Total lines changed is additions plus deletions. The average modifications per file is calculated across files changed at least once in the selected period.

## Repository dependency risk

The **Risk Reports** page displays one repository-level Dependency Risk card alongside the complexity and churn cards. Expanding it inline reveals the risk breakdown, dependency statistics, fan-in/fan-out rankings, circular dependency groups, dependency depth paths, unresolved imports, and the interactive dependency graph. The graph supports file search, directory/file-type filters, incoming/outgoing highlighting, cycle highlighting, and node inspection.

The analyzer reuses Babel parsing and resolves relative JavaScript/TypeScript imports, re-exports, literal `require()` calls, and literal dynamic imports against the repository file tree. Non-relative package imports are reported as external and excluded from internal dependency metrics. Circular groups are strongly connected components (including self-imports). Dependency depth is the longest downstream path in edges after condensing circular components into a DAG.

The four component scores are normalized to 0–100 using repository-relative ratios and configurable thresholds. Fan-in and fan-out use maximum degree divided by `analyzedFiles - 1`; dependency depth uses maximum SCC-condensed depth divided by `analyzedFiles - 1`. Circular risk combines the proportion of files in cycles (70%) and the proportion of cycle groups (30%). Each ratio is divided by its configured threshold and capped at 100. The weighted score is `fanIn × 25% + fanOut × 25% + circularDependencies × 30% + dependencyDepth × 20%`, clamped to 0–100. Categories are Low (0–24), Medium (25–49), High (50–74), and Critical (75–100).

Default weights and thresholds are defined in `backend/src/services/repositoryDependencyRiskAnalysis.js`. Weights can be overridden with `DEPENDENCY_RISK_WEIGHT_FAN_IN`, `DEPENDENCY_RISK_WEIGHT_FAN_OUT`, `DEPENDENCY_RISK_WEIGHT_CIRCULAR`, and `DEPENDENCY_RISK_WEIGHT_DEPTH`. Ratio thresholds can be configured with `DEPENDENCY_RISK_THRESHOLD_FAN_IN_RATIO`, `DEPENDENCY_RISK_THRESHOLD_FAN_OUT_RATIO`, `DEPENDENCY_RISK_THRESHOLD_CIRCULAR_FILE_RATIO`, `DEPENDENCY_RISK_THRESHOLD_CIRCULAR_GROUP_RATIO`, and `DEPENDENCY_RISK_THRESHOLD_DEPTH_RATIO`. Weights are normalized to sum to one; values must be finite and non-negative, and at least one weight must be positive.

API endpoints:

- `GET /api/github/:owner/:repo/dependency-risk` — lightweight dashboard score, category, explanation, and summary.
- `GET /api/github/:owner/:repo/dependency-analysis` — complete detailed report.
- `GET /api/github/:owner/:repo/dependency-analysis/summary`
- `GET /api/github/:owner/:repo/dependency-analysis/files`
- `GET /api/github/:owner/:repo/dependency-analysis/file?path=...`
- `GET /api/github/:owner/:repo/dependency-analysis/fan-in`
- `GET /api/github/:owner/:repo/dependency-analysis/fan-out`
- `GET /api/github/:owner/:repo/dependency-analysis/cycles`
- `GET /api/github/:owner/:repo/dependency-analysis/depth`
- `GET /api/github/:owner/:repo/dependency-analysis/graph`
- `GET /api/github/:owner/:repo/dependency-analysis/unresolved`
- `GET /api/github/:owner/:repo/dependency-analysis/explanation`

Dependency reports are cached for 60 seconds. As with the existing repository analysis, only the first 150 supported source files are parsed; a truncated report is flagged. Current internal resolution handles relative paths and common JS/TS extensions; configured path aliases and non-JavaScript module systems are not resolved.
