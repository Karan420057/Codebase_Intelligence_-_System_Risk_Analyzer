import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeCode } from './codeAnalysis.js'
import { extractImportDependencies } from './importDependencyExtractor.js'
import {
  buildDependencyRiskReport,
  DEFAULT_DEPENDENCY_RISK_CONFIG,
} from './repositoryDependencyRiskAnalysis.js'

test('extracts imports, re-exports, require calls, and dynamic imports with dependency types', () => {
  const analysis = analyzeCode([
    "import value from './value.js'",
    "export { value } from './named.js'",
    "export * from './all.js'",
    "require('./required.js')",
    "import('./dynamic.js')",
    "import packageValue from 'external-package'",
  ].join('\n'), 'src/index.js')

  const files = [
    { path: 'src/index.js', ...analysis },
    ...['value.js', 'named.js', 'all.js', 'required.js', 'dynamic.js'].map((name) => ({
      path: `src/${name}`,
      imports: [],
    })),
  ]
  const result = extractImportDependencies(files)

  assert.deepEqual(
    result.imports.map((item) => item.type).sort(),
    ['dynamic-import', 'export-all', 'export-named', 'import', 'require'],
  )
  assert.equal(result.imports.length, 5)
  assert.equal(result.external[0].source, 'external-package')
  assert.equal(result.unresolved.length, 0)
})

test('resolves internal dependencies and reports unresolved relative imports separately from npm packages', () => {
  const result = extractImportDependencies([
    {
      path: 'src/consumer.js',
      imports: [{ source: './present', specifiers: ['present'] }],
      dependencies: [
        { source: './present', type: 'import' },
        { source: './missing.js', type: 'require' },
        { source: 'lodash', type: 'dynamic-import' },
      ],
    },
    { path: 'src/present.jsx', imports: [], dependencies: [] },
  ])

  assert.equal(result.imports[0].resolved, 'src/present.jsx')
  assert.equal(result.unresolved[0].source, './missing.js')
  assert.equal(result.unresolved[0].type, 'require')
  assert.equal(result.unresolved[0].status, 'unresolved')
  assert.equal(result.external[0].source, 'lodash')
})

test('calculates fan-in, fan-out, SCC cycles, depth, and weighted repository risk', () => {
  const report = buildDependencyRiskReport({
    repository: 'org/project',
    branch: 'main',
    files: [
      { path: 'a.js', dependencies: ['b.js'] },
      { path: 'b.js', dependencies: ['a.js', 'c.js'] },
      { path: 'c.js', dependencies: ['d.js'] },
      { path: 'd.js', dependencies: [] },
    ],
    unresolvedImports: [{ file: 'a.js', source: './missing', type: 'import' }],
    externalImports: [{ file: 'a.js', source: 'lodash', type: 'import' }],
  })

  assert.equal(report.summary.totalInternalDependencies, 4)
  assert.equal(report.summary.maximumFanIn, 1)
  assert.equal(report.summary.maximumFanOut, 2)
  assert.equal(report.summary.averageFanOut, 1)
  assert.equal(report.summary.circularDependencyGroups, 1)
  assert.equal(report.summary.filesInCircularDependencies, 2)
  assert.equal(report.summary.maximumDependencyDepth, 2)
  assert.equal(report.summary.averageDependencyDepth, 1.25)
  assert.equal(report.unresolvedDependencies[0].status, 'unresolved')
  assert.equal(report.summary.externalDependencies, 1)
  assert.deepEqual(report.circularDependencyGroups[0].files, ['a.js', 'b.js'])
  assert.equal(report.graph.edges.filter((edge) => edge.circularDependencyGroup).length, 2)
  assert.equal(report.deepestPaths[0].depth, 2)
  assert.deepEqual(
    report.deepestPaths[0].components.map((component) => component.files),
    [['a.js', 'b.js'], ['c.js'], ['d.js']],
  )
  assert.equal(report.risk.category, 'Critical')
  assert.equal(
    report.risk.score,
    Math.min(100, Object.values(report.risk.components)
      .reduce((total, item) => total + item.contribution, 0)),
  )
})

test('ranks high fan-in hubs and high fan-out files using unique internal relationships', () => {
  const dependents = Array.from({ length: 12 }, (_, index) => ({
    path: `consumer-${index}.js`,
    dependencies: ['hub.js'],
  }))
  const report = buildDependencyRiskReport({
    files: [
      { path: 'hub.js', dependencies: [] },
      ...Array.from({ length: 8 }, (_, index) => ({
        path: `leaf-${index}.js`,
        dependencies: [],
      })),
      { path: 'fan.js', dependencies: ['hub.js', ...Array.from({ length: 8 }, (_, index) => `leaf-${index}.js`)] },
      ...dependents,
      { path: 'disconnected.js', dependencies: [] },
    ],
  })

  assert.equal(report.files.find((file) => file.path === 'hub.js').fanIn, 13)
  assert.equal(report.files.find((file) => file.path === 'fan.js').fanOut, 9)
  assert.equal(report.topFanIn[0].path, 'hub.js')
  assert.equal(report.topFanOut[0].path, 'fan.js')
  assert.equal(report.summary.totalInternalDependencies, 21)
})

test('normalizes each metric against configurable repository-relative thresholds and weights', () => {
  const report = buildDependencyRiskReport({
    files: [
      { path: 'a.js', dependencies: ['b.js'] },
      { path: 'b.js', dependencies: [] },
    ],
  }, {
    weights: { fanIn: 1, fanOut: 0, circularDependencies: 0, dependencyDepth: 0 },
    thresholds: {
      fanInRatio: 1,
      fanOutRatio: 1,
      circularFileRatio: 1,
      circularGroupRatio: 1,
      dependencyDepthRatio: 1,
    },
  })

  assert.equal(report.risk.components.fanIn.score, 100)
  assert.equal(report.risk.components.fanIn.weight, 1)
  assert.equal(report.risk.components.fanIn.contribution, 100)
  assert.equal(report.risk.components.fanOut.contribution, 0)
  assert.equal(report.risk.score, 100)
  assert.equal(DEFAULT_DEPENDENCY_RISK_CONFIG.weights.circularDependencies, 0.3)
})

test('assigns the configured risk category boundaries', () => {
  const analysis = {
    files: [
      { path: 'a.js', dependencies: ['b.js'] },
      { path: 'b.js', dependencies: [] },
    ],
  }
  const categoryForThreshold = (threshold) => buildDependencyRiskReport(analysis, {
    weights: { fanIn: 1, fanOut: 0, circularDependencies: 0, dependencyDepth: 0 },
    thresholds: { fanInRatio: threshold },
  }).risk.category

  assert.equal(categoryForThreshold(5), 'Low')
  assert.equal(categoryForThreshold(3), 'Medium')
  assert.equal(categoryForThreshold(1.5), 'High')
  assert.equal(categoryForThreshold(1), 'Critical')
})

test('handles empty repositories and disconnected files without producing invalid metrics', () => {
  const empty = buildDependencyRiskReport({ files: [] })
  const disconnected = buildDependencyRiskReport({
    files: [
      { path: 'one.js', dependencies: [] },
      { path: 'two.js', dependencies: [] },
    ],
  })

  assert.equal(empty.risk.score, 0)
  assert.equal(empty.risk.category, 'Low')
  assert.equal(empty.summary.averageFanIn, 0)
  assert.equal(empty.summary.averageDependencyDepth, 0)
  assert.equal(disconnected.summary.totalInternalDependencies, 0)
  assert.equal(disconnected.deepestPaths.length, 0)
  assert.ok(Number.isFinite(disconnected.risk.score))
})
