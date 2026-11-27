// Online features (stats, feedback, character requests, hero votes and reviews): Supabase REST settings.
// Both env vars must be set (.env.local in dev, Vercel env in prod). If one is missing, every online
// feature is off and does nothing (docs/ONLINE-FEATURES.md).

interface OnlineConfig {
  url: string;
  key: string;
}

function fromEnv(): OnlineConfig {
  let env: Record<string, unknown> = {};
  try {
    env = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
  } catch {
    /* no import.meta.env (not a Vite build) */
  }
  return {
    url: String(env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, ''),
    key: String(env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
  };
}

export const online: OnlineConfig & { readonly enabled: boolean } = {
  ...fromEnv(),
  get enabled() {
    return this.url !== '' && this.key !== '';
  },
};

/** Tests: set (or clear) the Supabase URL and key. */
export function configureOnline(cfg: Partial<OnlineConfig>): void {
  if (cfg.url !== undefined) online.url = cfg.url.trim().replace(/\/+$/, '');
  if (cfg.key !== undefined) online.key = cfg.key.trim();
}
