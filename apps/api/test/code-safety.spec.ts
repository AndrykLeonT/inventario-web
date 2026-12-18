// What the code must not do (HT-24, RNF-SEG-03). Not a proof, a net: whoever adds one of these has to read this file,
// and either does it another way or adds the line to the list on purpose, with the reason.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** The source files of `dir` (relative to the repository), except what is generated and the tests. */
function sources(dir: string, extensions: string[]): { file: string; text: string }[] {
  const base = path.join(ROOT, dir);
  return readdirSync(base, { recursive: true, encoding: 'utf8' })
    .filter((file) => extensions.some((ext) => file.endsWith(ext)))
    .filter((file) => !/(^|[\\/])(generated|node_modules|build|dist|\.svelte-kit)[\\/]/.test(file))
    .filter((file) => !/\.(spec|test)\.ts$/.test(file))
    .map((file) => ({
      file: path.join(dir, file),
      text: readFileSync(path.join(base, file), 'utf8'),
    }));
}

/** Files that may do it, each with the reason. Empty today. */
const ALLOWED = new Set<string>();

function offenders(files: { file: string; text: string }[], pattern: RegExp): string[] {
  return files
    .filter(({ file, text }) => pattern.test(text) && !ALLOWED.has(file))
    .map(({ file }) => file);
}

describe('the API', () => {
  const api = sources('apps/api/src', ['.ts']).concat(sources('apps/api/scripts', ['.ts']));

  it('finds its own files (the check is not blind)', () => {
    expect(api.length).toBeGreaterThan(30);
  });

  it('never builds SQL out of text: no `$queryRawUnsafe` or `$executeRawUnsafe`', () => {
    expect(offenders(api, /\$(queryRaw|executeRaw)Unsafe/)).toEqual([]);
  });

  it('writes raw queries only as tagged templates, which Prisma parameterizes (`$queryRaw` followed by a template, or `Prisma.sql`), never with a text', () => {
    // `$executeRaw(Prisma.sql`...`)` is the same template. The one use of `Prisma.raw` is the role of the transaction, which
    // an identifier cannot be a parameter for: it is checked against a fixed list first (`validateContext`).
    expect(offenders(api, /\$(queryRaw|executeRaw)\s*\((?!\s*Prisma\.sql`)/)).toEqual([]);
  });

  it('uses `Prisma.raw` in two places only: the role of the transaction and the registry of the suggestions', () => {
    const files = api
      .filter(({ text }) => /Prisma\.raw\s*\(/.test(text))
      .map(({ file }) => file.replace(/\\/g, '/'));
    expect(files.sort()).toEqual([
      'apps/api/src/prisma/transaction.service.ts',
      'apps/api/src/sugerencias/fuentes.ts',
    ]);
  });

  it('in the registry of the suggestions `Prisma.raw` only gets a fixed word or an identifier that was checked', () => {
    const registry = api.find(({ file }) =>
      file.replace(/\\/g, '/').endsWith('sugerencias/fuentes.ts'),
    )!;
    const uses = registry.text.match(/Prisma\.raw\s*\(/g) ?? [];
    const allowed =
      registry.text.match(/Prisma\.raw\('[a-z_]+'\)|Prisma\.raw\(`"\$\{name\}"`\)/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    expect(allowed.length).toBe(uses.length);
    // and the identifier is checked right before
    expect(registry.text).toMatch(/IDENTIFIER\.test\(name\)\) throw/);
  });

  it('does not run code that comes as text', () => {
    expect(offenders(api, /\beval\s*\(|new Function\s*\(/)).toEqual([]);
  });

  it('does not mix text into a query with `+` or a template in the `pg` queries of the scripts', () => {
    // `client.query(`SELECT ... ${x}`)` would put a value in the text of the query; the values go as parameters.
    // The only thing that may go into the text is a name that `pg` escapes: `${pg.escapeIdentifier(name)}`.
    const scripts = sources('apps/api/scripts', ['.ts']);
    const unescaped = /\.query(?:<[^>]*>)?\(\s*`[^`]*\$\{(?!pg\.escape(Identifier|Literal)\()/;
    expect(offenders(scripts, unescaped)).toEqual([]);
  });
});

describe('the web', () => {
  const web = sources('apps/web/src', ['.ts', '.svelte']);

  it('finds its own files (the check is not blind)', () => {
    expect(web.length).toBeGreaterThan(30);
  });

  it('never writes HTML that was not escaped: no `{@html}`, `innerHTML` or `document.write`', () => {
    expect(
      offenders(
        web,
        /\{@html\b|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\s*\(/,
      ),
    ).toEqual([]);
  });

  it('does not run code that comes as text', () => {
    expect(offenders(web, /\beval\s*\(|new Function\s*\(/)).toEqual([]);
  });

  it('does not keep the session or secrets where a script can read them', () => {
    expect(offenders(web, /localStorage|sessionStorage|document\.cookie/)).toEqual([]);
  });
});
