interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

export const onRequest: PagesFunction<Env> = async (context) => {
  return new Response(JSON.stringify({
    message: 'Test endpoint works!',
    env: {
      hasSupabaseUrl: !!context.env.SUPABASE_URL,
      hasSupabaseKey: !!context.env.SUPABASE_ANON_KEY
    }
  }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  })
}
