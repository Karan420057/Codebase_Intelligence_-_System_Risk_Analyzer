import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Boxes,
  Check,
  ChevronDown,
  Code2,
  FileCode2,
  FileSearch,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  LockKeyhole,
  Search,
  ShieldCheck,
  Users,
  Workflow,
} from "lucide-react";

const riskDimensions = [
  {
    name: "Complexity",
    description:
      "Understand structural complexity and difficult-to-maintain code.",
    icon: Workflow,
  },
  {
    name: "Code Churn",
    description: "Identify frequently modified files and unstable areas.",
    icon: GitCommitHorizontal,
  },
  {
    name: "Dependency Risk",
    description: "Explore module relationships and circular dependencies.",
    icon: Boxes,
  },
  {
    name: "Bug History",
    description: "Review bug-related changes and historical risk signals.",
    icon: ShieldCheck,
  },
  {
    name: "Developer Concentration",
    description:
      "Understand contributor distribution and ownership concentration.",
    icon: Users,
  },
  {
    name: "File Size",
    description: "Find large files that may need refactoring or closer review.",
    icon: FileCode2,
  },
];

const faqs = [
  {
    question: "Which repositories can I analyze?",
    answer:
      "You can analyze public GitHub repositories without signing in. Private repositories require an account and authorized access. ZIP upload availability depends on the upload workflow enabled in your workspace.",
  },
  {
    question: "Do I need a GitHub account?",
    answer:
      "A GitHub account is not required to analyze a public repository. You will need an account on this platform to save repositories, reports and analysis history.",
  },
  {
    question: "What kinds of risks are found?",
    answer:
      "The platform evaluates complexity, code churn, dependency risk, bug history, developer concentration and file size. The available findings depend on the repository data that can be retrieved and analyzed.",
  },
  {
    question: "Can the AI assistant see my whole project?",
    answer:
      "The assistant should only answer from repository data and code that the platform has actually retrieved and made available to its analysis context. It should not claim access to files it has not inspected.",
  },
];

const steps = [
  [
    "01",
    "Enter a repository",
    "Paste the URL of a public GitHub repository or connect an authorized private repository.",
  ],
  [
    "02",
    "Retrieve the codebase",
    "The platform retrieves repository metadata, source files, commit information and dependency data.",
  ],
  [
    "03",
    "Analyze software risk",
    "Code structure, complexity, dependencies and repository history are evaluated across the available risk dimensions.",
  ],
  [
    "04",
    "Review findings",
    "Explore the risk summary, inspect relevant files and use the findings to guide maintenance work.",
  ],
];

function SectionTitle({ eyebrow, children, description }) {
  return (
    <div className="mb-8 max-w-3xl">
      {eyebrow && (
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {eyebrow}
        </p>
      )}
      <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        {children}
      </h2>
      {description && (
        <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
          {description}
        </p>
      )}
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="rounded-xl border bg-card p-3 shadow-sm sm:p-4">
      <div className="mb-3 flex items-center justify-between border-b pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Code2 className="size-4" />
          </div>
          <div>
            <p className="text-xs font-semibold">Codebase Intelligence</p>
            <p className="text-[10px] text-muted-foreground">
              Workspace preview
            </p>
          </div>
        </div>
        <span className="rounded-md border px-2 py-1 text-[10px] text-muted-foreground">
          Example view
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Repository", "facebook/react"],
          ["Files scanned", "Source files"],
          ["Analysis", "Code structure"],
          ["Status", "Ready to inspect"],
        ].map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-lg border bg-background p-3"
          >
            <p className="text-[10px] text-muted-foreground">{label}</p>
            <p className="mt-1 truncate text-xs font-semibold">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 rounded-lg border bg-background p-3">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-xs font-semibold">Risk dimensions</p>
          <span className="text-[10px] text-muted-foreground">
            Analysis overview
          </span>
        </div>
        <div className="space-y-3">
          {riskDimensions.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={item.name} className="flex items-center gap-2">
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="w-32 shrink-0 text-[11px]">{item.name}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${[72, 58, 66, 48, 40, 62][index]}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center gap-2">
            <FolderGit2 className="size-4 text-muted-foreground" />
            <p className="text-xs font-semibold">Repository structure</p>
          </div>
          <div className="space-y-1.5 text-[10px] text-muted-foreground">
            <p>src/</p>
            <p className="pl-3">components/</p>
            <p className="pl-3">services/</p>
            <p className="pl-3">routes/</p>
          </div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center gap-2">
            <Activity className="size-4 text-muted-foreground" />
            <p className="text-xs font-semibold">Code insights</p>
          </div>
          <p className="text-[10px] leading-5 text-muted-foreground">
            Review code structure, dependency relationships and repository
            activity in one workspace.
          </p>
        </div>
      </div>
      <p className="mt-3 text-center text-[10px] text-muted-foreground">
        Illustrative interface preview — not live repository results
      </p>
    </div>
  );
}

const workflowImages = [
  {
    number: "01",
    title: "Connect your repository",
    description: "Connect a public GitHub repository and retrieve its source files.",
    image: "/workflow/repository.png",
  },
  {
    number: "02",
    title: "Retrieve the codebase",
    description: "Explore files, folders, source code and repository metadata.",
    image: "/workflow/codebase.png",
  },
  {
    number: "03",
    title: "Analyze software risks",
    description: "Inspect code structure, complexity and dependency relationships.",
    image: "/workflow/analysis.png",
  },
  {
    number: "04",
    title: "Review your findings",
    description: "Explore repository metrics, risk indicators and analysis results.",
    image: "/workflow/report.png",
  },
];

export default function LandingPage({ onNavigate = () => {} }) {
  const [openFaq, setOpenFaq] = useState(null);

  function goToSection(id) {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function selectSection(id) {
    setActiveSection(id);

    document.getElementById(`guest-${id}`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="flex w-full h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a
            href="/"
            className="flex min-w-0 items-center gap-3"
            aria-label="Codebase Intelligence home"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Code2 className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold sm:text-base">
                Codebase Intelligence
              </span>
              <span className="hidden text-[11px] text-muted-foreground sm:block">
                Software Risk Analysis Platform
              </span>
            </span>
          </a>

          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label="Main navigation"
          >
            {[
              ["Features", "features"],
              ["How It Works", "how-it-works"],
              ["Security", "security"],
              ["FAQs", "faqs"],
            ].map(([label, id]) => (
              <button
                key={id}
                type="button"
                onClick={() => goToSection(id)}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/login"
              className="rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:bg-accent sm:text-sm"
            >
              Sign In
            </a>
            <a
              href="/signup"
              className="rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:px-4 sm:text-sm"
            >
              Get Started
            </a>
          </div>
        </div>

        <nav
          className="flex gap-5 overflow-x-auto border-t px-4 py-2 md:hidden"
          aria-label="Mobile navigation"
        >
          {[
            ["Features", "features"],
            ["How It Works", "how-it-works"],
            ["Security", "security"],
            ["FAQs", "faqs"],
          ].map(([label, id]) => (
            <button
              key={id}
              type="button"
              onClick={() => goToSection(id)}
              className="shrink-0 text-xs text-muted-foreground"
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <section className="grid w-full items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-20">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Codebase Intelligence &amp; Software Risk Analysis
          </p>
          <h1 className="max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Understand your codebase.
            <span className="mt-2 block text-muted-foreground">
              Identify software risks.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
            Connect a GitHub repository, inspect code quality and dependencies,
            review risk signals, and get code-focused insights across your
            project.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate("/guest")}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Search className="size-4" />
              Analyze a repository
              <ArrowRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => goToSection("how-it-works")}
              className="inline-flex items-center gap-2 rounded-md border px-5 py-3 text-sm font-semibold hover:bg-accent"
            >
              How it works
              <ArrowDown className="size-4" />
            </button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Public repositories can be explored in guest mode. Guest results are
            temporary.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5" /> Repository insights
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5" /> Six risk dimensions
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5" /> Code-focused analysis
            </span>
          </div>
        </div>

        {/* <div className="flex items-center justify-center pr-6 sm:pr-10 lg:pr-16">
          <img
            src="/codebase-risk-illustration.png"
            alt="Glowing laptop illustration representing code analysis and software security"
            className="h-auto w-full max-w-none object-contain"
          />
        </div> */}
        
        <div className="flex h-full w-full items-center justify-center px-4 sm:px-6 lg:px-8">
          <div className="relative flex h-full w-full items-center justify-center">
            <video src="/codebase-analysis.mp4" autoPlay muted loop playsInline preload="auto" controls={false} disablePictureInPicture
              controlsList="nodownload nofullscreen noremoteplayback"
              className="pointer-events-none block h-full w-full object-contain object-center"
              aria-label="Codebase Intelligence animated repository analysis"
            />
          </div>
        </div>
      </section>

      <section className="border-y bg-card/40">
        <div className="grid w-full grid-cols-2 gap-3 px-4 py-6 sm:px-6 md:grid-cols-3 lg:grid-cols-6 lg:px-8">
          {riskDimensions.map(({ name, icon: Icon }) => (
            <div
              key={name}
              className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border bg-background p-3 text-center"
            >
              <Icon className="size-5 text-muted-foreground" />
              <span className="text-xs font-medium">{name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* WHY CODEBASE INTELLIGENCE SECTION */}
      <section className="w-full px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Why Codebase Intelligence &amp; Software Risk Analysis?
          </h2>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Understand your codebase, identify software risks and make informed
            decisions about the quality and maintainability of your project.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Point 1 */}
          <article className="rounded-xl border bg-card p-5 transition-colors hover:bg-accent/40">
            <Code2 className="mb-4 size-7 text-muted-foreground" />

            <h3 className="font-semibold">Get a 360° Code View</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Understand code structure, quality, dependencies and software risk
              in one place.
            </p>
          </article>

          {/* Point 2 */}
          <article className="rounded-xl border bg-card p-5 transition-colors hover:bg-accent/40">
            <Activity className="mb-4 size-7 text-muted-foreground" />

            <h3 className="font-semibold">Make Data-Driven Decisions</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Identify risky areas, prioritize improvements, reduce technical
              debt and improve maintainability.
            </p>
          </article>

          {/* Point 3 */}
          <article className="rounded-xl border bg-card p-5 transition-colors hover:bg-accent/40">
            <Users className="mb-4 size-7 text-muted-foreground" />

            <h3 className="font-semibold">For Individuals &amp; Teams</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Analyze public repositories as a guest or use authorized private
              repositories in your account workspace.
            </p>
          </article>

          {/* Point 4 */}
          <article className="rounded-xl border bg-card p-5 transition-colors hover:bg-accent/40">
            <GitBranch className="mb-4 size-7 text-muted-foreground" />

            <h3 className="font-semibold">Understand Dependencies</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Explore internal imports, external packages and circular
              dependencies to understand module relationships.
            </p>
          </article>

          {/* Point 5 */}
          <article className="rounded-xl border bg-card p-5 transition-colors hover:bg-accent/40">
            <ShieldCheck className="mb-4 size-7 text-muted-foreground" />

            <h3 className="font-semibold">Identify Risky Areas</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Review complexity, code churn, bug history, developer
              concentration and file-size indicators.
            </p>
          </article>
        </div>
      </section>

      <section
        id="features"
        className="scroll-mt-24 w-full px-4 py-16 sm:px-6 lg:px-8"
      >
        <SectionTitle
          eyebrow="Features"
          description="A connected workspace for understanding repository structure, software risk and code quality."
        >
          Everything you need to understand your codebase with confidence
        </SectionTitle>

        <div className="space-y-4">
          <div className="grid gap-5 rounded-xl border p-5 md:grid-cols-2 md:items-center md:p-6">
            <div>
              <FolderGit2 className="mb-3 size-6 text-muted-foreground" />
              <h3 className="font-semibold">Connect a repository in seconds</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Analyze a public GitHub repository in guest mode, or sign in to
                work with repositories that require authorized access.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-3 text-xs font-semibold">
                Repository connection
              </p>
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2">
                <GitBranch className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  github.com/owner/repository
                </span>
                <span className="rounded border px-2 py-1 text-[10px]">
                  Public URL
                </span>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Guest mode supports public repository analysis.
              </p>
            </div>
          </div>

          <div className="grid gap-5 rounded-xl border p-5 md:grid-cols-2 md:items-center md:p-6">
            <div>
              <Code2 className="mb-3 size-6 text-muted-foreground" />
              <h3 className="font-semibold">
                Code analysis that shows what matters
              </h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Inspect code structure, functions, classes, imports, calls and
                maintainability signals using the platform's code analysis
                tools.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                "Code structure",
                "Complexity",
                "Functions",
                "Dependencies",
              ].map((item) => (
                <div
                  key={item}
                  className="rounded-lg border bg-card p-4 text-xs font-medium"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-5 rounded-xl border p-5 md:grid-cols-2 md:items-center md:p-6">
            <div>
              <ShieldCheck className="mb-3 size-6 text-muted-foreground" />
              <h3 className="font-semibold">Risk reports you can act on</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Review ranked risk findings, severity levels and explanations to
                help prioritize areas that deserve attention.
              </p>
            </div>
            <div className="space-y-2 rounded-lg border bg-card p-4">
              {[
                "Complexity signals",
                "Dependency concerns",
                "Repository history",
                "File-level risk",
              ].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-2 border-b pb-2 text-xs last:border-0 last:pb-0"
                >
                  <ShieldCheck className="size-3.5 text-muted-foreground" />
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-5 rounded-xl border p-5 md:grid-cols-2 md:items-center md:p-6">
            <div>
              <FileSearch className="mb-3 size-6 text-muted-foreground" />
              <h3 className="font-semibold">Explore code and dependencies</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Navigate repository files, inspect code, and understand how
                modules are connected.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2 text-xs">
                <Search className="size-4 text-muted-foreground" /> Repository
                exploration
              </div>
              <div className="mt-3 space-y-2 text-xs text-muted-foreground">
                <p>src / services / analysis.js</p>
                <p>src / components / Dashboard.jsx</p>
                <p>src / routes / repositoryRoutes.js</p>
              </div>
            </div>
          </div>

          <div className="grid gap-5 rounded-xl border p-5 md:grid-cols-2 md:items-center md:p-6">
            <div>
              <Bot className="mb-3 size-6 text-muted-foreground" />
              <h3 className="font-semibold">A code-aware assistant</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Ask questions about repository architecture and findings when
                the assistant feature is available in your signed-in workspace.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <p className="rounded-md border bg-background p-3 text-xs">
                Which parts of this repository should I review first?
              </p>
              <p className="mt-2 rounded-md bg-muted p-3 text-xs leading-5 text-muted-foreground">
                Use repository analysis findings to identify files and
                dependencies that need attention.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* <section id="how-it-works" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="w-full px-4 py-16 sm:px-6 lg:px-8">
          <SectionTitle
            eyebrow="How it works"
            description="From a repository URL to actionable codebase insights in four steps."
          >
            From repository to report in four steps
          </SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([number, title, description]) => (
              <article
                key={number}
                className="rounded-xl border bg-background p-5"
              >
                <span className="mb-4 flex size-8 items-center justify-center rounded-full border text-xs font-semibold">
                  {number}
                </span>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section> */}

      <section id="how-it-works" className="scroll-mt-24 overflow-hidden border-y bg-card/40" >
        <div className="w-full px-4 py-16 sm:px-6 lg:px-10">
          <SectionTitle
            eyebrow="How it works"
            description="From a repository URL to actionable codebase insights in four steps."
          >
            From repository to report in four steps
          </SectionTitle>

          <div className="workflow-carousel py-6">
            <div className="workflow-track gap-6">
              {[...workflowImages, ...workflowImages].map((step, index) => (
                <article
                  key={`${step.number}-${index}`}
                  className="workflow-card w-[min(380px,82vw)] shrink-0"
                >
                  <img
                    src={step.image}
                    alt={step.title}
                    loading="lazy"
                  />

                  <div className="p-5">
                    <span className="text-xs font-semibold text-muted-foreground">
                      STEP {step.number}
                    </span>

                    <h3 className="mt-2 text-lg font-semibold">
                      {step.title}
                    </h3>

                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="w-full px-4 py-16 sm:px-6 lg:px-8">
        <SectionTitle
          eyebrow="Who it helps"
          description="A practical view of code health for the people responsible for building and maintaining software."
        >
          Made for the people who ship the code
        </SectionTitle>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            [
              Code2,
              "Developers",
              "Understand code structure, inspect risky areas and improve maintainability.",
            ],
            [
              Users,
              "Tech leads",
              "Review repository health, dependency relationships and areas that need attention.",
            ],
            [
              ShieldCheck,
              "Security reviewers",
              "Inspect code and dependency risk signals as part of a broader review process.",
            ],
          ].map(([Icon, title, description]) => (
            <article key={title} className="rounded-xl border p-5">
              <Icon className="mb-4 size-6 text-muted-foreground" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="security" className="scroll-mt-24 border-y bg-card/40">
        <div className="grid w-full gap-8 px-4 py-14 sm:px-6 md:grid-cols-2 md:items-center lg:px-8">
          <div>
            <LockKeyhole className="mb-4 size-7 text-muted-foreground" />
            <h2 className="text-2xl font-semibold tracking-tight">
              Your source code stays yours
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Repository access should be limited to the permissions needed for
              analysis. Guest analysis is temporary and does not add
              repositories to a personal workspace.
            </p>
          </div>
          <div className="space-y-3">
            {[
              [
                "Read-only access",
                "Repository data is retrieved for analysis, not modified.",
              ],
              [
                "Authorized private access",
                "Private repositories require authenticated, authorized access.",
              ],
              [
                "Temporary guest analysis",
                "Guest results are not stored in a user account history.",
              ],
              [
                "Protected workspace",
                "Saved repositories and reports remain associated with the signed-in account.",
              ],
            ].map(([title, description]) => (
              <div key={title} className="rounded-lg border bg-background p-4">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="faqs"
        className="scroll-mt-24 mx-auto max-w-4xl px-4 py-16 sm:px-6"
      >
        <SectionTitle eyebrow="FAQs">Questions, answered</SectionTitle>
        <div className="divide-y border-y">
          {faqs.map((faq, index) => {
            const expanded = openFaq === index;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-medium"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaq(expanded ? null : index)}
                >
                  {faq.question}
                  <ChevronDown
                    className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </button>
                {expanded && (
                  <p className="max-w-3xl pb-5 text-sm leading-6 text-muted-foreground">
                    {faq.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">
            See what your codebase is hiding
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            Explore a public repository in guest mode, or create an account to
            save reports and manage your workspace.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a
              href="/signup"
              className="rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Create free account{" "}
              <ArrowUpRight className="ml-1 inline size-4" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate("/guest")}
              className="rounded-md border px-5 py-3 text-sm font-semibold hover:bg-accent"
            >
              Try without login
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="flex w-full flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>
            © {new Date().getFullYear()} Codebase Intelligence &amp; Software
            Risk Analysis
          </span>
          <div className="flex gap-4">
            <button type="button" onClick={() => goToSection("features")}>
              Features
            </button>
            <button type="button" onClick={() => goToSection("security")}>
              Security
            </button>
            <button type="button" onClick={() => goToSection("faqs")}>
              FAQs
            </button>
          </div>
        </div>
      </footer>
    </main>
  );
}
