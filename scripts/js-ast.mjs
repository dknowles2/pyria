/**
 * Lightweight ESTree parser and lexical scope walker backed by Acorn.
 *
 * Used by check-parse.mjs and i18n-code-checks.mjs so browser JS static checks
 * do not depend on the TypeScript 5.x compiler API (removed in TypeScript 7).
 */
import * as acorn from 'acorn';

export function parseModule(text) {
  return acorn.parse(text, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
  });
}

function bindPattern(pattern, scope, info) {
  if (!pattern) return;
  switch (pattern.type) {
    case 'Identifier':
      scope.set(pattern.name, info);
      break;
    case 'AssignmentPattern':
      bindPattern(pattern.left, scope, info);
      break;
    case 'RestElement':
      bindPattern(pattern.argument, scope, info);
      break;
    case 'ArrayPattern':
      for (const el of pattern.elements) bindPattern(el, scope, info);
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties) {
        bindPattern(prop.type === 'RestElement' ? prop.argument : prop.value, scope, info);
      }
      break;
  }
}

function isFunctionNode(node) {
  return (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  );
}

/** Collect `var` declarations inside a function/module body, stopping at nested functions. */
function collectVars(node, scope) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectVars(item, scope);
    return;
  }
  if (!node.type || isFunctionNode(node) || node.type === 'StaticBlock') return;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') {
    for (const decl of node.declarations) bindPattern(decl.id, scope, { kind: 'local' });
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    collectVars(node[key], scope);
  }
}

function collectBlockDecls(stmts, scope) {
  if (!Array.isArray(stmts)) return;
  for (const stmt of stmts) {
    if (!stmt) continue;
    if (stmt.type === 'ImportDeclaration') {
      const specifier = String(stmt.source.value);
      for (const spec of stmt.specifiers) {
        scope.set(spec.local.name, { kind: 'import', specifier });
      }
    } else if (stmt.type === 'VariableDeclaration' && stmt.kind !== 'var') {
      for (const decl of stmt.declarations) bindPattern(decl.id, scope, { kind: 'local' });
    } else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) {
      scope.set(stmt.id.name, { kind: 'local' });
    } else if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) {
      collectBlockDecls([stmt.declaration], scope);
    } else if (stmt.type === 'ExportDefaultDeclaration' && stmt.declaration?.id) {
      scope.set(stmt.declaration.id.name, { kind: 'local' });
    }
  }
}

/**
 * Walks an Acorn ESTree AST, calling `onNode(node, ctx)` with:
 *   - `ctx.resolve(name)`: `{ kind: 'import', specifier } | { kind: 'local' } | null`
 *   - `ctx.runsLater`: true inside any function or non-static class field initializer
 */
export function walkWithScopes(ast, onNode) {
  const scopes = [];

  function resolve(name) {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name);
    }
    return null;
  }

  function visitChildren(node, runsLater) {
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.type === 'string') visit(item, runsLater);
        }
      } else if (val && typeof val.type === 'string') {
        visit(val, runsLater);
      }
    }
  }

  function visit(node, runsLater) {
    onNode(node, { resolve, runsLater });

    if (node.type === 'Program') {
      const scope = new Map();
      collectBlockDecls(node.body, scope);
      collectVars(node.body, scope);
      scopes.push(scope);
      for (const stmt of node.body) visit(stmt, runsLater);
      scopes.pop();
      return;
    }

    if (isFunctionNode(node)) {
      const scope = new Map();
      if (node.type === 'FunctionExpression' && node.id) {
        scope.set(node.id.name, { kind: 'local' });
      }
      for (const param of node.params) bindPattern(param, scope, { kind: 'local' });
      if (node.body.type === 'BlockStatement') {
        collectBlockDecls(node.body.body, scope);
        collectVars(node.body.body, scope);
      }
      scopes.push(scope);
      for (const param of node.params) visit(param, true);
      if (node.body.type === 'BlockStatement') {
        for (const stmt of node.body.body) visit(stmt, true);
      } else {
        visit(node.body, true);
      }
      scopes.pop();
      return;
    }

    if (node.type === 'BlockStatement') {
      const scope = new Map();
      collectBlockDecls(node.body, scope);
      scopes.push(scope);
      for (const stmt of node.body) visit(stmt, runsLater);
      scopes.pop();
      return;
    }

    if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const scope = new Map();
      const init = node.type === 'ForStatement' ? node.init : node.left;
      if (init?.type === 'VariableDeclaration' && init.kind !== 'var') {
        for (const decl of init.declarations) bindPattern(decl.id, scope, { kind: 'local' });
      }
      scopes.push(scope);
      visitChildren(node, runsLater);
      scopes.pop();
      return;
    }

    if (node.type === 'CatchClause') {
      const scope = new Map();
      if (node.param) bindPattern(node.param, scope, { kind: 'local' });
      scopes.push(scope);
      visitChildren(node, runsLater);
      scopes.pop();
      return;
    }

    if (node.type === 'ClassExpression' && node.id) {
      const scope = new Map([[node.id.name, { kind: 'local' }]]);
      scopes.push(scope);
      visitChildren(node, runsLater);
      scopes.pop();
      return;
    }

    if (node.type === 'PropertyDefinition') {
      if (node.computed && node.key) visit(node.key, runsLater);
      if (node.value) visit(node.value, node.static ? runsLater : true);
      return;
    }

    if (node.type === 'StaticBlock') {
      const scope = new Map();
      collectBlockDecls(node.body, scope);
      collectVars(node.body, scope);
      scopes.push(scope);
      for (const stmt of node.body) visit(stmt, false);
      scopes.pop();
      return;
    }

    visitChildren(node, runsLater);
  }

  visit(ast, false);
}
