import Repository from '../models/Repository.js'
import { analyzeCode, CodeAnalysisError } from '../services/codeAnalysis.js'
import { analyzeRepositoryDependencies } from '../services/repositoryDependencyAnalysis.js'
import { getRepositoryDependencyReport, getRepositoryDependencyRisk } from '../services/repositoryDependencyRiskAnalysis.js'
import { analyzeRepositoryComplexity } from '../services/repositoryComplexityAnalysis.js'
import { analyzeRepositoryChurn, analyzeRepositoryFileChurn } from '../services/repositoryChurnAnalysis.js'
import { analyzeRepositoryDeveloperConcentration, getRepositoryDeveloperConcentrationRisk as getDeveloperConcentrationRisk } from '../services/repositoryDeveloperConcentrationAnalysis.js'
import { analyzeRepositoryFileSize } from '../services/repositoryFileSizeAnalysis.js'
import { analyzeRepositoryBugHistory, analyzeRepositoryBugHistoryFile } from '../services/repositoryBugHistoryAnalysis.js'
import { fetchGithubCommits, fetchGithubFile, isGithubName } from '../services/github.js'

async function rememberReport(request, type, level = null) {
  const { owner, repo } = request.params
  await Repository.updateOne(
    { userId: request.user._id, fullName: `${owner}/${repo}` },
    { $set: { [`profileReports.${type}`]: { at: new Date(), level } } },
    { timestamps: false, collation: { locale: 'en', strength: 2 } },
  )
}

function validateRepositoryName(owner, repo, response) {
  if (!isGithubName(owner) || !isGithubName(repo)) {
    response.status(400).json({ error: 'Enter a valid GitHub owner and repository name.' })
    return false
  }
  return true
}

export async function getCommits(request, response) {
  const { owner, repo } = request.params
  const page = Number(request.query.page)
  if (!validateRepositoryName(owner, repo, response)) return
  if (!Number.isInteger(page) || page < 2 || page > 1000) {
    response.status(400).json({ error: 'Commit page must be a number between 2 and 1000.' })
    return
  }

  response.json(await fetchGithubCommits(owner, repo, page))
}

export async function getFile(request, response) {
  const { owner, repo } = request.params
  const { path, ref } = request.query
  if (!validateRepositoryName(owner, repo, response)) return
  if (
    typeof path !== 'string'
    || !path
    || path.length > 1024
    || path.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    response.status(400).json({ error: 'Select a valid repository file.' })
    return
  }
  if (ref !== undefined && (typeof ref !== 'string' || ref.length > 255)) {
    response.status(400).json({ error: 'Select a valid repository branch.' })
    return
  }

  const file = await fetchGithubFile(owner, repo, path, ref)
  let analysis = null
  let analysisError = null

  if (!file.isBinary) {
    try {
      analysis = analyzeCode(file.content, path)
    } catch (error) {
      if (!(error instanceof CodeAnalysisError)) throw error
      if (error.status !== 415) analysisError = error.message
    }
  }

  response.json({ ...file, analysis, analysisError })
}

export async function getRepositoryDependencyAnalysis(request, response) {
  const { owner, repo } = request.params;
  const start = typeof request.query.start === 'string'
    ? request.query.start
    : undefined;

  if (!validateRepositoryName(owner, repo, response)) return;

  if (start && (
    start.length > 1024
    || start.split('/').some((part) =>
      !part || part === '.' || part === '..'
    )
  )) {
    response.status(400).json({
      error: 'Select a valid starting file.',
    });
    return;
  }

  const result = await analyzeRepositoryDependencies(owner, repo, start);
  response.json(result);
}

export async function getRepositoryDependencyRiskScore(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await getRepositoryDependencyRisk(owner, repo)
  await rememberReport(request, 'Dependency', result.summary?.analyzedFiles ? result.risk?.category : null)
  response.json(result)
  // response.json(await getRepositoryDependencyRisk(owner, repo))
}

export async function getRepositoryDependencyAnalysisDetail(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await getRepositoryDependencyReport(owner, repo)
  await rememberReport(request, 'Dependency', result.summary?.analyzedFiles ? result.risk?.category : null)
  response.json(result)
  // response.json(await getRepositoryDependencyReport(owner, repo))
}

export async function getRepositoryDependencyAnalysisResource(request, response) {
  const { owner, repo, resource } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const report = await getRepositoryDependencyReport(owner, repo)
  const resources = {
    summary: report.summary,
    files: report.files,
    'fan-in': report.topFanIn,
    'fan-out': report.topFanOut,
    cycles: report.circularDependencyGroups,
    depth: {
      maximum: report.summary.maximumDependencyDepth,
      average: report.summary.averageDependencyDepth,
      deepestPaths: report.deepestPaths,
    },
    graph: report.graph,
    unresolved: report.unresolvedDependencies,
    explanation: {
      text: report.risk.explanation,
      suggestions: report.risk.suggestions,
      score: report.risk.score,
      category: report.risk.category,
    },
  }

  if (resource === 'file') {
    const path = request.query.path
    if (
      typeof path !== 'string'
      || !path
      || path.length > 1024
      || path.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      response.status(400).json({ error: 'Select a valid repository file.' })
      return
    }

    const file = report.files.find((item) => item.path === path)
    if (!file) {
      response.status(404).json({ error: 'No dependency metrics were found for this file.' })
      return
    }
    response.json(file)
    return
  }

  if (!Object.hasOwn(resources, resource)) {
    response.status(404).json({ error: 'Select a valid dependency analysis resource.' })
    return
  }
  response.json(resources[resource])
}

export async function getRepositoryComplexity(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await analyzeRepositoryComplexity(owner, repo)
  await rememberReport(request, 'Complexity')
  response.json(result)
}

function getChurnOptions(query) {
  return {
    period: query.period,
    startDate: query.startDate,
    endDate: query.endDate,
    path: query.path,
    directory: query.directory,
    includeGenerated: query.includeGenerated === 'true',
    includeLockfiles: query.includeLockfiles === 'true',
  }
}

export async function getRepositoryChurn(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await analyzeRepositoryChurn(
    owner,
    repo,
    getChurnOptions(request.query),
  )
  await rememberReport(request, 'Churn')
  response.json(result)
}

export async function getRepositoryFileChurn(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await analyzeRepositoryFileChurn(
    owner,
    repo,
    getChurnOptions(request.query),
  )
  if (!result) {
    response.status(404).json({ error: 'No Git history found for this file in the selected period.' })
    return
  }
  response.json(result)
}

function getDeveloperConcentrationOptions(query) {
  return {
    period: query.period,
    startDate: query.startDate,
    endDate: query.endDate,
  }
}

export async function getRepositoryDeveloperConcentration(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  response.json(await analyzeRepositoryDeveloperConcentration(
    owner,
    repo,
    getDeveloperConcentrationOptions(request.query),
  ))
}

export async function getRepositoryDeveloperConcentrationRisk(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await getDeveloperConcentrationRisk(
    owner,
    repo,
    getDeveloperConcentrationOptions(request.query),
  )
  if (!Object.keys(request.query).length) await rememberReport(request, 'Ownership', result.summary?.eligibleFiles ? result.risk?.category : null)
  response.json(result)
}

export async function getRepositoryFileSizeAnalysis(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return
  const result = await analyzeRepositoryFileSize(owner, repo)
  await rememberReport(request, 'File size', result.summary?.analyzedFiles ? result.summary.riskLevel : null)
  response.json(result)
}

export async function getRepositoryFileSizeResource(request, response) {
  const { owner, repo, resource } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const report = await analyzeRepositoryFileSize(owner, repo)
  const resources = {
    summary: report.summary,
    files: report.files,
    directories: report.directories,
    distributions: report.distributions,
    excluded: report.excludedFiles,
    methodology: report.methodology,
  }

  if (resource === 'file') {
    const path = request.query.path
    if (
      typeof path !== 'string'
      || !path
      || path.length > 1024
      || path.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      response.status(400).json({ error: 'Select a valid repository file.' })
      return
    }
    const file = report.files.find((item) => item.path === path)
    if (!file) {
      response.status(404).json({ error: 'No file-size metrics were found for this file.' })
      return
    }
    response.json(file)
    return
  }

  if (!Object.hasOwn(resources, resource)) {
    response.status(404).json({ error: 'Select a valid file-size analysis resource.' })
    return
  }

  let payload = resources[resource]
  if (resource === 'files') {
    const search = typeof request.query.search === 'string'
      ? request.query.search.trim().toLowerCase()
      : ''
    const directory = typeof request.query.directory === 'string'
      ? request.query.directory
      : ''
    const riskLevel = typeof request.query.riskLevel === 'string'
      ? request.query.riskLevel
      : ''
    const sortBy = ['loc', 'physicalLines', 'logicalLines', 'riskScore'].includes(request.query.sortBy)
      ? request.query.sortBy
      : 'loc'
    const sortDirection = request.query.direction === 'asc' ? 'asc' : 'desc'

    payload = [...payload].filter((file) => {
      const matchesSearch = !search
        || file.name.toLowerCase().includes(search)
        || file.path.toLowerCase().includes(search)
      const fileDirectory = file.path.includes('/')
        ? file.path.slice(0, file.path.lastIndexOf('/'))
        : '(root)'
      const matchesDirectory = !directory || fileDirectory === directory
      const matchesRisk = !riskLevel || file.riskLevel === riskLevel
      return matchesSearch && matchesDirectory && matchesRisk
    })
    payload.sort((first, second) => {
      const comparison = first[sortBy] - second[sortBy]
      const result = Number.isNaN(comparison) ? 0 : comparison
      return sortDirection === 'asc'
        ? result || first.path.localeCompare(second.path)
        : -result || first.path.localeCompare(second.path)
    })

    const page = Number(request.query.page)
    const pageSize = Number(request.query.pageSize)
    const safePage = Number.isInteger(page) && page > 0 ? page : 1
    const safePageSize = Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 100
      ? pageSize
      : 25
    const start = (safePage - 1) * safePageSize
    payload = {
      files: payload.slice(start, start + safePageSize),
      total: payload.length,
      page: safePage,
      pageSize: safePageSize,
    }
  }

  response.json(payload)
}

function getBugHistoryOptions(query) {
  return {
    period: query.period,
    startDate: query.startDate,
    endDate: query.endDate,
  }
}

export async function getRepositoryBugHistory(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return
  const result = await analyzeRepositoryBugHistory(owner, repo, getBugHistoryOptions(request.query))
  if (!Object.keys(request.query).length) await rememberReport(request, 'Bug history', result.summary?.dataInsufficient ? null : result.summary?.riskLevel)
  response.json(result)
}

export async function getRepositoryBugHistoryResource(request, response) {
  const { owner, repo, resource } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const report = await analyzeRepositoryBugHistory(owner, repo, getBugHistoryOptions(request.query))
  const resources = {
    summary: report.summary,
    files: report.files,
    directories: report.directories,
    timeline: report.timeline,
    commits: report.commits,
  }

  if (resource === 'file') {
    const path = request.query.path
    if (
      typeof path !== 'string'
      || !path
      || path.length > 1024
      || path.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      response.status(400).json({ error: 'Select a valid repository file.' })
      return
    }
    const file = await analyzeRepositoryBugHistoryFile(
      owner,
      repo,
      path,
      getBugHistoryOptions(request.query),
    )
    if (!file) {
      response.status(404).json({ error: 'No bug-history metrics were found for this file.' })
      return
    }
    response.json(file)
    return
  }

  if (!Object.hasOwn(resources, resource)) {
    response.status(404).json({ error: 'Select a valid bug-history analysis resource.' })
    return
  }

  let payload = resources[resource]
  if (resource === 'files') {
    const search = typeof request.query.search === 'string'
      ? request.query.search.trim().toLowerCase()
      : ''
    const directory = typeof request.query.directory === 'string'
      ? request.query.directory
      : ''
    const riskLevel = typeof request.query.riskLevel === 'string'
      ? request.query.riskLevel
      : ''
    const evidence = typeof request.query.evidence === 'string'
      ? request.query.evidence
      : ''
    const sortBy = [
      'bugFixCount', 'confirmedFixCount', 'probableFixCount',
      'bugChurn', 'lastBugFix', 'riskScore',
    ].includes(request.query.sortBy)
      ? request.query.sortBy
      : 'riskScore'

    payload = [...payload].filter((file) => {
      const fileDirectory = file.path.includes('/')
        ? file.path.slice(0, file.path.lastIndexOf('/'))
        : '(root)'
      const matchesSearch = !search
        || file.path.toLowerCase().includes(search)
        || file.path.split('/').at(-1).toLowerCase().includes(search)
      const matchesDirectory = !directory || fileDirectory === directory
      const matchesRisk = !riskLevel || file.riskLevel === riskLevel
      const matchesEvidence = !evidence
        || evidence === 'confirmed' && file.confirmedFixCount > 0
        || evidence === 'probable' && file.probableFixCount > 0
        || evidence === 'unverified' && file.unverifiedFixCount > 0
      return matchesSearch && matchesDirectory && matchesRisk && matchesEvidence
    })
    const sortDirection = request.query.direction === 'asc' ? 1 : -1
    payload.sort((first, second) => {
      let comparison
      if (sortBy === 'lastBugFix') {
        comparison = Date.parse(first.lastBugFix || 0) - Date.parse(second.lastBugFix || 0)
      } else {
        comparison = (first[sortBy] || 0) - (second[sortBy] || 0)
      }
      return comparison * sortDirection || first.path.localeCompare(second.path)
    })

    const page = Number(request.query.page)
    const pageSize = Number(request.query.pageSize)
    const safePage = Number.isInteger(page) && page > 0 ? page : 1
    const safePageSize = Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 100
      ? pageSize
      : 25
    const start = (safePage - 1) * safePageSize
    payload = {
      files: payload.slice(start, start + safePageSize),
      total: payload.length,
      page: safePage,
      pageSize: safePageSize,
    }
  }

  response.json(payload)
}

