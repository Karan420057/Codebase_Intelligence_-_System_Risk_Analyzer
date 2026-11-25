import Repository from '../models/Repository.js'
import RepositoryAnalysis from '../models/RepositoryAnalysis.js'
import { analyzeRepositoryDependencies } from './repositoryDependencyAnalysis.js'
import {
  buildDependencyRiskReport,
  getConfiguredDependencyRiskConfig,
} from './repositoryDependencyRiskAnalysis.js'
import { analyzeRepositoryComplexity } from './repositoryComplexityAnalysis.js'
import { analyzeRepositoryChurnSnapshot } from './repositoryChurnAnalysis.js'
import { analyzeRepositoryDeveloperConcentration } from './repositoryDeveloperConcentrationAnalysis.js'
import { analyzeRepositoryFileSize } from './repositoryFileSizeAnalysis.js'
import { analyzeRepositoryBugHistory } from './repositoryBugHistoryAnalysis.js'
import { fetchGithubBugMetadata } from './github.js'

function getRiskScores(results) {
  const scores = {
    dependency: results.dependencyRisk?.risk?.score ?? null,
    complexity: Number.isFinite(results.complexity?.summary?.complexityScore)
      ? 100 - results.complexity.summary.complexityScore
      : null,
    developerConcentration: results.developerConcentration?.risk?.score ?? null,
    fileSize: results.fileSize?.summary?.fileSizeRiskScore ?? null,
    bugHistory: results.bugHistory?.summary?.dataInsufficient
      ? null
      : results.bugHistory?.summary?.bugHistoryRiskScore ?? null,
  }
  const availableScores = Object.values(scores).filter(Number.isFinite)
  scores.overall = availableScores.length
    ? Math.round(availableScores.reduce((total, score) => total + score, 0) / availableScores.length)
    : null
  return scores
}

async function analyzeRepository(repository, repositoryData) {
  const { owner, name: repo } = repository
  const dependency = await analyzeRepositoryDependencies(owner, repo, undefined, repositoryData)
  const dependencyRisk = buildDependencyRiskReport(
    dependency,
    getConfiguredDependencyRiskConfig(),
  )

  const [
    complexity,
    churn,
    developerConcentration,
    fileSize,
    bugHistory,
    issuesAndPulls,
  ] = await Promise.all([
    analyzeRepositoryComplexity(owner, repo, repositoryData),
    analyzeRepositoryChurnSnapshot(owner, repo, { period: '30' }),
    analyzeRepositoryDeveloperConcentration(owner, repo, { period: 'all' }),
    analyzeRepositoryFileSize(owner, repo, repositoryData),
    analyzeRepositoryBugHistory(owner, repo, { period: '365' }),
    fetchGithubBugMetadata(owner, repo, {
      issuesEtag: repository.issueEtag,
      pullsEtag: repository.pullRequestEtag,
      previousIssues: repository.issueData?.issues || [],
      previousPulls: repository.issueData?.pulls || [],
    }),
  ])

  return {
    repository: repositoryData,
    dependency,
    dependencyRisk,
    complexity,
    churn,
    developerConcentration,
    fileSize,
    bugHistory,
    issuesAndPulls,
  }
}

export function createRepositoryAnalysisCoordinator({
  RepositoryModel,
  RepositoryAnalysisModel,
  analyze,
}) {
  const inFlightAnalyses = new Map()

  async function runAnalysis(repository, commitSha, defaultBranch, repositoryData) {
    const key = `${repository._id}:${commitSha}`
    try {
      const results = await analyze(repository, repositoryData)
      const analyzedAt = new Date()
      const analysis = await RepositoryAnalysisModel.findOneAndUpdate(
        { repositoryId: repository._id, commitSha },
        {
          $setOnInsert: {
            repositoryId: repository._id,
            userId: repository.userId,
            commitSha,
            defaultBranch,
            status: 'complete',
            analyzedAt,
            riskScores: getRiskScores(results),
            results,
          },
        },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
      )

      await RepositoryModel.updateOne(
        { _id: repository._id, latestCommitSha: commitSha },
        {
          $set: {
            activeAnalysisId: analysis._id,
            lastAnalyzedCommitSha: commitSha,
            analysisStatus: 'ready',
            analysisError: '',
            analysisJobCommitSha: null,
            analysisStartedAt: null,
            issueData: {
              issues: results.issuesAndPulls.issues,
              pulls: results.issuesAndPulls.pulls,
              unavailable: results.issuesAndPulls.unavailable || false,
            },
            issueEtag: results.issuesAndPulls.issuesEtag,
            pullRequestEtag: results.issuesAndPulls.pullsEtag,
            issueDataUpdatedAt: analyzedAt,
          },
        },
      )
    } catch (error) {
      console.error(`Repository analysis failed for ${repository.fullName}@${commitSha}:`, error.message)
      await RepositoryModel.updateOne(
        {
          _id: repository._id,
          latestCommitSha: commitSha,
          analysisJobCommitSha: commitSha,
        },
        {
          $set: {
            analysisStatus: 'failed',
            analysisError: error.message || 'Repository analysis failed.',
          },
          $unset: { analysisJobCommitSha: 1 },
        },
      )
    } finally {
      inFlightAnalyses.delete(key)
    }
  }

  async function queueRepositoryAnalysis(repository, commitSha, defaultBranch, repositoryData) {
    const existing = await RepositoryAnalysisModel.findOne({
      repositoryId: repository._id,
      commitSha,
      status: 'complete',
    }).lean()
    if (existing) {
      await RepositoryModel.updateOne(
        { _id: repository._id, latestCommitSha: commitSha },
        {
          $set: {
            activeAnalysisId: existing._id,
            lastAnalyzedCommitSha: commitSha,
            analysisStatus: 'ready',
            analysisError: '',
            analysisJobCommitSha: null,
            analysisStartedAt: null,
          },
        },
      )
      return { status: 'ready', analysis: existing }
    }

    const key = `${repository._id}:${commitSha}`
    if (inFlightAnalyses.has(key)) return { status: 'running' }

    const runningJobIsStale = new Date(Date.now() - 30 * 60 * 1000)
    const locked = await RepositoryModel.findOneAndUpdate(
      {
        _id: repository._id,
        $or: [
          { analysisStatus: { $ne: 'running' } },
          { analysisStartedAt: { $lt: runningJobIsStale } },
          { analysisJobCommitSha: { $ne: commitSha } },
        ],
      },
      {
        $set: {
          analysisStatus: 'running',
          analysisJobCommitSha: commitSha,
          analysisStartedAt: new Date(),
          analysisError: '',
        },
      },
      { new: true },
    ).lean()

    if (!locked) return { status: repository.analysisStatus || 'running' }

    const job = new Promise((resolve) => {
      setImmediate(() => resolve(runAnalysis(locked, commitSha, defaultBranch, repositoryData)))
    })
    inFlightAnalyses.set(key, job)
    job.catch((error) => {
      console.error(`Unable to finalize repository analysis job ${key}:`, error.message)
    })
    return { status: 'running' }
  }

  async function getActiveRepositoryAnalysis(repository) {
    if (!repository.activeAnalysisId) return null
    return RepositoryAnalysisModel.findOne({
      _id: repository.activeAnalysisId,
      repositoryId: repository._id,
      status: 'complete',
    }).lean()
  }

  async function waitForRepositoryAnalysis(repositoryId, commitSha, timeoutMs = 180000) {
    const key = `${repositoryId}:${commitSha}`
    const activeJob = inFlightAnalyses.get(key)
    if (activeJob) await activeJob

    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const repository = await RepositoryModel.findById(repositoryId).lean()
      if (!repository) return null
      const analysis = await getActiveRepositoryAnalysis(repository)
      if (analysis?.commitSha === commitSha) return analysis
      if (repository.analysisStatus !== 'running') return null
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    return null
  }

  return {
    queueRepositoryAnalysis,
    getActiveRepositoryAnalysis,
    waitForRepositoryAnalysis,
  }
}

const coordinator = createRepositoryAnalysisCoordinator({
  RepositoryModel: Repository,
  RepositoryAnalysisModel: RepositoryAnalysis,
  analyze: analyzeRepository,
})

export const queueRepositoryAnalysis = coordinator.queueRepositoryAnalysis
export const getActiveRepositoryAnalysis = coordinator.getActiveRepositoryAnalysis
export const waitForRepositoryAnalysis = coordinator.waitForRepositoryAnalysis

export async function recoverInterruptedRepositoryAnalyses() {
  await Repository.updateMany(
    { analysisStatus: 'running' },
    {
      $set: {
        analysisStatus: 'idle',
        analysisError: 'The previous analysis job was interrupted by a server restart.',
      },
      $unset: {
        analysisJobCommitSha: 1,
        analysisStartedAt: 1,
      },
    },
  )
}

export function getRepositoryAnalysisRiskScores(results) {
  return getRiskScores(results)
}

