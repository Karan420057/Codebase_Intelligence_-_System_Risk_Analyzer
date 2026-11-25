import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowDownRight,
  ArrowUpRight,
  GitBranch,
  Network,
  TriangleAlert,
} from "lucide-react";
import DependencyGraph from "./DependencyGraph";
import { apiRequest } from "../lib/api";

const riskComponents = [
  ["fanIn", "Fan-in risk"],
  ["fanOut", "Fan-out risk"],
  ["circularDependencies", "Circular dependency risk"],
  ["dependencyDepth", "Dependency depth risk"],
];

function NumberCard({ label, value }) {
  return (
    <article className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value ?? 0}</p>
    </article>
  );
}

function FileMetricTable({ title, rows, metricKey, relationshipsKey, relationshipLabel }) {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">File</th>
                <th className="py-2 pr-3 text-right">{relationshipLabel}</th>
                <th className="py-2 pl-3">Related files</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((file) => (
                <tr key={file.path} className="border-b align-top last:border-0">
                  <td className="max-w-56 py-2 pr-3 font-mono text-xs break-all">{file.path}</td>
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums">{file[metricKey]}</td>
                  <td className="max-w-80 py-2 pl-3 text-xs text-muted-foreground">
                    {(file[relationshipsKey] || []).join(", ") || "None"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No dependency relationships found.</p>
      )}
    </section>
  );
}

export default function DependencyAnalysisPage({ owner, repo, onNavigate, embedded = false }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedGraphFile, setSelectedGraphFile] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest(
      `/api/code-analysis/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/dependency-analysis`,
    )
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load dependency analysis.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false };
  }, [owner, repo]);

  if (loading) {
    return (
      <section className={embedded ? "space-y-4" : "space-y-4 p-4 sm:p-6 lg:p-8"}>
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground" aria-live="polite">
          Analyzing repository dependencies…
        </p>
      </section>
    );
  }

  if (error || !report) {
    return (
      <section className={embedded ? "space-y-4" : "space-y-4 p-4 sm:p-6 lg:p-8"}>
        {!embedded && (
          <button type="button" onClick={() => onNavigate("/risk-reports")} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Back to Risk Reports
          </button>
        )}
        <p className="rounded-xl border border-destructive/40 p-5 text-sm text-destructive" role="alert">
          {error || "No dependency report is available."}
        </p>
      </section>
    );
  }

  const PageContainer = embedded ? "section" : "main";
  const { risk, summary } = report;
  const cycles = report.circularDependencyGroups.map((group) => group.files);
  const scoreColor = risk.score >= 75
    ? "text-rose-500"
    : risk.score >= 50
      ? "text-amber-500"
      : risk.score >= 25
        ? "text-yellow-500"
        : "text-emerald-500";

  return (
    <PageContainer className={embedded ? "space-y-5" : "space-y-6 p-4 sm:p-6 lg:p-8"}>
      {!embedded && (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button type="button" onClick={() => onNavigate("/risk-reports")} className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Back to Risk Reports
            </button>
            <h1 className="text-2xl font-semibold tracking-tight">Dependency Analysis</h1>
            <p className="mt-1 break-all text-sm text-muted-foreground">
              {report.repository || `${owner}/${repo}`}
              {report.branch && ` · ${report.branch}`}
            </p>
          </div>
        </header>
      )}

      {report.filesTruncated && (
        <div className="flex items-start gap-2 rounded-lg border p-3 text-sm" role="status">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <p>Analysis covers a subset of source files. Metrics may not represent the entire repository.</p>
        </div>
      )}

      <section className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="rounded-xl bg-primary/10 p-3 text-primary"><Activity className="size-6" /></div>
            <div>
              <p className="text-sm text-muted-foreground">Repository Dependency Risk</p>
              <p className={`mt-1 text-4xl font-semibold tabular-nums ${scoreColor}`}>{risk.score}<span className="text-lg text-muted-foreground">/100</span></p>
              <p className="mt-1 text-sm font-medium">{risk.category}</p>
            </div>
          </div>
          <div className="min-w-56 flex-1 space-y-3 sm:max-w-md">
            {riskComponents.map(([key, label]) => {
              const component = risk.components[key];
              return (
                <div key={key}>
                  <div className="mb-1 flex justify-between gap-3 text-xs">
                    <span>{label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {component.score} × {(component.weight * 100).toFixed(0)}% = {component.contribution}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${component.score}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <p className="mt-5 rounded-lg bg-muted/40 p-3 text-sm leading-6">{risk.explanation}</p>
        <p className="mt-3 text-xs text-muted-foreground">
          Final score = the sum of each normalized component risk multiplied by its configured weight.
          Component weights and repository-relative thresholds are shown above and are configurable in the analysis service.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Dependency statistics</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <NumberCard label="Internal dependencies" value={summary.totalInternalDependencies} />
          <NumberCard label="Average fan-in" value={summary.averageFanIn} />
          <NumberCard label="Maximum fan-in" value={summary.maximumFanIn} />
          <NumberCard label="Average fan-out" value={summary.averageFanOut} />
          <NumberCard label="Maximum fan-out" value={summary.maximumFanOut} />
          <NumberCard label="Circular groups" value={summary.circularDependencyGroups} />
          <NumberCard label="Files in cycles" value={summary.filesInCircularDependencies} />
          <NumberCard label="Maximum dependency depth" value={summary.maximumDependencyDepth} />
          <NumberCard label="Average dependency depth" value={summary.averageDependencyDepth} />
          <NumberCard label="Unresolved dependencies" value={summary.unresolvedDependencies} />
          <NumberCard label="External dependencies" value={summary.externalDependencies} />
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <FileMetricTable
          title="Top 10 files by fan-in"
          rows={report.topFanIn}
          metricKey="fanIn"
          relationshipsKey="dependents"
          relationshipLabel="Dependent files"
        />
        <FileMetricTable
          title="Top 10 files by fan-out"
          rows={report.topFanOut}
          metricKey="fanOut"
          relationshipsKey="dependencies"
          relationshipLabel="Outgoing dependencies"
        />
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Network className="size-4 text-primary" />
          <h2 className="font-semibold">Circular dependency groups</h2>
        </div>
        {report.circularDependencyGroups.length ? (
          <div className="mt-4 space-y-3">
            {report.circularDependencyGroups.map((group) => (
              <details key={group.id} className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  {group.id}: {group.files.length} files, {group.relationships.length} relationships
                </summary>
                <ul className="mt-3 space-y-2">
                  {group.relationships.map((edge) => (
                    <li key={`${edge.source}->${edge.target}`} className="break-all font-mono text-xs text-muted-foreground">
                      {edge.source} <span className="text-rose-500">→</span> {edge.target}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No circular dependency groups were detected.</p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <GitBranch className="size-4 text-primary" />
          <h2 className="font-semibold">Deepest dependency paths</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Depth counts dependency edges from an analyzed file to its deepest reachable dependency.
        </p>
        {report.deepestPaths.length ? (
          <div className="mt-4 space-y-2">
            {report.deepestPaths.map((item, index) => (
              <details key={`${item.components.map((group) => group.files.join("+")).join("->")}-${index}`} className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Depth {item.depth} · {item.components[0].files[0]}
                </summary>
                <ol className="mt-3 space-y-1">
                  {item.components.map((group, pathIndex) => (
                    <li key={`${group.files.join("+")}-${pathIndex}`} className="flex items-start gap-2 break-all font-mono text-xs">
                      <span className="shrink-0 text-muted-foreground">{pathIndex + 1}.</span>
                      <span>
                        {group.circular ? "Circular group: " : ""}
                        {group.files.join(", ")}
                      </span>
                      {pathIndex < item.components.length - 1 && <ArrowDownRight className="size-3 shrink-0 text-muted-foreground" />}
                    </li>
                  ))}
                </ol>
              </details>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No multi-file dependency chains were detected.</p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div>
          <h2 className="font-semibold">Interactive dependency graph</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Search, filter by directory or file type, and select a node to highlight its incoming and outgoing dependencies. Red edges are circular.
          </p>
        </div>
        <DependencyGraph
          files={report.files.map((file) => ({
            path: file.path,
            dependencies: file.dependencies,
            dependentCount: file.fanIn,
            dependencyCount: file.fanOut,
          }))}
          cycles={cycles}
          circularEdges={report.graph.edges.filter((edge) => edge.circularDependencyGroup)}
          selectedFile={selectedGraphFile}
          onSelectFile={setSelectedGraphFile}
        />
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><ArrowUpRight className="size-3 text-blue-500" /> Outgoing</span>
          <span className="inline-flex items-center gap-1"><ArrowDownRight className="size-3 text-emerald-500" /> Incoming</span>
          <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-rose-500" /> Circular</span>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <TriangleAlert className="size-4 text-primary" />
          <h2 className="font-semibold">Unresolved dependencies</h2>
        </div>
        {report.unresolvedDependencies.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs text-muted-foreground">
                <tr><th className="py-2 pr-3">Importing file</th><th className="py-2 pr-3">Import path</th><th className="py-2 pr-3">Type</th><th className="py-2">Status</th></tr>
              </thead>
              <tbody>
                {report.unresolvedDependencies.map((item, index) => (
                  <tr key={`${item.file}-${item.source}-${item.type}-${index}`} className="border-b last:border-0">
                    <td className="max-w-64 break-all py-2 pr-3 font-mono text-xs">{item.file}</td>
                    <td className="max-w-64 break-all py-2 pr-3 font-mono text-xs">{item.source}</td>
                    <td className="py-2 pr-3 text-xs">{item.type}</td>
                    <td className="py-2 text-xs">{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No unresolved relative imports were detected.</p>
        )}
      </section>

    </PageContainer>
  );
}
