const levels = ['Critical', 'High', 'Medium', 'Low'];

export function summarize(profile) {
  const repos = profile.repositories;
  const risk = Object.fromEntries(levels.map(level => [level, 0]));
  const bytes = new Map();
  const activity = [];
  let reports = 0;
  let rated = 0;
  let languageCoverage = 0;

  for (const repo of repos) {
    activity.push({ at: repo.createdAt, title: 'Repository added', detail: repo.fullName });
    if (Array.isArray(repo.languageBytes)) languageCoverage++;
    for (const { name, bytes: size } of repo.languageBytes || []) {
      if (size > 0) bytes.set(name, (bytes.get(name) || 0) + size);
    }
    let hasRating = false;
    for (const [type, report] of Object.entries(repo.profileReports || {})) {
      reports++;
      activity.push({ at: report.at, title: type + ' report retrieved', detail: repo.fullName });
      if (levels.includes(report.level)) {
        risk[report.level]++;
        hasRating = true;
      }
    }
    if (hasRating) rated++;
  }
  for (const entry of profile.audit) {
    activity.push({ at: entry.createdAt, title: entry.action.replaceAll('_', ' '), detail: entry.outcome });
  }
  if (profile.profileEditedAt) activity.push({ at: profile.profileEditedAt, title: 'Profile updated' });
  activity.push({ at: profile.createdAt, title: 'Account created' });
  activity.sort((a, b) => new Date(b.at) - new Date(a.at));
  const languages = [...bytes.entries()].sort((a, b) => b[1] - a[1]);
  return { risk, reports, rated, activity, languages, languageCoverage };
}