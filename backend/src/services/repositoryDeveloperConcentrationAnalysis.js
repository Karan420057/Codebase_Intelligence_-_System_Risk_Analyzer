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
const analysisCache = new Map()

export const DEFAULT_DEVELOPER_CONCENTRATION_CONFIG = {
  weights: {
    averageHhi: 0.30,
    primaryDominance: 0.25,
    singleDeveloperOwnership: 0.25,
    effectiveContributorDistribution: 0.20,
  },
  meaningfulContributionPercentage: 5,
  meaningfulChangedLines: 5,
  busFactorCoveragePercentage: 50,
  maximumCommitCount,
}

export class DeveloperConcentrationAnalysisError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'DeveloperConcentrationAnalysisError'
    this.status = status
  }
}

function round(value, digits = 2) {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function parseCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date
}

export function resolveDeveloperPeriod(options = {}, now = new Date()) {
  const { period = 'all', startDate, endDate } = options
  if (period === 'custom') {
    const start = parseCalendarDate(startDate)
    const end = parseCalendarDate(endDate)
    if (!start || !end || end < start) {
      throw new DeveloperConcentrationAnalysisError('Custom analysis requires valid startDate and endDate values (YYYY-MM-DD).')
    }
    return {
      period: 'custom',
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      since: start.toISOString(),
      until: new Date(end.getTime() + 86400000 - 1).toISOString(),
    }
  }
  if (period === 'all') {
    return {
      period: 'all',
      startDate: null,
      endDate: now.toISOString().slice(0, 10),
      since: null,
      until: now.toISOString(),
    }
  }
  const days = Number(period)
  if (![30, 90, 180, 365].includes(days)) {
    throw new DeveloperConcentrationAnalysisError('Period must be 30, 90, 180, 365, all, or custom.')
  }
  const end = parseCalendarDate(now.toISOString().slice(0, 10))
  const start = new Date(end.getTime() - ((days - 1) * 86400000))
  return {
    period: String(days),
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    since: start.toISOString(),
    until: new Date(end.getTime() + 86400000 - 1).toISOString(),
  }
}

function normalizeAuthor(commit) {
  const githubAuthor = commit.author
  const rawAuthor = commit.commit?.author || commit.commit?.committer || {}
  const name = rawAuthor.name?.trim() || githubAuthor?.login || 'Unknown author'
  const email = rawAuthor.email?.trim().toLowerCase() || ''
  const login = githubAuthor?.login?.trim() || ''
  if (login) return { id: `github:${login.toLowerCase()}`, name, login, email }
  if (email) return { id: `email:${createHash('sha256').update(email).digest('hex')}`, name, login: null, email }
  const normalizedName = name.toLowerCase().replace(/\s+/g, ' ').trim()
  return {
    id: normalizedName && normalizedName !== 'unknown author'
      ? `name:${createHash('sha256').update(normalizedName).digest('hex')}`
      : `anonymous:${createHash('sha256').update(commit.sha || name).digest('hex')}`,
    name,
    login: null,
    email,
  }
}

function getCommitDate(commit) {
  return commit.commit?.committer?.date || commit.commit?.author?.date || null
}

function getLineCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0
}

async function fetchCommitHistory(owner, repo, period) {
  const commits = []
  let page = 1
  while (commits.length < maximumCommitCount) {
    const query = new URLSearchParams({ per_page: '100', page: String(page) })
    if (period.since) query.set('since', period.since)
    if (period.until) query.set('until', period.until)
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
  return { commits: enriched, historyTruncated: commits.length >= maximumCommitCount }
}

function mergeNameAliases(contributors) {
  const byName = new Map()
  for (const contributor of contributors.values()) {
    const key = contributor.name.toLowerCase().replace(/\s+/g, ' ').trim()
    if (!byName.has(key)) byName.set(key, contributor)
  }
  return byName
}

function calculateHhi(shares) {
  return shares.reduce((total, share) => total + (share * share), 0)
}

function calculateRiskCategory(score) {
  if (score >= 75) return 'Critical'
  if (score >= 50) return 'High'
  if (score >= 25) return 'Medium'
  return 'Low'
}

export function buildDeveloperConcentrationReport({
  repository,
  branch,
  commits,
  trackedPaths,
  period,
  historyTruncated = false,
  suppliedConfig = {},
}) {
  const config = {
    ...DEFAULT_DEVELOPER_CONCENTRATION_CONFIG,
    ...suppliedConfig,
    weights: {
      ...DEFAULT_DEVELOPER_CONCENTRATION_CONFIG.weights,
      ...(suppliedConfig.weights || {}),
    },
  }

  const contributorMap = new Map()
  const fileMap = new Map()
  const canonicalByName = new Map()
  for (const commit of commits) {
    const author = normalizeAuthor(commit)
    if (!author.name || author.name === 'Unknown author') continue
    const nameKey = author.name.toLowerCase().replace(/\s+/g, ' ').trim()
    const canonical = canonicalByName.get(nameKey)
    if (canonical) {
      if (author.login && !canonical.startsWith('github:')) canonicalByName.set(nameKey, author.id)
    } else {
      canonicalByName.set(nameKey, author.id)
    }
  }

  for (const commit of commits) {
    const date = getCommitDate(commit)
    if (!date) continue
    const timestamp = Date.parse(date)
    if (!Number.isFinite(timestamp)) continue
    if (period.since && (timestamp < Date.parse(period.since) || timestamp > Date.parse(period.until))) continue

    const author = normalizeAuthor(commit)
    const nameKey = author.name.toLowerCase().replace(/\s+/g, ' ').trim()
    const canonicalId = canonicalByName.get(nameKey) || author.id
    author.id = canonicalId
    let contributor = contributorMap.get(author.id)
    if (!contributor) {
      contributor = {
        id: author.id,
        name: author.name,
        login: author.login,
        commits: new Set(),
        files: new Set(),
        linesAdded: 0,
        linesDeleted: 0,
      }
      contributorMap.set(author.id, contributor)
    }
    contributor.commits.add(commit.sha)

    for (const item of commit.files || []) {
      if (typeof item.filename !== 'string' || !item.filename) continue
      const additions = getLineCount(item.additions)
      const deletions = getLineCount(item.deletions)
      const changed = additions + deletions
      let file = fileMap.get(item.filename)
      if (!file) {
        file = {
          path: item.filename,
          directory: item.filename.includes('/') ? item.filename.slice(0, item.filename.lastIndexOf('/')) : '(root)',
          extension: item.filename.includes('.') ? `.${item.filename.split('.').at(-1).toLowerCase()}` : '(none)',
          contributors: new Map(),
          linesAdded: 0,
          linesDeleted: 0,
        }
        fileMap.set(item.filename, file)
      }
      file.linesAdded += additions
      file.linesDeleted += deletions
      const fileContributor = file.contributors.get(author.id) || {
        id: author.id,
        name: author.name,
        login: author.login,
        commits: 0,
        linesAdded: 0,
        linesDeleted: 0,
      }
      fileContributor.commits += 1
      fileContributor.linesAdded += additions
      fileContributor.linesDeleted += deletions
      file.contributors.set(author.id, fileContributor)
      contributor.files.add(item.filename)
      contributor.linesAdded += additions
      contributor.linesDeleted += deletions
    }
  }

  const fileMetrics = []
  for (const file of fileMap.values()) {
    const totalChanged = file.linesAdded + file.linesDeleted
    const allContributors = [...file.contributors.values()].map((contributor) => {
      const changed = contributor.linesAdded + contributor.linesDeleted
      return {
        ...contributor,
        changedLines: changed,
        contributionPercentage: totalChanged ? round((changed / totalChanged) * 100, 4) : 0,
      }
    }).sort((a, b) => b.changedLines - a.changedLines || a.name.localeCompare(b.name))

    const meaningful = allContributors.filter((contributor) =>
      contributor.changedLines >= config.meaningfulChangedLines
      && contributor.contributionPercentage >= config.meaningfulContributionPercentage,
    )
    const measured = meaningful.length ? meaningful : allContributors
    const measuredTotal = measured.reduce((total, contributor) => total + contributor.changedLines, 0)
    const shares = measured.map((contributor) => measuredTotal ? contributor.changedLines / measuredTotal : 0)
    const hhi = calculateHhi(shares)
    const effectiveContributors = hhi ? 1 / hhi : 0
    const primaryOwners = measured.filter((contributor) =>
      measuredTotal && contributor.changedLines === Math.max(...measured.map((item) => item.changedLines)),
    )
    const primaryOwner = primaryOwners.length === 1 ? primaryOwners[0] : null
    const topTwoPercentage = round(
      measured.slice(0, 2).reduce((total, contributor) => total + (measuredTotal ? contributor.changedLines / measuredTotal : 0), 0) * 100,
      2,
    )
    fileMetrics.push({
      path: file.path,
      directory: file.directory,
      extension: file.extension,
      linesAdded: file.linesAdded,
      linesDeleted: file.linesDeleted,
      totalChangedLines: totalChanged,
      contributorCount: allContributors.length,
      meaningfulContributorCount: meaningful.length,
      hhi: round(hhi, 4),
      effectiveContributors: round(effectiveContributors, 2),
      primaryOwner: primaryOwner ? {
        id: primaryOwner.id,
        name: primaryOwner.name,
        login: primaryOwner.login,
        contributionPercentage: round((primaryOwner.changedLines / measuredTotal) * 100, 2),
        commits: primaryOwner.commits,
        linesAdded: primaryOwner.linesAdded,
        linesDeleted: primaryOwner.linesDeleted,
      } : null,
      sharedOwnership: primaryOwners.length > 1,
      topTwoPercentage,
      contributors: allContributors,
      meaningfulContributors: meaningful,
    })
  }

  fileMetrics.sort((a, b) => b.hhi - a.hhi || a.path.localeCompare(b.path))
  const eligibleFiles = fileMetrics.filter((file) => file.totalChangedLines > 0)
  const averageHhi = eligibleFiles.length
    ? eligibleFiles.reduce((total, file) => total + file.hhi, 0) / eligibleFiles.length
    : 0
  const primaryOwnerAverage = eligibleFiles.length
    ? eligibleFiles.reduce((total, file) =>
      total + (file.primaryOwner?.contributionPercentage || 0), 0) / eligibleFiles.length
    : 0
  const singleDeveloperFiles = eligibleFiles.filter((file) => file.meaningfulContributorCount === 1)
  const singleDeveloperRatio = eligibleFiles.length ? singleDeveloperFiles.length / eligibleFiles.length : 0
  const averageEffectiveContributors = eligibleFiles.length
    ? eligibleFiles.reduce((total, file) => total + file.effectiveContributors, 0) / eligibleFiles.length
    : 0

  const totalRepositoryChanged = [...contributorMap.values()]
    .reduce((total, contributor) => total + contributor.linesAdded + contributor.linesDeleted, 0)
  const contributorLeaderboard = [...contributorMap.values()].map((contributor) => {
    const changed = contributor.linesAdded + contributor.linesDeleted
    return {
      id: contributor.id,
      name: contributor.name,
      login: contributor.login,
      commits: contributor.commits.size,
      linesAdded: contributor.linesAdded,
      linesDeleted: contributor.linesDeleted,
      changedLines: changed,
      filesContributed: contributor.files.size,
      contributionPercentage: totalRepositoryChanged ? round((changed / totalRepositoryChanged) * 100, 2) : 0,
    }
  }).sort((a, b) => b.changedLines - a.changedLines || a.name.localeCompare(b.name))

  const hhiRisk = averageHhi * 100
  const primaryDominanceRisk = primaryOwnerAverage
  const singleDeveloperRisk = singleDeveloperRatio * 100
  const maxEffective = Math.max(1, contributorLeaderboard.length)
  const effectiveDistributionRisk = averageEffectiveContributors
    ? (1 - Math.min(1, averageEffectiveContributors / maxEffective)) * 100
    : 100
  const score = round(Math.min(100, Math.max(0,
    hhiRisk * config.weights.averageHhi
    + primaryDominanceRisk * config.weights.primaryDominance
    + singleDeveloperRisk * config.weights.singleDeveloperOwnership
    + effectiveDistributionRisk * config.weights.effectiveContributorDistribution,
  )), 2)

  const sortedContributors = [...contributorLeaderboard].sort((a, b) => b.changedLines - a.changedLines)
  const coverageThreshold = config.busFactorCoveragePercentage / 100
  let remainingCoverage = 1
  let busFactor = 0
  for (const contributor of sortedContributors) {
    if (remainingCoverage < coverageThreshold) break
    remainingCoverage -= totalRepositoryChanged
      ? contributor.changedLines / totalRepositoryChanged
      : 0
    busFactor += 1
  }
  if (busFactor === sortedContributors.length && remainingCoverage >= coverageThreshold) busFactor = sortedContributors.length

  const fileBusFactors = eligibleFiles.map((file) => {
    const sorted = [...file.contributors].sort((a, b) => b.changedLines - a.changedLines)
    let remaining = 1
    let factor = 0
    for (const contributor of sorted) {
      if (remaining < coverageThreshold) break
      remaining -= file.totalChangedLines ? contributor.changedLines / file.totalChangedLines : 0
      factor += 1
    }
    return { path: file.path, busFactor: factor }
  })

  const graphNodes = [
    ...contributorLeaderboard.map((contributor) => ({
      id: `developer:${contributor.id}`,
      type: 'developer',
      name: contributor.name,
      contributionPercentage: contributor.contributionPercentage,
      commits: contributor.commits,
    })),
    ...eligibleFiles.map((file) => ({
      id: `file:${file.path}`,
      type: 'file',
      name: file.path,
      hhi: file.hhi,
    })),
  ]
  const graphLinks = []
  for (const file of eligibleFiles) {
    for (const contributor of file.contributors) {
      graphLinks.push({
        source: `developer:${contributor.id}`,
        target: `file:${file.path}`,
        contributionPercentage: contributor.contributionPercentage,
        changedLines: contributor.changedLines,
      })
    }
  }

  const highConcentrationFiles = eligibleFiles.filter((file) =>
    file.hhi >= 0.75 || file.meaningfulContributorCount === 1,
  )
  const lowEffectiveFiles = eligibleFiles.filter((file) => file.effectiveContributors < 2)

  return {
    repository: repository || '',
    branch: branch || null,
    period: period.period,
    startDate: period.startDate,
    endDate: period.endDate,
    config,
    risk: {
      score,
      category: calculateRiskCategory(score),
      explanation: `The repository has ${score >= 50 ? 'elevated' : 'moderate'} developer concentration: ${round(singleDeveloperRatio * 100, 1)}% of eligible files have only one meaningful contributor, and the average ownership HHI is ${round(averageHhi, 2)}.`,
      components: {
        averageHhi: { value: round(averageHhi, 4), risk: round(hhiRisk, 2), weight: config.weights.averageHhi },
        primaryDominance: { value: round(primaryOwnerAverage, 2), risk: round(primaryDominanceRisk, 2), weight: config.weights.primaryDominance },
        singleDeveloperOwnership: { value: round(singleDeveloperRatio * 100, 2), risk: round(singleDeveloperRisk, 2), weight: config.weights.singleDeveloperOwnership },
        effectiveContributorDistribution: { value: round(averageEffectiveContributors, 2), risk: round(effectiveDistributionRisk, 2), weight: config.weights.effectiveContributorDistribution },
      },
      suggestions: [
        'Identify files requiring additional maintainers.',
        'Encourage code reviews from secondary contributors.',
        'Improve documentation for single-owner modules.',
        'Rotate ownership and encourage cross-team contributions.',
      ],
    },
    summary: {
      totalUniqueContributors: contributorLeaderboard.length,
      averageHhi: round(averageHhi, 4),
      maximumHhi: round(Math.max(0, ...eligibleFiles.map((file) => file.hhi)), 4),
      eligibleFiles: eligibleFiles.length,
      trackedFilesWithNoHistory: Math.max(0, trackedPaths.length - eligibleFiles.length),
      singleDeveloperOwnedFiles: singleDeveloperFiles.length,
      averageEffectiveContributors: round(averageEffectiveContributors, 2),
      busFactor,
      busFactorCoveragePercentage: config.busFactorCoveragePercentage,
      historyTruncated,
    },
    contributors: contributorLeaderboard,
    files: fileMetrics,
    highHhiFiles: eligibleFiles.slice(0, 10),
    highConcentrationFiles,
    lowEffectiveFiles,
    fileBusFactors,
    graph: { nodes: graphNodes, links: graphLinks },
  }
}

async function getBaseReport(owner, repo, options) {
  const period = resolveDeveloperPeriod(options)
  const metadata = await fetchGithubRepositoryGitMetadata(owner, repo)
  const cacheKey = [
    owner.toLowerCase(), repo.toLowerCase(), metadata.headSha || 'empty',
    period.period, period.startDate || '', period.endDate,
  ].join(':')
  const cached = analysisCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.report

  const history = metadata.headSha
    ? await fetchCommitHistory(owner, repo, period)
    : { commits: [], historyTruncated: false }
  const report = buildDeveloperConcentrationReport({
    repository: `${owner}/${repo}`,
    branch: metadata.defaultBranch || null,
    commits: history.commits,
    trackedPaths: metadata.trackedPaths || [],
    period,
    historyTruncated: history.historyTruncated,
  })
  analysisCache.set(cacheKey, { report, expiresAt: Date.now() + cacheDurationMs })
  while (analysisCache.size > maximumCacheEntries) {
    analysisCache.delete(analysisCache.keys().next().value)
  }
  return report
}

export async function analyzeRepositoryDeveloperConcentration(owner, repo, options = {}) {
  return getBaseReport(owner, repo, options)
}

export async function getRepositoryDeveloperConcentrationRisk(owner, repo, options = {}) {
  const report = await getBaseReport(owner, repo, options)
  return {
    repository: report.repository,
    period: report.period,
    risk: report.risk,
    summary: report.summary,
  }
}

export function clearDeveloperConcentrationCache() {
  analysisCache.clear()
}
