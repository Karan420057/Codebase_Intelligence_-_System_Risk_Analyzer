import { parse } from '@babel/parser'

const functionTypes = new Set([
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'ObjectMethod',
  'ClassMethod',
  'ClassPrivateMethod',
])

const loopTypes = new Set([
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
])

const nestingTypes = new Set([
  'IfStatement',
  ...loopTypes,
  'SwitchStatement',
  'ConditionalExpression',
  'TryStatement',
  'CatchClause',
])

const ignoredKeys = new Set([
  'loc',
  'start',
  'end',
  'extra',
  'comments',
  'tokens',
])

function getParserPlugins(path) {
  const extension = path.split('.').pop()?.toLowerCase()
  if (['ts', 'mts', 'cts'].includes(extension)) return ['typescript']
  if (extension === 'tsx') {
    return [['typescript', { isTSX: true, allExtensions: true }], 'jsx']
  }
  return ['jsx']
}

function getFunctionName(node, parent) {
  if (node.id?.name) return node.id.name
  if (parent?.type === 'VariableDeclarator' && parent.id?.name) return parent.id.name
  if (parent?.type === 'AssignmentExpression') {
    if (parent.left?.type === 'Identifier') return parent.left.name
    if (parent.left?.type === 'MemberExpression') {
      return parent.left.property?.name || parent.left.property?.value || null
    }
  }
  if (node.key?.name || node.key?.value) return node.key.name || node.key.value
  if (parent?.type === 'ObjectProperty') return parent.key?.name || parent.key?.value || null
  return null
}

function getFunctionLabel(name, line) {
  return name || `Inline Function (Line ${line || '?'})`
}

function countLines(source) {
  const text = typeof source === 'string' ? source : ''
  if (!text) return 0
  return text.split(/\r\n?|\n/)
    .filter((line) => line.trim()).length
}

function forEachAstNode(root, visitor, stopAtNestedFunctions = false) {
  const stack = [{ node: root, parent: null, key: null, depth: 0 }]
  while (stack.length) {
    const current = stack.pop()
    const { node, parent, key, depth } = current
    if (!node || typeof node.type !== 'string') continue
    if (stopAtNestedFunctions && node !== root && functionTypes.has(node.type)) continue

    visitor(node, parent, key, depth)

    for (const [childKey, value] of Object.entries(node)) {
      if (ignoredKeys.has(childKey)) continue
      if (Array.isArray(value)) {
        for (let index = value.length - 1; index >= 0; index -= 1) {
          const child = value[index]
          if (child && typeof child === 'object') {
            stack.push({ node: child, parent: node, key: childKey, depth })
          }
        }
      } else if (value && typeof value === 'object') {
        stack.push({ node: value, parent: node, key: childKey, depth })
      }
    }
  }
}

function calculateCyclomatic(root) {
  let complexity = 1
  forEachAstNode(root, (node) => {
    if (node.type === 'IfStatement') complexity += 1
    else if (node.type === 'SwitchStatement') {
      complexity += (node.cases || []).filter((item) => item.test).length
    } else if (loopTypes.has(node.type)) complexity += 1
    else if (node.type === 'ConditionalExpression') complexity += 1
    else if (node.type === 'CatchClause') complexity += 1
    else if (
      node.type === 'BinaryExpression'
      && (node.operator === '&&' || node.operator === '||')
    ) complexity += 1
    else if (
      node.type === 'LogicalExpression'
      && (node.operator === '&&' || node.operator === '||')
    ) complexity += 1
  }, true)
  return complexity
}

function calculateFunctionNesting(root) {
  let maxDepth = 0
  const stack = [{ node: root, depth: 0, key: null }]

  while (stack.length) {
    const current = stack.pop()
    const { node, depth, key } = current
    if (!node || typeof node.type !== 'string') continue
    if (node !== root && functionTypes.has(node.type)) continue

    let nextDepth = depth
    if (nestingTypes.has(node.type)) {
      if (node.type === 'IfStatement' && key === 'alternate') {
        nextDepth = depth
      } else {
        nextDepth = depth + 1
      }
      maxDepth = Math.max(maxDepth, nextDepth)
    }

    for (const [childKey, value] of Object.entries(node)) {
      if (ignoredKeys.has(childKey)) continue
      if (Array.isArray(value)) {
        for (let index = value.length - 1; index >= 0; index -= 1) {
          const child = value[index]
          if (child && typeof child === 'object') {
            stack.push({
              node: child,
              depth: childKey === 'alternate' && child.type === 'IfStatement'
                ? depth
                : nextDepth,
              key: childKey,
            })
          }
        }
      } else if (value && typeof value === 'object') {
        stack.push({
          node: value,
          depth: childKey === 'alternate' && value.type === 'IfStatement'
            ? depth
            : nextDepth,
          key: childKey,
        })
      }
    }
  }
  return maxDepth
}

function calculateFileNesting(ast) {
  let maxDepth = 0
  const stack = [{ node: ast.program, depth: 0, key: null }]
  while (stack.length) {
    const current = stack.pop()
    const { node, depth, key } = current
    if (!node || typeof node.type !== 'string') continue

    let nextDepth = depth
    if (nestingTypes.has(node.type)) {
      nextDepth = node.type === 'IfStatement' && key === 'alternate'
        ? depth
        : depth + 1
      maxDepth = Math.max(maxDepth, nextDepth)
    }

    for (const [childKey, value] of Object.entries(node)) {
      if (ignoredKeys.has(childKey)) continue
      if (Array.isArray(value)) {
        for (let index = value.length - 1; index >= 0; index -= 1) {
          const child = value[index]
          if (child && typeof child === 'object') {
            stack.push({
              node: child,
              depth: childKey === 'alternate' && child.type === 'IfStatement'
                ? depth
                : nextDepth,
              key: childKey,
            })
          }
        }
      } else if (value && typeof value === 'object') {
        stack.push({
          node: value,
          depth: childKey === 'alternate' && value.type === 'IfStatement'
            ? depth
            : nextDepth,
          key: childKey,
        })
      }
    }
  }
  return maxDepth
}

function extractHalstead(root, stopAtNestedFunctions = false) {
  const operators = new Map()
  const operands = new Map()
  const add = (map, name) => {
    if (!name) return
    map.set(name, (map.get(name) || 0) + 1)
  }

  forEachAstNode(root, (node) => {
    if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') {
      add(operators, node.operator)
    } else if (node.type === 'UnaryExpression') {
      add(operators, node.operator)
    } else if (node.type === 'UpdateExpression') {
      add(operators, node.operator)
    } else if (node.type === 'AssignmentExpression') {
      add(operators, node.operator)
    } else if (node.type === 'ConditionalExpression') {
      add(operators, '?:')
    } else if (node.type === 'CallExpression') {
      add(operators, 'call')
    } else if (node.type === 'MemberExpression') {
      add(operators, '.')
    } else if (
      ['IfStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement',
        'WhileStatement', 'DoWhileStatement', 'SwitchStatement', 'CatchClause',
        'ReturnStatement', 'ThrowStatement', 'AwaitExpression', 'YieldExpression',
        'VariableDeclaration'].includes(node.type)
    ) {
      add(operators, node.type)
    }

    if (node.type === 'Identifier') add(operands, node.name)
    else if (
      node.type === 'StringLiteral'
      || node.type === 'NumericLiteral'
      || node.type === 'BooleanLiteral'
      || node.type === 'NullLiteral'
      || node.type === 'BigIntLiteral'
      || node.type === 'DecimalLiteral'
      || node.type === 'RegExpLiteral'
    ) add(operands, String(node.value))
  }, stopAtNestedFunctions)

  const uniqueOperators = operators.size
  const uniqueOperands = operands.size
  const operatorCount = [...operators.values()].reduce((total, value) => total + value, 0)
  const operandCount = [...operands.values()].reduce((total, value) => total + value, 0)
  const vocabulary = uniqueOperators + uniqueOperands
  const length = operatorCount + operandCount
  const volume = vocabulary > 0
    ? length * Math.log2(vocabulary)
    : 0

  return {
    operators: operatorCount,
    operands: operandCount,
    distinctOperators: uniqueOperators,
    distinctOperands: uniqueOperands,
    volume: round(volume),
  }
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function calculateMaintainability(linesOfCode, cyclomaticComplexity, halsteadVolume) {
  if (!Number.isFinite(linesOfCode) || linesOfCode <= 0) return 100
  if (!Number.isFinite(halsteadVolume) || halsteadVolume <= 0) return 100
  const raw = 171
    - (5.2 * Math.log(halsteadVolume))
    - (0.23 * cyclomaticComplexity)
    - (16.2 * Math.log(linesOfCode))
  return round(Math.max(0, Math.min(100, raw)))
}

export function analyzeComplexity(source, path) {
  let ast
  try {
    ast = parse(source, {
      sourceType: 'unambiguous',
      plugins: getParserPlugins(path),
      errorRecovery: false,
    })
  } catch (error) {
    const location = error.loc
    const position = location ? ` at line ${location.line}, column ${location.column + 1}` : ''
    throw new Error(`Unable to parse this file${position}: ${error.message}`)
  }

  const functions = []
  const stack = ast.program.body.map((node) => ({
    node,
    parent: ast.program,
  }))

  while (stack.length) {
    const { node, parent } = stack.pop()
    if (!node || typeof node !== 'object' || typeof node.type !== 'string') continue

    if (functionTypes.has(node.type)) {
      const name = getFunctionName(node, parent)
      const line = node.loc?.start.line ?? null
      const endLine = node.loc?.end.line ?? line
      const length = line && endLine ? endLine - line + 1 : 0
      const cyclomatic = calculateCyclomatic(node)
      const nestingDepth = calculateFunctionNesting(node)
      const halstead = extractHalstead(node, true)
      const maintainabilityIndex = calculateMaintainability(length, cyclomatic, halstead.volume)

      functions.push({
        name,
        label: getFunctionLabel(name, line),
        type: node.type,
        path,
        line,
        endLine,
        length,
        cyclomaticComplexity: cyclomatic,
        nestingDepth,
        maintainabilityIndex,
        halstead,
      })
    }

    for (const [key, value] of Object.entries(node)) {
      if (ignoredKeys.has(key)) continue
      if (Array.isArray(value)) {
        for (const child of value) {
          if (child && typeof child === 'object') stack.push({ node: child, parent: node })
        }
      } else if (value && typeof value === 'object') {
        stack.push({ node: value, parent: node })
      }
    }
  }

  functions.sort((first, second) =>
    (first.line || 0) - (second.line || 0)
    || first.label.localeCompare(second.label),
  )

  const linesOfCode = countLines(source)
  const fileCyclomatic = functions.length
    ? functions.reduce((sum, item) => sum + item.cyclomaticComplexity, 0)
    : calculateCyclomatic(ast.program)
  const averageCyclomatic = functions.length
    ? fileCyclomatic / functions.length
    : 0
  const maximumCyclomatic = functions.length
    ? Math.max(...functions.map((item) => item.cyclomaticComplexity))
    : 0
  const maximumFunctionLength = functions.length
    ? Math.max(...functions.map((item) => item.length))
    : 0
  const averageFunctionLength = functions.length
    ? functions.reduce((sum, item) => sum + item.length, 0) / functions.length
    : 0
  const averageNestingDepth = functions.length
    ? functions.reduce((sum, item) => sum + item.nestingDepth, 0) / functions.length
    : 0
  const maximumNestingDepth = calculateFileNesting(ast)
  const halstead = extractHalstead(ast.program)
  const maintainabilityIndex = calculateMaintainability(
    linesOfCode,
    fileCyclomatic,
    halstead.volume,
  )

  return {
    path,
    linesOfCode,
    functionCount: functions.length,
    functions,
    cyclomatic: {
      average: round(averageCyclomatic),
      maximum: maximumCyclomatic,
      total: fileCyclomatic,
    },
    nestingDepth: {
      maximum: maximumNestingDepth,
      maximumPerFunction: functions.length
        ? Math.max(...functions.map((item) => item.nestingDepth))
        : 0,
      average: round(averageNestingDepth),
    },
    functionLength: {
      average: round(averageFunctionLength),
      maximum: maximumFunctionLength,
    },
    maintainabilityIndex,
    halstead,
  }
}
