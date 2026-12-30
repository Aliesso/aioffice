import { marked } from 'marked';
import DOMPurify from 'dompurify';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// Modelin cavabından gələn şəkillər xarici sorğu göndərə bilər, ona görə icazə verilmir.
const purify = html => DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style', 'form', 'input', 'svg', 'video', 'audio', 'picture', 'source'], FORBID_ATTR: ['style', 'id', 'class'] });
DOMPurify.addHook('afterSanitizeAttributes', n => { if (n.tagName === 'A') { n.target = '_blank'; n.rel = 'noopener noreferrer'; } });

export class ChatPanel {
  constructor({ live, onClose, onKey }) {
    this.live = live; this.onKey = onKey;
    this.agent = null; this.nodes = new Map(); this.drafts = {}; this.onClose = onClose;
    $('chat-close').onclick = () => this.close();
    $('chat-clear').onclick = () => { if (confirm(`${this.agent.name} ilə bütün söhbət silinsin? Yaratdığı fayllar da artıq söhbətdə görünməyəcək.`)) this.#try(() => this.live.clear(this.agent.id)); };
    $('stop').onclick = () => this.#try(() => this.live.stop(this.agent.id));
    $('composer').onsubmit = e => { e.preventDefault(); this.#send(false); };
    $('assign').onclick = () => this.#send(true);
    $('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.#send(false); } };
    $('chat').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') this.close(); });
  }
  get isOpen() { return !!this.agent; }

  open(agent) {
    if (this.agent) this.drafts[this.agent.id] = $('input').value;
    this.agent = agent;
    $('chat-name').textContent = agent.name; $('chat-role').textContent = agent.role;
    $('input').value = this.drafts[agent.id] ?? ''; $('input').placeholder = `${agent.name} üçün mesaj və ya tapşırıq`;
    $('chat').hidden = false; document.body.classList.add('chatting');
    this.rebuild();
    $('input').focus();
  }
  close() {
    if (!this.agent) return;
    this.drafts[this.agent.id] = $('input').value;
    this.agent = null; $('chat').hidden = true; document.body.classList.remove('chatting');
    this.onClose();
  }
  rebuild() {
    this.nodes.clear();
    const hello = el('div', 'msg'); hello.textContent = this.agent.greeting;
    $('log').replaceChildren(hello);
    for (const m of this.agent.messages) this.show(m);
    this.#controls();
    $('log').scrollTop = $('log').scrollHeight;
  }
  update(agent, message, cleared) {
    if (agent !== this.agent) return;
    if (cleared) return this.rebuild();
    const log = $('log'), stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    if (message) this.show(message);
    this.#controls();
    if (stick) log.scrollTop = log.scrollHeight;
  }
  #controls() {
    const busy = this.agent.status === 'working';
    $('send').disabled = $('assign').disabled = busy; $('stop').hidden = $('working').hidden = !busy;
    $('working').textContent = `${this.agent.name} işləyir`; $('chat-clear').hidden = !this.agent.messages.length;
  }
  show(m) {
    const node = el('div', `msg ${m.from}`);
    if (m.from === 'user') { if (m.task) node.append(el('span', 'label', 'Tapşırıq')); node.append(m.text); }
    else {
      if (m.text) { const b = el('div', 'body'); b.innerHTML = purify(marked.parse(m.text)); node.append(b); }
      if (m.files.length) { const f = el('div', 'files'); for (const n of m.files) { const a = el('a', '', n); a.href = '#'; a.title = 'Faylı endir'; a.onclick = e => { e.preventDefault(); this.#download(n); }; f.append(a); } node.append(f); }
      if (m.activity) node.append(el('div', 'activity', `${m.activity}…`));
      if (m.state === 'stopped') node.append(el('div', 'note', 'Dayandırıldı'));
      if (m.error) { const box = el('div', 'error', m.error); if (m.needsKey) { const b = el('button', 'quiet', 'Öz açarımı əlavə et'); b.onclick = this.onKey; box.append(el('br'), b); } node.append(box); }
    }
    const old = this.nodes.get(m.id);
    if (old) old.replaceWith(node); else $('log').append(node);
    this.nodes.set(m.id, node);
  }
  async #send(task) {
    const text = $('input').value.trim(), { id } = this.agent;
    if (!text) return $('input').focus();
    if (this.agent.status === 'working') return;
    await this.#try(() => { this.live.send(id, text, task); $('input').value = ''; $('log').scrollTop = $('log').scrollHeight; });
  }
  #download(name) {
    const text = this.live.files[name];
    if (text === undefined) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })), a = el('a');
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async #try(fn) { try { await fn(); } catch (e) { const n = el('div', 'error', e.message); $('log').append(n); n.scrollIntoView(); } }
}

export class Roster {
  constructor(agents, onPick) {
    this.unread = new Set();
    this.items = Object.fromEntries(agents.map(a => {
      const b = el('button'); b.append(el('i'), el('span', '', a.name), el('small')); b.onclick = () => onPick(a.id); $('roster').append(b); return [a.id, b];
    }));
    agents.forEach(a => this.update(a));
  }
  update(a, openId) {
    const b = this.items[a.id]; if (a.id === openId) this.unread.delete(a.id);
    const unread = this.unread.has(a.id), last = a.messages.at(-1);
    b.className = a.status === 'working' ? 'working' : unread ? 'unread' : '';
    b.setAttribute('aria-current', a.id === openId);
    b.lastChild.textContent = a.status === 'working' ? last?.activity || 'İşləyir' : unread ? (last?.error ? 'Xəta oldu' : 'Cavab hazırdır') : a.role;
  }
}

/** İşçinin monitoru: üzərində işlədiyi mətn görünür. */
export function drawScreen({ canvas, tex }, agent) {
  const c = canvas.getContext('2d'), { width: w, height: h } = canvas, last = agent.messages.at(-1);
  c.fillStyle = '#12191c'; c.fillRect(0, 0, w, h); c.fillStyle = '#1d272b'; c.fillRect(0, 0, w, 50);
  c.fillStyle = agent.color; c.beginPath(); c.arc(30, 25, 8, 0, 7); c.fill();
  c.font = '600 22px "Segoe UI", sans-serif'; c.fillStyle = '#e8eeee'; c.fillText(`${agent.name}, ${agent.role}`, 52, 33);
  c.font = '30px "Segoe UI", sans-serif'; c.fillStyle = '#b9c8ca';
  const text = last?.from === 'agent' && (last.text || last.activity) || agent.greeting, lines = [];
  for (const para of text.slice(-1400).split('\n')) { let line = ''; for (const word of para.split(' ')) { if (c.measureText(line + word).width > w - 64) { lines.push(line); line = ''; } line += word + ' '; } lines.push(line); }
  lines.slice(-9).forEach((l, i) => c.fillText(l, 32, 104 + i * 41));
  tex.needsUpdate = true;
}

/** İstifadəçinin öz Gemini açarı: yalnız bu brauzerdə qalır. */
export const userKey = () => { try { return localStorage.getItem('gemini-key') || ''; } catch { return ''; } };
export function setupKeyDialog() {
  const d = $('key-dialog'), input = $('key-input');
  $('key-save').onclick = () => { const v = input.value.trim(); if (v) localStorage.setItem('gemini-key', v); else localStorage.removeItem('gemini-key'); d.close(); };
  $('key-remove').onclick = () => { localStorage.removeItem('gemini-key'); d.close(); };
  $('key-cancel').onclick = () => d.close();
  d.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target === input) { e.preventDefault(); $('key-save').click(); } });
  return () => { if (document.pointerLockElement) document.exitPointerLock(); input.value = ''; $('key-remove').hidden = !userKey(); d.showModal(); input.focus(); };
}
