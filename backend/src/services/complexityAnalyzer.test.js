import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeComplexity } from './complexityAnalyzer.js'

test('calculates cyclomatic complexity for branches, loops, and logical expressions', () => {
  const result = analyzeComplexity(`
function complex(a, b) {
  if (a) {
    while (b) {
      b--;
    }
  } else if (b) {
    switch (a) {
      case 1:
        break;
      case 2:
        break;
    }
  }
  try {
    a && b || a;
  } catch (error) {
    return error;
  }
  return a ? b : a;
}
`, 'src/complex.js')

  const fn = result.functions[0]
  assert.equal(fn.cyclomaticComplexity, 10)
  assert.equal(result.cyclomatic.total, 10)
  assert.equal(result.functionCount, 1)
})

test('counts function forms without double-counting nested functions', () => {
  const result = analyzeComplexity(`
function declared() {
  const arrow = () => {
    if (true) return 1;
  };
  const expression = function inner() {};
  return arrow;
}
const object = {
  method() {
    return 1;
  },
};
class Example {
  run() {}
}
`, 'src/functions.js')

  assert.equal(result.functionCount, 5)
  assert.equal(result.functions.filter((item) => item.type === 'ArrowFunctionExpression').length, 1)
  assert.equal(result.functions.filter((item) => item.type === 'FunctionExpression').length, 1)
  assert.equal(result.functions.filter((item) => item.type === 'ObjectMethod').length, 1)
  assert.equal(result.functions.filter((item) => item.type === 'ClassMethod').length, 1)
})

test('calculates function length, nesting, and normalized maintainability', () => {
  const result = analyzeComplexity(`
function nested(a) {
  if (a) {
    for (let i = 0; i < 3; i++) {
      if (i > 1) {
        switch (i) {
          case 2:
            break;
        }
      }
    }
  }
  return a;
}
`, 'src/nested.js')

  const fn = result.functions[0]
  assert.equal(fn.length, 13)
  assert.equal(fn.nestingDepth, 4)
  assert.ok(fn.maintainabilityIndex >= 0 && fn.maintainabilityIndex <= 100)
  assert.ok(result.maintainabilityIndex >= 0 && result.maintainabilityIndex <= 100)
})

test('handles ternaries, arrow functions, and parsing errors', () => {
  const result = analyzeComplexity('const choose = (a, b) => a ? a : b;', 'src/arrow.js')
  assert.equal(result.functionCount, 1)
  assert.equal(result.functions[0].cyclomaticComplexity, 2)
  assert.throws(
    () => analyzeComplexity('function broken( {', 'src/broken.js'),
    /Unable to parse this file/,
  )
})
