import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { useLanguage } from "../providers/i18n";
import { ProfileBanner, ProfileCard } from "./ProfileLayout";
import ProfileEditor from "./ProfileEditor";

const card = "min-w-0 rounded-xl border bg-card p-5";
const button = "rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted";

function EventList({ title, events, empty }) {
  return (
   <ProfileCard title={title}>
      {events.length ? (
        <ul className="divide-y">
          {events.map((event) => (
            <li key={event.id || event._id} className="py-3">
              <p className="text-sm font-medium first-letter:uppercase">
                {event.action.replaceAll("_", " ")}
              </p>
              <p className="text-xs text-muted-foreground">
                {event.outcome} · {new Date(event.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </ProfileCard>
  );
}

export default function AdminProfile({ onNavigate, onSaved }) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest("/api/profile"),
      apiRequest("/api/settings/admin/overview"),
      apiRequest("/api/notifications/unread-count"),
      apiRequest("/api/admin/security-alerts"),
    ])
      .then(([{ profile }, overview, { count }, { alerts }]) => {
        if (active) setData({ profile, overview, count, alerts });
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (!data)
    return (
      <section className="space-y-4 p-6">
        <h1 className="text-2xl font-semibold">Administrator profile</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button
              className={button}
              onClick={() => {
                setError("");
                setAttempt((value) => value + 1);
              }}
            >
              Retry
            </button>
          </>
        ) : (
          <p role="status">{t("loading")}</p>
        )}
      </section>
    );

  const { profile, overview, count, alerts } = data;
  return (
    <section className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6 lg:p-8">
      <ProfileBanner profile={profile} onEdit={() => { setSaved(false); setEditing(true); }} />
      {saved && (
        <p role="status" className="text-sm">
          {t("profileUpdated")}
        </p>
      )}
      <dl className="grid auto-rows-fr gap-3 sm:grid-cols-3">
        {[
          ["Active users", overview.users],
          ["Active administrators", overview.admins],
          ["My unread notifications", count],
        ].map(([label, value]) => (
          <div key={label} className={card}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-2 text-3xl font-semibold tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 md:grid-cols-2">
        <EventList
          title="Recent platform security alerts"
          events={alerts}
          empty="No security alerts recorded."
        />
        <EventList
          title="My recent audit activity"
          events={profile.audit}
          empty="No audit events recorded for your account."
        />
        <ProfileCard title="User management">
          <p className="my-3 text-sm text-muted-foreground">
            Review accounts, manage account status, and inspect the platform
            audit log.
          </p>
          <button className={button} onClick={() => onNavigate("/")}>
            Open admin dashboard
          </button>
        </ProfileCard>
        <ProfileCard title="Account preferences">
          <p className="my-3 text-sm text-muted-foreground">
            {t("appearance")} · {profile.preferences.theme} &nbsp; / &nbsp;{" "}
            {t("language")} ·{" "}
          </p>
          <button className={button} onClick={() => onNavigate("/settings")}>
            Manage preferences
          </button>
        </ProfileCard>
      </div>
      {editing && (
        <ProfileEditor
          profile={profile}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setData((current) => ({
              ...current,
              profile: { ...current.profile, ...updated },
            }));
            setEditing(false);
            setSaved(true);
            onSaved(updated);
          }}
        />
      )}
    </section>
  );
}
