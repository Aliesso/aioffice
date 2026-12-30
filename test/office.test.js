import test from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../api/chat.js';
import { Live, trim } from '../src/live.js';
import { memoryStore } from '../src/store.js';
import { mockGemini, say } from './mock-gemini.js';

let ip = 0;
async function setup(t, reply, { key = '', serverKey = 'server-key' } = {}) {
  const mock = await mockGemini(reply), store = memoryStore(), addr = `10.0.0.${++ip}`;
  process.env.GEMINI_API_URL = mock.url;
  if (serverKey) process.env.GEMINI_API_KEY = serverKey; else delete process.env.GEMINI_API_KEY;
  t.after(mock.close);
  const call = (path, o) => POST(new Request('http://office.test' + path, { ...o, headers: { host: 'office.test', origin: 'http://office.test', 'x-real-ip': addr, ...o.headers } }));
  const open = () => new Live({ store, fetch: call, key: () => key }).load();
  return { live: await open(), open, mock, call };
}
const agent = (live, id) => live.agents.find(a => a.id === id), last = (live, id) => agent(live, id).messages.at(-1);

test('işçilər paralel işləyir, söhbətlər ayrıdır və qalır', async t => {
  const { live, open, mock } = await setup(t, b => ({ steps: [{ type: 'thought', signature: 'imza' }, say(`cavab: ${b.input.at(-1).content[0].text.split('\n')[0]}`)] }));
  await Promise.all([live.send('aysel', 'plan'), live.send('reshad', 'kod', true)]);
  assert.equal(last(live, 'aysel').text, 'cavab: plan'); assert.equal(last(live, 'reshad').text, 'cavab: [TASK] kod');
  assert.ok(mock.requests.every(r => r.input.length === 1 && r.store === false && r.key === 'server-key'));
  assert.match(mock.requests.find(r => /You are Rəşad/.test(r.system_instruction)).generation_config.thinking_level, /medium/);
  const again = await open(); await again.send('aysel', 'davam');
  assert.deepEqual(mock.requests.at(-1).input.slice(0, 3).map(s => s.type), ['user_input', 'thought', 'model_output']);
  assert.equal(mock.requests.at(-1).input[1].signature, 'imza');
  await again.clear('aysel'); assert.equal(agent(await open(), 'aysel').messages.length, 0);
});

test('fayl yazır, həmkarı oxuyur', async t => {
  const call = (id, name, args) => ({ type: 'function_call', id, name, arguments: args });
  const { live, mock } = await setup(t, (b, n) => [
    { steps: [say('Yazıram.'), call('1', 'write_file', { name: '../plan.md', content: '# Plan' }), call('2', 'write_file', { name: 'x' })] }, { steps: [say('Hazırdır.')] },
    { steps: [call('3', 'read_file', { name: '-plan.md' }), call('4', 'read_file', { name: 'constructor' }), call('5', 'list_files', {})] }, { steps: [say('Oxudum.')] }][n - 1]);
  await live.send('aysel', 'plan', true);
  assert.equal(last(live, 'aysel').text, 'Yazıram.\n\nHazırdır.');
  assert.deepEqual(Object.values(live.files), ['# Plan']);
  const [name] = last(live, 'aysel').files;
  assert.deepEqual(mock.requests[1].input.slice(-2).map(r => [r.type, r.call_id, r.is_error]), [['function_result', '1', false], ['function_result', '2', true]]);
  await live.send('elvin', 'oxu');
  const r = mock.requests.at(-1).input.slice(-3); assert.equal(name, '..-plan.md'.replace(/^\.+/, ''));
  assert.deepEqual(r.map(x => x.is_error), [false, true, false]); assert.equal(r[0].result[0].text, '# Plan');
});

test('dayandırma və yarımçıq cavab sonrakı söhbəti pozmur', async t => {
  const { live, mock } = await setup(t, (b, n) => n === 1 ? { steps: [say('uzun '.repeat(200))], delay: 15 }
    : n === 2 ? { status: 'incomplete', steps: [{ type: 'function_call', id: '1', name: 'write_file', arguments: { name: 'a', content: 'b' } }] } : { steps: [say('ok')] });
  const run = live.send('elvin', 'uzun'); await new Promise(r => setTimeout(r, 150)); live.stop('elvin'); await run;
  assert.equal(last(live, 'elvin').state, 'stopped'); assert.ok(last(live, 'elvin').text);
  await live.send('elvin', 'fayl'); assert.equal(last(live, 'elvin').state, 'error'); assert.deepEqual(live.files, {});
  await live.send('elvin', 'salam'); assert.equal(last(live, 'elvin').text, 'ok'); assert.ok(mock.requests.at(-1).input.every(s => s.type === 'user_input'));
});

test('limit dolanda növbəti pulsuz model, sonra aydın mesaj', async t => {
  let all = false;
  const { live, mock } = await setup(t, b => all || b.model === 'gemini-helium' ? { http: 429 } : { steps: [say('ok')] });
  await live.send('leyla', 'a'); assert.equal(last(live, 'leyla').text, 'ok'); assert.deepEqual(mock.requests.map(r => r.model), ['gemini-helium', 'gemini-3.5-flash-lite']);
  all = true; await live.send('leyla', 'b'); assert.match(last(live, 'leyla').error, /limit/); assert.equal(last(live, 'leyla').needsKey, true);
});

test('gec cavab verən model gözlənmir və növbəti mesajda birinci sınanmır', async t => {
  process.env.GEMINI_WAIT_MS = '150'; t.after(() => { delete process.env.GEMINI_WAIT_MS; });
  const { live, mock } = await setup(t, async b => { if (b.model === 'gemini-helium') await new Promise(r => setTimeout(r, 1500)); return { steps: [say('ok')] }; }, { key: 'slow-own-key' });
  const t0 = Date.now(); await live.send('leyla', 'a');
  assert.equal(last(live, 'leyla').text, 'ok'); assert.ok(Date.now() - t0 < 1200);
  await live.send('leyla', 'b');
  assert.deepEqual(mock.requests.map(r => r.model), ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  assert.equal(mock.requests[0].generation_config.thinking_level, 'minimal');
});

test('açar: yoxdursa izah, istifadəçininki varsa o işlənir', async t => {
  const a = await setup(t, () => ({ steps: [say('ok')] }), { serverKey: '' });
  await a.live.send('nigar', 'x'); assert.equal(last(a.live, 'nigar').needsKey, true); assert.equal(a.mock.requests.length, 0);
  const b = await setup(t, () => ({ http: 400, message: 'API key not valid' }), { key: 'mine' });
  await b.live.send('nigar', 'x'); assert.equal(b.mock.requests[0].key, 'mine'); assert.match(last(b.live, 'nigar').error, /Əlavə etdiyin/);
});

test('server kənar sayt, səhv sorğu və həddən çox mesajı rədd edir', async t => {
  const { call } = await setup(t, () => ({ steps: [say('ok')] }));
  const ok = JSON.stringify({ agent: 'aysel', input: [{ type: 'user_input', content: 'x' }] }), post = (body, headers) => call('/api/chat', { method: 'POST', body, headers }).then(r => r.status);
  assert.equal(await post(ok, { origin: 'http://evil.com' }), 403);
  assert.equal(await post('{'), 400); assert.equal(await post(JSON.stringify({ agent: 'yox', input: [] })), 400);
  assert.equal(await post(JSON.stringify({ agent: 'aysel', input: [{ type: 'system_input', content: 'x' }] })), 400);
  assert.equal(await post('x'.repeat(400_000)), 413);
  const codes = []; for (let i = 0; i < 21; i++) codes.push(await post(ok));
  assert.equal(codes[19], 200); assert.equal(codes[20], 429);
});

test('uzun tarixçə yalnız bütöv növbələrlə qısaldılır', () => {
  const turn = i => [{ type: 'user_input', i }, { type: 'thought', signature: 's'.repeat(100) }, { type: 'model_output', i }], steps = [0, 1, 2].flatMap(turn);
  const out = trim(steps, 400); assert.equal(out[0].type, 'user_input'); assert.ok(out.length < 9 && out.length % 3 === 0); assert.equal(out.at(-1).i, 2);
});
