import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json'
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: corsHeaders
    })
  }

  try {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)

    const { data, error } = await supabase
      .from('game_state')
      .select('state, tick')
      .eq('id', 'main')
      .single()

    if (error) throw error

    return new Response(JSON.stringify(data.state), {
      status: 200, headers: corsHeaders
    })
  } catch (error) {
    console.error('[API /state] Error:', error)
    return new Response(JSON.stringify({ error: 'Failed to fetch state' }), {
      status: 500, headers: corsHeaders
    })
  }
}
