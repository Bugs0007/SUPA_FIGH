/** Injected by vite.config.ts from package.json. */
declare const __APP_VERSION__: string;
/** wss:// address of the online game server, baked in at build time (VITE_ONLINE_SERVER); '' when there is none */
declare const __ONLINE_SERVER__: string;
/** Supabase project for the online features (docs/ONLINE-FEATURES.md); both missing = online features off. */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
