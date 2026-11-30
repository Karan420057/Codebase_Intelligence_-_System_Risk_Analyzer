import Repository from '../models/Repository.js'
import { fetchGithubRepository, isGithubName } from '../services/github.js'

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
        languageBytes: result.languages,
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

export async function listRepositories(request, response) {
  const repositories = await Repository.find({ userId: request.user.id })
    .sort({ updatedAt: -1 })
    .select('githubId owner name fullName url description private defaultBranch language stars contributorCount forks watchers openIssues size pushedAt topics updatedAt')
    .lean()

  response.json({
    repositories: repositories.map((repository) => ({
      id: repository.githubId,
      owner: repository.owner,
      name: repository.name,
      fullName: repository.fullName,
      url: repository.url,
      description: repository.description,
      private: repository.private,
      defaultBranch: repository.defaultBranch,
      language: repository.language,
      stars: repository.stars,
      contributorCount: repository.contributorCount,
      forks: repository.forks,
      watchers: repository.watchers,
      openIssues: repository.openIssues,
      size: repository.size,
      pushedAt: repository.pushedAt,
      topics: repository.topics,
      savedAt: repository.updatedAt,
    })),
  })
}
