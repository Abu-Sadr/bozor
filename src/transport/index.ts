import { localTransport } from './localTransport';
import { isSupabaseConfigured } from './supabaseClient';
import { supabaseTransport } from './supabaseTransport';
import type { RoomTransport } from './types';

export function getActiveTransport(preferOnline: boolean = true): RoomTransport {
  if (preferOnline && !isSupabaseConfigured) {
    throw new Error('Online mode was requested, but Supabase is not configured.');
  }
  if (preferOnline) {
    return supabaseTransport;
  }
  return localTransport;
}