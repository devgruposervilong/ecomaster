import { app } from './app'
import type { AppEnv } from './env'
import { runScheduledExchangeRateSync } from './jobs/exchange-rate'

export type { AppEnv }

async function serveStaticAsset(request: Request, env: AppEnv['Bindings']) {
  const response = await env.ASSETS.fetch(request)
  const contentType = response.headers.get('content-type') ?? ''

  // Con `notFoundHandling: 'single-page-application'`, el fallback devuelve
  // index.html con 200 para rutas inexistentes. Un asset debe ser JS/CSS real.
  if (response.status === 404 || (response.ok && contentType.includes('text/html'))) {
    return new Response('Not found', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      },
    })
  }

  return response
}

export default {
  fetch(request: Request, env: AppEnv['Bindings'], ctx: ExecutionContext) {
    const { pathname } = new URL(request.url)

    if (pathname === '/assets' || pathname.startsWith('/assets/')) {
      return serveStaticAsset(request, env)
    }

    return app.fetch(request, env, ctx)
  },
  async scheduled(controller: ScheduledController, env: AppEnv['Bindings']) {
    await runScheduledExchangeRateSync(controller, env)
  },
}
