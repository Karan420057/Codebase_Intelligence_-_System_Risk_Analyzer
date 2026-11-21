import assert from 'node:assert/strict'
import test from 'node:test'
import {
  analyzeRepositoryChurn,
  analyzeRepositoryFileChurn,
  churnAnalysisInternals,
  clearChurnAnalysisCache,
  resolveChurnPeriod,
} from './repositoryChurnAnalysis.js'

const period = {
  period: '7',
  startDate: '2026-01-01',
  endDate: '2026-01-07',
  since: '2026-01-01T00:00:00.000Z',
  until: '2026-01-07T23:59:59.999Z',
  periodDays: 7,
}

function commit(sha, date, login, name, files, parents = [{}]) {
  return {
    sha,
    parents,
    author: login ? { login } : null,
    html_url: `https://github.com/example/project/commit/${sha}`,
    commit: {
      author: {
        date,
        name,
        email: name === 'Unknown author'
          ? ''
          : `${name.toLowerCase().replaceAll(' ', '.')}@example.com`,
      },
      message: `commit ${sha}`,
    },
    files,
  }
}

test('resolves default, preset, and custom inclusive date ranges', () => {
  const now = new Date('2026-01-30T12:00:00.000Z')
  assert.equal(resolveChurnPeriod({}, now).periodDays, 30)
  assert.equal(resolveChurnPeriod({ period: '7' }, now).startDate, '2026-01-24')

  const custom = resolveChurnPeriod({
    period: 'custom',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
  })
  assert.equal(custom.periodDays, 10)
  assert.equal(custom.until, '2026-01-10T23:59:59.999Z')
  assert.throws(
    () => resolveChurnPeriod({ period: 'custom', startDate: '2026-02-01', endDate: '2026-01-01' }),
    /valid startDate and endDate/,
  )
})

test('aggregates unique per-file modifications, line counts, authors, trends, directories, and score', () => {
  const commits = [
    commit('aaaaaaa', '2026-01-02T10:00:00.000Z', 'dev-a', 'Dev A', [
      { filename: 'src/auth.js', additions: 8, deletions: 2, status: 'modified', patch: '@@' },
      { filename: 'src/auth.js', additions: 8, deletions: 2, status: 'modified', patch: '@@' },
      { filename: 'src/new.js', additions: 12, deletions: 0, status: 'added', patch: '@@' },
      { filename: 'image.png', additions: 0, deletions: 0, status: 'modified' },
    ]),
    commit('bbbbbbb', '2026-01-03T11:00:00.000Z', 'dev-a', 'Dev A', [
      { filename: 'src/auth.js', additions: 1, deletions: 4, status: 'modified', patch: '@@' },
    ]),
    commit('ccccccc', '2026-01-04T11:00:00.000Z', 'dev-b', 'Dev B', [
      { filename: 'src/auth-v2.js', previous_filename: 'src/auth.js', additions: 6, deletions: 3, status: 'renamed', patch: '@@' },
      { filename: 'src/removed.js', additions: 0, deletions: 5, status: 'removed', patch: '@@' },
    ]),
    commit('ddddddd', '2026-01-04T12:00:00.000Z', 'dev-c', 'Dev C', [
      { filename: 'src/auth.js', additions: 100, deletions: 100, status: 'modified', patch: '@@' },
    ], [{ sha: 'parent-a' }, { sha: 'parent-b' }]),
  ]

  const result = churnAnalysisInternals.buildChurnReport({
    commits,
    trackedPaths: ['src/auth.js', 'src/new.js', 'src/auth-v2.js', 'src/unchanged.js', 'package-lock.json'],
    period,
  })

  assert.equal(result.summary.totalCommits, 3)
  assert.equal(result.summary.mergeCommitsExcluded, 1)
  assert.equal(result.summary.totalFilesModified, 5)
  assert.equal(result.summary.totalLinesAdded, 27)
  assert.equal(result.summary.totalLinesDeleted, 14)
  assert.equal(result.summary.totalLinesChanged, 41)
  assert.equal(result.summary.averageModificationsPerFile, 1.2)
  assert.equal(result.summary.codeChurnScore, 75)

  const auth = result.files.find((file) => file.path === 'src/auth.js')
  assert.equal(auth.modificationCount, 2)
  assert.equal(auth.linesAdded, 9)
  assert.equal(auth.linesDeleted, 6)
  assert.equal(auth.churnRate, 0.29)
  assert.equal(auth.contributorCount, 1)

  const renamed = result.files.find((file) => file.path === 'src/auth-v2.js')
  assert.deepEqual(renamed.previousPaths, ['src/auth.js'])
  assert.equal(result.contributors.length, 2)
  assert.equal(result.trends[0].commits, 1)
  assert.equal(result.directories.find((item) => item.directory === 'src').modifications, 5)
})

test('filters generated and lock files by default and counts binary changes without line churn', () => {
  const result = churnAnalysisInternals.buildChurnReport({
    commits: [
      commit('eeeeeee', '2026-01-02T10:00:00.000Z', null, 'Unknown author', [
        { filename: 'dist/app.js', additions: 10, deletions: 1, patch: '@@' },
        { filename: 'package-lock.json', additions: 2, deletions: 0, patch: '@@' },
        { filename: 'assets/image.png', additions: 0, deletions: 0 },
      ]),
    ],
    trackedPaths: ['dist/app.js', 'package-lock.json', 'assets/image.png'],
    period,
  })

  assert.deepEqual(result.files.map((file) => file.path), ['assets/image.png'])
  assert.equal(result.summary.totalFilesModified, 1)
  assert.equal(result.summary.totalLinesChanged, 0)
  assert.equal(result.files[0].contributorCount, 0)
  assert.equal(result.files[0].recentCommits[0].binary, true)
})

test('supports explicit inclusion of generated files and lockfiles', () => {
  const result = churnAnalysisInternals.buildChurnReport({
    commits: [
      commit('fffffff', '2026-01-02T10:00:00.000Z', 'dev', 'Dev', [
        { filename: 'dist/app.js', additions: 5, deletions: 0, patch: '@@' },
        { filename: 'yarn.lock', additions: 1, deletions: 0, patch: '@@' },
      ]),
    ],
    trackedPaths: ['dist/app.js', 'yarn.lock'],
    period,
    includeGenerated: true,
    includeLockfiles: true,
  })
  assert.equal(result.summary.totalFilesModified, 2)
  assert.equal(result.summary.codeChurnScore, 100)
})

test('handles empty repositories without producing invalid metrics', () => {
  const result = churnAnalysisInternals.buildChurnReport({
    commits: [],
    trackedPaths: [],
    period,
  })
  assert.equal(result.summary.totalCommits, 0)
  assert.equal(result.summary.codeChurnScore, 0)
  assert.equal(result.summary.averageModificationsPerFile, 0)
  assert.equal(result.files.length, 0)
  assert.equal(result.trends.length, 0)
})

test('marks capped Git history as incomplete', () => {
  const commits = Array.from({ length: 1000 }, (_, index) =>
    commit(
      index.toString(16).padStart(7, '0'),
      '2026-01-02T10:00:00.000Z',
      'dev',
      'Dev',
      [{ filename: 'src/index.js', additions: 1, deletions: 0, patch: '@@' }],
    ),
  )
  const result = churnAnalysisInternals.buildChurnReport({
    commits,
    trackedPaths: ['src/index.js'],
    period,
  })
  assert.equal(result.summary.historyTruncated, true)
  assert.equal(result.summary.totalCommits, 1000)
})

test('deduplicates email case and filters renamed file history by its previous path', () => {
  const first = commit('1111111', '2026-01-02T10:00:00.000Z', null, 'Alex Example', [
    { filename: 'src/new.js', previous_filename: 'src/old.js', additions: 2, deletions: 1, status: 'renamed', patch: '@@' },
  ])
  const second = commit('2222222', '2026-01-03T10:00:00.000Z', null, 'Alex Example', [
    { filename: 'src/new.js', additions: 1, deletions: 0, patch: '@@' },
  ])
  first.commit.author.email = 'ALEX@example.com'
  second.commit.author.email = 'alex@example.com'

  const report = churnAnalysisInternals.buildChurnReport({
    commits: [first, second],
    trackedPaths: ['src/new.js', 'src/other.js'],
    period,
  })
  const filtered = churnAnalysisInternals.filterReport(report, 'src/old.js', null)

  assert.equal(filtered.files.length, 1)
  assert.equal(filtered.files[0].path, 'src/new.js')
  assert.deepEqual(filtered.files[0].previousPaths, ['src/old.js'])
  assert.equal(filtered.summary.codeChurnScore, 100)
  assert.equal(filtered.summary.totalCommits, 2)
  assert.equal(filtered.files[0].contributorCount, 1)
  assert.equal(filtered.files[0].recentCommits[0].message, 'commit 2222222')
})

test('extracts repository history through batched GitHub commit endpoints', async () => {
  const originalFetch = globalThis.fetch
  const currentDate = new Date().toISOString().slice(0, 10)
  const commitDate = `${currentDate}T12:00:00.000Z`
  const todayPeriod = resolveChurnPeriod({
    period: 'custom',
    startDate: currentDate,
    endDate: currentDate,
  })

  globalThis.fetch = async (input) => {
    const url = new URL(input)
    let payload
    if (url.pathname === '/repos/org/project') {
      payload = { default_branch: 'main' }
    } else if (url.pathname === '/repos/org/project/branches/main') {
      payload = {
        commit: {
          sha: 'head-sha',
          commit: { tree: { sha: 'tree-sha' } },
        },
      }
    } else if (url.pathname === '/repos/org/project/git/trees/tree-sha') {
      payload = { tree: [{ type: 'blob', path: 'src/index.js' }], truncated: false }
    } else if (url.pathname === '/repos/org/project/commits') {
      payload = [{
        sha: 'commit-sha',
        parents: [{ sha: 'parent-sha' }],
        author: { login: 'contributor' },
        commit: {
          author: { date: commitDate, name: 'Contributor', email: 'person@example.com' },
          committer: { date: commitDate },
          message: 'Update source',
        },
        html_url: 'https://github.com/org/project/commit/commit-sha',
      }]
    } else if (url.pathname === '/repos/org/project/commits/commit-sha') {
      payload = {
        files: [{
          filename: 'src/index.js',
          status: 'modified',
          additions: 3,
          deletions: 1,
          patch: '@@',
        }],
      }
    } else {
      throw new Error(`Unexpected GitHub request: ${url.pathname}`)
    }

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  clearChurnAnalysisCache()
  try {
    const result = await analyzeRepositoryChurn('org', 'project', {
      period: 'custom',
      startDate: todayPeriod.startDate,
      endDate: todayPeriod.endDate,
    })
    assert.equal(result.summary.totalCommits, 1)
    assert.equal(result.summary.totalLinesAdded, 3)
    assert.equal(result.summary.totalLinesDeleted, 1)
    assert.equal(result.summary.codeChurnScore, 100)
    assert.equal('recentCommits' in result.files[0], false)

    const fileHistory = await analyzeRepositoryFileChurn('org', 'project', {
      period: 'custom',
      startDate: todayPeriod.startDate,
      endDate: todayPeriod.endDate,
      path: 'src/index.js',
    })
    assert.equal(fileHistory.file.recentCommits[0].sha, 'commit-sha')
  } finally {
    clearChurnAnalysisCache()
    globalThis.fetch = originalFetch
  }
})
