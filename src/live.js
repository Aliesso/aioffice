import { AGENTS } from '../shared/agents.js';
import { MAX_INPUT } from '../shared/tools.js';

const MAX_TURNS = 20;
const uid = () => globalThis.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
const clean = name => String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120);

export const ERRORS = {
  no_key: 'Ofisin Gemini açarı hələ qoşulmayıb. Öz pulsuz açarını əlavə edib davam edə bilərsən.',
  bad_key: 'Ofisin Gemini açarı işləmir. Öz pulsuz açarını əlavə edib davam edə bilərsən.',
  bad_user_key: 'Əlavə etdiyin Gemini açarı işləmir. Açarı yoxla.',
  quota: 'Pulsuz limit hazırda dolub. Bir azdan yenidən yoxla və ya öz pulsuz açarını əlavə et.',
  slow_down: 'Qısa müddətdə çox mesaj göndərdin. Bir neçə dəqiqə gözlə və ya öz pulsuz açarını əlavə et.',
  busy: 'Gemini hazırda məşğuldur. Bir azdan yenidən yoxla.',
  too_long: 'Mesaj çox uzundur. Onu hissələrə böl.',
  incomplete: 'Cavab yarımçıq qaldı. Tapşırığı daha kiçik hissələrə böl.',
  turns: 'Tapşırıq çox addım tələb etdi və dayandırıldı. "Davam et" yazsan, davam edəcəyəm.',
  offline: 'Serverə qoşulmaq olmadı. İnternet bağlantısını yoxla.',
};
const NEEDS_KEY = new Set(['no_key', 'bad_key', 'bad_user_key', 'quota', 'slow_down']);
const fault = code => Object.assign(new Error(code), { code });

/** Köhnə növbələri bütöv atır ki, tarixçə limitə sığsın və imzalı addımlar parçalanmasın. */
export function trim(steps, max = MAX_INPUT) {
  const sizes = steps.map(s => JSON.stringify(s).length);
  let total = sizes.reduce((a, b) => a + b, 0), start = 0;
  while (total > max) {
    let next = start + 1; while (next < steps.length && steps[next].type !== 'user_input') next++;
    if (next >= steps.length) break;
    for (; start < next; start++) total -= sizes[start];
  }
  return steps.slice(start);
}

/** SSE axınını oxuyur, addımları olduğu kimi yenidən qurur (imzalar daxil). */
export async function readSteps(body, onEvent = () => {}) {
  const steps = [], args = [], reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '', status = null;
  const handle = e => {
    if (e.event_type === 'error') throw fault(/quota|rate_limit|exhausted/i.test(e.error?.code) ? 'quota' : 'busy');
    if (e.event_type === 'interaction.completed') status = e.interaction.status;
    if (e.event_type === 'step.start') { steps[e.index] = structuredClone(e.step); args[e.index] = ''; }
    if (e.event_type === 'step.delta') {
      const s = steps[e.index], d = e.delta;
      if (d.type === 'text') { s.content ??= []; const last = s.content.at(-1); if (last?.type === 'text') last.text += d.text; else s.content.push({ type: 'text', text: d.text }); }
      else if (d.type === 'thought_signature') s.signature = d.signature;
      else if (d.type === 'thought_summary') (s.summary ??= []).push(d.content);
      else if (d.type === 'arguments_delta') args[e.index] += d.arguments;
    }
    if (e.event_type === 'step.stop' && args[e.index]) { try { steps[e.index].arguments = JSON.parse(args[e.index]); } catch { throw fault('incomplete'); } }
    onEvent(e, steps);
  };
  for (;;) {
    const { value, done } = await reader.read();
    buffer += value ?? '';
    const parts = buffer.split(/\r?\n\r?\n/); buffer = parts.pop();
    for (const p of parts) { const data = p.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n'); if (data && data !== '[DONE]') handle(JSON.parse(data)); }
    if (done) break;
  }
  if (!status) throw fault('busy');
  return { steps: steps.filter(Boolean), status };
}

/** Bütün işçilərin söhbətləri. Hər biri brauzerdə müstəqil işləyir. */
export class Live extends EventTarget {
  constructor({ store, fetch: f = (...a) => fetch(...a), key = () => '' }) { super(); Object.assign(this, { store, fetch: f, key }); this.files = {}; this.runs = new Map(); }

  async load() {
    this.files = await this.store.get('files') ?? {};
    this.agents = await Promise.all(AGENTS.map(async ({ brief, ...a }) => {
      const s = await this.store.get(`chat:${a.id}`);
      const messages = s?.messages ?? [];
      for (const m of messages) if (m.state === 'running') { m.state = 'stopped'; m.activity = null; }
      return { ...a, status: 'idle', messages, steps: s?.steps ?? [] };
    }));
    return this;
  }
  #agent(id) { return this.agents.find(a => a.id === id); }
  #save(a) { return this.store.set(`chat:${a.id}`, { messages: a.messages, steps: a.steps }).catch(e => console.warn('Yadda saxlanmadı', e)); }
  #emit(agent, message, finished = false) { this.dispatchEvent(new CustomEvent('change', { detail: { agent, message, finished } })); }

  send(id, text, task = false) {
    const a = this.#agent(id);
    if (a.status !== 'idle') throw new Error(`${a.name} hazırda işləyir.`);
    const at = new Date().toISOString();
    const user = { id: uid(), from: 'user', text, task, at }, reply = { id: uid(), from: 'agent', text: '', files: [], activity: 'Düşünür', state: 'running', at };
    a.messages.push(user, reply); a.status = 'working';
    a.steps.push({ type: 'user_input', content: [{ type: 'text', text: `${task ? '[TASK] ' : ''}${text}\n\n(Sent ${at.slice(0, 10)})` }] });
    this.#emit(a, user); this.#emit(a, reply); this.#save(a);
    const abort = new AbortController(), run = { abort };
    this.runs.set(id, run);
    run.done = this.#run(a, reply, task, abort.signal);
    return run.done;
  }
  stop(id) { this.runs.get(id)?.abort.abort(); }
  async clear(id) { this.stop(id); await this.runs.get(id)?.done; const a = this.#agent(id); a.messages = []; a.steps = []; await this.#save(a); this.#emit(a); }

  async #run(a, reply, task, signal) {
    let timer = null;
    const touch = () => { timer ??= setTimeout(() => { timer = null; this.#emit(a, reply); }, 50); };
    try { await this.#loop(a, reply, task, signal, touch); reply.state = 'done'; }
    catch (e) {
      if (signal.aborted) reply.state = 'stopped';
      else { const code = e.code in ERRORS ? e.code : e instanceof TypeError ? 'offline' : null; reply.state = 'error'; reply.error = ERRORS[code] ?? 'Gözlənilməz xəta oldu. Yenidən yoxla.'; reply.needsKey = NEEDS_KEY.has(code); if (!code) console.error(e); }
    }
    clearTimeout(timer);
    reply.activity = null; a.status = 'idle'; this.runs.delete(a.id);
    this.#emit(a, reply, true);
    await this.#save(a);
  }

  async #loop(a, reply, task, signal, touch) {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const key = this.key();
      const r = await this.fetch('/api/chat', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(key && { 'x-user-key': key }) }, body: JSON.stringify({ agent: a.id, task, input: trim(a.steps) }) });
      if (!r.ok) throw fault((await r.json().catch(() => null))?.error);
      const { steps, status } = await readSteps(r.body, (e, all) => {
        if (e.event_type === 'step.start') {
          reply.activity = { model_output: 'Yazır', function_call: e.step.name === 'write_file' ? 'Fayl hazırlayır' : 'Fayllara baxır' }[e.step.type] ?? 'Düşünür';
          if (e.step.type === 'model_output') { if (reply.text && all[e.index - 1]?.type !== 'model_output') reply.text += '\n\n'; for (const c of e.step.content ?? []) reply.text += c.text ?? ''; }
        } else if (e.event_type === 'step.delta' && e.delta.type === 'text') reply.text += e.delta.text;
        else return;
        touch();
      });
      const calls = steps.filter(s => s.type === 'function_call');
      if (!['completed', 'requires_action'].includes(status)) {
        // Yarımçıq alət çağırışı tarixçəyə düşməməlidir: cavabsız qalar və növbəti sorğunu pozar
        if (!calls.length) a.steps.push(...steps);
        throw fault(status === 'incomplete' ? 'incomplete' : 'busy');
      }
      const results = [];
      for (const c of calls) results.push(await this.#tool(reply, c));
      a.steps.push(...steps, ...results);
      if (!calls.length) return;
      reply.activity = 'Düşünür'; touch();
      signal.throwIfAborted();
    }
    throw fault('turns');
  }

  async #tool(reply, { id, name, arguments: args = {} }) {
    const result = (text, is_error = false) => ({ type: 'function_result', name, call_id: id, is_error, result: [{ type: 'text', text }] });
    if (name === 'list_files') return result(Object.entries(this.files).map(([n, c]) => `${n} (${c.length} characters)`).join('\n') || 'The folder is empty.');
    const file = clean(args.name);
    if (!file) return result('Invalid file name', true);
    if (name === 'read_file') return Object.hasOwn(this.files, file) ? result(this.files[file] || '(empty file)') : result('File not found', true);
    if (name !== 'write_file' || typeof args.content !== 'string') return result('Invalid tool call', true);
    this.files[file] = args.content;
    await this.store.set('files', this.files);
    if (!reply.files.includes(file)) reply.files.push(file);
    return result(`Saved as ${file}`);
  }
}
