import assert from 'node:assert/strict'
import test from 'node:test'
import { createRepositoryAnalysisCoordinator } from './repositoryAnalysis.js'

function createModels(repository) {
  const analyses = new Map()
  const RepositoryModel = {
    findOneAndUpdate(filter, update) {
      const currentJobDiffers = repository.analysisJobCommitSha !== filter.$or[2].analysisJobCommitSha.$ne
      const eligible = repository.analysisStatus !== 'running'
        || repository.analysisStartedAt < filter.$or[1].analysisStartedAt.$lt
        || currentJobDiffers
      if (!eligible) return { lean: async () => null }
      Object.assign(repository, update.$set)
      return { lean: async () => ({ ...repository }) }
    },
    async updateOne(filter, update) {
      const matches = repository._id === filter._id
        && (!filter.latestCommitSha || repository.latestCommitSha === filter.latestCommitSha)
        && (!filter.analysisJobCommitSha
          || repository.analysisJobCommitSha === filter.analysisJobCommitSha)
      if (matches) {
        Object.assign(repository, update.$set || {})
        for (const key of Object.keys(update.$unset || {})) delete repository[key]
      }
    },
    findById: () => ({ lean: async () => ({ ...repository }) }),
  }
  const RepositoryAnalysisModel = {
    findOne(filter) {
      return {
        lean: async () => {
          if (filter._id) {
            return [...analyses.values()].find((analysis) => analysis._id === filter._id) || null
          }
          return analyses.get(filter.commitSha) || null
        },
      }
    },
    async findOneAndUpdate(filter, update) {
      if (!analyses.has(filter.commitSha)) {
        analyses.set(filter.commitSha, {
          _id: `analysis-${filter.commitSha}`,
          ...update.$setOnInsert,
        })
      }
      return analyses.get(filter.commitSha)
    },
  }
  return { RepositoryModel, RepositoryAnalysisModel }
}

function createRepository() {
  return {
    _id: 'repository-1',
    userId: 'user-1',
    owner: 'owner',
    name: 'repo',
    fullName: 'owner/repo',
    latestCommitSha: 'new-commit',
    lastAnalyzedCommitSha: 'old-commit',
    activeAnalysisId: 'analysis-old',
    analysisStatus: 'ready',
  }
}

test('deduplicates jobs for the same repository commit and activates successful results', async () => {
  const repository = createRepository()
  const models = createModels(repository)
  let analyzeCount = 0
  const coordinator = createRepositoryAnalysisCoordinator({
    ...models,
    analyze: async () => {
      analyzeCount += 1
      await new Promise((resolve) => setTimeout(resolve, 5))
      return { issuesAndPulls: { issues: [], pulls: [] } }
    },
  })

  const jobs = await Promise.all([
    coordinator.queueRepositoryAnalysis(repository, 'new-commit', 'main', {}),
    coordinator.queueRepositoryAnalysis(repository, 'new-commit', 'main', {}),
  ])
  assert.deepEqual(jobs.map((job) => job.status), ['running', 'running'])

  const analysis = await coordinator.waitForRepositoryAnalysis('repository-1', 'new-commit')
  assert.equal(analyzeCount, 1)
  assert.equal(analysis.commitSha, 'new-commit')
  assert.equal(analysis.status, 'complete')
  assert.ok(analysis.analyzedAt instanceof Date)
  assert.equal(repository.activeAnalysisId, analysis._id)
  assert.equal(repository.lastAnalyzedCommitSha, 'new-commit')
  assert.equal(repository.analysisStatus, 'ready')
})

test('failed reanalysis leaves the previous successful analysis active', async () => {
  const repository = createRepository()
  const models = createModels(repository)
  const coordinator = createRepositoryAnalysisCoordinator({
    ...models,
    analyze: async () => {
      throw new Error('GitHub rate limit reached')
    },
  })

  const originalError = console.error
  console.error = () => {}
  let analysis
  try {
    await coordinator.queueRepositoryAnalysis(repository, 'new-commit', 'main', {})
    analysis = await coordinator.waitForRepositoryAnalysis('repository-1', 'new-commit')
  } finally {
    console.error = originalError
  }
  assert.equal(analysis, null)
  assert.equal(repository.activeAnalysisId, 'analysis-old')
  assert.equal(repository.lastAnalyzedCommitSha, 'old-commit')
  assert.equal(repository.analysisStatus, 'failed')
})
