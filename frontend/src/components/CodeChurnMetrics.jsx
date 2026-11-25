import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Users,
} from "lucide-react";
import { apiRequest } from "../lib/api";

const colors = {
  commits: "#6366f1",
  added: "#16a34a",
  deleted: "#ef4444",
};

function formatNumber(value) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : "0";
}

function buildQuery({ period, startDate, endDate, directory, path, includeGenerated, includeLockfiles }) {
  const query = new URLSearchParams({ period });
  if (period === "custom") {
    if (startDate) query.set("startDate", startDate);
    if (endDate) query.set("endDate", endDate);
  }
  if (directory) query.set("directory", directory);
  if (path) query.set("path", path);
  if (includeGenerated) query.set("includeGenerated", "true");
  if (includeLockfiles) query.set("includeLockfiles", "true");
  return query.toString();
}

function OverviewCard({ label, value }) {
  return (
    <article className="rounded-xl border bg-background/70 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </article>
  );
}

function FileRanking({ title, files, metric, onSelectFile }) {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">{title}</h3>
      {files.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No file changes in this period.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {files.map((file) => (
            <li key={file.path} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0">
              <button
                type="button"
                onClick={() => onSelectFile(file.path)}
                className="min-w-0 truncate text-left font-mono text-xs text-primary hover:underline"
                title={file.path}
              >
                {file.path}
              </button>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {formatNumber(file[metric])}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ChurnTrend({ trends, startDate, endDate }) {
  const width = 720;
  const height = 220;
  const padding = 22;
  const rangeStart = Date.parse(`${startDate}T00:00:00Z`);
  const rangeEnd = Date.parse(`${endDate}T00:00:00Z`);
  const range = Math.max(1, rangeEnd - rangeStart);
  const maxValue = Math.max(
    1,
    ...trends.flatMap((item) => [item.commits, item.linesAdded, item.linesDeleted]),
  );
  const point = (entry, key) => {
    const x = padding
      + ((Date.parse(`${entry.date}T00:00:00Z`) - rangeStart) / range)
      * (width - padding * 2);
    const y = height - padding
      - ((entry[key] || 0) / maxValue) * (height - padding * 2);
    return `${x},${y}`;
  };

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">Churn Trends</h3>
      {trends.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No commit activity in this period.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            {[
              ["Commits", colors.commits],
              ["Lines added", colors.added],
              ["Lines deleted", colors.deleted],
            ].map(([label, color]) => (
              <span key={label} className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
                {label}
              </span>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Daily commit, line addition, and line deletion trends"
              className="h-52 min-w-[560px] w-full"
            >
              {[0, 1, 2, 3].map((step) => {
                const y = padding + step * ((height - padding * 2) / 3);
                return (
                  <line
                    key={step}
                    x1={padding}
                    x2={width - padding}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    opacity=".12"
                  />
                );
              })}
              {[
                ["commits", colors.commits],
                ["linesAdded", colors.added],
                ["linesDeleted", colors.deleted],
              ].map(([key, color]) => (
                <polyline
                  key={key}
                  points={trends.map((entry) => point(entry, key)).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
            </svg>
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{startDate}</span>
            <span>{endDate}</span>
          </div>
        </>
      )}
    </section>
  );
}

export default function CodeChurnMetrics({ owner, repo }) {
  const [data, setData] = useState(null);
  const [completedQuery, setCompletedQuery] = useState("");
  const [error, setError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [period, setPeriod] = useState("30");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [directory, setDirectory] = useState("");
  const [directoryOptions, setDirectoryOptions] = useState([]);
  const [fileQuery, setFileQuery] = useState("");
  const [appliedFileQuery, setAppliedFileQuery] = useState("");
  const [includeGenerated, setIncludeGenerated] = useState(false);
  const [includeLockfiles, setIncludeLockfiles] = useState(false);
  const [selectedPath, setSelectedPath] = useState("");
  const [fileDetails, setFileDetails] = useState(null);
  const [completedFileRequestKey, setCompletedFileRequestKey] = useState("");
  const [fileError, setFileError] = useState(null);

  const query = useMemo(() => buildQuery({
    period,
    startDate,
    endDate,
    directory,
    path: appliedFileQuery,
    includeGenerated,
    includeLockfiles,
  }), [
    period,
    startDate,
    endDate,
    directory,
    appliedFileQuery,
    includeGenerated,
    includeLockfiles,
  ]);
  const customRangeReady = period !== "custom" || (startDate && endDate);
  const fileQueryString = useMemo(() => buildQuery({
    period,
    startDate,
    endDate,
    includeGenerated,
    includeLockfiles,
  }), [period, startDate, endDate, includeGenerated, includeLockfiles]);
  const fileRequestKey = selectedPath ? `${selectedPath}?${fileQueryString}` : "";

  useEffect(() => {
    if (!owner || !repo || !customRangeReady) return undefined;
    let active = true;
    apiRequest(
      `/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/churn?${query}`,
    )
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
        if (!directory && !appliedFileQuery) {
          setDirectoryOptions(result.directories || []);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to analyze code churn.");
      })
      .finally(() => {
        if (active) setCompletedQuery(query);
      });

    return () => { active = false };
  }, [owner, repo, query, customRangeReady, directory, appliedFileQuery]);

  useEffect(() => {
    if (!selectedPath) {
      return undefined;
    }

    let active = true;
    const params = new URLSearchParams(fileQueryString);
    params.set("path", selectedPath);

    apiRequest(
      `/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/churn/file?${params}`,
    )
      .then((result) => {
        if (active) {
          setFileDetails({ key: fileRequestKey, file: result.file });
          setFileError(null);
        }
      })
      .catch((requestError) => {
        if (active) {
          setFileError({
            key: fileRequestKey,
            message: requestError.message || "Unable to load file commit history.",
          });
        }
      })
      .finally(() => {
        if (active) setCompletedFileRequestKey(fileRequestKey);
      });

    return () => { active = false };
  }, [owner, repo, selectedPath, fileQueryString, fileRequestKey]);

  const summary = data?.summary || {};
  const files = data?.files || [];
  const selectedFile = fileDetails?.key === fileRequestKey ? fileDetails.file : null;
  const loading = customRangeReady && completedQuery !== query;
  const fileLoading = Boolean(selectedPath && completedFileRequestKey !== fileRequestKey);
  const fileErrorMessage = fileError?.key === fileRequestKey ? fileError.message : "";

  function applyFileFilter(event) {
    event.preventDefault();
    setSelectedPath("");
    setAppliedFileQuery(fileQuery.trim());
  }

  if (loading && !data) {
    return (
      <section className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
        Loading code churn metrics...
      </section>
    );
  }

  if (error && !data) {
    return (
      <section className="rounded-xl border bg-card p-5">
        <p className="text-sm text-destructive" role="alert">{error}</p>
      </section>
    );
  }

  if (!data) return null;

  return (
    <section className={`space-y-5 ${detailsOpen ? "md:col-span-2 xl:col-span-3" : ""}`}>
      <button
        type="button"
        onClick={() => setDetailsOpen((open) => !open)}
        aria-expanded={detailsOpen}
        aria-controls="churn-details"
        className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <Activity className="size-5" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Code Churn Score</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {formatNumber(summary.codeChurnScore)}
              </p>
            </div>
          </div>
          {detailsOpen
            ? <ChevronUp className="mt-1 size-5 shrink-0 text-muted-foreground" />
            : <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground" />}
        </div>
      </button>

      {detailsOpen && (
        <div id="churn-details" className="space-y-5">
          <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs text-muted-foreground">
              Analysis period
              <select
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="180">Last 180 days</option>
                <option value="custom">Custom date range</option>
              </select>
            </label>
            {period === "custom" && (
              <>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Start date
                  <input
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  End date
                  <input
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>
              </>
            )}
            <div className="flex flex-col justify-center gap-2 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeGenerated}
                  onChange={(event) => setIncludeGenerated(event.target.checked)}
                />
                Include generated files
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeLockfiles}
                  onChange={(event) => setIncludeLockfiles(event.target.checked)}
                />
                Include lockfiles
              </label>
            </div>
          </section>

          {period === "custom" && !customRangeReady && (
            <p className="text-xs text-muted-foreground" role="status">
              Choose both dates to load the custom range.
            </p>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          {loading && <p className="text-xs text-muted-foreground">Refreshing churn metrics...</p>}
          {summary.historyTruncated && (
            <p className="rounded-lg border p-3 text-xs text-muted-foreground">
              GitHub history is capped at 1,000 commits for this analysis. Results may be incomplete.
            </p>
          )}
          {summary.treeTruncated && (
            <p className="rounded-lg border p-3 text-xs text-muted-foreground">
              GitHub truncated the repository file tree; the normalized file-coverage score may be incomplete.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <OverviewCard label="Total Commits" value={formatNumber(summary.totalCommits)} />
            <OverviewCard label="Files Modified" value={formatNumber(summary.totalFilesModified)} />
            <OverviewCard label="Lines Added" value={formatNumber(summary.totalLinesAdded)} />
            <OverviewCard label="Lines Deleted" value={formatNumber(summary.totalLinesDeleted)} />
            <OverviewCard label="Lines Changed" value={formatNumber(summary.totalLinesChanged)} />
          </div>
          <p className="text-xs text-muted-foreground">
            Code Churn Score = modified tracked files ÷ tracked files × 100. It measures activity coverage, not risk.
            Merge commits are excluded; rename history is attached to the new path.
          </p>

          <ChurnTrend
            trends={data.trends || []}
            startDate={summary.startDate}
            endDate={summary.endDate}
          />

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Most Modified Files</h3>
                <span className="text-xs text-muted-foreground">Sorted by commits</span>
              </div>
              {files.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No files changed in this period.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="border-b">
                        <th className="py-2 pr-3">File</th>
                        <th className="py-2 pr-3 text-right">Commits</th>
                        <th className="py-2 pr-3 text-right">Added</th>
                        <th className="py-2 pr-3 text-right">Deleted</th>
                        <th className="py-2 text-right">People</th>
                      </tr>
                    </thead>
                    <tbody>
                      {files.slice(0, 10).map((file) => (
                        <tr key={file.path} className="border-b last:border-0">
                          <td className="max-w-56 py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedPath(file.path)}
                              className="block max-w-full truncate font-mono text-xs text-primary hover:underline"
                              title={file.path}
                            >
                              {file.path}
                            </button>
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{file.modificationCount}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{file.linesAdded}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{file.linesDeleted}</td>
                          <td className="py-2 text-right tabular-nums">{file.contributorCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border bg-card p-4 sm:p-5">
              <h3 className="font-semibold">Directory Activity</h3>
              <label className="mt-3 block text-xs text-muted-foreground">
                Filter reports by directory
                <select
                  value={directory}
                  onChange={(event) => {
                    setSelectedPath("");
                    setDirectory(event.target.value);
                  }}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="">All directories</option>
                  {directoryOptions.map((item) => (
                    <option key={item.directory} value={item.directory}>
                      {item.directory}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mt-3 max-h-72 overflow-auto">
                {(data.directories || []).map((item) => (
                  <div key={item.directory} className="flex items-center justify-between gap-3 border-b py-2 text-xs last:border-0">
                    <span className="flex min-w-0 items-center gap-2 truncate font-mono">
                      <GitPullRequestArrow className="size-3.5 shrink-0 text-primary" />
                      {item.directory}
                    </span>
                    <span className="shrink-0 text-right text-muted-foreground">
                      {item.modifications} file modifications · +{item.linesAdded} / -{item.linesDeleted}
                    </span>
                  </div>
                ))}
                {(data.directories || []).length === 0 && (
                  <p className="text-sm text-muted-foreground">No directory activity.</p>
                )}
              </div>
            </section>
            <FileRanking
              title="Files with Highest Additions"
              files={data.highestAdditions || []}
              metric="linesAdded"
              onSelectFile={setSelectedPath}
            />
            <FileRanking
              title="Files with Highest Deletions"
              files={data.highestDeletions || []}
              metric="linesDeleted"
              onSelectFile={setSelectedPath}
            />
            <FileRanking
              title="Files with Most Contributors"
              files={data.mostContributors || []}
              metric="contributorCount"
              onSelectFile={setSelectedPath}
            />
          </div>

          <section className="rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-primary" />
              <h3 className="font-semibold">Contributor Statistics</h3>
            </div>
            {(data.contributors || []).length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {data.contributors.map((contributor) => (
                  <span key={contributor.login || contributor.name} className="rounded-full border px-3 py-1.5 text-xs">
                    {contributor.name} · {contributor.commitCount} commits · {contributor.filesModified} files
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">No author identities were available in this period.</p>
            )}
          </section>

          <form onSubmit={applyFileFilter} className="flex flex-col gap-2 sm:flex-row">
            <input
              value={fileQuery}
              onChange={(event) => setFileQuery(event.target.value)}
              placeholder="Filter by exact file path..."
              aria-label="Filter by exact file path"
              className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-lg border px-4 py-2 text-sm hover:bg-muted">
              Apply file filter
            </button>
            {appliedFileQuery && (
              <button
                type="button"
                onClick={() => {
                  setFileQuery("");
                  setAppliedFileQuery("");
                }}
                className="rounded-lg border px-4 py-2 text-sm hover:bg-muted"
              >
                Clear
              </button>
            )}
          </form>

          {selectedPath && (
            <section className="rounded-xl border bg-card p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-all font-mono text-sm font-semibold">{selectedPath}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">File churn details</p>
                </div>
                <GitCommitHorizontal className="size-4 shrink-0 text-primary" />
              </div>
              {fileLoading ? (
                <p className="mt-3 text-sm text-muted-foreground">Loading file history...</p>
              ) : fileErrorMessage ? (
                <p className="mt-3 text-sm text-destructive" role="alert">{fileErrorMessage}</p>
              ) : selectedFile ? (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <OverviewCard label="Modifications" value={formatNumber(selectedFile.modificationCount)} />
                    <OverviewCard label="Lines Added" value={formatNumber(selectedFile.linesAdded)} />
                    <OverviewCard label="Lines Deleted" value={formatNumber(selectedFile.linesDeleted)} />
                    <OverviewCard label="Lines Changed" value={formatNumber(selectedFile.totalLinesChanged)} />
                    <OverviewCard label="Churn / Day" value={selectedFile.churnRate} />
                    <OverviewCard label="Contributors" value={formatNumber(selectedFile.contributorCount)} />
                  </div>
                  <h4 className="mt-5 text-sm font-semibold">Recent commits</h4>
                  <div className="mt-2 space-y-2">
                    {selectedFile.recentCommits.map((commit) => (
                      <article key={commit.sha} className="rounded-lg border p-3 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-medium">{commit.authorName}</span>
                          <time dateTime={commit.date} className="text-muted-foreground">
                            {new Date(commit.date).toLocaleString()}
                          </time>
                        </div>
                        <p className="mt-1 break-all text-muted-foreground">
                          {commit.message || commit.shortSha} · +{commit.additions} / -{commit.deletions}
                          {commit.status === "renamed" && commit.previousPath
                            ? ` · renamed from ${commit.previousPath}`
                            : ""}
                        </p>
                      </article>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
