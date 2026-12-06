import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// ExceptionDesk uses two custom schemas instead of "public" — never query
// without one of these two helpers.
export const systemDb = () => supabase.schema('system');
export const storeDb = () => supabase.schema('store');

export const TENANT_ID = 'demo';
