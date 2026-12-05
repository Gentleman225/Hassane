import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface Donation {
  id: string;
  transaction_id: string;
  type: 'financial' | 'nature';
  donor_name: string;
  is_anonymous: boolean;
  email?: string;
  phone?: string;
  amount: number;
  provider?: string;
  nature_items?: string[];
  nature_details?: string;
  logistics_mode?: 'dropoff' | 'pickup';
  message?: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  created_at: string;
}