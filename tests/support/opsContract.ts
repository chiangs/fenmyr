// Reads the bridge's contract, src/shared/ops.ts, without running it: each operation, the area file that declares it, and
// the arguments it takes with what kind of value each one is. tests/opCoverage.ts checks that a test calls every operation,
// and tests/bridgeFuzz.ts builds its bad calls from the arguments.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OPS_FILE = path.join(ROOT, 'src/shared/ops.ts');
const rel = (file: string) => path.relative(ROOT, file);

export type ArgKind = 'string' | 'number' | 'boolean' | 'list' | 'object' | 'any';
export type Arg = {
  name: string;
  optional: boolean;
  kind: ArgKind;
  /** The first of the words an argument is one of (`'react' | 'html'`), which is a call's valid value. */
  word?: string;
};
export type OpInfo = { file: string; args: Arg[] };

const files = new Map<string, ts.SourceFile>();
const parse = (file: string, text?: string) => {
  if (text !== undefined) return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const known = files.get(file);
  if (known) return known;
  const made = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  files.set(file, made);
  return made;
};
const typeNamed = (file: ts.SourceFile, name: string) =>
  file.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === name);

// the module a name is imported from, as a file, or undefined when it isn't imported from a relative path
function importedFrom(file: ts.SourceFile, name: string): string | undefined {
  for (const s of file.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !s.moduleSpecifier.text.startsWith('.'))
      continue;
    const named = s.importClause?.namedBindings;
    if (named && ts.isNamedImports(named) && named.elements.some(el => el.name.text === name))
      return path.resolve(path.dirname(file.fileName), s.moduleSpecifier.text);
  }
  return undefined;
}

// The kind of value a type is. A name is followed to the alias it stands for, in its own file or the one it is imported
// from; what that doesn't settle (a type made with `typeof`, a generic) is `any`, which no value is wrong for.
function kindOf(node: ts.TypeNode, file: ts.SourceFile, depth = 0): { kind: ArgKind; word?: string } {
  if (depth > 4) return { kind: 'any' };
  if (ts.isParenthesizedTypeNode(node)) return kindOf(node.type, file, depth);
  switch (node.kind) {
    case ts.SyntaxKind.StringKeyword:
      return { kind: 'string' };
    case ts.SyntaxKind.NumberKeyword:
      return { kind: 'number' };
    case ts.SyntaxKind.BooleanKeyword:
      return { kind: 'boolean' };
  }
  if (ts.isLiteralTypeNode(node)) {
    if (ts.isStringLiteral(node.literal)) return { kind: 'string', word: node.literal.text };
    if (node.literal.kind === ts.SyntaxKind.TrueKeyword || node.literal.kind === ts.SyntaxKind.FalseKeyword)
      return { kind: 'boolean' };
  }
  if (ts.isArrayTypeNode(node)) return { kind: 'list' };
  if (ts.isTypeLiteralNode(node) || ts.isIntersectionTypeNode(node)) return { kind: 'object' };
  if (ts.isUnionTypeNode(node)) {
    const parts = node.types.map(t => kindOf(t, file, depth + 1)),
      first = parts[0];
    return first && parts.every(p => p.kind === first.kind) ? first : { kind: 'any' };
  }
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
    const name = node.typeName.text,
      own = typeNamed(file, name),
      from = own ? file.fileName : importedFrom(file, name),
      decl = own ?? (from ? typeNamed(parse(from), name) : undefined);
    return decl ? kindOf(decl.type, parse(from ?? file.fileName), depth + 1) : { kind: 'any' };
  }
  return { kind: 'any' };
}

function argsOf(op: ts.PropertySignature, file: ts.SourceFile): Arg[] {
  const body = op.type;
  assert(body && ts.isTypeLiteralNode(body), `${op.name.getText()} is not an { args, result } type`);
  const args = body.members.find(
    (m): m is ts.PropertySignature => ts.isPropertySignature(m) && m.name.getText() === 'args',
  );
  const type = args?.type;
  assert(type, `${op.name.getText()} has no args`);
  // `None` is the area's own name for no arguments
  if (!ts.isTypeLiteralNode(type)) return [];
  return type.members.flatMap(m => {
    if (!ts.isPropertySignature(m) || !m.type || !(ts.isIdentifier(m.name) || ts.isStringLiteral(m.name))) return [];
    return [{ name: m.name.text, optional: !!m.questionToken, ...kindOf(m.type, file) }];
  });
}

// each operation with the area file that declares it and the arguments it takes
export function readOps(): Map<string, OpInfo> {
  const root = parse(OPS_FILE),
    ops = typeNamed(root, 'Ops');
  assert(ops, 'src/shared/ops.ts has no `type Ops`');
  const areaFile = new Map<string, string>();
  for (const s of root.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    const named = s.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    for (const el of named.elements)
      areaFile.set(el.name.text, path.resolve(path.dirname(OPS_FILE), s.moduleSpecifier.text));
  }
  const found = new Map<string, OpInfo>();
  for (const part of ts.isIntersectionTypeNode(ops.type) ? ops.type.types : [ops.type]) {
    assert(
      ts.isTypeReferenceNode(part) && ts.isIdentifier(part.typeName),
      `Ops joins ${part.getText()}, not an area type`,
    );
    const area = part.typeName.text,
      file = areaFile.get(area);
    assert(file, `${area} is not imported from an area file in src/shared/ops.ts`);
    const source = parse(file),
      decl = typeNamed(source, area);
    assert(decl && ts.isTypeLiteralNode(decl.type), `${area} is not an object type in ${rel(file)}`);
    for (const m of decl.type.members) {
      assert(
        ts.isPropertySignature(m) && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)),
        `${area} in ${rel(file)} has a member this reader doesn't know: ${m.getText()}`,
      );
      assert(!found.has(m.name.text), `${m.name.text} is declared twice in the contract`);
      found.set(m.name.text, { file: rel(file), args: argsOf(m, source) });
    }
  }
  return found;
}
