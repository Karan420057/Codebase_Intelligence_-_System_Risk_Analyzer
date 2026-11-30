import { useEffect, useState } from "react";
import { Activity, ChartPie, ChevronRight, FolderGit2, Pencil, ShieldCheck, Star } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useLanguage } from "../lib/i18n.jsx";
import { ProfileBanner, ProfileCard as Card } from "./ProfileLayout";
import ProfileEditor from "./ProfileEditor";
import { summarize } from "./profileMetrics";

const muted = "text-sm text-muted-foreground";
const action =
  "rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted";
const colors = [
  "#397bd4",
  "#9360cf",
  "#139689",
  "#c48725",
  "#ca5674",
  "#71829b",
];
const severityColors = ["#db4558", "#e08739", "#558bd0", "#289369"];
const date = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function Languages({ metrics, count }) {
  const { languages, languageCoverage } = metrics;
  const parts = languages.slice(0, 5);
  if (languages.length > 5)
    parts.push([
      "Other languages",
      languages.slice(5).reduce((sum, item) => sum + item[1], 0),
    ]);
  const total = parts.reduce((sum, item) => sum + item[1], 0);
  let end = 0;
  const gradient = [];
  for (const [i, [, value]] of parts.entries()) {
    const start = end;
    end += (value / total) * 100;
    gradient.push(colors[i] + " " + start + "% " + end + "%");
  }
  return (
    <Card title="Repository languages">
      {total > 0 && (
        <div className="flex flex-wrap items-center gap-5">
          <div
            aria-hidden="true"
            className="grid size-24 place-items-center rounded-full"
            style={{ background: "conic-gradient(" + gradient.join(",") + ")" }}
          >
            <div className="grid size-16 place-items-center rounded-full bg-card text-xl font-semibold">
              {languages.length}
            </div>
          </div>
          <ul className="min-w-32 grow space-y-1 text-sm">
            {parts.map(([name, value], i) => (
              <li key={i} className="flex items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ background: colors[i] }}
                />
                {name}
                <span className="ml-auto tabular-nums">
                  {((100 * value) / total).toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={muted}>
        {total
          ? "Share of measured source bytes."
          : "No language bytes measured yet."}{" "}
        GitHub language data saved for {languageCoverage} of {count}{" "}
        repositories.{" "}
        {languageCoverage < count &&
          "Reopen older repositories to update coverage."}
      </p>
    </Card>
  );
}

function RepositoryTrend({ repos }) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const day = 86400000;
  const week = 7 * day;
  const first = today.getTime() + day - 8 * week;
  const buckets = Array(8).fill(0);
  for (const repo of repos) {
    const index = Math.floor(
      (new Date(repo.createdAt).getTime() - first) / week,
    );
    if (index >= 0 && index < 8) buckets[index]++;
  }
  const peak = Math.max(1, ...buckets);
  const label = (index) =>
    new Date(first + index * week).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <Card title="Repository additions">
      <p className={muted}>Saved each week over the last eight weeks (UTC).</p>
      <ol className="flex items-end gap-2">
        {buckets.map((n, i) => (
          <li
            key={i}
            aria-label={`Week of ${label(i)}: ${n} added`}
            title={`Week of ${label(i)}: ${n}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
          >
            <span className="text-xs tabular-nums">{n}</span>
            <span
              className="w-full rounded-t bg-primary/65"
              style={{
                height: (n / peak) * 54,
                borderBottom: "1px solid var(--border)",
              }}
            />
          </li>
        ))}
      </ol>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{label(0)}</span>
        <span>{label(7)}</span>
      </div>
    </Card>
  );
}

export default function Profile({ onNavigate, onSaved }) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState("Overview");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest("/api/profile")
      .then(({ profile: data }) => {
        if (active) {
          setProfile(data);
          setError("");
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [version]);

  async function favorite(repo) {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/profile/favorites/" + repo._id, {
        method: "PATCH",
        body: JSON.stringify({ favorite: !repo.favorite }),
      });
      setProfile((current) => ({
        ...current,
        repositories: current.repositories.map((item) =>
          item._id === repo._id ? { ...item, favorite: result.favorite } : item,
        ),
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (!profile)
    return (
      <section className="p-8">
        <h1 className="text-2xl font-semibold">{t("profile")}</h1>
        {error ? (
          <p role="alert">
            {error}{" "}
            <button className={action} onClick={() => reload((v) => v + 1)}>
              Retry
            </button>
          </p>
        ) : (
          <p role="status">{t("loading")}</p>
        )}
      </section>
    );
  const repos = profile.repositories;
  const metrics = summarize(profile);
  const favorites = repos.filter((repo) => repo.favorite);
  const overview = tab === "Overview";
  const isUser = profile.role === "user";
  const go = (label, path) => (
    <button className={action} onClick={() => onNavigate(path)}>
      {label}
    </button>
  );
  const more = (target) => (
    <button className="text-xs underline" onClick={() => setTab(target)}>
      View all
    </button>
  );
  const reportCount = Object.values(metrics.risk).reduce(
    (sum, n) => sum + n,
    0,
  );
  function repoList(items, empty) {
    return items.length ? (
      <ul className="divide-y">
        {items.map((repo) => (
          <li key={repo._id} className="flex items-center gap-2 py-3">
            <FolderGit2
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0 grow">
              <button
                className="block max-w-full truncate text-left text-sm font-medium hover:underline"
                onClick={() =>
                  onNavigate(
                    "/repositories/" +
                      encodeURIComponent(repo.owner) +
                      "/" +
                      encodeURIComponent(repo.name),
                  )
                }
              >
                {repo.fullName}
              </button>
              <p className="text-xs text-muted-foreground">
                {repo.language || "Language unavailable"} · Saved{" "}
                {date(repo.updatedAt)}
              </p>
            </div>
            {isUser && (
              <a
                className="text-xs underline"
                href={"/risk-reports?repo=" + encodeURIComponent(repo.fullName)}
              >
                Reports
              </a>
            )}
            <button
              className="rounded p-1.5 hover:bg-muted"
              aria-label={"Favorite " + repo.fullName}
              aria-pressed={!!repo.favorite}
              disabled={busy}
              onClick={() => favorite(repo)}
            >
              <Star
                className={"size-4 " + (repo.favorite ? "fill-current" : "")}
              />
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className={muted}>{empty}</p>
    );
  }
  return (
    <section className="mx-auto max-w-384 space-y-5 p-4 sm:p-6 lg:p-8">
      <ProfileBanner profile={profile} onEdit={() => { setSaved(false); setEditing(true); }} />
      <nav
        aria-label="Profile sections"
        className="flex flex-wrap gap-2 border-b"
      >
        {["Overview", "Repositories", "Activity", "Settings"].map((item) => (
          <button
            key={item}
            aria-current={tab === item ? "page" : undefined}
            className={
              "border-b-2 px-3 py-2 text-sm " +
              (tab === item
                ? "border-primary font-semibold"
                : "border-transparent text-muted-foreground")
            }
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className={muted}>
          {t("profileUpdated")}
        </p>
      )}
      {overview && (
        <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            [FolderGit2, "Repositories", repos.length],
            [ChartPie, "Saved reports", metrics.reports],
            [
              ShieldCheck,
              "High / critical reports",
              metrics.risk.High + metrics.risk.Critical,
            ],
            [Star, "Favorites", favorites.length],
          ].map(([Icon, label, value]) => (
            <div
              key={label}
              className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4"
            >
              <span className="rounded-lg bg-muted p-2">
                <Icon className="size-5" />
              </span>
              <div>
                <p className="text-2xl font-semibold tabular-nums">{value}</p>
                <p className={muted}>{label}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      <div
        className={
          overview
            ? "grid gap-4 md:grid-cols-2 lg:grid-cols-3"
            : "grid gap-4"
        }
      >
        {overview && (
          <>
            <Card title="GitHub repositories">
              <p className="text-2xl font-semibold">
                {repos.length} <span className={muted}>saved</span>
              </p>
              <p className={muted}>
                {repos[0]
                  ? "Last repository fetch · " + date(repos[0].updatedAt)
                  : "Add a GitHub repository to start collecting metrics."}
              </p>
              {isUser && go("Manage repositories", "/repositories")}
            </Card>
            <Languages metrics={metrics} count={repos.length} />
          </>
        )}
        {(overview || tab === "Settings") && (
          <Card title="Account & preferences">
            <button
              className="flex w-full items-center justify-between border-b pb-3 text-sm"
              onClick={() => setEditing(true)}
            >
              Personal information <ChevronRight className="size-4" />
            </button>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt>Saved {t("appearance").toLowerCase()}</dt>
              <dd className="text-right capitalize">
                {profile.preferences.theme}
              </dd>
              <dt>{t("language")}</dt>
              <dd className="text-right">
                {profile.preferences.language === "hi"
                  ? t("hindi")
                  : t("english")}
              </dd>
            </dl>
            {go("Manage preferences", "/settings")}
          </Card>
        )}
        {(overview || tab === "Repositories") && (
          <Card
            title={overview ? "Recent repositories" : "All repositories"}
            link={overview && more("Repositories")}
          >
            {repoList(
              repos,
              "No repositories saved yet.",
            )}
          </Card>
        )}
        {(overview || tab === "Activity") && (
          <Card title="Recent activity" link={overview && more("Activity")}>
            <ul className="divide-y">
              {metrics.activity.map(
                (item, i) => (
                  <li key={i} className="flex items-start gap-3 py-2">
                    <Activity className="mt-1 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium first-letter:uppercase">
                        {item.title}
                      </p>
                      <p className="wrap-break-word text-xs text-muted-foreground">
                        {item.detail && item.detail + " · "}
                        {new Date(item.at).toLocaleString()}
                      </p>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </Card>
        )}
        {overview && (
          <Card title="Risk summary · all repositories">
            <p className={muted}>
              Latest default-scope severity per repository and report type.{" "}
              {metrics.rated} of {repos.length} repositories have ratings.
            </p>
            {reportCount > 0 && (
              <div
                aria-hidden="true"
                className="flex h-2 overflow-hidden rounded-full"
              >
                {Object.values(metrics.risk).map(
                  (n, i) =>
                    n > 0 && (
                      <span
                        key={i}
                        style={{
                          width: (100 * n) / reportCount + "%",
                          background: severityColors[i],
                        }}
                      />
                    ),
                )}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-2">
              {Object.entries(metrics.risk).map(([level, n], i) => (
                <div
                  key={level}
                  className="flex items-center justify-between rounded-md bg-muted/60 px-2 py-2 text-sm"
                >
                  <dt className="flex items-center gap-2">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: severityColors[i] }}
                    />
                    {level}
                  </dt>
                  <dd>{n}</dd>
                </div>
              ))}
            </dl>
            {isUser && go("View risk reports", "/risk-reports")}
          </Card>
        )}
        {overview && <RepositoryTrend repos={repos} />}
        {(overview || tab === "Repositories") && (
          <Card title="Favorite repositories">
            {repoList(favorites, "Star a saved repository to keep it here.")}
          </Card>
        )}
      </div>
      {editing && (
        <ProfileEditor
          profile={profile}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setProfile((current) => ({ ...current, ...updated }));
            setEditing(false);
            setSaved(true);
            onSaved(updated);
          }}
        />
      )}
    </section>
  );
}
