// Reads the script files from a folder. Node-only: this is the one part of the
// story language that touches the disk, so that parsing and checking stay pure
// and can run anywhere.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { SourceFile } from './parse.ts';

/**
 * Every *.docket file directly in the folder, sorted by file name. The order
 * matters only for the order things are shown in (tables keep declaration
 * order), so it is plain code-point order: the same on every machine.
 */
export async function loadStoryDir(dir: string): Promise<SourceFile[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.docket'))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return Promise.all(names.map(async (name) => ({ name, text: await readFile(path.join(dir, name), 'utf8') })));
}
