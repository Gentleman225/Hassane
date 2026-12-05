import { createClient } from '@supabase/supabase-js';

export interface Donation {
  id: string;
  transaction_id: string;
  type: 'financial' | 'nature';
  donor_name: string;
  is_anonymous: boolean;
  email?: string | null;
  phone?: string | null;
  amount: number;
  provider?: string | null;
  nature_items?: string[] | null;
  nature_details?: string | null;
  logistics_mode?: 'dropoff' | 'pickup' | null;
  message?: string | null;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  created_at: string;
}

const FALLBACK_SUPABASE_URL = 'https://rwnghbugujxjdibfsgdv.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY = 'sb_publishable_V0jt5alKzvE2Kn5KqD-RMg_VErRgUph';

export function resolveSupabaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (raw && /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(raw)) {
    return raw;
  }
  return FALLBACK_SUPABASE_URL;
}

export function resolveSupabaseAnonKey(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return raw || FALLBACK_SUPABASE_ANON_KEY;
}

export const supabase = createClient(resolveSupabaseUrl(), resolveSupabaseAnonKey());

export function getSupabaseAdmin() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return createClient(
    resolveSupabaseUrl(),
    serviceRoleKey || resolveSupabaseAnonKey()
  );
}