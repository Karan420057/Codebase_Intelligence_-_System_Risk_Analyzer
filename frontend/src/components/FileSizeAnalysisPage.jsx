import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BarChart3, FileCode2, Folder, Ruler, Search } from "lucide-react";
import { apiRequest } from "../lib/api";

function formatNumber(value, digits = 0) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "—";
}

function MetricCard({ label, value, icon: Icon }) {
  return (
    <article className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {Icon && <Icon className="size-4 text-primary" />}
        {label}
      </div>
      <p className="mt-2 break-words text-2xl font-semibold tabular-nums">{value}</p>
    </article>
  );
}

function Distribution({ title, buckets }) {
  const maximum = Math.max(1, ...buckets.map((bucket) => bucket.count));
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-4 space-y-2">
        {buckets.map((bucket) => (
          <div key={bucket.range} className="grid grid-cols-[90px_1fr_24px] items-center gap-2 text-xs">
            <span className="text-muted-foreground">{bucket.range}</span>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(bucket.count / maximum) * 100}%` }} />
            </div>
            <span className="text-right tabular-nums">{bucket.count}</span>
          </div>
        ))}
        {buckets.length === 0 && <p className="text-sm text-muted-foreground">No eligible files.</p>}
      </div>
    </section>
  );
}

export default function FileSizeAnalysisPage({ owner, repo, onNavigate, embedded = false }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [directory, setDirectory] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [sortBy, setSortBy] = useState("loc");
  const [sortDirection, setSortDirection] = useState("desc");
  const [page, setPage] = useState(1);
  const [selectedPath, setSelectedPath] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    apiRequest(    `/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/file-size`)
      .then((result) => {
        if (!active) return;
        setData(result);
        setSelectedPath(result.files?.[0]?.path || "");
      })
      .catch((requestError) => active && setError(requestError.message || "Unable to analyze file sizes."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo]);

  const files = data?.files || [];
  const directories = data?.directories || [];
  const summary = data?.summary || {};
  const filteredFiles = useMemo(() => {
    return [...files].filter((file) => {
      const query = search.trim().toLowerCase();
      const fileDirectory = file.path.includes("/")
        ? file.path.slice(0, file.path.lastIndexOf("/"))
        : "(root)";
      return (!query || file.name.toLowerCase().includes(query) || file.path.toLowerCase().includes(query))
        && (!directory || fileDirectory === directory)
        && (!riskLevel || file.riskLevel === riskLevel);
    }).sort((first, second) => {
      const result = first[sortBy] - second[sortBy];
      const comparison = Number.isFinite(result) ? result : first.path.localeCompare(second.path);
      return sortDirection === "asc"
        ? comparison || first.path.localeCompare(second.path)
        : -comparison || first.path.localeCompare(second.path);
    });
  }, [files, search, directory, riskLevel, sortBy, sortDirection]);

  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filteredFiles.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleFiles = filteredFiles.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedFile = files.find((file) => file.path === selectedPath) || null;
  const directoryOptions = [...new Set(files.map((file) =>
    file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "(root)",
  ))].sort();

  if (loading) return <section className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Calculating file size risks...</section>;
  if (error) return <section className="rounded-xl border bg-card p-6 text-sm text-destructive" role="alert">{error}</section>;
  if (!data) return null;

  return (
    <main className={embedded ? "space-y-5" : "space-y-6 p-4 sm:p-6 lg:p-8"}>
      {!embedded && (
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-primary/10 p-3 text-primary"><Ruler className="size-6" /></div>
            <div><h1 className="text-2xl font-semibold tracking-tight">File Size Analysis</h1><p className="mt-1 text-sm text-muted-foreground">{owner}/{repo}</p></div>
          </div>
          <button type="button" onClick={() => onNavigate("/risk-reports")} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><ArrowLeft className="size-4" /> Back</button>
        </header>
      )}
      {summary.filesTruncated && <p className="rounded-lg border p-3 text-xs text-muted-foreground">Analysis is limited to the first 300 eligible source files.</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-6">
        <MetricCard label="File Size Risk" value={formatNumber(summary.fileSizeRiskScore)} icon={Ruler} />
        <MetricCard label="Risk Level" value={summary.riskLevel || "Low"} icon={BarChart3} />
        <MetricCard label="Analyzed Files" value={summary.analyzedFiles || 0} icon={FileCode2} />
        <MetricCard label="Average LOC" value={formatNumber(summary.averageLoc)} icon={Ruler} />
        <MetricCard label="Oversized Files" value={summary.oversizedFiles || 0} icon={BarChart3} />
        <MetricCard label="Excluded Files" value={summary.excludedFiles || 0} icon={Folder} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Distribution title="LOC Distribution" buckets={data.distributions?.loc || []} />
        <Distribution title="Physical Lines Distribution" buckets={data.distributions?.physicalLines || []} />
        <Distribution title="Logical Lines Distribution" buckets={data.distributions?.logicalLines || []} />
        <Distribution title="Average Function Size Distribution" buckets={data.distributions?.averageFunctionSize || []} />
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Largest and Highest-Risk Files</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <label className="relative md:col-span-2"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search file name or path" className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm" /></label>
          <select value={directory} onChange={(event) => { setDirectory(event.target.value); setPage(1); }} className="rounded-lg border bg-background px-3 py-2 text-sm"><option value="">All directories</option>{directoryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <select value={riskLevel} onChange={(event) => { setRiskLevel(event.target.value); setPage(1); }} className="rounded-lg border bg-background px-3 py-2 text-sm"><option value="">All risk levels</option>{["Low", "Medium", "High", "Critical"].map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[["loc", "LOC"], ["physicalLines", "Physical"], ["logicalLines", "Logical"], ["riskScore", "Risk"]].map(([key, label]) => (
            <button key={key} type="button" onClick={() => { setSortBy(key); setSortDirection((current) => sortBy === key && current === "desc" ? "asc" : "desc"); setPage(1); }} className={`rounded-lg border px-3 py-1.5 text-xs ${sortBy === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{label} {sortBy === key ? (sortDirection === "desc" ? "↓" : "↑") : ""}</button>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-2 pr-3">File</th><th className="py-2 pr-3">LOC</th><th className="py-2 pr-3">Physical</th><th className="py-2 pr-3">Logical</th><th className="py-2 pr-3">Functions</th><th className="py-2 pr-3">Avg Function</th><th className="py-2 pr-3">Risk</th><th className="py-2">Level</th></tr></thead>
            <tbody>
              {visibleFiles.map((file) => (
                <tr key={file.path} onClick={() => setSelectedPath(file.path)} className="cursor-pointer border-b last:border-0 hover:bg-muted/30">
                  <td className="max-w-72 py-3 pr-3"><p className="truncate font-medium" title={file.path}>{file.name}</p><p className="max-w-72 truncate font-mono text-xs text-muted-foreground" title={file.path}>{file.path}</p></td>
                  <td className="py-3 pr-3 tabular-nums">{file.loc}</td><td className="py-3 pr-3 tabular-nums">{file.physicalLines}</td><td className="py-3 pr-3 tabular-nums">{file.logicalLines}</td><td className="py-3 pr-3 tabular-nums">{file.functionCount}</td><td className="py-3 pr-3 tabular-nums">{file.averageFunctionSize == null ? "N/A" : formatNumber(file.averageFunctionSize)}</td><td className="py-3 pr-3 font-semibold tabular-nums">{formatNumber(file.riskScore)}</td><td className="py-3">{file.riskLevel}</td>
                </tr>
              ))}
              {visibleFiles.length === 0 && <tr><td colSpan="8" className="py-6 text-center text-muted-foreground">No files match the filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between text-sm"><span className="text-muted-foreground">{filteredFiles.length} matching files</span><div className="flex gap-2"><button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Previous</button><span className="px-2 py-1.5">{currentPage} / {pageCount}</span><button type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Next</button></div></div>
      </section>

      {selectedFile && (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <div className="flex items-center gap-2"><FileCode2 className="size-4 text-primary" /><h2 className="break-all font-mono text-sm font-semibold">{selectedFile.path}</h2></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"><MetricCard label="LOC" value={selectedFile.loc} /><MetricCard label="Physical" value={selectedFile.physicalLines} /><MetricCard label="Logical" value={selectedFile.logicalLines} /><MetricCard label="Functions" value={selectedFile.functionCount} /><MetricCard label="Avg Function" value={selectedFile.averageFunctionSize == null ? "N/A" : formatNumber(selectedFile.averageFunctionSize)} /><MetricCard label="Risk" value={`${formatNumber(selectedFile.riskScore)} ${selectedFile.riskLevel}`} /></div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div><h3 className="font-semibold">Risk Breakdown</h3><div className="mt-3 space-y-3">{selectedFile.breakdown.map((item) => (<div key={item.metric}><div className="flex justify-between text-xs"><span>{item.metric}</span><span className="tabular-nums">{formatNumber(item.value)} / 100</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${item.value}%` }} /></div></div>))}</div></div>
            <div><h3 className="font-semibold">Why this file is flagged</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">{selectedFile.explanation}</p><h3 className="mt-5 font-semibold">Refactoring opportunities</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">{selectedFile.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}</ul></div>
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Directory-Level Analysis</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-2 pr-3">Directory</th><th className="py-2 pr-3">Total LOC</th><th className="py-2 pr-3">Average LOC</th><th className="py-2 pr-3">Largest File</th><th className="py-2 pr-3">Oversized</th><th className="py-2">Average Risk</th></tr></thead><tbody>{directories.map((item) => <tr key={item.directory} className="border-b last:border-0"><td className="max-w-56 truncate py-3 pr-3 font-mono text-xs" title={item.directory}>{item.directory}</td><td className="py-3 pr-3 tabular-nums">{item.totalLoc}</td><td className="py-3 pr-3 tabular-nums">{formatNumber(item.averageLoc)}</td><td className="max-w-56 truncate py-3 pr-3 font-mono text-xs" title={item.largestFile}>{item.largestFile}</td><td className="py-3 pr-3 tabular-nums">{item.oversizedFiles}</td><td className="py-3 tabular-nums">{formatNumber(item.averageRisk)}</td></tr>)}</tbody></table></div>
      </section>
    </main>
  );
}
