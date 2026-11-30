import { useEffect, useState } from "react";
import { Activity, Bug, ChevronDown, ChevronUp, FolderGit2, Ruler, Users } from "lucide-react";
import ComplexityMetrics from "./ComplexityMetrics";
import CodeChurnMetrics from "./CodeChurnMetrics";
import DependencyAnalysisPage from "./DependencyAnalysisPage";
import { apiRequest } from "../lib/api";

function DependencyRiskCard({ owner, repo }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest(
      `/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/dependency-risk`,
    )
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to calculate dependency risk.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false };
  }, [owner, repo]);

  const risk = data?.risk;
  const score = Number(risk?.score) || 0;

  return (
    <section className={`space-y-5 ${detailsOpen ? "md:col-span-2 xl:col-span-3" : ""}`}>
      <button
        type="button"
        onClick={() => setDetailsOpen((open) => !open)}
        aria-expanded={detailsOpen}
        aria-controls="dependency-risk-details"
        className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Dependency Risk Score${risk ? ` ${score}` : loading ? "loading" : "unavailable"}. ${detailsOpen ? "Hide" : "Show"} metrics${error ? `. ${error}` : ""}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary/10 p-3 text-primary">
              <Activity className="size-5" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Dependency Risk</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">
                {loading ? "…" : risk ? score : "—"}
              </p>
            </div>
          </div>
          {detailsOpen
            ? <ChevronUp className="mt-1 size-5 shrink-0 text-muted-foreground" />
            : <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground" />}
        </div>
      </button>
      {detailsOpen && (
        <div id="dependency-risk-details">
          <DependencyAnalysisPage owner={owner} repo={repo} embedded />
        </div>
      )}
    </section>
  );
}

function DeveloperConcentrationCard({ owner, repo, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest(
      `/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/developer-concentration/risk`,
    )
      .then((result) => active && setData(result))
      .catch((requestError) => active && setError(requestError.message || "Unable to calculate developer concentration risk."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo]);

  const risk = data?.risk;
  const score = Number(risk?.score) || 0;
  return (
    <button
      type="button"
      onClick={() => onNavigate(`/developer-ownership/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)}
      className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Developer Concentration Risk Score${risk ? ` ${score}` : loading ? " loading" : " unavailable"}${error ? `. ${error}` : ""}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-3 text-primary"><Users className="size-5" /></div>
          <div>
            <p className="text-sm text-muted-foreground">Developer Concentration Risk</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{loading ? "…" : risk ? score : "—"}</p>
          </div>
        </div>
      </div>
    </button>
  );
}

function FileSizeRiskCard({ owner, repo, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest(
      `/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/file-size`,
    )
      .then((result) => active && setData(result))
      .catch((requestError) => active && setError(requestError.message || "Unable to calculate file size risk."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo]);

  const summary = data?.summary;
  const score = Number(summary?.fileSizeRiskScore) || 0;
  const riskLevel = summary?.riskLevel || "Low";
  const analyzed = summary?.analyzedFiles || 0;
  const oversized = summary?.oversizedFiles || 0;

  return (
    <button
      type="button"
      onClick={() => onNavigate(`/file-size/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)}
      className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`File Size Risk Score ${loading ? "loading" : score}. ${riskLevel}. ${analyzed} analyzed files. ${oversized} oversized files.`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-3 text-primary"><Ruler className="size-5" /></div>
          <div>
            <p className="text-sm text-muted-foreground">File Size Risk</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{loading ? "…" : score}</p>
          </div>
        </div>
      </div>
      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
    </button>
  );
}

function BugHistoryRiskCard({ owner, repo, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest(
      `/api/risk-reports/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/bug-history`,
    )
      .then((result) => active && setData(result))
      .catch((requestError) => active && setError(requestError.message || "Unable to calculate bug-history risk."))
      .finally(() => active && setLoading(false));
    return () => { active = false };
  }, [owner, repo]);

  const summary = data?.summary;
  const score = summary?.dataInsufficient ? "—" : Number(summary?.bugHistoryRiskScore) || 0;

  return (
    <button
      type="button"
      onClick={() => onNavigate(`/bug-history/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)}
      className="w-full rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Bug History Risk Score ${loading ? "loading" : score}${error ? `. ${error}` : ""}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-3 text-primary"><Bug className="size-5" /></div>
          <div>
            <p className="text-sm text-muted-foreground">Bug History Risk</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{loading ? "…" : score}</p>
          </div>
        </div>
      </div>
      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
    </button>
  );
}

export default function RiskReportsPage({
  repositories = [],
  repositoriesLoading = false,
  repositoriesError = "",
  onNavigate = () => {},
}) {
  const [selectedRepository, setSelectedRepository] = useState(() => new URLSearchParams(window.location.search).get("repo") || "");

  const repository = repositories.find(
    (item) => item.fullName === selectedRepository,
  ) || repositories[0];
  const selectedRepositoryName = repository?.fullName || "";

  return (
    <main className="space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-primary/10 p-3 text-primary">
          <Activity className="size-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Risk Reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review independent repository metrics. These scores are not an overall risk score.
          </p>
        </div>
      </header>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <label
          htmlFor="risk-repository"
          className="mb-2 flex items-center gap-2 text-sm font-medium"
        >
          <FolderGit2 className="size-4 text-muted-foreground" />
          Select repository
        </label>

        {repositoriesLoading ? (
          <p className="text-sm text-muted-foreground">Loading your repositories...</p>
        ) : repositoriesError ? (
          <p className="text-sm text-destructive" role="alert">{repositoriesError}</p>
        ) : repositories.length === 0 ? (
          <div className="rounded-lg border border-dashed p-5">
            <p className="font-medium">No saved repositories yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a repository from the Repositories section to begin analyzing risk.
            </p>
          </div>
        ) : (
          <select
            id="risk-repository"
            value={selectedRepositoryName}
            onChange={(event) => setSelectedRepository(event.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring sm:max-w-lg"
          >
            {repositories.map((item) => (
              <option key={item.fullName} value={item.fullName}>
                {item.fullName}
              </option>
            ))}
          </select>
        )}
      </section>

      {repository && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <DeveloperConcentrationCard
            key={`developer-concentration-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
            onNavigate={onNavigate}
          />
          <DependencyRiskCard
            key={`dependency-risk-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
          />
          <FileSizeRiskCard
            key={`file-size-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
            onNavigate={onNavigate}
          />
          <BugHistoryRiskCard
            key={`bug-history-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
            onNavigate={onNavigate}
          />
          <ComplexityMetrics
            key={`complexity-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
          />
          <CodeChurnMetrics
            key={`churn-${repository.fullName}`}
            owner={repository.owner}
            repo={repository.name}
          />
        </div>
      )}
    </main>
  );
}
