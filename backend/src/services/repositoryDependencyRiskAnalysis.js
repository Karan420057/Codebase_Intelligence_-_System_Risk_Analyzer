import { analyzeRepositoryDependencies } from './repositoryDependencyAnalysis.js'

export const DEFAULT_DEPENDENCY_RISK_CONFIG = Object.freeze({
  weights: Object.freeze({
    fanIn: 0.25,
    fanOut: 0.25,
    circularDependencies: 0.30,
    dependencyDepth: 0.20,
  }),
  thresholds: Object.freeze({
    fanInRatio: 0.20,
    fanOutRatio: 0.25,
    circularFileRatio: 0.05,
    circularGroupRatio: 0.05,
    dependencyDepthRatio: 0.30,
  }),
})

const cacheDurationMs = 60 * 1000
const maximumCacheEntries = 10
const reportCache = new Map()

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function average(values) {
  return values.length
    ? round(values.reduce((total, value) => total + value, 0) / values.length)
    : 0
}

function clamp(value, minimum = 0, maximum = 100) {
  return Math.max(minimum, Math.min(maximum, value))
}

function scaledRisk(ratio, threshold) {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0
  if (threshold <= 0) return 100
  return round(clamp((ratio / threshold) * 100))
}

function stronglyConnectedComponents(graph) {
  let nextIndex = 0
  const indices = new Map()
  const lowLinks = new Map()
  const stack = []
  const onStack = new Set()
  const components = []

  function connect(node) {
    indices.set(node, nextIndex)
    lowLinks.set(node, nextIndex)
    nextIndex += 1
    stack.push(node)
    onStack.add(node)

    for (const neighbor of graph.get(node) || []) {
      if (!indices.has(neighbor)) {
        connect(neighbor)
        lowLinks.set(node, Math.min(lowLinks.get(node), lowLinks.get(neighbor)))
      } else if (onStack.has(neighbor)) {
        lowLinks.set(node, Math.min(lowLinks.get(node), indices.get(neighbor)))
      }
    }

    if (lowLinks.get(node) !== indices.get(node)) return

    const component = []
    let member
    do {
      member = stack.pop()
      onStack.delete(member)
      component.push(member)
    } while (member !== node)

    components.push(component.sort())
  }

  for (const node of graph.keys()) {
    if (!indices.has(node)) connect(node)
  }

  return components
}

function getRiskCategory(score) {
  if (score < 25) return 'Low'
  if (score < 50) return 'Medium'
  if (score < 75) return 'High'
  return 'Critical'
}

function normalizeConfig(config = {}) {
  const weights = {
    ...DEFAULT_DEPENDENCY_RISK_CONFIG.weights,
    ...(config.weights || {}),
  }
  const weightTotal = Object.values(weights).reduce((total, weight) => total + weight, 0)
  if (
    Object.values(weights).some((weight) => !Number.isFinite(weight) || weight < 0)
    || weightTotal <= 0
  ) {
    throw new TypeError('Dependency risk weights must be finite, non-negative, and have a positive total.')
  }
  const thresholds = {
    ...DEFAULT_DEPENDENCY_RISK_CONFIG.thresholds,
    ...(config.thresholds || {}),
  }
  if (Object.values(thresholds).some((threshold) => !Number.isFinite(threshold) || threshold < 0)) {
    throw new TypeError('Dependency risk thresholds must be finite and non-negative.')
  }
  const normalizedWeights = weightTotal > 0
    ? Object.fromEntries(
      Object.entries(weights).map(([key, weight]) => [key, weight / weightTotal]),
    )
    : { ...DEFAULT_DEPENDENCY_RISK_CONFIG.weights }

  return {
    weights: normalizedWeights,
    thresholds,
  }
}

function readConfigNumber(name, fallback) {
  const value = process.env[name]
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new TypeError(`${name} must be a finite non-negative number.`)
  }
  return parsed
}

export function getConfiguredDependencyRiskConfig() {
  return {
    weights: {
      fanIn: readConfigNumber('DEPENDENCY_RISK_WEIGHT_FAN_IN', 0.25),
      fanOut: readConfigNumber('DEPENDENCY_RISK_WEIGHT_FAN_OUT', 0.25),
      circularDependencies: readConfigNumber('DEPENDENCY_RISK_WEIGHT_CIRCULAR', 0.30),
      dependencyDepth: readConfigNumber('DEPENDENCY_RISK_WEIGHT_DEPTH', 0.20),
    },
    thresholds: {
      fanInRatio: readConfigNumber('DEPENDENCY_RISK_THRESHOLD_FAN_IN_RATIO', 0.20),
      fanOutRatio: readConfigNumber('DEPENDENCY_RISK_THRESHOLD_FAN_OUT_RATIO', 0.25),
      circularFileRatio: readConfigNumber('DEPENDENCY_RISK_THRESHOLD_CIRCULAR_FILE_RATIO', 0.05),
      circularGroupRatio: readConfigNumber('DEPENDENCY_RISK_THRESHOLD_CIRCULAR_GROUP_RATIO', 0.05),
      dependencyDepthRatio: readConfigNumber('DEPENDENCY_RISK_THRESHOLD_DEPTH_RATIO', 0.30),
    },
  }
}

function buildDependencyDepth(graph, components, componentByFile) {
  const componentDependencies = components.map(() => new Set())

  for (const [file, dependencies] of graph) {
    const sourceComponent = componentByFile.get(file)
    for (const dependency of dependencies) {
      const targetComponent = componentByFile.get(dependency)
      if (sourceComponent !== targetComponent) {
        componentDependencies[sourceComponent].add(targetComponent)
      }
    }
  }

  const depthCache = new Map()
  const pathCache = new Map()
  function visit(componentId) {
    if (depthCache.has(componentId)) return depthCache.get(componentId)

    let deepestChild = null
    let depth = 0
    for (const dependency of componentDependencies[componentId]) {
      const candidate = visit(dependency) + 1
      if (candidate > depth) {
        depth = candidate
        deepestChild = dependency
      }
    }

    depthCache.set(componentId, depth)
    pathCache.set(
      componentId,
      [componentId, ...(deepestChild === null ? [] : pathCache.get(deepestChild))],
    )
    return depth
  }

  components.forEach((_, componentId) => visit(componentId))

  return {
    depthByFile: new Map(
      [...graph.keys()].map((file) => [
        file,
        depthCache.get(componentByFile.get(file)) || 0,
      ]),
    ),
    paths: components.map((_, componentId) => {
      const path = pathCache.get(componentId) || []
      const pathComponents = path.map((pathComponentId) => {
        const files = components[pathComponentId]
        return {
          files,
          circular: files.length > 1 || (graph.get(files[0]) || new Set()).has(files[0]),
        }
      })
      return {
        depth: depthCache.get(componentId) || 0,
        components: pathComponents,
        files: pathComponents.flatMap((component) => component.files),
      }
    }),
  }
}

export function buildDependencyRiskReport(analysis, suppliedConfig = {}) {
  const config = normalizeConfig(suppliedConfig)
  const sourceFiles = Array.isArray(analysis?.files) ? analysis.files : []
  const graph = new Map(
    sourceFiles.map((file) => [file.path, new Set(
      (file.dependencies || []).filter((dependency) => typeof dependency === 'string'),
    )]),
  )
  for (const dependencies of graph.values()) {
    for (const dependency of [...dependencies]) {
      if (!graph.has(dependency)) dependencies.delete(dependency)
    }
  }

  const incomingByFile = new Map([...graph.keys()].map((file) => [file, new Set()]))
  const edges = []
  for (const [source, dependencies] of graph) {
    for (const target of dependencies) {
      incomingByFile.get(target).add(source)
      edges.push({ source, target })
    }
  }

  const components = stronglyConnectedComponents(graph)
  const componentByFile = new Map()
  components.forEach((component, componentId) => {
    component.forEach((file) => componentByFile.set(file, componentId))
  })

  const circularComponents = components
    .map((files, componentId) => ({ files, componentId }))
    .filter(({ files, componentId }) => files.length > 1
      || (graph.get(files[0]) || new Set()).has(files[0]))
  const circularGroupByFile = new Map()
  const circularDependencyGroups = circularComponents.map(({ files, componentId }, index) => {
    const id = `cycle-${index + 1}`
    files.forEach((file) => circularGroupByFile.set(file, id))
    return {
      id,
      files,
      relationships: edges.filter((edge) =>
        componentByFile.get(edge.source) === componentId
        && componentByFile.get(edge.target) === componentId
      ),
    }
  })

  const { depthByFile, paths: componentPaths } = buildDependencyDepth(
    graph,
    components,
    componentByFile,
  )
  const files = [...graph.keys()].sort().map((path) => {
    const dependencies = [...graph.get(path)].sort()
    const dependents = [...incomingByFile.get(path)].sort()
    return {
      path,
      fanIn: dependents.length,
      fanOut: dependencies.length,
      dependencyDepth: depthByFile.get(path) || 0,
      dependencies,
      dependents,
      incomingRelationships: dependents,
      outgoingRelationships: dependencies,
      circularDependencyGroup: circularGroupByFile.get(path) || null,
    }
  })

  const fileCount = files.length
  const maximumPossibleDegree = Math.max(1, fileCount - 1)
  const maximumFanIn = files.reduce((maximum, file) => Math.max(maximum, file.fanIn), 0)
  const maximumFanOut = files.reduce((maximum, file) => Math.max(maximum, file.fanOut), 0)
  const maximumDependencyDepth = files.reduce(
    (maximum, file) => Math.max(maximum, file.dependencyDepth),
    0,
  )
  const fanInRisk = fileCount > 1
    ? scaledRisk(maximumFanIn / maximumPossibleDegree, config.thresholds.fanInRatio)
    : 0
  const fanOutRisk = fileCount > 1
    ? scaledRisk(maximumFanOut / maximumPossibleDegree, config.thresholds.fanOutRatio)
    : 0
  const circularFileRatio = fileCount
    ? circularGroupByFile.size / fileCount
    : 0
  const circularGroupRatio = fileCount
    ? circularDependencyGroups.length / fileCount
    : 0
  const circularDependencyRisk = round(
    (scaledRisk(circularFileRatio, config.thresholds.circularFileRatio) * 0.7)
    + (scaledRisk(circularGroupRatio, config.thresholds.circularGroupRatio) * 0.3),
  )
  const dependencyDepthRisk = fileCount > 1
    ? scaledRisk(maximumDependencyDepth / maximumPossibleDegree, config.thresholds.dependencyDepthRatio)
    : 0
  const riskScores = {
    fanIn: fanInRisk,
    fanOut: fanOutRisk,
    circularDependencies: circularDependencyRisk,
    dependencyDepth: dependencyDepthRisk,
  }
  const componentsBreakdown = Object.fromEntries(
    Object.entries(riskScores).map(([key, score]) => [
      key,
      {
        score,
        weight: round(config.weights[key]),
        contribution: round(score * config.weights[key]),
      },
    ]),
  )
  const overallScore = round(clamp(
    Object.values(componentsBreakdown)
      .reduce((total, component) => total + component.contribution, 0),
  ))

  const byFanIn = [...files].sort((a, b) => b.fanIn - a.fanIn || a.path.localeCompare(b.path))
  const byFanOut = [...files].sort((a, b) => b.fanOut - a.fanOut || a.path.localeCompare(b.path))
  const deepestPaths = componentPaths
    .filter((item) => item.depth > 0)
    .sort((a, b) => b.depth - a.depth || a.files[0].localeCompare(b.files[0]))
    .slice(0, 10)
  const summary = {
    analyzedFiles: fileCount,
    totalInternalDependencies: edges.length,
    unresolvedDependencies: (analysis?.unresolvedImports || []).length,
    externalDependencies: (analysis?.externalImports || []).length,
    averageFanIn: average(files.map((file) => file.fanIn)),
    maximumFanIn,
    averageFanOut: average(files.map((file) => file.fanOut)),
    maximumFanOut,
    circularDependencyGroups: circularDependencyGroups.length,
    filesInCircularDependencies: circularGroupByFile.size,
    maximumDependencyDepth,
    averageDependencyDepth: average(files.map((file) => file.dependencyDepth)),
  }

  const highFanInFile = byFanIn[0]
  const highFanOutFile = byFanOut[0]
  const explanationParts = []
  if (highFanInFile?.fanIn) {
    explanationParts.push(`${highFanInFile.path} has the highest fan-in (${highFanInFile.fanIn})`)
  }
  if (highFanOutFile?.fanOut) {
    explanationParts.push(`${highFanOutFile.path} has the highest fan-out (${highFanOutFile.fanOut})`)
  }
  if (circularDependencyGroups.length) {
    explanationParts.push(
      `${circularDependencyGroups.length} circular dependency group${circularDependencyGroups.length === 1 ? '' : 's'} involving ${circularGroupByFile.size} file${circularGroupByFile.size === 1 ? '' : 's'} were detected`,
    )
  }
  if (maximumDependencyDepth) {
    explanationParts.push(`the deepest dependency chain is ${maximumDependencyDepth} edge${maximumDependencyDepth === 1 ? '' : 's'} long`)
  }
  const explanation = fileCount === 0
    ? 'No supported source files were available for dependency risk analysis.'
    : explanationParts.length
      ? `Dependency risk is ${getRiskCategory(overallScore).toLowerCase()} (${overallScore}/100) because ${explanationParts.join(', ')}.`
      : `No elevated dependency patterns were detected across ${fileCount} analyzed file${fileCount === 1 ? '' : 's'} (score ${overallScore}/100).`

  const suggestions = []
  if (maximumFanIn > 0) {
    suggestions.push('Reduce change impact on high fan-in modules by stabilizing their interfaces and splitting unrelated responsibilities.')
  }
  if (maximumFanOut > 0) {
    suggestions.push('Reduce high fan-out by grouping related responsibilities behind smaller, cohesive modules.')
  }
  if (circularDependencyGroups.length) {
    suggestions.push('Break circular groups by extracting shared contracts or moving one-way abstractions into a lower-level module.')
  }
  if (maximumDependencyDepth > 3) {
    suggestions.push('Shorten deep dependency chains by removing unnecessary forwarding modules and clarifying layer boundaries.')
  }
  if (!suggestions.length && fileCount) {
    suggestions.push('Keep dependency direction explicit and review graph changes during code review.')
  }

  const graphNodes = files.map((file) => ({
    id: file.path,
    path: file.path,
    fanIn: file.fanIn,
    fanOut: file.fanOut,
    dependencyDepth: file.dependencyDepth,
    circularDependencyGroup: file.circularDependencyGroup,
  }))

  return {
    repository: analysis?.repository || null,
    branch: analysis?.branch || null,
    risk: {
      score: overallScore,
      category: getRiskCategory(overallScore),
      components: componentsBreakdown,
      explanation,
      suggestions,
    },
    summary,
    files,
    topFanIn: byFanIn.slice(0, 10),
    topFanOut: byFanOut.slice(0, 10),
    circularDependencyGroups,
    deepestPaths,
    graph: {
      nodes: graphNodes,
      edges: edges.map((edge) => ({
        ...edge,
        circularDependencyGroup:
          circularGroupByFile.get(edge.source) === circularGroupByFile.get(edge.target)
            ? circularGroupByFile.get(edge.source) || null
            : null,
      })),
    },
    unresolvedDependencies: (analysis?.unresolvedImports || []).map((item) => ({
      ...item,
      status: item.status || 'unresolved',
    })),
    externalDependencies: analysis?.externalImports || [],
    fileErrors: analysis?.fileErrors || [],
    filesTruncated: Boolean(analysis?.summary?.filesTruncated),
    config,
  }
}

async function getCachedDependencyRiskReport(
  owner,
  repo,
  suppliedConfig = getConfiguredDependencyRiskConfig(),
) {
  const config = normalizeConfig(suppliedConfig)
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}:${JSON.stringify(config)}`
  const cached = reportCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.promise
  if (cached) reportCache.delete(key)

  const promise = analyzeRepositoryDependencies(owner, repo)
    .then((analysis) => buildDependencyRiskReport(analysis, config))
    .catch((error) => {
      reportCache.delete(key)
      throw error
    })
  reportCache.set(key, { promise, expiresAt: Date.now() + cacheDurationMs })
  while (reportCache.size > maximumCacheEntries) {
    reportCache.delete(reportCache.keys().next().value)
  }
  return promise
}

export async function getRepositoryDependencyRisk(owner, repo, config) {
  const report = await getCachedDependencyRiskReport(owner, repo, config)
  return {
    repository: report.repository,
    branch: report.branch,
    risk: report.risk,
    summary: report.summary,
    filesTruncated: report.filesTruncated,
  }
}

export function getRepositoryDependencyReport(owner, repo, config) {
  return getCachedDependencyRiskReport(owner, repo, config)
}

export function clearDependencyRiskCache() {
  reportCache.clear()
}
