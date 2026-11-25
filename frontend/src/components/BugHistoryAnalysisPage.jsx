import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Bug, Search } from "lucide-react";
import { apiRequest } from "../lib/api";

function MetricCard({ label, value }) {
  return <article className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value ?? 0}</p></article>;
}

export default function BugHistoryAnalysisPage({ owner, repo, onNavigate, embedded = false }) {
  const [period, setPeriod] = useState("365");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [directory, setDirectory] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [evidence, setEvidence] = useState("");
  const [sortBy, setSortBy] = useState("riskScore");
  const [sortDirection, setSortDirection] = useState("desc");
  const [page, setPage] = useState(1);
  const [selectedPath, setSelectedPath] = useState("");

  useEffect(() => {
    if (period === "custom" && (!customStart || !customEnd)) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      params.set("startDate", customStart);
      params.set("endDate", customEnd);
    }
    apiRequest(`/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/bug-history?${params}`)
      .then((result) => {
        if (!active) return;
        setReport(result);
        setSelectedPath(result.files?.[0]?.path || "");
      })
      .catch((requestError) => active && setError(requestError.message || "Unable to analyze bug history."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo, period, customStart, customEnd]);

  const files = report?.files || [];
  const directories = report?.directories || [];
  const summary = report?.summary || {};
  const directoryOptions = [
    ...new Set(files.map((file) =>
      file.path.includes("/")
        ? file.path.slice(0, file.path.lastIndexOf("/"))
        : "(root)",
    )),
  ].sort();
  const visibleFiles = useMemo(() => [...files].filter((file) => {
    const fileDirectory = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "(root)";
    const query = search.trim().toLowerCase();
    return (!query || file.path.toLowerCase().includes(query))
      && (!directory || fileDirectory === directory)
      && (!riskLevel || file.riskLevel === riskLevel)
      && (!evidence || evidence === "confirmed" && file.confirmedFixCount > 0 || evidence === "probable" && file.probableFixCount > 0);
  }).sort((first, second) => {
    let result;
    if (sortBy === "lastBugFix") result = Date.parse(first.lastBugFix || 0) - Date.parse(second.lastBugFix || 0);
    else result = (first[sortBy] || 0) - (second[sortBy] || 0);
    return sortDirection === "asc" ? result || first.path.localeCompare(second.path) : -result || first.path.localeCompare(second.path);
  }), [files, search, directory, riskLevel, evidence, sortBy, sortDirection]);

  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(visibleFiles.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedFiles = visibleFiles.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedFile = files.find((file) => file.path === selectedPath) || null;

  if (loading) return <section className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Analyzing bug history…</section>;
  if (error) return <section className="rounded-xl border bg-card p-6 text-sm text-destructive" role="alert">{error}</section>;
  if (!report) return null;

  return (
    <main className={embedded ? "space-y-5" : "space-y-6 p-4 sm:p-6 lg:p-8"}>
      {!embedded && <header className="flex items-start justify-between gap-4"><div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Bug className="size-6" /></div><div><h1 className="text-2xl font-semibold tracking-tight">Bug History Analysis</h1><p className="mt-1 text-sm text-muted-foreground">{owner}/{repo}</p></div></div><button type="button" onClick={() => onNavigate("/risk-reports")} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><ArrowLeft className="size-4" /> Back</button></header>}

      <section className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label className="text-sm">Analysis period<select value={period} onChange={(event) => setPeriod(event.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-2"><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="180">Last 180 days</option><option value="365">Last 365 days</option><option value="all">Entire Git history</option><option value="custom">Custom range</option></select></label>
        {period === "custom" && <><label className="text-sm">Start<input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-2" /></label><label className="text-sm">End<input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} className="mt-1 block rounded-lg border bg-background px-3 py-2" /></label></>}
      </section>

      {summary.dataInsufficient ? (
        <section className="rounded-xl border border-dashed bg-card p-6"><h2 className="font-semibold">Insufficient bug-history evidence</h2><p className="mt-2 text-sm text-muted-foreground">No detectable bug-related commits were found in the selected period. A repository risk score is not shown.</p></section>
      ) : (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-7">
          <MetricCard label="Bug History Risk" value={`${summary.bugHistoryRiskScore}/100`} />
          <MetricCard label="Risk Level" value={summary.riskLevel} />
          <MetricCard label="Analyzed Files" value={summary.analyzedFiles} />
          <MetricCard label="Confirmed History" value={summary.confirmedHistoryFiles} />
          <MetricCard label="Probable History" value={summary.probableHistoryFiles} />
          <MetricCard label="Bug Commits" value={summary.totalBugRelatedCommits} />
          <MetricCard label="Repeated Files" value={summary.repeatedBugFixFiles} />
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        <article className="rounded-xl border bg-card p-4"><h3 className="font-semibold">Confirmed vs Probable</h3><div className="mt-4 space-y-3">{[["Confirmed", summary.confirmedBugFixCommits || 0, "bg-rose-500"], ["Probable", summary.probableBugFixCommits || 0, "bg-amber-500"]].map(([label, value, color]) => <div key={label}><div className="mb-1 flex justify-between text-xs"><span>{label}</span><span>{value}</span></div><div className="h-2 rounded-full bg-muted"><div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, value * 10)}%` }} /></div></div>)}</div></article>
        <article className="rounded-xl border bg-card p-4 lg:col-span-2"><h3 className="font-semibold">Bug Fix Timeline</h3><div className="mt-4 flex h-28 items-end gap-1">{report.timeline.map((item) => <div key={item.date} title={`${item.date}: ${item.commits} commits`} className="flex-1 rounded-t bg-primary/70" style={{ height: `${Math.max(8, Math.min(100, item.commits * 12))}%` }} />)}{report.timeline.length === 0 && <p className="text-sm text-muted-foreground">No bug activity in this period.</p>}</div></article>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Most Problematic Files</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4"><label className="relative md:col-span-2"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search file name or path" className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm" /></label><select value={directory} onChange={(event) => { setDirectory(event.target.value); setPage(1); }} className="rounded-lg border bg-background px-3 py-2 text-sm"><option value="">All directories</option>{directoryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select><select value={riskLevel} onChange={(event) => { setRiskLevel(event.target.value); setPage(1); }} className="rounded-lg border bg-background px-3 py-2 text-sm"><option value="">All risk levels</option>{["Low", "Medium", "High", "Critical"].map((item) => <option key={item}>{item}</option>)}</select></div>
        <div className="mt-3 flex flex-wrap gap-2"><select value={evidence} onChange={(event) => setEvidence(event.target.value)} className="rounded-lg border bg-background px-3 py-1.5 text-xs"><option value="">All evidence</option><option value="confirmed">Confirmed</option><option value="probable">Probable</option></select>{[["bugFixCount", "Bug Fixes"], ["confirmedFixCount", "Confirmed"], ["bugChurn", "Churn"], ["lastBugFix", "Last Fix"], ["riskScore", "Risk"]].map(([key, label]) => <button key={key} type="button" onClick={() => { setSortBy(key); setSortDirection((current) => sortBy === key && current === "desc" ? "asc" : "desc"); setPage(1); }} className={`rounded-lg border px-3 py-1.5 text-xs ${sortBy === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{label}</button>)}</div>
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-2 pr-3">File</th><th className="py-2 pr-3">Bug Fixes</th><th className="py-2 pr-3">Confirmed</th><th className="py-2 pr-3">Probable</th><th className="py-2 pr-3">Churn</th><th className="py-2 pr-3">Last Fix</th><th className="py-2 pr-3">Risk</th><th className="py-2">Level</th></tr></thead><tbody>{pagedFiles.map((file) => <tr key={file.path} onClick={() => setSelectedPath(file.path)} className="cursor-pointer border-b last:border-0 hover:bg-muted/30"><td className="max-w-72 py-3 pr-3"><p className="truncate font-medium">{file.path.split("/").at(-1)}</p><p className="max-w-72 truncate font-mono text-xs text-muted-foreground" title={file.path}>{file.path}</p></td><td className="py-3 pr-3">{file.bugFixCount}</td><td className="py-3 pr-3">{file.confirmedFixCount}</td><td className="py-3 pr-3">{file.probableFixCount}</td><td className="py-3 pr-3">{file.bugChurn}</td><td className="py-3 pr-3 text-xs">{file.lastBugFix ? file.lastBugFix.slice(0, 10) : "N/A"}</td><td className="py-3 pr-3 font-semibold">{file.riskScore}</td><td className="py-3">{file.riskLevel}</td></tr>)}</tbody></table></div>
        <div className="mt-4 flex items-center justify-between text-sm"><span className="text-muted-foreground">{visibleFiles.length} matching files</span><div className="flex gap-2"><button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Previous</button><span className="px-2 py-1.5">{currentPage} / {pageCount}</span><button type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Next</button></div></div>
      </section>

      {selectedFile && <section className="rounded-xl border bg-card p-4 sm:p-5"><h2 className="break-all font-mono text-sm font-semibold">{selectedFile.path}</h2><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><MetricCard label="Risk Score" value={selectedFile.riskScore} /><MetricCard label="Confirmed" value={selectedFile.confirmedFixCount} /><MetricCard label="Probable" value={selectedFile.probableFixCount} /><MetricCard label="Bug Churn" value={selectedFile.bugChurn} /></div><div className="mt-5 grid gap-5 lg:grid-cols-2"><div><h3 className="font-semibold">Risk Breakdown</h3><div className="mt-3 space-y-3">{selectedFile.breakdown.map((item) => <div key={item.metric}><div className="flex justify-between text-xs"><span>{item.metric}</span><span>{item.value}/100</span></div><div className="mt-1 h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${item.value}%` }} /></div></div>)}</div></div><div><h3 className="font-semibold">Why this file is flagged</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">{selectedFile.explanation}</p><ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{selectedFile.suggestions.map((item) => <li key={item}>{item}</li>)}</ul></div></div><div className="mt-5"><h3 className="font-semibold">Associated commits</h3><div className="mt-3 space-y-2">{selectedFile.commits.map((commit) => <article key={commit.sha} className="rounded-lg border p-3"><p className="text-sm font-medium">{commit.message}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{commit.shortSha} · {commit.date ? commit.date.slice(0, 10) : "Unknown date"} · {commit.classification}</p></article>)}</div></div></section>}

      <section className="rounded-xl border bg-card p-4 sm:p-5"><h2 className="font-semibold">Directory-Level Analysis</h2><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-2 pr-3">Directory</th><th className="py-2 pr-3">Bug Fixes</th><th className="py-2 pr-3">Confirmed</th><th className="py-2 pr-3">Affected Files</th><th className="py-2 pr-3">Churn</th><th className="py-2 pr-3">Average Risk</th><th className="py-2">Most Problematic</th></tr></thead><tbody>{directories.map((item) => <tr key={item.directory} className="border-b last:border-0"><td className="py-3 pr-3 font-mono text-xs">{item.directory}</td><td className="py-3 pr-3">{item.totalBugFixes}</td><td className="py-3 pr-3">{item.confirmedFixes}</td><td className="py-3 pr-3">{item.affectedFiles}</td><td className="py-3 pr-3">{item.bugChurn}</td><td className="py-3 pr-3">{item.averageRiskScore}</td><td className="py-3 font-mono text-xs">{item.mostProblematicFile}</td></tr>)}</tbody></table></div></section>
    </main>
  );
}
