import { createClient } from '@supabase/supabase-js'
import type { SimState } from './engine/types'

const SUPABASE_URL = 'https://rilwjeedkugenucllrig.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJpbHdqZWVka3VnZW51Y2xscmlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0MDkxNTIsImV4cCI6MjA4Nzk4NTE1Mn0.5nto4fELfyq2OZZOczHS9bMo42Qyu3uXK90i9_dyLDE'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  realtime: {
    params: {
      eventsPerSecond: 10
    }
  }
})

export interface GameStateRow {
  id: string
  state: SimState
  tick: number
  updated_at: string
}
