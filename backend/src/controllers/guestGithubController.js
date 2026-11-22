import { isGithubName, fetchGithubRepository } from '../services/github.js'
import { analyzeRepositoryDependencies } from '../services/repositoryDependencyAnalysis.js'

export async function analyzeGuestRepository(request, response) {
  const { owner, repo } = request.params

  if (!isGithubName(owner) || !isGithubName(repo)) {
    return response.status(400).json({
      error: 'Enter a valid GitHub owner and repository name.',
    })
  }

  const repository = await fetchGithubRepository(owner, repo)

  if (repository.repository.private) {
    return response.status(403).json({
      error: 'Guest mode supports public repositories only. Sign in to access an authorized private repository.',
    })
  }

  const result = await analyzeRepositoryDependencies(
    owner,
    repo,
    undefined,
    repository,
  )

  return response.json({
    repository: result.repository,
    branch: result.branch,
    languages: result.languages,
    summary: result.summary,

    files: (result.files || []).slice(0, 8).map((file) => ({
      path: file.path,
      riskScore: file.riskScore ?? null,
      riskLevel: file.riskLevel ?? null,
      linesOfCode: file.linesOfCode ?? 0,
      nodeCount: file.nodeCount ?? 0,
      functionCount: file.functionCount ?? 0,
      classCount: file.classCount ?? 0,
      importCount: file.importCount ?? 0,
      callCount: file.callCount ?? 0,
      structure: file.structure ?? null,
    })),

    externalImports: (result.externalImports || []).slice(0, 8),
    unresolvedImports: (result.unresolvedImports || []).slice(0, 8),
    cycles: (result.cycles || []).slice(0, 8),

    traversals: result.traversals || {
      startFile: null,
      dfs: [],
      bfs: [],
      bfsDistances: {},
    },

    fileErrors: (result.fileErrors || []).slice(0, 8),
  })
}
