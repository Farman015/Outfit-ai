import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);

export async function ensureAnonymousSession(): Promise<Session> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const current = await supabase.auth.getSession();
  if (current.data.session) return current.data.session;
  const result = await supabase.auth.signInAnonymously();
  if (result.error || !result.data.session) throw result.error ?? new Error('Unable to start session.');
  return result.data.session;
}