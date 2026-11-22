import { useState } from "react";
import { Activity, ArrowRight, BarChart3, Boxes, CheckCircle2, Code2, FileCode2, FolderGit2, GitBranch, LoaderCircle, LogIn, ShieldCheck, Users } from "lucide-react";
import { apiRequest } from "@/lib/api";

const samples = ["facebook/react", "expressjs/express", "vercel/next.js"];

const guestSections = [
  { id: "overview", label: "Repository Overview", icon: FolderGit2 },
  { id: "risk", label: "Risk Summary", icon: ShieldCheck },
  { id: "metrics", label: "Code Metrics", icon: BarChart3 },
  { id: "dependencies", label: "Dependencies", icon: Boxes },
];

function RiskRow({ label, value }) {
  const safeValue = Math.max(0, Math.min(100, Number(value) || 0));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {safeValue}/100
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}

export default function GuestAnalysisPage({ onNavigate = () => {} }) {
  const [repositoryInput, setRepositoryInput] = useState("");
  const [repositoryResult, setRepositoryResult] = useState(null);
  const [activeSection, setActiveSection] = useState("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  
  function selectSection(id) {
    setActiveSection(id)

    const section = document.getElementById(`guest-${id}`)

    section?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
    })
    }

  async function analyzeRepository(event, repositoryValue = repositoryInput) {
    event?.preventDefault();
    setError("");
    setRepositoryResult(null);

    let owner;
    let repo;

    try {
      const value = repositoryValue.trim();
      const normalized = value.startsWith("http")
        ? value
        : `https://github.com/${value}`;
      const url = new URL(normalized);

      if (url.hostname.toLowerCase() !== "github.com") {
        throw new Error(
          "Enter a public GitHub repository URL or owner/repository.",
        );
      }

      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length !== 2) {
        throw new Error("Enter a repository in owner/repository format.");
      }

      owner = parts[0];
      repo = parts[1].replace(/\.git$/i, "");

      if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || !repo) {
        throw new Error("Enter a valid GitHub repository.");
      }
    } catch (validationError) {
      setError(
        validationError.message || "Enter a valid public GitHub repository.",
      );
      return;
    }

    setLoading(true);
    setActiveSection("overview");

    try {
      const result = await apiRequest(
        `/api/guest/github/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/analysis`,
      );
      setRepositoryResult(result);
    } catch (requestError) {
      setError(
        requestError.message || "Unable to analyze this public repository.",
      );
    } finally {
      setLoading(false);
    }
  }

  const summary = repositoryResult?.summary;
  const files = repositoryResult?.files || [];
  const repositoryName = repositoryResult?.repository || "";

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
        <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex min-w-0 items-center gap-3 text-left"
        >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Code2 className="size-5" />
            </span>

            <span className="min-w-0">
            <span className="block text-sm font-semibold sm:text-base">
                Codebase Intelligence &amp; Software Risk Analysis
            </span>
            <span className="block text-[11px] text-muted-foreground">
                Guest Workspace
            </span>
            </span>
        </button>

        <div className="flex shrink-0 items-center gap-2">
            <a
            href="/login"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold hover:bg-accent sm:text-sm"
            >
            <LogIn className="size-4" />
            Login
            </a>

            <a
            href="/signup"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:text-sm"
            >
            Sign Up
            <ArrowRight className="size-3.5" />
            </a>
        </div>
        </header>

      <div className="mx-auto grid max-w-7xl items-start lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="flex flex-col border-b bg-[#171717] p-4 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:self-start lg:border-b-0 lg:border-r">
          <p className="mb-3 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Guest tools
          </p>
          <nav className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {guestSections.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => selectSection(id)}
                className={`flex items-center gap-2 rounded-md px-3 py-2.5 text-left text-xs transition-colors ${
                  activeSection === id
                    ? "bg-accent font-semibold text-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="mt-8 rounded-lg border p-3 lg:mt-auto">
            <div className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="size-4 text-muted-foreground" />
                Guest Mode
            </div>

            <ul className="mt-3 space-y-2 text-[11px] leading-4 text-muted-foreground">
                <li>✓ Analyze public repositories</li>
                <li>✓ View selected risk insights</li>
                <li>✓ Results are temporary</li>
                <li>✓ No account history is saved</li>
            </ul>

            <a
                href="/signup"
                className="mt-4 flex w-full items-center justify-center rounded-md border px-3 py-2 text-xs font-semibold hover:bg-accent"
            >
                Sign Up
            </a>
            </div>
        </aside>

        <section className="min-w-0 p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">
                Workspace / Guest Analysis
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight">
                Analyze a GitHub Repository
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Enter a public repository to explore a limited preview of its
                codebase structure and software risk.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground">
              <Activity className="size-3.5" /> Results are not saved
            </span>
          </div>

          <form
            id="guest-overview"
            onSubmit={analyzeRepository}
            className="rounded-xl border bg-card p-4 sm:p-5"
          >
            <label
              htmlFor="guest-repository"
              className="mb-2 block text-sm font-semibold"
            >
              Public GitHub repository
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-3">
                <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                <input
                  id="guest-repository"
                  value={repositoryInput}
                  onChange={(event) => setRepositoryInput(event.target.value)}
                  placeholder="https://github.com/owner/repository"
                  className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  maxLength={500}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Activity className="size-4" />
                )}
                {loading ? "Analyzing..." : "Analyze Repository"}
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
          </form>

          {!repositoryResult && !loading && (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                [
                  ShieldCheck,
                  "Risk summary",
                  "Preview selected risk indicators from a public repository.",
                ],
                [
                  Code2,
                  "Code metrics",
                  "Review file counts, source size and code structure metrics.",
                ],
                [
                  Boxes,
                  "Dependencies",
                  "See a limited overview of internal and external dependencies.",
                ],
                [
                  Users,
                  "Repository activity",
                  "Explore selected repository history and contributor signals.",
                ],
              ].map(([Icon, title, description]) => (
                <div key={title} className="rounded-xl border p-4">
                  <Icon className="mb-3 size-5 text-muted-foreground" />
                  <h2 className="text-sm font-semibold">{title}</h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          )}

          {loading && (
            <div className="relative mt-6 overflow-hidden rounded-xl border bg-card p-6 sm:p-10">
                {/* Animated background glow */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute -left-20 -top-20 size-48 rounded-full bg-primary/10 blur-3xl animate-pulse" />
                <div className="absolute -bottom-20 -right-20 size-48 rounded-full bg-primary/10 blur-3xl animate-pulse" />
                </div>

                <div className="relative mx-auto max-w-xl text-center">
                {/* Animated analysis icon */}
                <div className="relative mx-auto flex size-20 items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-2 border-primary/20" />
                    <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-primary animate-spin" />

                    <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10">
                    <Code2 className="size-7 text-primary animate-pulse" />
                    </div>
                </div>

                <h2 className="mt-5 text-lg font-semibold">
                    Analyzing public repository
                </h2>

                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Scanning repository files, understanding code structure and
                    preparing your software risk preview.
                </p>

                {/* Animated progress indicator */}
                <div className="mx-auto mt-7 flex max-w-xs items-center justify-center gap-2">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
                    <span
                        key={item}
                        className="h-7 w-1.5 rounded-full bg-primary animate-pulse"
                        style={{
                        animationDelay: `${item * 120}ms`,
                        animationDuration: "900ms",
                        }}
                    />
                    ))}
                </div>

                {/* Analysis stages */}
                <div className="mt-7 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                    {[
                    [FolderGit2, "Repository", "Retrieving project files"],
                    [Code2, "Code analysis", "Inspecting code structure"],
                    [ShieldCheck, "Risk insights", "Preparing risk indicators"],
                    ].map(([Icon, title, description]) => (
                    <div
                        key={title}
                        className="rounded-lg border bg-background/70 p-3"
                    >
                        <Icon className="mb-2 size-5 text-primary animate-pulse" />
                        <p className="text-xs font-semibold">{title}</p>
                        <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                        {description}
                        </p>
                    </div>
                    ))}
                </div>

                <p className="mt-6 text-xs text-muted-foreground">
                    Please wait while we analyze your repository. Larger repositories
                    may take longer.
                </p>
                </div>
            </div>
            )}

          {repositoryResult && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Analysis result
                  </p>
                  <h2 className="mt-1 text-lg font-semibold">
                    {repositoryName}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Branch: {repositoryResult.branch}
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
                  <CheckCircle2 className="size-4" /> Analysis complete
                </span>
              </div>

              <div
                id="guest-metrics"
                className="grid scroll-mt-24 grid-cols-2 gap-3 xl:grid-cols-4"
              >
                {[
                  ["Files analyzed", summary?.analyzedFiles ?? 0],
                  [
                    "Lines of code",
                    (summary?.linesOfCode ?? 0).toLocaleString(),
                  ],
                  ["AST nodes", (summary?.astNodes ?? 0).toLocaleString()],
                  ["Dependencies", summary?.dependencyEdges ?? 0],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border bg-card p-4">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid scroll-mt-24 gap-4 xl:grid-cols-2">
                <div id="guest-risk" className="scroll-mt-24 rounded-xl border p-4">
                    <h3 className="mb-4 text-sm font-semibold">Risk summary</h3>
                  <div className="space-y-4">
                    <RiskRow
                      label="Function count"
                      value={Math.min(100, summary?.functionCount || 0)}
                    />
                    <RiskRow
                      label="Class count"
                      value={Math.min(100, summary?.classCount || 0)}
                    />
                    <RiskRow
                      label="Circular dependencies"
                      value={Math.min(
                        100,
                        (summary?.circularDependencies || 0) * 10,
                      )}
                    />
                  </div>
                  <p className="mt-4 text-[11px] leading-5 text-muted-foreground">
                    These are preview indicators, not normalized risk scores.
                  </p>
                </div>

                <div className="rounded-xl border p-4">
                  <h3 className="mb-3 text-sm font-semibold">
                    Repository languages
                  </h3>
                  <div className="space-y-2">
                    {(repositoryResult.languages || [])
                      .slice(0, 6)
                      .map((language) => (
                        <div
                          key={language.name}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <span>{language.name}</span>
                          <span className="text-muted-foreground">
                            {Number(language.bytes || 0).toLocaleString()} bytes
                          </span>
                        </div>
                      ))}
                    {(!repositoryResult.languages ||
                      repositoryResult.languages.length === 0) && (
                      <p className="text-xs text-muted-foreground">
                        Language details are unavailable.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div
                id="guest-dependencies"
                className="scroll-mt-24 rounded-xl border p-4"
                >
                <h3 className="mb-4 text-sm font-semibold">
                    Dependency overview
                </h3>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                    ['Dependency edges', summary?.dependencyEdges ?? 0],
                    ['Internal imports', summary?.internalImports ?? 0],
                    ['External imports', summary?.externalImports ?? 0],
                    ['Circular dependencies', summary?.circularDependencies ?? 0],
                    ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="mt-2 text-xl font-semibold tabular-nums">
                        {Number(value).toLocaleString()}
                        </p>
                    </div>
                    ))}
                </div>

                <div className="mt-5 grid gap-4 xl:grid-cols-2">
                    <div>
                    <h4 className="mb-2 text-xs font-semibold">External imports</h4>
                    <div className="space-y-2">
                        {(repositoryResult.externalImports || []).slice(0, 8).map((item, index) => (
                        <div
                            key={`${item.source || item.name || 'external'}-${index}`}
                            className="rounded-md bg-muted/40 px-3 py-2 text-xs"
                        >
                            {typeof item === 'string'
                            ? item
                            : item.source || item.name || JSON.stringify(item)}
                        </div>
                        ))}

                        {!repositoryResult.externalImports?.length && (
                        <p className="text-xs text-muted-foreground">
                            No external import details are available.
                        </p>
                        )}
                    </div>
                    </div>

                    <div>
                    <h4 className="mb-2 text-xs font-semibold">Unresolved imports</h4>
                    <div className="space-y-2">
                        {(repositoryResult.unresolvedImports || []).slice(0, 8).map((item, index) => (
                        <div
                            key={`${item.source || item.importPath || 'unresolved'}-${index}`}
                            className="rounded-md bg-muted/40 px-3 py-2 text-xs"
                        >
                            {typeof item === 'string'
                            ? item
                            : item.source || item.importPath || JSON.stringify(item)}
                        </div>
                        ))}

                        {!repositoryResult.unresolvedImports?.length && (
                        <p className="text-xs text-muted-foreground">
                            No unresolved imports were reported.
                        </p>
                        )}
                    </div>
                    </div>
                </div>
                </div>

                <div className="rounded-xl border p-4">
                <h3 className="mb-3 text-sm font-semibold">
                    Files included in the preview
                </h3>

                <div className="space-y-2">
                    {files.slice(0, 8).map((file) => (
                    <div
                        key={file.path}
                        className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs"
                    >
                        <FileCode2 className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{file.path}</span>
                    </div>
                    ))}

                    {files.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                        No file details are available in this preview.
                    </p>
                    )}
                </div>
                </div>

              <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">
                    Want the complete workspace?
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sign up to use the full repository workspace and account
                    features.
                  </p>
                </div>
                <a
                  href="/signup"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
                >
                  Sign Up <LogIn className="size-3.5" />
                </a>
              </div>
            </div>
          )}
        </section>
      </div>

      <footer className="border-t px-4 py-4 text-center text-[11px] text-muted-foreground">
        Guest Mode · Public repositories only · Analysis results are temporary
        and are not saved to an account.
      </footer>
    </main>
  );
}
