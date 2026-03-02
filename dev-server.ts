import 'dotenv/config'
import express from 'express'

// Load .env.local manually since dotenv only reads .env by default
import { config } from 'dotenv'
config({ path: '.env.local' })

const app = express()
app.use(express.json())

// Minimal adapter: convert Express req/res into Vercel-like req/res
function adapt(handlerFn: (req: any, res: any) => Promise<any>) {
  return async (req: express.Request, res: express.Response) => {
    // Vercel adds parsed query and body automatically
    const vercelReq = Object.assign(req, {
      query: req.query,
      body: req.body
    })
    try {
      await handlerFn(vercelReq, res)
    } catch (err) {
      console.error('Handler error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
}

async function main() {
  // Dynamic imports of API handlers
  const tick = (await import('./api/tick.js')).default
  const state = (await import('./api/state.js')).default
  const addAgent = (await import('./api/add-agent.js')).default
  const reset = (await import('./api/reset.js')).default
  const test = (await import('./api/test.js')).default

  app.all('/api/tick', adapt(tick))
  app.all('/api/state', adapt(state))
  app.all('/api/add-agent', adapt(addAgent))
  app.all('/api/reset', adapt(reset))
  app.all('/api/test', adapt(test))

  const PORT = 3000
  app.listen(PORT, () => {
    console.log(`[dev-server] API running on http://localhost:${PORT}`)
    console.log(`[dev-server] SUPABASE_URL = ${process.env.SUPABASE_URL}`)
    console.log(`[dev-server] Endpoints: /api/tick, /api/state, /api/add-agent, /api/reset, /api/test`)
  })
}

main().catch(err => {
  console.error('Failed to start dev server:', err)
  process.exit(1)
})
