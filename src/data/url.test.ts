import { describe, expect, it } from 'vitest'
import { normaliserUrlSupabase } from './index'

describe('normaliserUrlSupabase', () => {
  it('garde uniquement la racine du projet', () => {
    expect(normaliserUrlSupabase('https://abcd.supabase.co')).toBe('https://abcd.supabase.co')
    expect(normaliserUrlSupabase(' https://abcd.supabase.co/ ')).toBe('https://abcd.supabase.co')
    expect(normaliserUrlSupabase('https://abcd.supabase.co/rest/v1/')).toBe('https://abcd.supabase.co')
    expect(normaliserUrlSupabase('abcd.supabase.co')).toBe('https://abcd.supabase.co')
    expect(normaliserUrlSupabase('https://supabase.com/dashboard/project/abcd/settings/api')).toBe('https://abcd.supabase.co')
  })
})
