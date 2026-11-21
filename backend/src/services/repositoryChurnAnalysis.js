import { createHash } from 'node:crypto'
import {
  fetchGithubChurnCommitFiles,
  fetchGithubChurnCommitPage,
  fetchGithubRepositoryGitMetadata,
} from './github.js'

const maximumCommitCount = 1000
const commitConcurrency = 4
const cacheDurationMs = 60 * 1000
const maximumCacheEntries = 5
const generatedPathParts = new Set([
  '.angular', '.git', '.next', '.nuxt', '.svelte-kit', '.venv', '__pycache__',
  'bin', 'build', 'coverage', 'dist', 'generated', 'node_modules', 'obj', 'out',
  'target', 'vendor', 'venv',
])
const generatedFilenamePattern = /\.(?:generated|min)\./i
const lockfiles = new Set([
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  'go.sum',
  'npm-shrinkwrap.json',
  'package-lock.json',
  'pipfile.lock',
  'pnpm-lock.yaml',
  'poetry.lock',
  'yarn.lock',
])
const analysisCache = new Map()

export class ChurnAnalysisError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'ChurnAnalysisError'
    this.status = status
  }
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function parseCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date
}

export function resolveChurnPeriod(options = {}, now = new Date()) {
  const { period = '30', startDate, endDate } = options
  if (period === 'custom') {
    const start = parseCalendarDate(startDate)
    const end = parseCalendarDate(endDate)
    if (!start || !end || end < start) {
      throw new ChurnAnalysisError('Custom churn analysis requires valid startDate and endDate values (YYYY-MM-DD).')
    }
    const periodDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      since: start.toISOString(),
      until: new Date(end.getTime() + 86400000 - 1).toISOString(),
      periodDays,
      period: 'custom',
    }
  }

  const days = Number(period)
  if (![7, 30, 90, 180].includes(days)) {
    throw new ChurnAnalysisError('Churn period must be 7, 30, 90, 180, or custom.')
  }
  const endDateValue = now.toISOString().slice(0, 10)
  const end = parseCalendarDate(endDateValue)
  const start = new Date(end.getTime() - ((days - 1) * 86400000))
  const startDateValue = start.toISOString().slice(0, 10)
  return {
    startDate: startDateValue,
    endDate: endDateValue,
    since: start.toISOString(),
    until: new Date(end.getTime() + 86400000 - 1).toISOString(),
    periodDays: days,
    period: String(days),
  }
}

function isIncludedPath(path, includeGenerated, includeLockfiles) {
  const segments = path.toLowerCase().split('/')
  const filename = segments.at(-1)
  if (!includeGenerated && (
    segments.some((segment) => generatedPathParts.has(segment))
    || generatedFilenamePattern.test(filename)
  )) return false
  if (!includeLockfiles && lockfiles.has(filename)) return false
  return true
}

function normalizeAuthor(commit) {
  const githubAuthor = commit.author
  const rawAuthor = commit.commit?.author || commit.commit?.committer || {}
  const name = rawAuthor.name?.trim() || githubAuthor?.login || 'Unknown author'
  const email = rawAuthor.email?.trim().toLowerCase() || ''
  const login = githubAuthor?.login?.trim() || ''
  const identity = login
    ? `github:${login.toLowerCase()}`
    : email
      ? `email:${createHash('sha256').update(email).digest('hex')}`
      : name !== 'Unknown author'
        ? `name:${name.toLowerCase()}`
        : null
  return {
    name,
    login: login || null,
    identity,
  }
}

function getCommitDate(commit) {
  return commit.commit?.committer?.date
    || commit.commit?.author?.date
    || null
}

function getLineCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0
}

function getParentDirectory(path) {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? '(root)' : path.slice(0, separator) || '(root)'
}

function incrementDirectoryTotals(directoryMap, file) {
  const parts = file.path.split('/')
  const directoryPaths = ['(root)']
  if (parts.length > 1) {
    let path = ''
    for (const part of parts.slice(0, -1)) {
      path = path ? `${path}/${part}` : part
      directoryPaths.push(path)
    }
  }
  for (const directory of directoryPaths) {
    const metrics = directoryMap.get(directory) || {
      directory,
      filesModified: 0,
      modifications: 0,
      linesAdded: 0,
      linesDeleted: 0,
      totalLinesChanged: 0,
    }
    metrics.filesModified += 1
    metrics.modifications += file.modificationCount
    metrics.linesAdded += file.linesAdded
    metrics.linesDeleted += file.linesDeleted
    metrics.totalLinesChanged += file.totalLinesChanged
    directoryMap.set(directory, metrics)
  }
}

function buildChurnReport({
  commits,
  trackedPaths,
  period,
  includeGenerated = false,
  includeLockfiles = false,
  treeTruncated = false,
}) {
  const trackedSet = new Set(
    trackedPaths.filter((path) => isIncludedPath(path, includeGenerated, includeLockfiles)),
  )
  const fileMap = new Map()
  const filteredCommits = []
  const uniqueCommitKeys = new Set()
  let mergeCommitsExcluded = 0

  for (const commit of commits) {
    const commitDate = getCommitDate(commit)
    const timestamp = Date.parse(commitDate || '')
    if (!Number.isFinite(timestamp)) continue
    if (timestamp < Date.parse(period.since) || timestamp > Date.parse(period.until)) continue

    if ((commit.parents || []).length > 1) {
      mergeCommitsExcluded += 1
      continue
    }
    const sha = commit.sha
    if (!sha || uniqueCommitKeys.has(sha)) continue

    const author = normalizeAuthor(commit)
    const authorIdentity = commit.authorIdentity || author.identity
    const changedFiles = new Map()
    for (const item of commit.files || []) {
      if (typeof item.filename !== 'string' || !item.filename) continue
      if (!isIncludedPath(item.filename, includeGenerated, includeLockfiles)) continue
      const fileEntry = {
        path: item.filename,
        previousPath: item.previous_filename || null,
        status: item.status || 'modified',
        additions: getLineCount(item.additions),
        deletions: getLineCount(item.deletions),
        binary: getLineCount(item.additions) === 0
          && getLineCount(item.deletions) === 0
          && !item.patch,
      }
      if (!changedFiles.has(fileEntry.path)) changedFiles.set(fileEntry.path, fileEntry)
    }
    if (changedFiles.size === 0) continue

    uniqueCommitKeys.add(sha)
    const commitRecord = {
      sha,
      shortSha: sha.slice(0, 7),
      date: commitDate,
      authorName: author.name,
      authorLogin: author.login,
      authorIdentity,
      message: commit.commit?.message?.split(/\r?\n/, 1)[0] || '',
      url: commit.html_url || null,
      files: [...changedFiles.values()],
    }
    filteredCommits.push(commitRecord)

    for (const item of changedFiles.values()) {
      let file = fileMap.get(item.path)
      if (!file) {
        file = {
          path: item.path,
          modificationCount: 0,
          linesAdded: 0,
          linesDeleted: 0,
          contributors: new Map(),
          recentCommits: [],
          previousPaths: new Set(),
        }
        fileMap.set(item.path, file)
      }
      file.modificationCount += 1
      file.linesAdded += item.additions
      file.linesDeleted += item.deletions
      if (item.previousPath) file.previousPaths.add(item.previousPath)
      if (authorIdentity) {
        const contributor = file.contributors.get(authorIdentity) || {
          name: author.name,
          login: author.login,
          commitCount: 0,
        }
        contributor.commitCount += 1
        file.contributors.set(authorIdentity, contributor)
      }
      const recentCommit = {
        sha,
        shortSha: sha.slice(0, 7),
        date: commitDate,
        authorName: author.name,
        authorLogin: author.login,
        message: commitRecord.message,
        url: commitRecord.url,
        status: item.status,
        additions: item.additions,
        deletions: item.deletions,
        totalLinesChanged: item.additions + item.deletions,
        binary: item.binary,
        previousPath: item.previousPath,
      }
      Object.defineProperty(recentCommit, 'authorIdentity', {
        value: authorIdentity,
        enumerable: false,
      })
      file.recentCommits.push(recentCommit)
    }
  }

  const files = [...fileMap.values()].map((item) => {
    const recentCommits = item.recentCommits.sort(
      (first, second) => Date.parse(second.date) - Date.parse(first.date),
    )
    const contributors = [...item.contributors.values()]
      .sort((first, second) => second.commitCount - first.commitCount || first.name.localeCompare(second.name))
    const firstDate = recentCommits.at(-1)?.date || null
    const lastDate = recentCommits[0]?.date || null
    const totalLinesChanged = item.linesAdded + item.linesDeleted
    return {
      path: item.path,
      directory: getParentDirectory(item.path),
      modificationCount: item.modificationCount,
      linesAdded: item.linesAdded,
      linesDeleted: item.linesDeleted,
      totalLinesChanged,
      churnRate: round(item.modificationCount / period.periodDays),
      contributorCount: contributors.length,
      contributors,
      previousPaths: [...item.previousPaths].sort(),
      firstModifiedAt: firstDate,
      lastModifiedAt: lastDate,
      recentCommits,
    }
  }).sort((first, second) =>
    second.modificationCount - first.modificationCount || first.path.localeCompare(second.path),
  )

  const changedPaths = new Set(files.map((file) => file.path))
  const trackedFilesModified = [...changedPaths].filter((path) => trackedSet.has(path)).length
  const totalFilesModified = files.length
  const totalLinesAdded = files.reduce((total, file) => total + file.linesAdded, 0)
  const totalLinesDeleted = files.reduce((total, file) => total + file.linesDeleted, 0)
  const totalModifications = files.reduce((total, file) => total + file.modificationCount, 0)
  const directoryMap = new Map()
  for (const file of files) incrementDirectoryTotals(directoryMap, file)
  const directories = [...directoryMap.values()]
    .sort((first, second) =>
      second.totalLinesChanged - first.totalLinesChanged
      || second.modifications - first.modifications
      || first.directory.localeCompare(second.directory),
    )

  const trendMap = new Map()
  for (const commit of filteredCommits) {
    const day = commit.date.slice(0, 10)
    const trend = trendMap.get(day) || {
      date: day,
      commits: 0,
      linesAdded: 0,
      linesDeleted: 0,
    }
    trend.commits += 1
    for (const item of commit.files) {
      trend.linesAdded += item.additions
      trend.linesDeleted += item.deletions
    }
    trendMap.set(day, trend)
  }
  const trends = [...trendMap.values()].sort((first, second) => first.date.localeCompare(second.date))

  const contributors = new Map()
  for (const commit of filteredCommits) {
    const author = normalizeAuthor({
      author: { login: commit.authorLogin },
      commit: { author: { name: commit.authorName } },
    })
    const authorIdentity = commit.authorIdentity || author.identity
    if (!authorIdentity) continue
    const contributor = contributors.get(authorIdentity) || {
      name: commit.authorName,
      login: commit.authorLogin,
      commits: new Set(),
      files: new Set(),
    }
    contributor.commits.add(commit.sha)
    for (const item of commit.files) contributor.files.add(item.path)
    contributors.set(authorIdentity, contributor)
  }
  const contributorStatistics = [...contributors.values()]
    .map((item) => ({
      name: item.name,
      login: item.login,
      commitCount: item.commits.size,
      filesModified: item.files.size,
    }))
    .sort((first, second) =>
      second.commitCount - first.commitCount || first.name.localeCompare(second.name),
    )

  const averageModificationsPerFile = files.length
    ? round(totalModifications / files.length)
    : 0
  const trackedFileCount = trackedSet.size
  const codeChurnScore = trackedFileCount
    ? round((trackedFilesModified / trackedFileCount) * 100)
    : 0
  const summary = {
    period: period.period,
    startDate: period.startDate,
    endDate: period.endDate,
    periodDays: period.periodDays,
    totalCommits: filteredCommits.length,
    mergeCommitsExcluded,
    totalFilesModified,
    totalTrackedFiles: trackedFileCount,
    trackedFilesModified,
    totalModifications,
    totalLinesAdded,
    totalLinesDeleted,
    totalLinesChanged: totalLinesAdded + totalLinesDeleted,
    averageModificationsPerFile,
    codeChurnScore,
    historyTruncated: commits.length >= maximumCommitCount,
    treeTruncated,
  }

  const report = {
    summary,
    files,
    directories,
    trends,
    contributors: contributorStatistics,
    mostModifiedFiles: [...files].sort((first, second) =>
      second.modificationCount - first.modificationCount || first.path.localeCompare(second.path),
    ).slice(0, 10),
    highestAdditions: [...files].sort((first, second) =>
      second.linesAdded - first.linesAdded || first.path.localeCompare(second.path),
    ).slice(0, 10),
    highestDeletions: [...files].sort((first, second) =>
      second.linesDeleted - first.linesDeleted || first.path.localeCompare(second.path),
    ).slice(0, 10),
    mostContributors: [...files].sort((first, second) =>
      second.contributorCount - first.contributorCount
      || second.modificationCount - first.modificationCount
      || first.path.localeCompare(second.path),
    ).slice(0, 10),
  }
  Object.defineProperty(report, 'trackedPaths', {
    value: [...trackedSet],
    enumerable: false,
  })
  return report
}

async function fetchCommitHistory(owner, repo, period) {
  const commits = []
  let page = 1
  while (commits.length < maximumCommitCount) {
    const query = new URLSearchParams({
      since: period.since,
      until: period.until,
      per_page: '100',
      page: String(page),
    })
    const batch = await fetchGithubChurnCommitPage(owner, repo, query)
    if (!batch.length) break
    commits.push(...batch.slice(0, maximumCommitCount - commits.length))
    if (batch.length < 100) break
    page += 1
  }

  const eligible = commits.filter((commit) => (commit.parents || []).length <= 1)
  const enriched = new Array(eligible.length)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < eligible.length) {
      const index = nextIndex
      nextIndex += 1
      const commit = eligible[index]
      const files = []
      let detailPage = 1
      while (true) {
        const detail = await fetchGithubChurnCommitFiles(owner, repo, commit.sha, detailPage)
        files.push(...detail.files)
        if (detail.files.length < 100) break
        detailPage += 1
      }
      enriched[index] = { ...commit, files }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(commitConcurrency, eligible.length) }, () => worker()),
  )

  return {
    commits: enriched,
    historyTruncated: commits.length >= maximumCommitCount,
  }
}

function pruneCache(now = Date.now()) {
  for (const [key, entry] of analysisCache) {
    if (entry.expiresAt <= now) analysisCache.delete(key)
  }
  while (analysisCache.size > maximumCacheEntries) {
    analysisCache.delete(analysisCache.keys().next().value)
  }
}

async function getBaseAnalysis(owner, repo, options) {
  const period = resolveChurnPeriod(options)
  const includeGenerated = options.includeGenerated === true
  const includeLockfiles = options.includeLockfiles === true
  const metadata = await fetchGithubRepositoryGitMetadata(owner, repo)
  const cacheKey = [
    owner.toLowerCase(),
    repo.toLowerCase(),
    metadata.headSha || 'empty',
    period.startDate,
    period.endDate,
    includeGenerated ? 'generated' : 'no-generated',
    includeLockfiles ? 'lockfiles' : 'no-lockfiles',
  ].join(':')
  pruneCache()
  const cached = analysisCache.get(cacheKey)
  if (cached) return cached.report

  let report
  if (!metadata.headSha) {
    report = buildChurnReport({
      commits: [],
      trackedPaths: [],
      period,
      includeGenerated,
      includeLockfiles,
      treeTruncated: metadata.treeTruncated,
    })
  } else {
    const history = await fetchCommitHistory(owner, repo, period)
    report = buildChurnReport({
      commits: history.commits,
      trackedPaths: metadata.trackedPaths,
      period,
      includeGenerated,
      includeLockfiles,
      treeTruncated: metadata.treeTruncated,
    })
    report.summary.historyTruncated = history.historyTruncated
  }
  analysisCache.set(cacheKey, { report, expiresAt: Date.now() + cacheDurationMs })
  pruneCache()
  return report
}

function validatePathFilter(path, label) {
  if (path === undefined) return
  if (
    typeof path !== 'string'
    || !path
    || path.length > 1024
    || path.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new ChurnAnalysisError(`Select a valid ${label}.`)
  }
}

function matchesFilters(filePath, pathFilter, directoryFilter) {
  if (pathFilter && filePath !== pathFilter) return false
  if (
    directoryFilter
    && directoryFilter !== '(root)'
    && filePath !== directoryFilter
    && !filePath.startsWith(`${directoryFilter}/`)
  ) return false
  if (directoryFilter === '(root)' && filePath.includes('/')) return false
  return true
}

function filterReport(report, pathFilter, directoryFilter) {
  const files = report.files.filter((file) =>
    (!pathFilter || file.path === pathFilter || file.previousPaths.includes(pathFilter))
    && matchesFilters(file.path, null, directoryFilter),
  )
  if (!pathFilter && !directoryFilter) return report

  const allTrackedPaths = new Set(report.trackedPaths)
  const selectedPaths = new Set(report.trackedPaths.filter((path) =>
    matchesFilters(path, pathFilter, directoryFilter),
  ))
  if (pathFilter) {
    for (const file of files) {
      if (file.previousPaths.includes(pathFilter) && allTrackedPaths.has(file.path)) {
        selectedPaths.add(file.path)
      }
    }
  }
  const commits = new Map()
  for (const file of files) {
    for (const item of file.recentCommits) {
      let commit = commits.get(item.sha)
      if (!commit) {
        commit = {
          sha: item.sha,
          date: item.date,
          authorName: item.authorName,
          authorLogin: item.authorLogin,
          authorIdentity: item.authorIdentity,
          message: item.message,
          url: item.url,
          files: [],
        }
        commits.set(item.sha, commit)
      }
      commit.files.push({
        filename: file.path,
        previous_filename: item.previousPath,
        status: item.status,
        additions: item.additions,
        deletions: item.deletions,
        patch: item.binary ? undefined : ' ',
      })
    }
  }

  const period = {
    period: report.summary.period,
    startDate: report.summary.startDate,
    endDate: report.summary.endDate,
    periodDays: report.summary.periodDays,
    since: `${report.summary.startDate}T00:00:00.000Z`,
    until: `${report.summary.endDate}T23:59:59.999Z`,
  }
  const filtered = buildChurnReport({
    commits: [...commits.values()].map((item) => ({
      sha: item.sha,
      parents: [{}],
      html_url: item.url,
      authorIdentity: item.authorIdentity,
      commit: {
        author: { date: item.date, name: item.authorName },
        message: item.message,
      },
      author: { login: item.authorLogin },
      files: item.files,
    })),
    trackedPaths: [...selectedPaths],
    period,
    includeGenerated: true,
    includeLockfiles: true,
    treeTruncated: report.summary.treeTruncated,
  })

  filtered.summary = {
    ...filtered.summary,
    totalTrackedFiles: selectedPaths.size,
    trackedFilesModified: files.filter((file) => selectedPaths.has(file.path)).length,
    codeChurnScore: selectedPaths.size
      ? round((files.filter((file) => selectedPaths.has(file.path)).length / selectedPaths.size) * 100)
      : 0,
    historyTruncated: report.summary.historyTruncated,
  }
  return filtered
}

export async function analyzeRepositoryChurn(owner, repo, options = {}) {
  const report = await getBaseAnalysis(owner, repo, options)
  const pathFilter = options.path
  const directoryFilter = options.directory
  validatePathFilter(pathFilter, 'file')
  validatePathFilter(directoryFilter, 'directory')
  const filtered = filterReport(report, pathFilter, directoryFilter)
  const withoutHistory = (file) => {
    const metrics = { ...file }
    delete metrics.recentCommits
    return metrics
  }
  return {
    ...filtered,
    files: filtered.files.map(withoutHistory),
    mostModifiedFiles: filtered.mostModifiedFiles.map(withoutHistory),
    highestAdditions: filtered.highestAdditions.map(withoutHistory),
    highestDeletions: filtered.highestDeletions.map(withoutHistory),
    mostContributors: filtered.mostContributors.map(withoutHistory),
  }
}

export async function analyzeRepositoryFileChurn(owner, repo, options = {}) {
  validatePathFilter(options.path, 'file')
  if (!options.path) throw new ChurnAnalysisError('Select a file to view its churn history.')
  const report = await getBaseAnalysis(owner, repo, options)
  const file = report.files.find((item) =>
    item.path === options.path || item.previousPaths.includes(options.path),
  )
  if (!file) return null
  return {
    period: report.summary,
    file: { ...file, recentCommits: file.recentCommits },
  }
}

export function clearChurnAnalysisCache() {
  analysisCache.clear()
}

export const churnAnalysisInternals = {
  buildChurnReport,
  isIncludedPath,
  normalizeAuthor,
  parseCalendarDate,
  filterReport,
  resolveChurnPeriod,
}
