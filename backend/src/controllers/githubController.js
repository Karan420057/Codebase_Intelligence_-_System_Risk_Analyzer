import Repository from '../models/Repository.js'
import { analyzeCode, CodeAnalysisError } from '../services/codeAnalysis.js'
import { analyzeRepositoryDependencies } from '../services/repositoryDependencyAnalysis.js'
import {
  getRepositoryDependencyReport,
  getRepositoryDependencyRisk,
} from '../services/repositoryDependencyRiskAnalysis.js'
import { analyzeRepositoryComplexity } from '../services/repositoryComplexityAnalysis.js'
import {
  analyzeRepositoryChurn,
  analyzeRepositoryFileChurn,
} from '../services/repositoryChurnAnalysis.js'
import {
  analyzeRepositoryDeveloperConcentration,
  getRepositoryDeveloperConcentrationRisk as getDeveloperConcentrationRisk,
} from '../services/repositoryDeveloperConcentrationAnalysis.js'
import { fetchGithubCommits, fetchGithubFile, fetchGithubRepository, isGithubName } from '../services/github.js'

function validateRepositoryName(owner, repo, response) {
  if (!isGithubName(owner) || !isGithubName(repo)) {
    response.status(400).json({ error: 'Enter a valid GitHub owner and repository name.' })
    return false
  }
  return true
}

export async function getRepository(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  const result = await fetchGithubRepository(owner, repo)
  await Repository.findOneAndUpdate(
    { userId: request.user.id, githubId: result.repository.id },
    {
      $set: {
        owner: result.repository.owner.login,
        name: result.repository.name,
        fullName: result.repository.fullName,
        url: result.repository.url,
        description: result.repository.description || '',
        private: result.repository.private,
        defaultBranch: result.repository.defaultBranch,
        language: result.repository.language,
        stars: result.repository.stars,
        contributorCount: result.repository.contributorCount,
        forks: result.repository.forks,
        watchers: result.repository.watchers,
        openIssues: result.repository.openIssues,
        size: result.repository.size,
        pushedAt: result.repository.pushedAt,
        topics: result.repository.topics,
      },
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  )
  response.json(result)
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

  response.json(await getRepositoryDependencyRisk(owner, repo))
}

export async function getRepositoryDependencyAnalysisDetail(request, response) {
  const { owner, repo } = request.params
  if (!validateRepositoryName(owner, repo, response)) return

  response.json(await getRepositoryDependencyReport(owner, repo))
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

  response.json(await getDeveloperConcentrationRisk(
    owner,
    repo,
    getDeveloperConcentrationOptions(request.query),
  ))
}

