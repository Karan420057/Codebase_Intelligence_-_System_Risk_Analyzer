import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  FileCode2,
  Gauge,
  ChevronDown,
  ChevronUp,
  Layers3,
  ListTree,
  Ruler,
} from "lucide-react";
import { apiRequest } from "../lib/api";

function formatMetric(value, digits = 1) {
  return Number.isFinite(Number(value))
    ? Number(value).toFixed(digits)
    : "0";
}

function OverviewCard({ label, value, icon: Icon }) {
  return (
    <article className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4 text-primary" />
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    </article>
  );
}

function FunctionTable({ title, rows, metricKey }) {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 pr-3">Function</th>
              <th className="py-2 pr-3">File</th>
              <th className="py-2 text-right">Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.path}-${row.label}-${index}`} className="border-b last:border-0">
                <td className="max-w-48 py-2 pr-3 font-medium">
                  <span className="block truncate" title={row.label}>{row.label}</span>
                </td>
                <td className="max-w-56 py-2 pr-3">
                  <span className="block truncate font-mono text-xs text-muted-foreground" title={row.path}>
                    {row.path}
                  </span>
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {metricKey === "length"
                    ? `${row.length} lines`
                    : formatMetric(row.cyclomaticComplexity, 0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ComplexityMetrics({ owner, repo }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedPath, setSelectedPath] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setData(null);
      setDetailsOpen(false);
      try {
        const result = await apiRequest(
          `/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/complexity`,
        );
        if (active) {
          setData(result);
          setSelectedPath(result.files?.[0]?.path || "");
        }
      } catch (requestError) {
        if (active) setError(requestError.message || "Unable to analyze complexity.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (owner && repo) load();
    return () => { active = false };
  }, [owner, repo]);

  const files = data?.files || [];
  const selectedFile = useMemo(
    () => files.find((file) => file.path === selectedPath) || null,
    [files, selectedPath],
  );
  const summary = data?.summary || {};

  if (loading) {
    return (
      <section className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        Calculating complexity metrics...
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-xl border bg-card p-6">
        <p className="text-sm text-destructive" role="alert">{error}</p>
      </section>
    );
  }

  if (!data) return null;

  return (
    <section
      id="complexity-metrics"
      className={`space-y-5 ${detailsOpen ? "md:col-span-2 xl:col-span-3" : ""}`}
    >
      <button
        type="button"
        onClick={() => setDetailsOpen((open) => !open)}
        aria-expanded={detailsOpen}
        aria-controls="complexity-details"
        className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <Activity className="size-5" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Complexity Score</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {formatMetric(summary.complexityScore, 0)}
              </p>
            </div>
          </div>
          {detailsOpen
            ? <ChevronUp className="mt-1 size-5 shrink-0 text-muted-foreground" />
            : <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground" />}
        </div>
      </button>

      {detailsOpen && (
        <div id="complexity-details" className="space-y-5">
          {summary.filesTruncated && (
            <p className="rounded-lg border p-3 text-xs text-muted-foreground">
              Analysis is limited to the first 150 supported source files.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <OverviewCard label="Avg Cyclomatic" value={formatMetric(summary.averageCyclomaticComplexity)} icon={Activity} />
            <OverviewCard label="Avg Nesting Depth" value={formatMetric(summary.averageNestingDepth)} icon={Layers3} />
            <OverviewCard label="Total Functions" value={summary.totalFunctions || 0} icon={ListTree} />
            <OverviewCard label="Avg Function Length" value={`${formatMetric(summary.averageFunctionLength)} lines`} icon={Ruler} />
            <OverviewCard label="Avg Maintainability" value={formatMetric(summary.averageMaintainabilityIndex)} icon={Gauge} />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <FunctionTable
              title="Top 10 Most Complex Functions"
              rows={data.mostComplexFunctions || []}
              metricKey="complexity"
            />
            <FunctionTable
              title="Top 10 Longest Functions"
              rows={data.longestFunctions || []}
              metricKey="length"
            />
          </div>

          <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-4 text-primary" />
          <h3 className="font-semibold">File-Wise Complexity Comparison</h3>
        </div>
        <div className="mt-4 space-y-3">
          {files.map((file) => {
            const maximum = summary.maximumCyclomaticComplexity || 1;
            const width = Math.max(3, (file.cyclomatic.maximum / maximum) * 100);
            return (
              <button
                type="button"
                key={file.path}
                onClick={() => setSelectedPath(file.path)}
                className="w-full text-left"
              >
                <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                  <span className="max-w-[75%] truncate font-mono" title={file.path}>{file.path}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {file.cyclomatic.maximum} max / {formatMetric(file.cyclomatic.average)} avg
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {selectedFile && (
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <FileCode2 className="size-4 text-primary" />
            <h3 className="break-all font-mono text-sm font-semibold">{selectedFile.path}</h3>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <OverviewCard label="Total Cyclomatic" value={selectedFile.cyclomatic.total} icon={Activity} />
            <OverviewCard label="Max Nesting" value={selectedFile.nestingDepth.maximum} icon={Layers3} />
            <OverviewCard label="Functions" value={selectedFile.functionCount} icon={ListTree} />
            <OverviewCard label="Avg Length" value={`${formatMetric(selectedFile.functionLength.average)} lines`} icon={Ruler} />
            <OverviewCard label="Maintainability" value={formatMetric(selectedFile.maintainabilityIndex)} icon={Gauge} />
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">Function</th>
                  <th className="p-3">Lines</th>
                  <th className="p-3">Cyclomatic</th>
                  <th className="p-3">Nesting</th>
                  <th className="p-3">Maintainability</th>
                </tr>
              </thead>
              <tbody>
                {selectedFile.functions.map((item, index) => (
                  <tr key={`${item.label}-${item.line}-${index}`} className="border-t">
                    <td className="p-3 font-medium">{item.label}</td>
                    <td className="p-3">{item.length}</td>
                    <td className="p-3">{item.cyclomaticComplexity}</td>
                    <td className="p-3">{item.nestingDepth}</td>
                    <td className="p-3">{formatMetric(item.maintainabilityIndex)}</td>
                  </tr>
                ))}
                {selectedFile.functions.length === 0 && (
                  <tr><td className="p-3 text-muted-foreground" colSpan="5">No functions detected.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(data.fileErrors || []).length > 0 && (
        <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Files that could not be analyzed ({data.fileErrors.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {data.fileErrors.map((item, index) => (
              <li key={`${item.path}-${index}`} className="text-xs">
                <p className="break-all font-mono">{item.path}</p>
                <p className="text-muted-foreground">{item.error}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
        </div>
      )}
    </section>
  );
}
