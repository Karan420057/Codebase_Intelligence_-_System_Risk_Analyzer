import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeJavascript,
  classifyFile,
} from './repositoryFileSizeAnalysis.js'

test('file-size classification excludes generated, minified, dependency, lock, and data files', () => {
  assert.equal(classifyFile('src/App.jsx').eligible, true)
  assert.equal(classifyFile('dist/App.js').eligible, false)
  assert.equal(classifyFile('node_modules/react/index.js').eligible, false)
  assert.equal(classifyFile('src/App.min.js').eligible, false)
  assert.equal(classifyFile('src/App.generated.js').eligible, false)
  assert.equal(classifyFile('package-lock.json').eligible, false)
  assert.equal(classifyFile('src/data.json').eligible, false)
})

test('Babel analysis extracts LOC, physical lines, logical lines, and functions', () => {
  const source = [
    '// comment',
    'export function add(a, b) {',
    '  const result = a + b;',
    '  return result;',
    '}',
    '',
    'const multiply = (a, b) => a * b;',
  ].join('\n')
  const result = analyzeJavascript(source, 'src/math.js')
  assert.equal(result.physicalLines, 7)
  assert.equal(result.loc, 5)
  assert.equal(result.functionCount, 2)
  assert.equal(result.logicalLines, 4)
  assert.ok(result.averageFunctionSize > 0)
})

test('malformed JavaScript parsing throws instead of crashing the caller', () => {
  assert.throws(() => analyzeJavascript('function broken( {', 'src/broken.js'))
})
