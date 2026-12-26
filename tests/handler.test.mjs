import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, youtubeId, sha256 } from '../supabase/functions/mentor-api/handler.js';

test('youtube links are parsed and other hosts rejected', () => {
  for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=2', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ']) assert.equal(youtubeId(u), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
});
test('sha256', async () => assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
test('admin actions need a session', async () => {
  const h = createHandler({ db: {} });
  for (const action of ['addVideo', 'addEbook', 'orders', 'setOrder', 'remove', 'uploadUrl', 'changePassword']) {
    const r = await h(new Request('http://x', { method: 'POST', body: JSON.stringify({ action }) }));
    assert.equal(r.status, 401, action);
  }
});
test('prototype names are not actions', async () => {
  const r = await createHandler({ db: {} })(new Request('http://x', { method: 'POST', body: '{"action":"toString"}' }));
  assert.equal(r.status, 404);
});
