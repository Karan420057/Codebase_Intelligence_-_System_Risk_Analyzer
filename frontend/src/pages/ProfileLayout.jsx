import { Pencil } from 'lucide-react';
import { useLanguage } from '../providers/i18n.jsx';

export function ProfileBanner({ profile, onEdit }) {
  const { t } = useLanguage();
  return (
    <header className="relative isolate overflow-hidden rounded-xl border bg-card p-5 sm:p-7">
      {profile.coverImage ? (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <img src={profile.coverImage} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-r from-card via-card/95 to-card/30" />
        </div>
      ) : (
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-r from-card via-card to-muted" />
      )}
      <div className="flex min-h-24 flex-wrap items-center gap-4">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-card bg-muted text-3xl font-semibold ring-1 ring-border">
          {profile.portrait ? <img src={profile.portrait} alt="" className="size-full object-cover" /> : profile.name.slice(0,1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-[1_1_14rem]">
          <p className="text-sm text-muted-foreground">{profile.role === 'admin' ? 'Administrator profile' : t('profile')}</p>
          <h1 className="wrap-anywhere text-3xl font-semibold tracking-tight">{profile.name}</h1>
          {profile.bio && <p className="mt-1 wrap-anywhere text-sm">{profile.bio}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="rounded-full bg-muted px-2 py-1 capitalize">{profile.role}</span>
            <span className="break-all">{profile.email}</span>
            <span>{t('memberSince')} {new Date(profile.createdAt).toLocaleDateString()}</span>
            {profile.location && <span className="wrap-anywhere">{profile.location}</span>}
          </div>
        </div>
        <button className="inline-flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted" onClick={onEdit}>
          <Pencil className="size-4" />Edit Profile
        </button>
      </div>
    </header>
  );
}

export function ProfileCard({ title, link, children, className = '' }) {
  return (
    <section className={'flex h-64 min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 sm:p-5 ' + className}>
      <header className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="font-semibold tracking-tight">{title}</h2>{link}
      </header>
      <div role="region" aria-label={title} tabIndex={0}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain wrap-anywhere pe-1">
        {children}
      </div>
    </section>
  );
}