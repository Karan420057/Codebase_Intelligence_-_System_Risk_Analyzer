import { parse } from '@babel/parser'
import { fetchGithubFile, fetchGithubRepository } from './github.js'

const sourceExtensions = new Set([
  '.js', '.jsx', '.mjs', '.cjs',
  '.ts', '.tsx', '.mts', '.cts',
  '.css', '.html', '.vue', '.svelte', '.py', '.java', '.go', '.rs',
  '.c', '.h', '.cpp', '.hpp', '.cs', '.php', '.rb', '.swift', '.kt',
])
const excludedDirectories = new Set([
  '.git', '.next', '.nuxt', '.venv', '__pycache__', 'node_modules',
  'vendor', 'dist', 'build', 'coverage', 'out', 'target', 'bin', 'obj',
])
const lockFiles = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock',
  'bun.lockb', 'composer.lock', 'gemfile.lock', 'poetry.lock',
  'cargo.lock', 'gradle.lockfile',
])
const dataExtensions = new Set([
  '.json', '.xml', '.yaml', '.yml', '.csv', '.toml', '.ini', '.env',
  '.md', '.mdx', '.txt', '.svg', '.png', '.jpg', '.jpeg', '.gif',
  '.ico', '.woff', '.woff2', '.ttf',
])
const maximumFiles = 300
const concurrency = 6

const weights = {
  loc: 40,
  physicalLines: 10,
  logicalLines: 15,
  averageFunctionSize: 25,
  functionDensity: 10,
}

function round(value, digits = 2) {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value))
}

function average(values) {
  return values.length
    ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
    : 0
}

function percentile(values, percentileValue) {
  if (!values.length) return 0
  const sorted = [...values].sort((first, second) => first - second)
  const position = (sorted.length - 1) * percentileValue
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function getExtension(path) {
  const name = path.split('/').at(-1).toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot) : ''
}

export function classifyFile(path) {
  const segments = path.toLowerCase().split('/')
  const name = segments.at(-1)
  const extension = getExtension(path)

  if (segments.some((segment) => excludedDirectories.has(segment))) {
    return { eligible: false, reason: 'excluded-directory' }
  }
  if (lockFiles.has(name)) return { eligible: false, reason: 'lock-file' }
  if (name.includes('.min.') || name.endsWith('.min.js') || name.endsWith('.min.css')) {
    return { eligible: false, reason: 'minified' }
  }
  if (name.includes('.generated.') || name.endsWith('.g.cs')) {
    return { eligible: false, reason: 'generated' }
  }
  if (dataExtensions.has(extension)) return { eligible: false, reason: 'data-or-documentation' }
  if (!sourceExtensions.has(extension)) return { eligible: false, reason: 'unsupported-source' }
  return { eligible: true, reason: null }
}

function physicalLines(content) {
  if (!content) return 0
  const count = content.split(/\r\n|\n|\r/).length
  return content.endsWith('\n') || content.endsWith('\r') ? count - 1 : count
}

function getParserPlugins(extension) {
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') return ['typescript']
  if (extension === '.tsx') return [['typescript', { allExtensions: true, isTSX: true }], 'jsx']
  return ['jsx']
}

function isCommentOnlyLine(line, commentRanges) {
  if (!line.trim()) return true
  const start = commentRanges.find((range) => range.start <= line.start && range.end >= line.end)
  return Boolean(start)
}

function countLoc(source, ast) {
  const lines = source.split(/\r\n|\n|\r/)
  if (!ast) {
    let count = 0
    let inBlockComment = false
    for (const line of lines) {
      let cleaned = line
      if (inBlockComment) {
        const end = cleaned.indexOf('*/')
        if (end >= 0) {
          cleaned = cleaned.slice(end + 2)
          inBlockComment = false
        } else continue
      }
      const blockStart = cleaned.indexOf('/*')
      if (blockStart >= 0) cleaned = cleaned.slice(0, blockStart)
      if (cleaned.includes('//')) cleaned = cleaned.slice(0, cleaned.indexOf('//'))
      if (cleaned.trim()) count += 1
      if (cleaned.includes('/*') || blockStart >= 0) inBlockComment = true
    }
    return count
  }

  const commentRanges = (ast.comments || []).map((comment) => ({
    start: comment.loc?.start.line,
    end: comment.loc?.end.line,
  })).filter((range) => range.start && range.end)

  const sourceCodeLines = new Set()
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    if (!line.trim()) continue
    const lineNumber = lineIndex + 1
    const coveringComments = commentRanges.filter((range) =>
      range.start === range.end
        ? range.start === lineNumber
        : lineNumber >= range.start && lineNumber <= range.end,
    )
    if (coveringComments.length) {
      const commentOnly = coveringComments.some((range) => {
        const startLine = lines[range.start - 1] || ''
        const endLine = lines[range.end - 1] || ''
        if (range.start === range.end) {
          const trimmed = line.trim()
          return trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')
        }
        if (lineNumber === range.start) {
          return startLine.trim().startsWith('//') || startLine.trim().startsWith('/*') || startLine.trim().startsWith('*')
        }
        if (lineNumber === range.end) {
          return endLine.trim().endsWith('*/') || endLine.trim().startsWith('*')
        }
        return line.trim().startsWith('*')
      })
      if (commentOnly) continue
    }
    sourceCodeLines.add(lineNumber)
  }
  return sourceCodeLines.size
}

function walkAst(root, visitor) {
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    visitor(node)
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'comments', 'tokens'].includes(key)) continue
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child === 'object') stack.push(child)
      } else if (value && typeof value === 'object') {
        stack.push(value)
      }
    }
  }
}

export function analyzeJavascript(source, path) {
  const extension = getExtension(path)
  const ast = parse(source, {
    sourceType: 'unambiguous',
    plugins: getParserPlugins(extension),
    errorRecovery: false,
  })

  const functionTypes = new Set([
    'ArrowFunctionExpression', 'ClassMethod', 'ClassPrivateMethod',
    'FunctionDeclaration', 'FunctionExpression', 'ObjectMethod',
  ])
  const statementTypes = new Set([
    'ExpressionStatement', 'VariableDeclaration', 'ReturnStatement', 'IfStatement',
    'ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement',
    'DoWhileStatement', 'SwitchStatement', 'TryStatement', 'ThrowStatement',
    'BreakStatement', 'ContinueStatement', 'LabeledStatement', 'WithStatement',
    'DebuggerStatement', 'EmptyStatement', 'FunctionDeclaration', 'ClassDeclaration',
  ])

  let functionCount = 0
  let logicalLines = 0
  const logicalLineNumbers = new Set()
  const functionLineNumbers = new Set()

  walkAst(ast.program, (node) => {
    if (functionTypes.has(node.type)) {
      functionCount += 1
      const start = node.loc?.start.line
      const end = node.loc?.end.line
      if (start && end) {
        for (let line = start; line <= end; line += 1) functionLineNumbers.add(line)
      }
    }
    if (statementTypes.has(node.type)) {
      logicalLines += 1
      if (node.loc?.start.line) logicalLineNumbers.add(node.loc.start.line)
    }
  })

  const sourceLines = source.split(/\r\n|\n|\r/)
  let functionLoc = 0
  for (const lineNumber of functionLineNumbers) {
    if (lineNumber <= sourceLines.length && sourceLines[lineNumber - 1].trim()) functionLoc += 1
  }
  return {
    loc: countLoc(source, ast),
    physicalLines: physicalLines(source),
    logicalLines: Math.max(logicalLines, logicalLineNumbers.size),
    functionCount,
    averageFunctionSize: functionCount ? round(functionLoc / functionCount) : null,
  }
}

function analyzeGeneric(source) {
  const lines = source ? source.split(/\r\n|\n|\r/) : []
  let loc = 0
  let inBlockComment = false
  for (const line of lines) {
    let cleaned = line
    if (inBlockComment) {
      const end = cleaned.indexOf('*/')
      if (end >= 0) {
        cleaned = cleaned.slice(end + 2)
        inBlockComment = false
      } else continue
    }
    const blockStart = cleaned.indexOf('/*')
    if (blockStart >= 0) cleaned = cleaned.slice(0, blockStart)
    cleaned = cleaned.replace(/^\s*(?:\/\/|#|--|<!--)/, '')
    if (cleaned.trim()) loc += 1
  }
  const logicalLines = lines.filter((line) => {
    const trimmed = line.trim()
    return trimmed
      && !trimmed.startsWith('//') && !trimmed.startsWith('#')
      && !trimmed.startsWith('/*') && !trimmed.startsWith('*')
      && !trimmed.startsWith('<!--') && !trimmed.startsWith('--')
  }).length
  return {
    loc,
    physicalLines: physicalLines(source),
    logicalLines,
    functionCount: 0,
    averageFunctionSize: null,
  }
}

function normalizeComponent(value, baseline, tail) {
  if (!Number.isFinite(value) || value <= baseline) return 0
  if (tail <= baseline) return value > baseline ? 100 : 0
  const ratio = (Math.log1p(value) - Math.log1p(baseline))
    / (Math.log1p(tail) - Math.log1p(baseline))
  return round(clamp(ratio * 100, 0, 100))
}

function getRiskLevel(score) {
  if (score >= 75) return 'Critical'
  if (score >= 50) return 'High'
  if (score >= 25) return 'Medium'
  return 'Low'
}

function buildDistribution(files, key) {
  if (!files.length) return []
  const values = files.map((file) => file[key]).filter((value) => Number.isFinite(value))
  const maximum = values.length ? Math.max(...values) : 0
  const bucketSize = key === 'loc' ? 100
    : key === 'physicalLines' ? 100
      : key === 'logicalLines' ? 100
        : key === 'averageFunctionSize' ? 25
          : 100
  const count = Math.max(1, Math.ceil(maximum / bucketSize))
  return Array.from({ length: count }, (_, index) => {
    const start = index * bucketSize
    return {
      range: `${start}-${start + bucketSize - 1}`,
      start,
      end: start + bucketSize - 1,
      count: values.filter((value) => value >= start && value <= start + bucketSize - 1).length,
    }
  })
}

export async function analyzeRepositoryFileSize(owner, repo) {
  const repository = await fetchGithubRepository(owner, repo)
  const classified = repository.files.map((file) => ({
    ...file,
    classification: classifyFile(file.path),
  }))
  const excluded = classified.filter((file) => !file.classification.eligible)
  const eligible = classified.filter((file) => file.classification.eligible)
  const sourceFiles = eligible.slice(0, maximumFiles)
  const files = []
  const fileErrors = []
  let nextIndex = 0

  async function worker() {
    while (nextIndex < sourceFiles.length) {
      const file = sourceFiles[nextIndex++]
      try {
        const fetched = await fetchGithubFile(
          owner,
          repo,
          file.path,
          repository.repository.defaultBranch,
        )
        if (fetched.isBinary) {
          excluded.push({ ...file, classification: { eligible: false, reason: 'binary' } })
          continue
        }
        let metrics
        try {
          if (['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'].includes(getExtension(file.path))) {
            metrics = analyzeJavascript(fetched.content, file.path)
          } else {
            metrics = analyzeGeneric(fetched.content)
          }
        } catch (error) {
          fileErrors.push({ path: file.path, error: error.message || 'Unable to parse this file.' })
          continue
        }
        files.push({
          name: file.path.split('/').at(-1),
          path: file.path,
          ...metrics,
          functionCount: metrics.functionCount,
          averageFunctionSize: metrics.averageFunctionSize,
        })
      } catch (error) {
        fileErrors.push({ path: file.path, error: error.message || 'Unable to fetch this file.' })
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, sourceFiles.length) }, () => worker()))

  const locValues = files.map((file) => file.loc)
  const physicalValues = files.map((file) => file.physicalLines)
  const logicalValues = files.map((file) => file.logicalLines)
  const functionSizeValues = files
    .map((file) => file.averageFunctionSize)
    .filter((value) => value !== null)
  const locBaseline = percentile(locValues, 0.50)
  const locTail = percentile(locValues, 0.90)
  const physicalBaseline = percentile(physicalValues, 0.50)
  const physicalTail = percentile(physicalValues, 0.90)
  const logicalBaseline = percentile(logicalValues, 0.50)
  const logicalTail = percentile(logicalValues, 0.90)
  const functionBaseline = percentile(functionSizeValues, 0.50)
  const functionTail = percentile(functionSizeValues, 0.90)
  const oversizedThreshold = Math.max(locTail, 300)

  for (const file of files) {
    const locRisk = normalizeComponent(file.loc, locBaseline, locTail)
    const physicalRisk = normalizeComponent(file.physicalLines, physicalBaseline, physicalTail)
    const logicalRisk = normalizeComponent(file.logicalLines, logicalBaseline, logicalTail)
    const averageFunctionRisk = file.averageFunctionSize === null
      ? 0
      : normalizeComponent(file.averageFunctionSize, functionBaseline, functionTail)
    const expectedFunctions = Math.max(1, file.loc / 75)
    const densityRatio = file.functionCount === 0
      ? 0
      : clamp(file.functionCount / expectedFunctions, 0, 1)
    const functionDensityRisk = file.loc >= locBaseline
      ? round(normalizeComponent(file.loc, locBaseline, locTail) * (1 - densityRatio))
      : 0
    const score = round(
      locRisk * weights.loc / 100
      + physicalRisk * weights.physicalLines / 100
      + logicalRisk * weights.logicalLines / 100
      + averageFunctionRisk * weights.averageFunctionSize / 100
      + functionDensityRisk * weights.functionDensity / 100,
    )
    file.riskScore = round(score)
    file.riskLevel = getRiskLevel(score)
    file.oversized = file.loc >= oversizedThreshold
    file.breakdown = [
      { metric: 'LOC Risk', value: locRisk, weight: weights.loc, contribution: round(locRisk * weights.loc / 100) },
      { metric: 'Physical Line Risk', value: physicalRisk, weight: weights.physicalLines, contribution: round(physicalRisk * weights.physicalLines / 100) },
      { metric: 'Logical Line Risk', value: logicalRisk, weight: weights.logicalLines, contribution: round(logicalRisk * weights.logicalLines / 100) },
      { metric: 'Average Function Size Risk', value: averageFunctionRisk, weight: weights.averageFunctionSize, contribution: round(averageFunctionRisk * weights.averageFunctionSize / 100) },
      { metric: 'Function Density Risk', value: functionDensityRisk, weight: weights.functionDensity, contribution: round(functionDensityRisk * weights.functionDensity / 100) },
    ]
    file.explanation = buildExplanation(file, locBaseline, functionBaseline)
    file.suggestions = buildSuggestions(file)
  }

  files.sort((first, second) => second.loc - first.loc || first.path.localeCompare(second.path))

  const weightTotal = files.reduce((sum, file) => sum + Math.sqrt(Math.max(1, file.loc)), 0)
  const repositoryScore = weightTotal
    ? round(files.reduce((sum, file) =>
      sum + file.riskScore * Math.sqrt(Math.max(1, file.loc)), 0) / weightTotal)
    : 0

  const directories = []
  const directoryMap = new Map()
  for (const file of files) {
    const parts = file.path.split('/')
    const directory = parts.length > 1 ? parts.slice(0, -1).join('/') : '(root)'
    if (!directoryMap.has(directory)) {
      directoryMap.set(directory, [])
    }
    directoryMap.get(directory).push(file)
  }
  for (const [directory, directoryFiles] of directoryMap) {
    directories.push({
      directory,
      totalLoc: directoryFiles.reduce((sum, file) => sum + file.loc, 0),
      averageLoc: average(directoryFiles.map((file) => file.loc)),
      largestFile: directoryFiles.slice().sort((a, b) => b.loc - a.loc)[0]?.path || null,
      oversizedFiles: directoryFiles.filter((file) => file.oversized).length,
      averageRisk: average(directoryFiles.map((file) => file.riskScore)),
    })
  }
  directories.sort((first, second) => second.totalLoc - first.totalLoc || first.directory.localeCompare(second.directory))

  const eligibleCount = sourceFiles.length
  const excludedCount = repository.files.length - eligibleCount
  const summary = {
    fileSizeRiskScore: repositoryScore,
    riskLevel: getRiskLevel(repositoryScore),
    analyzedFiles: files.length,
    eligibleFiles: eligibleCount,
    excludedFiles: excludedCount,
    oversizedFiles: files.filter((file) => file.oversized).length,
    averageLoc: average(locValues),
    largestFile: files[0]?.path || null,
    filesTruncated: eligible.length > maximumFiles,
  }

  return {
    repository: repository.repository.fullName,
    branch: repository.repository.defaultBranch,
    summary,
    files,
    directories,
    distributions: {
      loc: buildDistribution(files, 'loc'),
      physicalLines: buildDistribution(files, 'physicalLines'),
      logicalLines: buildDistribution(files, 'logicalLines'),
      averageFunctionSize: buildDistribution(
        files.filter((file) => file.averageFunctionSize !== null),
        'averageFunctionSize',
      ),
    },
    excludedFiles: [...excluded, ...eligible.slice(maximumFiles)].map((file) => ({
      path: file.path,
      reason: file.classification.reason,
    })),
    fileErrors,
    methodology: {
      loc: 'Blank lines and comment-only lines are excluded. Inline comments are not a replacement for source code.',
      physicalLines: 'All physical lines are counted using CRLF, LF, or CR line endings.',
      logicalLines: 'JavaScript and TypeScript statements are counted from the Babel AST; other supported languages use a source-line estimate.',
      averageFunctionSize: 'Unique source lines covered by detected function ranges, divided by function count.',
      risk: 'Repository percentile baselines and logarithmic normalization are used; component weights are LOC 40%, physical lines 10%, logical lines 15%, average function size 25%, and function density 10%.',
    },
  }
}

function buildExplanation(file, locBaseline, functionBaseline) {
  const explanations = []
  if (file.loc > locBaseline) {
    explanations.push(`This file has ${file.loc} LOC, above the repository median of ${round(locBaseline, 0)} LOC.`)
  }
  if (file.averageFunctionSize !== null && file.averageFunctionSize > functionBaseline) {
    explanations.push(`The average function size is ${file.averageFunctionSize} LOC, above the repository median.`)
  }
  if (file.logicalLines > 0) {
    explanations.push(`It contains ${file.logicalLines} estimated logical statements.`)
  }
  if (file.oversized) explanations.push('It exceeds the repository-level oversized-file percentile threshold.')
  if (!explanations.length) explanations.push('This file is near the repository baseline and does not currently show strong file-size risk.')
  return explanations.join(' ')
}

function buildSuggestions(file) {
  const suggestions = []
  if (file.oversized) {
    suggestions.push('Consider splitting the file into smaller modules based on responsibilities.')
  }
  if (file.averageFunctionSize !== null && file.averageFunctionSize >= 50) {
    suggestions.push('Extract independent business logic or reduce long functions into focused helpers.')
  }
  if (file.functionCount > 0 && file.loc > 300) {
    suggestions.push('Separate API handling, data-fetching, and reusable utility logic where applicable.')
  }
  if (file.loc > 300 && file.functionCount === 0) {
    suggestions.push('Review whether the file mixes architectural concerns or should be divided by feature.')
  }
  if (!suggestions.length) {
    suggestions.push('No immediate splitting is indicated; retain this file if it remains cohesive and maintainable.')
  }
  return suggestions
}
