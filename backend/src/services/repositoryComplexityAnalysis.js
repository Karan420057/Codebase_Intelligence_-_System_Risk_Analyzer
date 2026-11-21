import { analyzeComplexity } from './complexityAnalyzer.js'
import { fetchGithubFile, fetchGithubRepository } from './github.js'

const sourceExtensions = new Set([
  '.js', '.jsx', '.mjs', '.cjs',
  '.ts', '.tsx', '.mts', '.cts',
])
const maximumFiles = 150
const concurrency = 5

function isSupportedSource(path) {
  const segments = path.toLowerCase().split('/')
  const filename = segments.at(-1)
  const extension = filename.slice(filename.lastIndexOf('.'))
  return sourceExtensions.has(extension)
    && !segments.some((part) => ['node_modules', 'dist', 'build', '.git', 'coverage'].includes(part))
    && !filename.includes('.min.')
    && !filename.includes('.generated.')
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function average(values) {
  return values.length
    ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
    : 0
}

function normalizeHealthMetric(value, best, worst) {
  if (!Number.isFinite(value)) return 0
  if (worst === best) return value <= best ? 100 : 0
  const normalized = ((worst - value) / (worst - best)) * 100
  return round(Math.max(0, Math.min(100, normalized)))
}

function calculateRepositoryComplexityScore(summary) {
  const cyclomaticHealth = normalizeHealthMetric(
    summary.averageCyclomaticComplexity,
    1,
    20,
  )
  const nestingHealth = normalizeHealthMetric(
    summary.averageNestingDepth,
    0,
    6,
  )
  const functionLengthHealth = normalizeHealthMetric(
    summary.averageFunctionLength,
    10,
    100,
  )
  const maintainabilityHealth = normalizeHealthMetric(
    summary.averageMaintainabilityIndex,
    100,
    0,
  )

  return round(
    (cyclomaticHealth * 0.30)
    + (nestingHealth * 0.20)
    + (functionLengthHealth * 0.15)
    + (maintainabilityHealth * 0.35),
  )
}

export async function analyzeRepositoryComplexity(owner, repo) {
  const repository = await fetchGithubRepository(owner, repo)
  const allSourceFiles = repository.files.filter((file) => isSupportedSource(file.path))
  const sourceFiles = allSourceFiles.slice(0, maximumFiles)
  const files = []
  const fileErrors = []
  let nextIndex = 0

  async function worker() {
    while (nextIndex < sourceFiles.length) {
      const file = sourceFiles[nextIndex++]
      try {
        const result = await fetchGithubFile(
          owner,
          repo,
          file.path,
          repository.repository.defaultBranch,
        )
        if (result.isBinary || typeof result.content !== 'string') continue
        try {
          files.push(analyzeComplexity(result.content, file.path))
        } catch (error) {
          if (!(error instanceof Error)) throw error
          fileErrors.push({
            path: file.path,
            error: error.message || 'Unable to analyze this file.',
          })
        }
      } catch (error) {
        fileErrors.push({
          path: file.path,
          error: error.message || 'Unable to fetch this file.',
        })
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, sourceFiles.length) }, () => worker()),
  )
  files.sort((first, second) => first.path.localeCompare(second.path))

  const functions = files.flatMap((file) =>
    file.functions.map((item) => ({ ...item, path: file.path })),
  )
  const longestFunctions = [...functions]
    .sort((first, second) => second.length - first.length || first.path.localeCompare(second.path))
    .slice(0, 10)
  const mostComplexFunctions = [...functions]
    .sort((first, second) =>
      second.cyclomaticComplexity - first.cyclomaticComplexity
      || first.path.localeCompare(second.path),
    )
    .slice(0, 10)

  const directoryCounts = {}
  for (const file of files) {
    const parts = file.path.split('/')
    const directory = parts.length > 1 ? parts.slice(0, -1).join('/') : '(root)'
    directoryCounts[directory] = (directoryCounts[directory] || 0) + file.functionCount
  }

  const summary = {
    analyzedFiles: files.length,
    totalFunctions: functions.length,
    averageCyclomaticComplexity: average(files.map((file) => file.cyclomatic.average)),
    maximumCyclomaticComplexity: files.length
      ? Math.max(...files.map((file) => file.cyclomatic.maximum))
      : 0,
    totalCyclomaticComplexity: files.reduce((sum, file) => sum + file.cyclomatic.total, 0),
    averageNestingDepth: average(files.map((file) => file.nestingDepth.average)),
    maximumNestingDepth: files.length
      ? Math.max(...files.map((file) => file.nestingDepth.maximum))
      : 0,
    averageFunctionLength: average(files.map((file) => file.functionLength.average)),
    maximumFunctionLength: files.length
      ? Math.max(...files.map((file) => file.functionLength.maximum))
      : 0,
    averageMaintainabilityIndex: average(files.map((file) => file.maintainabilityIndex)),
    minimumMaintainabilityIndex: files.length
      ? Math.min(...files.map((file) => file.maintainabilityIndex))
      : 100,
    filesTruncated: sourceFiles.length < allSourceFiles.length,
  }
  summary.complexityScore = calculateRepositoryComplexityScore(summary)

  return {
    repository: repository.repository.fullName,
    branch: repository.repository.defaultBranch,
    summary,
    directories: Object.entries(directoryCounts)
      .map(([directory, functionCount]) => ({ directory, functionCount }))
      .sort((first, second) => first.directory.localeCompare(second.directory)),
    files,
    functions,
    longestFunctions,
    mostComplexFunctions,
    fileErrors,
    statistics: {
      cyclomaticComplexity: summary.totalCyclomaticComplexity,
      averageCyclomaticComplexity: summary.averageCyclomaticComplexity,
      maximumCyclomaticComplexity: summary.maximumCyclomaticComplexity,
      averageNestingDepth: summary.averageNestingDepth,
      maximumNestingDepth: summary.maximumNestingDepth,
      totalFunctions: summary.totalFunctions,
      averageFunctionLength: summary.averageFunctionLength,
      maximumFunctionLength: summary.maximumFunctionLength,
      averageMaintainabilityIndex: summary.averageMaintainabilityIndex,
      minimumMaintainabilityIndex: summary.minimumMaintainabilityIndex,
    },
  }
}
