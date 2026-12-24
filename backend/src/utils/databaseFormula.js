/**
 * Sandboxed formula evaluator for custom databases.
 *
 * No eval / Function / dynamic imports: a tiny tokenizer and recursive-descent
 * parser build an AST once, then the evaluator only walks that AST. Property
 * values are passed in a plain object keyed by property name (referenced as
 * {Property Name} or prop("Property Name")).
 */

const MAX_EXPRESSION_LENGTH = 500;
const MAX_DEPTH = 40;

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '{') {
      const end = source.indexOf('}', i + 1);
      if (end === -1) throw new Error('Unclosed property reference');
      const name = source.slice(i + 1, end).trim();
      if (!name) throw new Error('Empty property reference');
      tokens.push({ type: 'ref', value: name });
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let value = '';
      i += 1;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          value += source[i + 1];
          i += 2;
        } else if (source[i] === ch) {
          closed = true;
          i += 1;
          break;
        } else {
          value += source[i];
          i += 1;
        }
      }
      if (!closed) throw new Error('Unclosed string');
      tokens.push({ type: 'string', value });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(source[i + 1] || ''))) {
      let value = '';
      while (i < source.length && /[\d.]/.test(source[i])) {
        value += source[i];
        i += 1;
      }
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error('Invalid number');
      tokens.push({ type: 'number', value: number });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let value = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) {
        value += source[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%><!(),'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  tokens.push({ type: 'eof', value: null });
  return tokens;
}

export function compileFormula(source) {
  const expression = String(source ?? '').trim();
  if (!expression) throw new Error('Formula expression is required');
  if (expression.length > MAX_EXPRESSION_LENGTH) throw new Error('Formula is too long');
  const tokens = tokenize(expression);
  let index = 0;
  let depth = 0;

  const peek = () => tokens[index];
  const next = () => {
    const token = tokens[index];
    index += 1;
    return token;
  };
  const matchOp = (value) => {
    if (peek().type === 'op' && peek().value === value) {
      next();
      return true;
    }
    return false;
  };
  const enter = () => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new Error('Formula is nested too deeply');
  };
  const leave = () => {
    depth -= 1;
  };

  function parsePrimary() {
    enter();
    try {
      const token = peek();
      if (token.type === 'number' || token.type === 'string') {
        next();
        return { kind: 'literal', value: token.value };
      }
      if (token.type === 'ref') {
        next();
        return { kind: 'ref', name: token.value };
      }
      if (token.type === 'ident') {
        next();
        const lower = token.value.toLowerCase();
        if (lower === 'true') return { kind: 'literal', value: true };
        if (lower === 'false') return { kind: 'literal', value: false };
        if (lower === 'null') return { kind: 'literal', value: null };
        if (peek().type === '(') {
          next();
          const args = [];
          if (peek().type !== ')') {
            args.push(parseOr());
            while (peek().type === ',') {
              next();
              args.push(parseOr());
            }
          }
          if (next().type !== ')') throw new Error('Missing closing parenthesis');
          return { kind: 'call', name: lower, args };
        }
        return { kind: 'ref', name: token.value };
      }
      if (token.type === '(') {
        next();
        const inner = parseOr();
        if (next().type !== ')') throw new Error('Missing closing parenthesis');
        return inner;
      }
      throw new Error('Expected a value');
    } finally {
      leave();
    }
  }

  function parseUnary() {
    if (peek().type === 'op' && (peek().value === '!' || peek().value === '-')) {
      const op = next().value;
      return { kind: 'unary', op, arg: parseUnary() };
    }
    return parsePrimary();
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (peek().type === 'op' && ['*', '/', '%'].includes(peek().value)) {
      const op = next().value;
      left = { kind: 'binary', op, left, right: parseUnary() };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek().type === 'op' && ['+', '-'].includes(peek().value)) {
      const op = next().value;
      left = { kind: 'binary', op, left, right: parseMultiplicative() };
    }
    return left;
  }

  function parseComparison() {
    let left = parseAdditive();
    while (peek().type === 'op' && ['==', '!=', '>', '>=', '<', '<='].includes(peek().value)) {
      const op = next().value;
      left = { kind: 'binary', op, left, right: parseAdditive() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseComparison();
    while (matchOp('&&')) left = { kind: 'binary', op: '&&', left, right: parseComparison() };
    return left;
  }

  function parseOr() {
    let left = parseAnd();
    while (matchOp('||')) left = { kind: 'binary', op: '||', left, right: parseAnd() };
    return left;
  }

  const ast = parseOr();
  if (peek().type !== 'eof') throw new Error('Unexpected trailing input');
  return ast;
}

function isBlank(value) {
  return value === null || value === undefined || value === '';
}

function toNumber(value) {
  if (isBlank(value)) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function toBool(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value.length > 0 && value.toLowerCase() !== 'false';
  return Boolean(value);
}

function compare(op, left, right) {
  if (typeof left === 'number' || typeof right === 'number') {
    const a = toNumber(left);
    const b = toNumber(right);
    if (op === '==') return a === b;
    if (op === '!=') return a !== b;
    if (op === '>') return a > b;
    if (op === '>=') return a >= b;
    if (op === '<') return a < b;
    return a <= b;
  }
  const a = String(left ?? '');
  const b = String(right ?? '');
  if (op === '==') return a === b;
  if (op === '!=') return a !== b;
  if (op === '>') return a > b;
  if (op === '>=') return a >= b;
  if (op === '<') return a < b;
  return a <= b;
}

function daysBetween(a, b) {
  const first = Date.parse(`${String(a ?? '').slice(0, 10)}T00:00:00Z`);
  const second = Date.parse(`${String(b ?? '').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
  return Math.round((second - first) / 86400000);
}

function callFunction(name, args) {
  const values = args;
  switch (name) {
    case 'prop':
      return values[0] ?? null;
    case 'if':
      return toBool(values[0]) ? values[1] ?? null : values[2] ?? null;
    case 'round': {
      const digits = Math.max(0, Math.min(6, Number(values[1]) || 0));
      const factor = 10 ** digits;
      return Math.round(toNumber(values[0]) * factor) / factor;
    }
    case 'floor':
      return Math.floor(toNumber(values[0]));
    case 'ceil':
      return Math.ceil(toNumber(values[0]));
    case 'abs':
      return Math.abs(toNumber(values[0]));
    case 'min':
      return Math.min(...values.map(toNumber));
    case 'max':
      return Math.max(...values.map(toNumber));
    case 'len':
      return values[0] === null || values[0] === undefined ? 0 : String(values[0]).length;
    case 'lower':
      return String(values[0] ?? '').toLowerCase();
    case 'upper':
      return String(values[0] ?? '').toUpperCase();
    case 'concat':
      return values.map((value) => (value ?? '')).join('');
    case 'isblank':
      return isBlank(values[0]);
    case 'today':
      return new Date().toISOString().slice(0, 10);
    case 'datediff':
      return daysBetween(values[0], values[1]);
    case 'sum': {
      const items = Array.isArray(values[0]) ? values[0] : values;
      return items.reduce((total, value) => total + toNumber(value), 0);
    }
    default:
      throw new Error(`Unknown function "${name}"`);
  }
}

function evaluate(node, scope, depth = 0) {
  if (depth > MAX_DEPTH * 2) throw new Error('Formula is nested too deeply');
  switch (node.kind) {
    case 'literal':
      return node.value;
    case 'ref':
      return scope[node.name] ?? null;
    case 'unary': {
      const value = evaluate(node.arg, scope, depth + 1);
      return node.op === '!' ? !toBool(value) : -toNumber(value);
    }
    case 'binary': {
      if (node.op === '&&') {
        return toBool(evaluate(node.left, scope, depth + 1))
          ? toBool(evaluate(node.right, scope, depth + 1))
          : false;
      }
      if (node.op === '||') {
        return toBool(evaluate(node.left, scope, depth + 1))
          ? true
          : toBool(evaluate(node.right, scope, depth + 1));
      }
      const left = evaluate(node.left, scope, depth + 1);
      const right = evaluate(node.right, scope, depth + 1);
      if (node.op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          return `${left ?? ''}${right ?? ''}`;
        }
        return toNumber(left) + toNumber(right);
      }
      if (node.op === '-') return toNumber(left) - toNumber(right);
      if (node.op === '*') return toNumber(left) * toNumber(right);
      if (node.op === '/') {
        const divisor = toNumber(right);
        return divisor === 0 ? null : toNumber(left) / divisor;
      }
      if (node.op === '%') {
        const divisor = toNumber(right);
        return divisor === 0 ? null : toNumber(left) % divisor;
      }
      return compare(node.op, left, right);
    }
    case 'call': {
      const args = node.args.map((arg) => evaluate(arg, scope, depth + 1));
      return callFunction(node.name, args);
    }
    default:
      throw new Error('Unsupported formula node');
  }
}

export function evaluateFormula(ast, scope = {}) {
  return evaluate(ast, scope);
}

export function validateFormula(expression) {
  compileFormula(expression);
  return true;
}

export default { compileFormula, evaluateFormula, validateFormula };
