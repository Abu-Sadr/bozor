import { describe, expect, it } from 'vitest';
import { isSupabaseConfigValid } from '../supabaseClient';

describe('isSupabaseConfigValid', () => {
  it('accepts a real project URL and non-placeholder public key', () => {
    expect(
      isSupabaseConfigValid('https://bozor-project.supabase.co', 'a-real-anon-key')
    ).toBe(true);
  });

  it('rejects missing values, placeholders, malformed URLs, and unsupported protocols', () => {
    expect(isSupabaseConfigValid(undefined, undefined)).toBe(false);
    expect(
      isSupabaseConfigValid(
        'https://your-project-ref.supabase.co',
        'your-anon-public-key'
      )
    ).toBe(false);
    expect(isSupabaseConfigValid('not-a-url', 'a-real-anon-key')).toBe(false);
    expect(isSupabaseConfigValid('ftp://bozor-project.supabase.co', 'a-real-anon-key')).toBe(
      false
    );
  });
});
