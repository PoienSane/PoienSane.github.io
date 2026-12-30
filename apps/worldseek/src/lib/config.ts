const env = import.meta.env ?? {};
export const supabaseUrl = (env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";
export const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";
export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export function functionUrl(name: string, params: Record<string, string | number | undefined> = {}): string {
  if (!supabaseUrl) return `/api/${name}`;
  const url = new URL(`${supabaseUrl}/functions/v1/${name}`);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  if (supabaseAnonKey) url.searchParams.set("apikey", supabaseAnonKey);
  return url.toString();
}
