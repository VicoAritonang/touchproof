import react from '@vitejs/plugin-react';
import { Readable } from 'node:stream';
import { defineConfig, type Plugin } from 'vite';

/** Runs the functions in api/ during development, the way the host does after deployment. */
function api(): Plugin {
  return {
    name: 'api', apply: 'serve',
    configureServer(server) {
      try { process.loadEnvFile('.env'); } catch { /* without keys the app still runs, the guide plays recorded answers */ }
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/api\/([a-z]+)(?:\?|$)/.exec(req.url ?? '')?.[1];
        if (!name) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.ts`), run = mod[req.method ?? 'GET'];
          if (!run) { res.statusCode = 405; return res.end(); }
          const url = `http://${req.headers.host}${req.url}`, headers = new Headers(Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string' && !h[0].startsWith(':')));
          const out: Response = await run(new Request(url, { method: req.method, headers, ...(req.method === 'GET' ? {} : { body: Readable.toWeb(req) as ReadableStream, duplex: 'half' }) } as RequestInit));
          res.writeHead(out.status, Object.fromEntries(out.headers));
          if (!out.body) return res.end();
          const body = Readable.fromWeb(out.body as never);
          res.on('close', () => body.destroy());
          body.on('error', () => res.end()).pipe(res);
        } catch (e) { server.ssrFixStacktrace(e as Error); console.error(e); res.statusCode = 500; res.end(); }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), api()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 900 },
});
