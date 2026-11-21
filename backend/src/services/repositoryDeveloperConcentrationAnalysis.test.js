import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDeveloperConcentrationReport,
  resolveDeveloperPeriod,
} from './repositoryDeveloperConcentrationAnalysis.js'

function commit(sha, name, email, date, files, login) {
  return {
    sha,
    author: login ? { login } : null,
    commit: {
      author: { name, email, date },
      message: sha,
    },
    parents: [{}],
    files: files.map(([filename, additions, deletions]) => ({
      filename,
      additions,
      deletions,
    })),
  }
}

test('calculates a one-owner repository with critical concentration metrics', () => {
  const period = resolveDeveloperPeriod({ period: 'all' })
  const report = buildDeveloperConcentrationReport({
    repository: 'org/project',
    commits: [
      commit('a', 'Alice', 'alice@example.com', '2025-01-01', [['src/app.js', 80, 20]], 'alice'),
    ],
    trackedPaths: ['src/app.js'],
    period,
  })

  assert.equal(report.files[0].hhi, 1)
  assert.equal(report.files[0].effectiveContributors, 1)
  assert.equal(report.files[0].primaryOwner.name, 'Alice')
  assert.equal(report.summary.singleDeveloperOwnedFiles, 1)
  assert.equal(report.summary.averageHhi, 1)
})

test('normalizes GitHub login and email variants by contributor name and calculates HHI for equal owners', () => {
  const period = resolveDeveloperPeriod({ period: 'all' })
  const report = buildDeveloperConcentrationReport({
    repository: 'org/project',
    commits: [
      commit('a', 'Alice', 'alice.one@example.com', '2025-01-01', [['src/app.js', 50, 0]], 'alice'),
      commit('b', 'Alice', 'alice.two@example.com', '2025-01-02', [['src/app.js', 0, 50]]),
      commit('c', 'Bob', 'bob@example.com', '2025-01-03', [['src/app.js', 50, 50]], 'bob'),
    ],
    trackedPaths: ['src/app.js'],
    period,
  })

  assert.equal(report.files[0].contributorCount, 2)
  assert.equal(report.files[0].hhi, 0.5)
  assert.equal(report.files[0].effectiveContributors, 2)
  assert.equal(report.contributors.find((item) => item.name === 'Alice').commits, 2)
})

test('supports shared ownership and separate no-history files', () => {
  const period = resolveDeveloperPeriod({ period: 'all' })
  const report = buildDeveloperConcentrationReport({
    repository: 'org/project',
    commits: [
      commit('a', 'Alice', 'alice@example.com', '2025-01-01', [['a.js', 50, 0]], 'alice'),
      commit('b', 'Bob', 'bob@example.com', '2025-01-01', [['a.js', 50, 0]], 'bob'),
    ],
    trackedPaths: ['a.js', 'README.md'],
    period,
  })

  assert.equal(report.files[0].hhi, 0.5)
  assert.equal(report.files[0].sharedOwnership, true)
  assert.equal(report.summary.trackedFilesWithNoHistory, 1)
})

test('resolves supported periods and rejects invalid custom ranges', () => {
  assert.equal(resolveDeveloperPeriod({ period: '365' }).period, '365')
  assert.equal(resolveDeveloperPeriod({ period: 'all' }).period, 'all')
  assert.throws(
    () => resolveDeveloperPeriod({ period: 'custom', startDate: '2025-02-02', endDate: '2025-02-01' }),
    /valid startDate and endDate/,
  )
})
