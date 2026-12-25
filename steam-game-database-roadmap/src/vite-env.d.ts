/// <reference types="vite/client" />

/** 构建日期，由 vite.config.ts 注入 */
declare const __BUILD__: string;

interface ImportMetaEnv {
  readonly VITE_DATA_BASE?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
