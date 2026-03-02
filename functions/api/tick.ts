import { createClient } from '@supabase/supabase-js'
import { SimEngine } from '../../api/_engine/sim.js'
import type { SimState } from '../../api/_engine/types.js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

const MIN_TICK_INTERVAL = 1500

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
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
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)

    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: currentData, error: fetchError } = await supabase
        .from('game_state')
        .select('*')
        .eq('id', 'main')
        .single()

      const rowNotFound = fetchError && (fetchError.code === 'PGRST116' || fetchError.message?.includes('0 rows'))
      if (fetchError && !rowNotFound) {
        throw fetchError
      }

      if (currentData && currentData.updated_at) {
        const lastUpdate = new Date(currentData.updated_at).getTime()
        const now = Date.now()
        const timeSinceUpdate = now - lastUpdate

        if (timeSinceUpdate < MIN_TICK_INTERVAL) {
          return new Response(JSON.stringify({
            state: currentData.state,
            tick: currentData.tick,
            skipped: true,
            nextTickIn: MIN_TICK_INTERVAL - timeSinceUpdate
          }), { status: 200, headers: corsHeaders })
        }
      }

      const engine = new SimEngine({
        seed: Date.now() % 100000,
        farmSize: 16,
        farmsPerRow: 8,
        farmsPerCol: 8
      })

      const stateIsEmpty = !currentData ||
                           !currentData.state ||
                           typeof currentData.state !== 'object' ||
                           !currentData.state.tick ||
                           !currentData.state.farms ||
                           currentData.state.farms.length === 0

      if (stateIsEmpty) {
        for (let i = 0; i < 8; i++) {
          engine.addAgent()
        }
        console.log('[API /tick] Initialized fresh world with 8 agents')
      } else {
        engine.loadState(currentData.state as SimState)
      }

      engine.step()
      const newState = engine.getState()

      console.log('[API /tick] Saving state:', {
        tick: newState.tick,
        farms: newState.farms.length,
        agents: newState.agents.length,
        marketOrders: newState.market?.orders?.length || 0,
        attempt: attempt + 1
      })

      if (!currentData) {
        const { error: insertError } = await supabase
          .from('game_state')
          .upsert({
            id: 'main',
            state: newState,
            tick: newState.tick,
            updated_at: new Date().toISOString()
          }, {
            onConflict: 'id'
          })

        if (insertError) {
          console.error('[API /tick] Insert error:', insertError)
          throw insertError
        }
      } else {
        const expectedTick = typeof currentData.tick === 'number' ? currentData.tick : 0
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
          console.error('[API /tick] Update error:', updateError)
          throw updateError
        }

        if (!updatedRow) {
          continue
        }
      }

      console.log('[API /tick] State saved successfully')
      return new Response(JSON.stringify({
        state: newState,
        tick: newState.tick,
        skipped: false
      }), { status: 200, headers: corsHeaders })
    }

    return new Response(JSON.stringify({ error: 'Tick contention, retry' }), {
      status: 409, headers: corsHeaders
    })
  } catch (error) {
    console.error('[API /tick] Error:', error)
    return new Response(JSON.stringify({ error: 'Failed to advance simulation' }), {
      status: 500, headers: corsHeaders
    })
  }
}
