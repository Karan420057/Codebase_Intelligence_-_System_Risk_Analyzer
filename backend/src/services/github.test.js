import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchGithubRepositoryHead, GithubApiError } from './github.js'

test('validates a repository head with conditional GitHub requests', async () => {
  const originalFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return new Response(null, {
      status: 304,
      headers: { etag: requests.length === 1 ? '"repo-etag"' : '"branch-etag"' },
    })
  }

  try {
    const head = await fetchGithubRepositoryHead('owner', 'repo', {
      branch: 'main',
      headSha: 'cached-sha',
      repositoryEtag: '"repo-etag"',
      branchEtag: '"branch-etag"',
    })
    assert.equal(head.defaultBranch, 'main')
    assert.equal(head.headSha, 'cached-sha')
    assert.equal(requests.length, 2)
    assert.equal(requests[0].options.headers['If-None-Match'], '"repo-etag"')
    assert.equal(requests[1].options.headers['If-None-Match'], '"branch-etag"')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('surfaces GitHub rate-limit responses without treating them as unchanged', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(
    JSON.stringify({ message: 'API rate limit exceeded' }),
    {
      status: 403,
      headers: {
        'content-type': 'application/json',
        'x-ratelimit-remaining': '0',
      },
    },
  )

  try {
    await assert.rejects(
      fetchGithubRepositoryHead('owner', 'repo'),
      (error) => error instanceof GithubApiError && error.status === 429,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
