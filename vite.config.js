import { Readable } from 'node:stream';
import { defineConfig, loadEnv } from 'vite';

/** Vercel funksiyasını (api/chat.js) lokal serverdə də işlədir. */
function chatApi(env) {
  const mount = load => server => {
    if (env.GEMINI_API_KEY) process.env.GEMINI_API_KEY ??= env.GEMINI_API_KEY;
    server.middlewares.use('/api/chat', async (req, res) => {
      try {
        if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
        const { POST } = await load(server), abort = new AbortController();
        res.on('close', () => abort.abort());
        const r = await POST(new Request(`http://${req.headers.host}/api/chat`, { method: 'POST', headers: { ...req.headers }, body: Readable.toWeb(req), duplex: 'half', signal: abort.signal }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        if (r.body) Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res); else res.end();
      } catch (e) { console.error(e); if (!res.headersSent) res.statusCode = 500; res.end(); }
    });
  };
  return { name: 'chat-api', configureServer: mount(s => s.ssrLoadModule('/api/chat.js')), configurePreviewServer: mount(() => import('./api/chat.js')) };
}

export default defineConfig(({ mode }) => ({
  plugins: [chatApi(loadEnv(mode, process.cwd(), 'GEMINI_'))],
  server: { port: 5180, strictPort: true }, preview: { port: 5180, strictPort: true },
  build: { chunkSizeWarningLimit: 1200 },
}));
