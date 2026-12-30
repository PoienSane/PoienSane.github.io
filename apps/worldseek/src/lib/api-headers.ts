/** Build Supabase request headers without sending opaque keys as JWT Bearer tokens. */
export function supabaseHeaders(init: RequestInit = {}, key = ""): Headers {
  const headers = new Headers(init.headers);
  if (key) {
    headers.set("apikey", key);
    // Legacy anon keys are JWTs. New publishable keys are opaque strings and
    // must be sent only as `apikey`; adding a Bearer header makes Supabase
    // attempt JWT parsing and reject the request.
    if (key.startsWith("eyJ") && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${key}`);
  }
  return headers;
}
