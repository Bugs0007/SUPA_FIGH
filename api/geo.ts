// Vercel edge function: GET /api/geo -> {"country": "IN"} (or null in dev / when unknown).
// We never store or return the IP address.
export const config = { runtime: 'edge' };

export default function handler(req: Request): Response {
  const raw = req.headers.get('x-vercel-ip-country');
  const country = raw && /^[A-Za-z]{2}$/.test(raw) ? raw.toUpperCase() : null;
  return new Response(JSON.stringify({ country }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
