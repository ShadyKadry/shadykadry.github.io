import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLink, parseAddLink, initials } from '../js/links.js';
import { migrate } from '../js/store.js';

test('makeLink validates name and address', () => {
  assert.deepEqual(makeLink({ name: ' Bookwise ', url: 'https://example.org/x', hint: 'Read' }, 'a'),
    { id: 'a', name: 'Bookwise', url: 'https://example.org/x', hint: 'Read' });
  assert.throws(() => makeLink({ name: '', url: 'https://a.b' }, 'a'), /name/);
  assert.throws(() => makeLink({ name: 'x', url: 'not a url' }, 'a'), /valid/);
  assert.throws(() => makeLink({ name: 'x', url: 'javascript:alert(1)' }, 'a'), /Only web/);
});

test('parseAddLink reads the add-link address', () => {
  const h = '#/add-link?' + new URLSearchParams({ name: 'Bookwise', url: 'https://example.org/', hint: 'Read' });
  assert.deepEqual(parseAddLink(h), { name: 'Bookwise', url: 'https://example.org/', hint: 'Read' });
  assert.equal(parseAddLink('#/home'), null);
  assert.equal(parseAddLink('#/add-link?name=x'), null);
});

test('initials and old data without links', () => {
  assert.equal(initials('Bookwise'), 'B');
  assert.equal(initials('work portal'), 'WP');
  assert.deepEqual(migrate({ version: 1, todos: [] }).links, []);
});
