import {
  fetchGithubBugMetadata,
  fetchGithubChurnCommitFiles,
  fetchGithubChurnCommitPage,
  fetchGithubRepositoryGitMetadata,
} from './github.js'

const maximumCommitCount = 1000
const commitConcurrency = 4
const cacheDurationMs = 60 * 1000
const cache = new Map()

const excludedPathParts = new Set([
  '.git', '.next', '.nuxt', '.venv', '__pycache__', 'node_modules',
  'vendor', 'dist', 'build', 'coverage', 'out', 'target', 'bin', 'obj',
])
const sourceExtensions = new Set([
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts',
  '.py', '.java', '.go', '.rs', '.c', '.h', '.cpp', '.hpp', '.cs',
  '.php', '.rb', '.swift', '.kt', '.scala', '.vue', '.svelte',
])

export class BugHistoryAnalysisError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'BugHistoryAnalysisError'
    this.status = status
  }
}

function round(value, digits = 2) {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value))
}

function parseCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date
}

export function resolveBugHistoryPeriod(options = {}, now = new Date()) {
  const { period = '365', startDate, endDate } = options
  if (period === 'all') {
    return {
      period: 'all',
      startDate: null,
      endDate: now.toISOString().slice(0, 10),
      since: null,
      until: new Date(now.getTime() + 86400000).toISOString(),
      periodDays: null,
    }
  }
  if (period === 'custom') {
    const start = parseCalendarDate(startDate)
    const end = parseCalendarDate(endDate)
    if (!start || !end || end < start) {
      throw new BugHistoryAnalysisError('Custom bug-history analysis requires valid startDate and endDate values (YYYY-MM-DD).')
    }
    return {
      period: 'custom',
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      since: start.toISOString(),
      until: new Date(end.getTime() + 86400000 - 1).toISOString(),
      periodDays: Math.floor((end.getTime() - start.getTime()) / 86400000) + 1,
    }
  }
  const days = Number(period)
  if (![30, 90, 180, 365].includes(days)) {
    throw new BugHistoryAnalysisError('Bug-history period must be 30, 90, 180, 365, all, or custom.')
  }
  const end = parseCalendarDate(now.toISOString().slice(0, 10))
  const start = new Date(end.getTime() - ((days - 1) * 86400000))
  return {
    period: String(days),
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    since: start.toISOString(),
    until: new Date(end.getTime() + 86400000 - 1).toISOString(),
    periodDays: days,
  }
}

function isEligibleSource(path) {
  const lower = path.toLowerCase()
  const segments = lower.split('/')
  const filename = segments.at(-1)
  const dot = filename.lastIndexOf('.')
  const extension = dot >= 0 ? filename.slice(dot) : ''
  return !segments.some((segment) => excludedPathParts.has(segment))
    && !filename.includes('.min.')
    && !filename.includes('.generated.')
    && !/^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|composer\.lock|cargo\.lock|poetry\.lock)$/.test(filename)
    && sourceExtensions.has(extension)
}

export function classifyBugCommit(message, metadata = {}) {
  const text = String(message || '').toLowerCase()
  const strongPattern = /\b(bug|defect|hotfix|regression)\b|\b(fix(?:es|ed|ing)?|resolve(?:s|d)?|patch(?:es|ed)?|issue)\b/i
  const genericFix = /\bfix(?:es|ed)?\b/i
  const linkedIssueNumbers = [...text.matchAll(/(?:#|gh-)(\d+)/gi)].map((match) => Number(match[1]))

  const bugIssueNumbers = new Set(
    (metadata.issues || [])
      .filter((issue) =>
        !(issue.pull_request)
        && (issue.labels || []).some((label) =>
          typeof label === 'string'
            ? /^bug$/i.test(label)
            : /^bug$/i.test(label.name || ''),
        ),
      )
      .map((issue) => issue.number),
  )
  const confirmedPull = (metadata.pulls || []).some((pull) =>
    linkedIssueNumbers.includes(pull.number)
    || strongPattern.test(pull.title || '')
    && linkedIssueNumbers.some((number) => text.includes(String(number))),
  )
  if ([...linkedIssueNumbers].some((number) => bugIssueNumbers.has(number)) || confirmedPull) {
    return { classification: 'confirmed', linkedIssueNumbers }
  }
  if (/\b(bug|defect|hotfix|regression|resolve(?:s|d)?|patch(?:es|ed)?|issue)\b/i.test(text)) {
    return { classification: 'probable', linkedIssueNumbers }
  }
  if (genericFix.test(text)) {
    return { classification: 'unverified', linkedIssueNumbers }
  }
  if (strongPattern.test(text)) {
    return { classification: 'probable', linkedIssueNumbers }
  }
  return { classification: 'unrelated', linkedIssueNumbers }
}

function percentile(values, ratio) {
  if (!values.length) return 0
  const sorted = [...values].sort((first, second) => first - second)
  const position = (sorted.length - 1) * ratio
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  return lower === upper
    ? sorted[lower]
    : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function normalize(value, baseline, tail) {
  if (!Number.isFinite(value) || value <= baseline) return 0
  if (tail <= baseline) return value > baseline ? 100 : 0
  const result = (Math.log1p(value) - Math.log1p(baseline))
    / (Math.log1p(tail) - Math.log1p(baseline))
  return round(clamp(result * 100, 0, 100))
}

function getRiskLevel(score) {
  if (score >= 75) return 'Critical'
  if (score >= 50) return 'High'
  if (score >= 25) return 'Medium'
  return 'Low'
}

async function fetchCommitHistory(owner, repo, period) {
  const commits = []
  let page = 1
  while (commits.length < maximumCommitCount) {
    const query = new URLSearchParams({
      per_page: '100',
      page: String(page),
      ...(period.since ? { since: period.since } : {}),
      ...(period.until ? { until: period.until } : {}),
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
  await Promise.all(Array.from({ length: Math.min(commitConcurrency, eligible.length) }, () => worker()))
  return {
    commits: enriched,
    historyTruncated: commits.length >= maximumCommitCount,
  }
}

function buildReport(commits, trackedPaths, period, historyTruncated, metadata = {}) {
  const trackedSet = new Set(trackedPaths.filter(isEligibleSource))
  const fileMap = new Map()
  for (const path of trackedSet) {
    fileMap.set(path, {
      path,
      bugFixCount: 0,
      confirmedFixCount: 0,
      probableFixCount: 0,
      unverifiedFixCount: 0,
      bugChurn: 0,
      linesAdded: 0,
      linesDeleted: 0,
      dates: [],
      commits: [],
    })
  }

  const bugCommits = []
  const timelineMap = new Map()
  const processedCommitShas = new Set()
  for (const commit of commits) {
    if (commit.sha && processedCommitShas.has(commit.sha)) continue
    if (commit.sha) processedCommitShas.add(commit.sha)
    const message = commit.commit?.message || commit.message || ''
    const classification = classifyBugCommit(message, metadata)
    if (classification.classification === 'unrelated') continue
    const sha = commit.sha
    const date = commit.commit?.committer?.date || commit.commit?.author?.date || null
    const changedFiles = new Map()
    for (const item of commit.files || []) {
      if (typeof item.filename !== 'string' || !isEligibleSource(item.filename)) continue
      if (!changedFiles.has(item.filename)) {
        changedFiles.set(item.filename, {
          path: item.filename,
          previousPath: item.previous_filename || null,
          status: item.status || 'modified',
          additions: Number.isInteger(item.additions) ? item.additions : 0,
          deletions: Number.isInteger(item.deletions) ? item.deletions : 0,
        })
      }
    }
    if (!changedFiles.size) continue

    const commitRecord = {
      sha,
      shortSha: sha?.slice(0, 7) || '',
      message: message.split(/\r?\n/, 1)[0],
      date,
      classification: classification.classification,
      files: [...changedFiles.keys()],
      linkedIssueNumbers: classification.linkedIssueNumbers,
      url: commit.html_url || null,
    }
    bugCommits.push(commitRecord)
    const dateKey = date ? date.slice(0, 10) : 'unknown'
    const bucket = timelineMap.get(dateKey) || {
      date: dateKey,
      confirmed: 0,
      probable: 0,
      commits: 0,
      files: new Set(),
    }
    bucket.commits += 1
    bucket.confirmed += classification.classification === 'confirmed' ? 1 : 0
    bucket.probable += classification.classification === 'probable' ? 1 : 0

    for (const item of changedFiles.values()) {
      let file = fileMap.get(item.path)
      if (!file) {
        file = {
          path: item.path,
          bugFixCount: 0,
          confirmedFixCount: 0,
          probableFixCount: 0,
          unverifiedFixCount: 0,
          bugChurn: 0,
          linesAdded: 0,
          linesDeleted: 0,
          dates: [],
          commits: [],
        }
        fileMap.set(item.path, file)
      }
      file.bugFixCount += 1
      file.confirmedFixCount += classification.classification === 'confirmed' ? 1 : 0
      file.probableFixCount += classification.classification === 'probable' ? 1 : 0
      file.unverifiedFixCount += classification.classification === 'unverified' ? 1 : 0
      file.linesAdded += item.additions
      file.linesDeleted += item.deletions
      file.bugChurn += item.additions + item.deletions
      if (date) file.dates.push(date)
      file.commits.push(commitRecord)
      bucket.files.add(item.path)
    }
  }

  const files = [...fileMap.values()].map((file) => {
    file.commits = [...new Map(file.commits.map((item) => [item.sha, item])).values()]
    file.bugFixCount = file.commits.length
    file.confirmedFixCount = file.commits.filter((item) => item.classification === 'confirmed').length
    file.probableFixCount = file.commits.filter((item) => item.classification === 'probable').length
    file.dates = [...new Set(file.dates)].sort()
    file.lastBugFix = file.dates.length ? file.dates.at(-1) : null
    file.repeatedBugFixes = file.bugFixCount >= 3
    return file
  })

  const frequencyValues = files.map((file) => file.bugFixCount)
  const confirmedValues = files.map((file) => file.confirmedFixCount)
  const churnValues = files.map((file) => file.bugChurn)
  const frequencyBaseline = percentile(frequencyValues, 0.5)
  const frequencyTail = percentile(frequencyValues, 0.9)
  const confirmedBaseline = percentile(confirmedValues, 0.5)
  const confirmedTail = percentile(confirmedValues, 0.9)
  const churnBaseline = percentile(churnValues, 0.5)
  const churnTail = percentile(churnValues, 0.9)

  for (const file of files) {
    const bugFrequencyRisk = normalize(file.bugFixCount, frequencyBaseline, frequencyTail)
    const confirmedRisk = normalize(file.confirmedFixCount, confirmedBaseline, confirmedTail)
    const repeatedRisk = file.bugFixCount >= 3
      ? round(clamp((file.bugFixCount - 2) * 25, 25, 100))
      : file.bugFixCount === 2 ? 20 : 0
    const churnRisk = normalize(file.bugChurn, churnBaseline, churnTail)
    let recencyRisk = 0
    if (file.lastBugFix) {
      const ageDays = Math.max(0, (Date.parse(period.until) - Date.parse(file.lastBugFix)) / 86400000)
      recencyRisk = round(clamp(100 - (ageDays / 365) * 100, 0, 100))
    }
    const score = round(
      bugFrequencyRisk * 0.30
      + confirmedRisk * 0.25
      + repeatedRisk * 0.20
      + churnRisk * 0.15
      + recencyRisk * 0.10,
    )
    file.riskScore = score
    file.riskLevel = getRiskLevel(score)
    file.breakdown = [
      { metric: 'Bug Fix Frequency', value: bugFrequencyRisk, weight: 30 },
      { metric: 'Confirmed Bug Fix History', value: confirmedRisk, weight: 25 },
      { metric: 'Repeated Bug Fix Pattern', value: repeatedRisk, weight: 20 },
      { metric: 'Bug-Related Churn', value: churnRisk, weight: 15 },
      { metric: 'Bug Fix Recency', value: recencyRisk, weight: 10 },
    ]
    const explanations = []
    if (file.confirmedFixCount) explanations.push(`This file has ${file.confirmedFixCount} confirmed bug-fix commit(s).`)
    if (file.probableFixCount) explanations.push(`It has ${file.probableFixCount} probable bug-fix commit(s).`)
    if (file.repeatedBugFixes) explanations.push('Bug fixes are repeated rather than isolated.')
    if (file.bugChurn >= 100) explanations.push(`It has ${file.bugChurn} bug-related changed lines.`)
    if (!explanations.length) explanations.push('No strong bug-history evidence was found for this file.')
    file.explanation = explanations.join(' ')
    file.suggestions = []
    if (file.riskScore >= 25) file.suggestions.push('Add targeted tests around the repeatedly modified logic.')
    if (file.bugChurn >= 100) file.suggestions.push('Review the changed business logic and error-handling paths.')
    if (file.repeatedBugFixes) file.suggestions.push('Investigate recurring defect patterns and consider refactoring if complexity is high.')
    if (!file.suggestions.length) file.suggestions.push('Continue monitoring this file; historical bug activity alone does not prove a current defect.')
  }

  files.sort((first, second) =>
    second.riskScore - first.riskScore
    || second.bugFixCount - first.bugFixCount
    || first.path.localeCompare(second.path),
  )

  const weightTotal = files.reduce((sum, file) => sum + Math.sqrt(Math.max(1, file.bugFixCount + file.bugChurn / 100)), 0)
  const repositoryScore = weightTotal
    ? round(files.reduce((sum, file) =>
      sum + file.riskScore * Math.sqrt(Math.max(1, file.bugFixCount + file.bugChurn / 100)), 0) / weightTotal)
    : 0

  const directoriesMap = new Map()
  for (const file of files) {
    const directory = file.path.includes('/')
      ? file.path.slice(0, file.path.lastIndexOf('/'))
      : '(root)'
    if (!directoriesMap.has(directory)) {
      directoriesMap.set(directory, {
        directory,
        totalBugFixes: 0,
        confirmedFixes: 0,
        affectedFiles: 0,
        bugChurn: 0,
        riskScores: [],
        files: [],
      })
    }
    const directoryEntry = directoriesMap.get(directory)
    directoryEntry.totalBugFixes += file.bugFixCount
    directoryEntry.confirmedFixes += file.confirmedFixCount
    directoryEntry.affectedFiles += file.bugFixCount > 0 ? 1 : 0
    directoryEntry.bugChurn += file.bugChurn
    directoryEntry.riskScores.push(file.riskScore)
    directoryEntry.files.push(file)
  }
  const directories = [...directoriesMap.values()].map((item) => ({
    directory: item.directory,
    totalBugFixes: item.totalBugFixes,
    confirmedFixes: item.confirmedFixes,
    affectedFiles: item.affectedFiles,
    averageRiskScore: item.riskScores.length
      ? round(item.riskScores.reduce((sum, value) => sum + value, 0) / item.riskScores.length)
      : 0,
    mostProblematicFile: [...item.files].sort((a, b) => b.riskScore - a.riskScore)[0]?.path || null,
    bugChurn: item.bugChurn,
  })).sort((first, second) => second.totalBugFixes - first.totalBugFixes)

  const timeline = [...timelineMap.entries()].map(([, value]) => ({
    date: value.date,
    confirmed: value.confirmed,
    probable: value.probable,
    commits: value.commits,
    files: [...value.files],
  })).sort((first, second) => first.date.localeCompare(second.date))

  const insufficient = bugCommits.length === 0
  const summary = {
    bugHistoryRiskScore: insufficient ? null : repositoryScore,
    riskLevel: insufficient ? 'Data Insufficient' : getRiskLevel(repositoryScore),
    dataInsufficient: insufficient,
    analyzedFiles: files.length,
    confirmedHistoryFiles: files.filter((file) => file.confirmedFixCount > 0).length,
    probableHistoryFiles: files.filter((file) => file.probableFixCount > 0).length,
    filesWithBugHistory: files.filter((file) => file.bugFixCount > 0).length,
    repeatedBugFixFiles: files.filter((file) => file.repeatedBugFixes).length,
    totalBugRelatedCommits: bugCommits.length,
    confirmedBugFixCommits: bugCommits.filter((item) => item.classification === 'confirmed').length,
    probableBugFixCommits: bugCommits.filter((item) => item.classification === 'probable').length,
  }

  return {
    repository: null,
    branch: null,
    period,
    summary,
    files,
    directories,
    timeline,
    commits: bugCommits,
  }
}

async function getReport(owner, repo, options) {
  const period = resolveBugHistoryPeriod(options)
  const metadata = await fetchGithubRepositoryGitMetadata(owner, repo)
  const cacheKey = [
    owner.toLowerCase(), repo.toLowerCase(), metadata.headSha || 'empty',
    period.startDate || 'all', period.endDate,
  ].join(':')
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= Date.now()) cache.delete(key)
  }
  const cached = cache.get(cacheKey)
  if (cached) return cached.report

  if (!metadata.headSha) {
    const report = buildReport([], metadata.trackedPaths || [], period, false)
    report.repository = `${owner}/${repo}`
    cache.set(cacheKey, { report, expiresAt: Date.now() + cacheDurationMs })
    return report
  }
  const history = await fetchCommitHistory(owner, repo, period)
  const metadataDetails = await fetchGithubBugMetadata(owner, repo)
  const report = buildReport(
    history.commits,
    metadata.trackedPaths,
    period,
    history.historyTruncated,
    metadataDetails,
  )
  report.repository = `${owner}/${repo}`
  report.branch = metadata.defaultBranch
  cache.set(cacheKey, { report, expiresAt: Date.now() + cacheDurationMs })
  return report
}

export async function analyzeRepositoryBugHistory(owner, repo, options = {}) {
  return getReport(owner, repo, options)
}

export async function analyzeRepositoryBugHistoryFile(owner, repo, path, options = {}) {
  const report = await getReport(owner, repo, options)
  const file = report.files.find((item) => item.path === path)
  return file ? { ...file } : null
}

export function clearBugHistoryAnalysisCache() {
  cache.clear()
}

export const bugHistoryAnalysisInternals = {
  buildReport,
  classifyBugCommit,
  resolveBugHistoryPeriod,
  isEligibleSource,
}
