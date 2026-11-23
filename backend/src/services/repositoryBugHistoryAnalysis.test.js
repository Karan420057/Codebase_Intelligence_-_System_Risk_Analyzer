import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bugHistoryAnalysisInternals,
  classifyBugCommit,
  resolveBugHistoryPeriod,
} from './repositoryBugHistoryAnalysis.js'

test('classifies probable and unverified bug commit messages separately', () => {
  assert.equal(classifyBugCommit('Fix authentication bug').classification, 'probable')
  assert.equal(classifyBugCommit('Fix code formatting').classification, 'unverified')
  assert.equal(classifyBugCommit('Update documentation').classification, 'unrelated')
})

test('bug commit linked to a bug-labeled issue is confirmed', () => {
  const result = classifyBugCommit('Fix #42 login validation', {
    issues: [{ number: 42, labels: [{ name: 'bug' }] }],
    pulls: [],
  })
  assert.equal(result.classification, 'confirmed')
})

test('resolves bug history periods and rejects invalid custom ranges', () => {
  const now = new Date('2026-11-23T12:00:00.000Z')
  assert.equal(resolveBugHistoryPeriod({ period: '90' }, now).periodDays, 90)
  assert.equal(resolveBugHistoryPeriod({ period: 'all' }, now).since, null)
  assert.throws(
    () => resolveBugHistoryPeriod({
      period: 'custom',
      startDate: '2026-11-20',
      endDate: '2026-11-10',
    }),
    /valid startDate/,
  )
})

test('builds file bug metrics, deduplicates commits, and sums bug churn', () => {
  const period = resolveBugHistoryPeriod({ period: 'all' }, new Date('2026-11-23T12:00:00.000Z'))
  const commits = [
    {
      sha: 'aaaaaaa',
      html_url: 'https://example.com/commit/aaaaaaa',
      commit: { committer: { date: '2026-10-01T10:00:00.000Z' }, message: 'Fix authentication bug' },
      files: [{ filename: 'src/auth.js', additions: 8, deletions: 2, status: 'modified' }],
    },
    {
      sha: 'aaaaaaa',
      html_url: 'https://example.com/commit/aaaaaaa',
      commit: { committer: { date: '2026-10-01T10:00:00.000Z' }, message: 'Fix authentication bug' },
      files: [{ filename: 'src/auth.js', additions: 8, deletions: 2, status: 'modified' }],
    },
    {
      sha: 'bbbbbbb',
      html_url: 'https://example.com/commit/bbbbbbb',
      commit: { committer: { date: '2026-11-01T10:00:00.000Z' }, message: 'Resolve login regression' },
      files: [{ filename: 'src/auth.js', additions: 5, deletions: 3, status: 'modified' }],
    },
  ]
  const report = bugHistoryAnalysisInternals.buildReport(
    commits,
    ['src/auth.js', 'src/unchanged.js'],
    period,
    false,
  )
  const auth = report.files.find((file) => file.path === 'src/auth.js')
  assert.equal(auth.bugFixCount, 2)
  assert.equal(auth.bugChurn, 18)
  assert.equal(auth.probableFixCount, 2)
  assert.equal(auth.repeatedBugFixes, false)
  assert.equal(report.summary.totalBugRelatedCommits, 2)
})
