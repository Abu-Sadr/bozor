import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigValid(
  projectUrl: string | undefined,
  publicKey: string | undefined
): boolean {
  const trimmedUrl = projectUrl?.trim();
  const trimmedKey = publicKey?.trim();
  if (!trimmedUrl || !trimmedKey || /your[-_ ]/i.test(trimmedUrl + trimmedKey)) {
    return false;
  }

  try {
    const parsedUrl = new URL(trimmedUrl);
    return parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = isSupabaseConfigValid(url, anonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !url || !anonKey) {
    return null;
  }
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    });
  }
  return client;
}

export async function ensureAnonSession(): Promise<string> {
  const sb = getSupabaseClient();
  if (!sb) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  const { data, error: sessionError } = await sb.auth.getSession();
  if (sessionError) {
    throw new Error(`Could not read the Supabase session: ${sessionError.message}`);
  }
  if (data.session?.user?.id) {
    return data.session.user.id;
  }
  const { data: anonData, error } = await sb.auth.signInAnonymously();
  if (error) {
    throw new Error(`Anonymous sign-in failed: ${error.message}`);
  }
  if (!anonData.user?.id) {
    throw new Error('Anonymous sign-in completed without returning a user.');
  }
  return anonData.user.id;
}