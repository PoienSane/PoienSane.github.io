import { createClient } from "@supabase/supabase-js";

// publishable key 是公开的，受 RLS 保护；secret key 绝不能出现在前端。
const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
export const SUPABASE_URL = env.VITE_SUPABASE_URL || "https://uvtjqjupolxopneaeftd.supabase.co";
export const SUPABASE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_mLD2VlvRwavz_ti5yEXCyA_pIcN5ZyP";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: "pkce", detectSessionInUrl: true },
});
