import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, ChartPie, ChevronRight, FolderGit2, ShieldCheck, Star } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useLanguage } from "../providers/i18n.jsx";
import { ProfileBanner, ProfileCard as Card } from "./ProfileLayout";
import ProfileEditor from "./ProfileEditor";
import { summarize } from "../lib/profileMetrics";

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
  const [active, setActive] = useState(null);
  const { languages, languageCoverage } = metrics;
  const parts = languages.slice(0, 5);
  if (languages.length > 5)
    parts.push([
      "Other languages",
      languages.slice(5).reduce((sum, item) => sum + item[1], 0),
    ]);
  const total = parts.reduce((sum, item) => sum + item[1], 0);
  let start = 0;
  const segments = [];
  for (const [name, bytes] of parts) {
    const share = bytes / total * 100;
    segments.push({ name, start, share });
    start += share;
  }
  return (
    <Card title="Repository languages">
      {total > 0 && (
        <div className="flex flex-wrap items-center gap-5">
          <div className="relative size-24 shrink-0">
            <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full">
              {segments.map(({ name, start, share }, i) => (
                <g key={name} style={{
                  transformOrigin: "50% 50%",
                  transform: active === i ? "scale(1.08)" : "scale(1)",
                  opacity: active === null || active === i ? 1 : 0.25,
                }} className="motion-safe:transition-[transform,opacity] motion-safe:duration-200">
                  <circle cx="50" cy="50" r="37" fill="none" stroke={colors[i]}
                    strokeWidth="15" pathLength="100"
                    strokeDasharray={`${share} ${100 - share}`}
                    transform={`rotate(${start * 3.6 - 90} 50 50)`}
                    onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} />
                </g>
              ))}
            </svg>
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-xl font-semibold">
              {languages.length}
            </span>
          </div>
          <ul className="min-w-32 grow space-y-1 text-sm">
            {parts.map(([name, value], i) => (
              <li key={name}>
                <button type="button" className="flex w-full items-center gap-2 rounded px-1 text-left hover:bg-muted focus-visible:bg-muted"
                  onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                  onClick={() => setActive(i)}>
                <span
                  className="size-2 rounded-full"
                  style={{ background: colors[i] }}
                />
                {name}
                <span className="ml-auto tabular-nums">
                  {((100 * value) / total).toFixed(1)}%
                </span>
                </button>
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

function addedDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

function RepositoryTrend({ repos }) {
  const [tip, setTip] = useState(null);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const day = 86400000;
  const week = 7 * day;
  const first = today.getTime() + day - 8 * week;
  const buckets = Array.from({ length: 8 }, () => []);
  for (const repo of repos) {
    const index = Math.floor(
      (new Date(repo.createdAt).getTime() - first) / week,
    );
    if (repo.createdAt && index >= 0 && index < 8) buckets[index].push(repo);
  }
  const peak = Math.max(1, ...buckets.map(entries => entries.length));
  const label = (index) =>
    new Date(first + index * week).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const entries = tip ? buckets[tip.index] : [];
  const preview = entries.slice(0, 4);
  const above = tip && tip.y > 95 + preview.length * 40;
  return (
    <Card title="Repository additions">
      <p className={muted}>Saved each week over the last eight weeks (UTC).</p>
      <ol className="flex items-end gap-2">
        {buckets.map((entries, i) => (
          <li key={i} className="min-w-0 flex-1">
            <button type="button" className="flex h-20 w-full flex-col items-center justify-end gap-1 rounded-sm"
              aria-label={`Week of ${label(i)}: ${entries.length} added`}
              aria-describedby={tip?.index === i ? "repository-addition-dates" : undefined}
              onPointerMove={event => setTip({ index: i, x: event.clientX, y: event.clientY })}
              onPointerLeave={() => setTip(null)}
              onFocus={event => {
                const rect = event.currentTarget.getBoundingClientRect();
                setTip({ index: i, x: rect.right, y: rect.top });
              }}
              onBlur={() => setTip(null)}
              onKeyDown={event => { if (event.key === "Escape") setTip(null); }}>
              <span className="text-xs tabular-nums">{entries.length}</span>
              <span className="w-full rounded-t bg-primary/65"
                style={{ height: entries.length / peak * 54, borderBottom: "1px solid var(--border)" }} />
            </button>
          </li>
        ))}
      </ol>
      {tip && createPortal(
        <div key={tip.index} id="repository-addition-dates" role="tooltip"
          className="pointer-events-none fixed z-50 w-64 max-w-[calc(100vw-16px)] rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
          style={{
            left: Math.max(8, Math.min(tip.x + 14, window.innerWidth - 264)),
            top: above ? tip.y - 12 : tip.y + 14,
            translate: above ? "0 -100%" : undefined,
          }}>
          <p className="mb-1 font-semibold">Week of {label(tip.index)} (UTC)</p>
          {preview.length ? preview.map(repo => (
            <div key={repo._id} className="mt-1">
              <p className="truncate font-medium">{repo.fullName}</p>
              <time className="text-muted-foreground" dateTime={repo.createdAt}>{addedDate(repo.createdAt)}</time>
            </div>
          )) : <p>No repositories added.</p>}
          {entries.length > preview.length && <p>+{entries.length - preview.length} more in Recent repositories</p>}
        </div>, document.body
      )}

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
  const byAddition = [...repos].sort((a, b) => {
    const aTime = Date.parse(a.createdAt) || 0;
    const bTime = Date.parse(b.createdAt) || 0;
    return bTime - aTime || a.fullName.localeCompare(b.fullName);
  });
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
                {repo.language || "Language unavailable"} · Added{" "}
                {repo.createdAt ? addedDate(repo.createdAt) + " UTC" : "date unavailable"}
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
              byAddition,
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
        {overview && <RepositoryTrend repos={byAddition} />}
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

