import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Users } from "lucide-react";
import { apiRequest } from "../lib/api";
import DeveloperRelationshipGraph from "./DeveloperRelationshipGraph";

function MetricCard({ label, value }) {
  return (
    <article className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value ?? 0}</p>
    </article>
  );
}

function scoreColor(score) {
  if (score >= 75) return "text-rose-500";
  if (score >= 50) return "text-amber-500";
  if (score >= 25) return "text-yellow-500";
  return "text-emerald-500";
}

export default function DeveloperOwnershipAnalysisPage({ owner, repo, onNavigate, embedded = false }) {
  const [period, setPeriod] = useState("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [developerFilter, setDeveloperFilter] = useState("");
  const [directoryFilter, setDirectoryFilter] = useState("");

  useEffect(() => {
    let active = true;
    if (period === "custom" && (!customStart || !customEnd)) return undefined;
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      params.set("startDate", customStart);
      params.set("endDate", customEnd);
    }
    apiRequest(`/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/developer-concentration?${params}`)
      .then((result) => active && setReport(result))
      .catch((requestError) => active && setError(requestError.message || "Unable to load developer ownership analysis."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo, period, customStart, customEnd]);

  const directories = [...new Set((report?.files || []).map((file) => file.directory))].sort();
  const visibleFiles = useMemo(() => {
    if (!report) return [];
    return report.files.filter((file) => {
      if (directoryFilter && file.directory !== directoryFilter) return false;
      if (developerFilter && !file.contributors.some((contributor) => contributor.id === developerFilter)) return false;
      return true;
    });
  }, [report, developerFilter, directoryFilter]);

  if (loading) {
    return <section className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Analyzing developer ownership…</section>;
  }
  if (error || !report) {
    return (
      <section className="space-y-4">
        {!embedded && (
          <button type="button" onClick={() => onNavigate("/risk-reports")} className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <ArrowLeft className="size-4" /> Back to Risk Reports
          </button>
        )}
        <p className="rounded-xl border border-destructive/40 p-5 text-sm text-destructive">{error || "No ownership report is available."}</p>
      </section>
    );
  }

  return (
    <main className={embedded ? "space-y-5" : "space-y-6 p-4 sm:p-6 lg:p-8"}>
      {!embedded && (
        <header>
          <button type="button" onClick={() => onNavigate("/risk-reports")} className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <ArrowLeft className="size-4" /> Back to Risk Reports
          </button>
          <h1 className="text-2xl font-semibold">Developer Ownership Analysis</h1>
          <p className="mt-1 text-sm text-muted-foreground">{report.repository} · {report.branch || "Unknown branch"}</p>
        </header>
      )}

      <section className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label className="text-sm">Analysis period
          <select value={period} onChange={(event) => { setError(""); setLoading(event.target.value !== "custom"); setPeriod(event.target.value); }} className="mt-1 block rounded-lg border bg-background px-3 py-2">
            <option value="all">Entire Git history</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="180">Last 180 days</option>
            <option value="365">Last 365 days</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="text-sm">Start<input type="date" value={customStart} onChange={(event) => { setError(""); setLoading(Boolean(event.target.value && customEnd)); setCustomStart(event.target.value); }} className="mt-1 block rounded-lg border bg-background px-3 py-2" /></label>
            <label className="text-sm">End<input type="date" value={customEnd} onChange={(event) => { setError(""); setLoading(Boolean(customStart && event.target.value)); setCustomEnd(event.target.value); }} className="mt-1 block rounded-lg border bg-background px-3 py-2" /></label>
          </>
        )}
        <label className="text-sm">Developer
          <select value={developerFilter} onChange={(event) => setDeveloperFilter(event.target.value)} className="mt-1 block max-w-56 rounded-lg border bg-background px-3 py-2">
            <option value="">All developers</option>
            {report.contributors.map((contributor) => <option key={contributor.id} value={contributor.id}>{contributor.name}</option>)}
          </select>
        </label>
        <label className="text-sm">Directory
          <select value={directoryFilter} onChange={(event) => setDirectoryFilter(event.target.value)} className="mt-1 block max-w-56 rounded-lg border bg-background px-3 py-2">
            <option value="">All directories</option>
            {directories.map((directory) => <option key={directory} value={directory}>{directory}</option>)}
          </select>
        </label>
      </section>

      <section className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-primary/10 p-3"><Users className="size-5" /></div>
            <div>
              <p className="text-sm text-muted-foreground">Developer Concentration Risk</p>
              <p className={`mt-1 text-4xl font-semibold ${scoreColor(report.risk.score)}`}>{report.risk.score}<span className="text-lg text-muted-foreground">/100</span></p>
              <p className="text-sm font-medium">{report.risk.category}</p>
            </div>
          </div>
          <div className="h-3 w-full max-w-md overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${report.risk.score}%` }} />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Average HHI" value={report.summary.averageHhi} />
        <MetricCard label="Unique contributors" value={report.summary.totalUniqueContributors} />
        <MetricCard label="Single-owner files" value={report.summary.singleDeveloperOwnedFiles} />
        <MetricCard label="Avg. effective contributors" value={report.summary.averageEffectiveContributors} />
        <MetricCard label="Repository bus factor" value={report.summary.busFactor} />
        <MetricCard label="Eligible files" value={report.summary.eligibleFiles} />
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Contributor leaderboard</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground"><tr><th className="py-2">Developer</th><th>Commits</th><th>Lines added</th><th>Lines deleted</th><th>Files</th><th>Contribution</th></tr></thead>
            <tbody>{report.contributors.map((contributor) => (
              <tr key={contributor.id} className="border-b last:border-0"><td className="py-2 font-medium">{contributor.name}</td><td>{contributor.commits}</td><td>{contributor.linesAdded}</td><td>{contributor.linesDeleted}</td><td>{contributor.filesContributed}</td><td>{contributor.contributionPercentage}%</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">Top repository contributors</h2>
          <div className="mt-4 space-y-3">
            {report.contributors.slice(0, 8).map((contributor) => (
              <div key={contributor.id}>
                <div className="mb-1 flex justify-between text-xs"><span>{contributor.name}</span><span>{contributor.contributionPercentage}%</span></div>
                <div className="h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, contributor.contributionPercentage)}%` }} /></div>
              </div>
            ))}
          </div>
        </article>
        <article className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">Knowledge concentration</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            {report.summary.singleDeveloperOwnedFiles} eligible files have only one meaningful contributor.
            {report.summary.busFactor > 0 ? ` Removing the top ${report.summary.busFactor} contributor(s) is estimated to reduce historical coverage below ${report.summary.busFactorCoveragePercentage}%.` : ""}
          </p>
        </article>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">File ownership analysis</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground"><tr><th className="py-2">File</th><th>Contributors</th><th>Primary owner</th><th>Ownership</th><th>HHI</th></tr></thead>
            <tbody>{visibleFiles.map((file) => (
              <tr key={file.path} className={file.meaningfulContributorCount === 1 ? "border-b bg-rose-500/5 last:border-0" : "border-b last:border-0"}>
                <td className="max-w-72 py-2 font-mono text-xs break-all">{file.path}</td>
                <td>{file.contributorCount}</td>
                <td>{file.sharedOwnership ? "Shared ownership" : file.primaryOwner?.name || "None"}</td>
                <td>{file.primaryOwner?.contributionPercentage ?? 0}%</td>
                <td>{file.hhi}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <DeveloperRelationshipGraph report={report} />
    </main>
  );
}
