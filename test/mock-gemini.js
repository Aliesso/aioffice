import http from 'node:http';
/** Interactions API axınının yerli təqlidi. `reply(body, n)` → { steps, status?, delay? } və ya { http } qaytarır. */
export async function mockGemini(reply) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw); requests.push({ ...body, key: req.headers['x-goog-api-key'] });
    const { steps = [], status = steps.some(s => s.type === 'function_call') ? 'requires_action' : 'completed', delay = 0, http: code, message = 'mock' } = await reply(body, requests.length);
    if (code) { res.writeHead(code, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code, message } })); }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = data => res.write(`event: ${data.event_type}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const [index, s] of steps.entries()) {
      send({ event_type: 'step.start', index, step: s.type === 'function_call' ? { ...s, arguments: {} } : { type: s.type } });
      const deltas = s.type === 'thought' ? [{ type: 'thought_signature', signature: s.signature }] : s.type === 'function_call' ? JSON.stringify(s.arguments).match(/[\s\S]{1,9}/g).map(x => ({ type: 'arguments_delta', arguments: x })) : s.content[0].text.match(/[\s\S]{1,12}/g).map(text => ({ type: 'text', text }));
      for (const delta of deltas) { if (res.destroyed) return; send({ event_type: 'step.delta', index, delta }); if (delay) await new Promise(r => setTimeout(r, delay)); }
      send({ event_type: 'step.stop', index });
    }
    send({ event_type: 'interaction.completed', interaction: { id: '', status } });
    res.end('event: done\ndata: [DONE]\n\n');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => { server.closeAllConnections(); server.close(); } };
}
export const say = text => ({ type: 'model_output', content: [{ type: 'text', text }] });
