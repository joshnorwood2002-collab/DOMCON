// The archive of endings as it is read back from storage: what a file keeps
// (whose it was, and the ending's caption as it was printed for them), and
// that nothing read back is believed.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SaveStore } from '../contracts.ts';
import { ARCHIVE_SLOT, addToArchive, endingsReached, loadArchive } from './store.ts';

function memory(first: Record<string, string> = {}): SaveStore {
  const kept = new Map<string, string>(Object.entries(first));
  return {
    read: (slot) => kept.get(slot) ?? null,
    write: (slot, text) => {
      kept.set(slot, text);
      return true;
    },
    remove: (slot) => {
      kept.delete(slot);
    },
  };
}

test('the archive keeps whose file it was and the caption as it was printed for them', () => {
  const store = memory();
  addToArchive(store, { id: 'not_fetched', date: '2026-12-25', leaves: 61, who: 'Marta M.', about: 'She held herself in readiness.' });
  addToArchive(store, { id: 'taken_on', date: '2026-12-26', leaves: 66, who: 'Robin T.', about: 'A place had been kept for them.' });
  const back = loadArchive(store);
  assert.deepEqual(back, [
    { id: 'not_fetched', date: '2026-12-25', leaves: 61, who: 'Marta M.', about: 'She held herself in readiness.' },
    { id: 'taken_on', date: '2026-12-26', leaves: 66, who: 'Robin T.', about: 'A place had been kept for them.' },
  ]);
  assert.deepEqual(endingsReached(back), ['not_fetched', 'taken_on']);
});

test('a file closed before captions or names were kept has neither, and is still a file', () => {
  const store = memory({ [ARCHIVE_SLOT]: JSON.stringify([{ id: 'like_a_dog', date: '2026-11-02', leaves: 58 }]) });
  assert.deepEqual(loadArchive(store), [{ id: 'like_a_dog', date: '2026-11-02', leaves: 58 }]);
});

test('a caption read back is one line of plain text, without braces, and not long', () => {
  const read = (about: unknown): string | undefined => loadArchive(memory({ [ARCHIVE_SLOT]: JSON.stringify([{ id: 'taken_on', date: '', leaves: 1, about }]) }))[0]?.about;
  assert.equal(read('A place had been kept for {him}.'), 'A place had been kept for him .', 'a brace is never shown: what was inside it stays as plain words');
  assert.equal(read('  two\nlines\tand\u0000a\u202Econtrol  '), 'two lines and a control');
  assert.equal(read('<b>bold</b>'), '<b>bold</b>', 'markup is only text: the archive writes it as text');
  assert.equal(Array.from(read('x'.repeat(5000)) ?? '').length, 160);
  for (const nothing of ['', '   ', '{}', 7, null, {}, ['a'], true]) assert.equal(read(nothing), undefined, JSON.stringify(nothing));
});

test('what is not an archive is no archive', () => {
  for (const raw of ['', 'not json', '{}', '7', 'null', '[7, null, "x", {"id": 7}, {"id": "Bad Id"}, {"id": "__proto__"}]']) {
    assert.deepEqual(loadArchive(memory({ [ARCHIVE_SLOT]: raw })), [], raw);
  }
  // Five hundred files are read and no more.
  const many = JSON.stringify(Array.from({ length: 700 }, () => ({ id: 'like_a_dog', date: '2026-01-01', leaves: 1 })));
  assert.equal(loadArchive(memory({ [ARCHIVE_SLOT]: many })).length, 500);
});
