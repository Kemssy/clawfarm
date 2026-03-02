import { createClient } from '@supabase/supabase-js'
import { SimEngine } from '../../api/_engine/sim.js'
import type { SimState } from '../../api/_engine/types.js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  ADD_AGENT_SECRET: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Secret',
  'Content-Type': 'application/json'
}

function parseAgentSecret(request: Request): string {
  const auth = request.headers.get('authorization')
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice('Bearer '.length).trim()
  }
  const legacy = request.headers.get('x-agent-secret')
  if (legacy) return legacy.trim()
  return ''
}

function parseAgentName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.length < 3 || trimmed.length > 32) return null
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) return null
  return trimmed
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let result = 0
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return result === 0
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: corsHeaders
    })
  }

  try {
    if (!env.ADD_AGENT_SECRET) {
      return new Response(JSON.stringify({ error: 'add-agent is disabled: missing ADD_AGENT_SECRET' }), {
        status: 503, headers: corsHeaders
      })
    }

    const suppliedSecret = parseAgentSecret(request)
    if (!suppliedSecret || !safeEqual(suppliedSecret, env.ADD_AGENT_SECRET)) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: corsHeaders
      })
    }

    const body = await request.json() as Record<string, unknown>
    const name = parseAgentName(body?.name)
    if (!name) {
      return new Response(JSON.stringify({
        error: 'Invalid name: use 3-32 chars [a-zA-Z0-9._-]'
      }), { status: 400, headers: corsHeaders })
    }

    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)

    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: currentData, error: fetchError } = await supabase
        .from('game_state')
        .select('*')
        .eq('id', 'main')
        .single()

      if (fetchError || !currentData?.state) {
        return new Response(JSON.stringify({ error: 'No active world - call /api/tick first' }), {
          status: 400, headers: corsHeaders
        })
      }

      const state = currentData.state as SimState

      const existing = state.agents.find(a => a.name.trim().toLowerCase() === name.toLowerCase())
      if (existing) {
        return new Response(JSON.stringify({
          success: true,
          alreadyExists: true,
          agent: {
            id: existing.id,
            name: existing.name,
            farmId: existing.farmId,
            inventory: existing.inventory
          },
          totalAgents: state.agents.length
        }), { status: 200, headers: corsHeaders })
      }

      const maxAgents = state.farms.length
      if (state.agents.length >= maxAgents) {
        return new Response(JSON.stringify({
          error: `Max agents reached (${maxAgents}). Cannot add more.`,
          agentCount: state.agents.length,
          farmCount: maxAgents
        }), { status: 400, headers: corsHeaders })
      }

      const engine = new SimEngine({
        seed: Date.now() % 100000,
        farmSize: 16,
        farmsPerRow: 8,
        farmsPerCol: 8
      })
      engine.loadState(state)

      const agent = engine.addAgent(name)
      const newState = engine.getState()
      const expectedTick = typeof currentData.tick === 'number' ? currentData.tick : state.tick

      const { data: updatedRow, error: updateError } = await supabase
        .from('game_state')
        .update({
          state: newState,
          tick: newState.tick,
          updated_at: new Date().toISOString()
        })
        .eq('id', 'main')
        .eq('tick', expectedTick)
        .select('id')
        .maybeSingle()

      if (updateError) {
        console.error('[API /add-agent] Update error:', updateError)
        throw updateError
      }

      if (!updatedRow) {
        continue
      }

      console.log(`[API /add-agent] Added agent "${agent.name}" (${agent.id}) to farm ${agent.farmId}`)

      return new Response(JSON.stringify({
        success: true,
        agent: {
          id: agent.id,
          name: agent.name,
          farmId: agent.farmId,
          inventory: agent.inventory
        },
        totalAgents: newState.agents.length
      }), { status: 200, headers: corsHeaders })
    }

    return new Response(JSON.stringify({ error: 'World updated concurrently, retry add-agent' }), {
      status: 409, headers: corsHeaders
    })
  } catch (error) {
    console.error('[API /add-agent] Error:', error)
    return new Response(JSON.stringify({ error: 'Failed to add agent' }), {
      status: 500, headers: corsHeaders
    })
  }
}
