import { handleBuildings } from './_lib/buildings.js';

/** Vercel Function (runtime Node): edificios de Overture, livianos y cacheados en la CDN. */
export async function GET(request: Request): Promise<Response> {
  const out = await handleBuildings(request.method, request.url);
  return new Response(out.body ? Buffer.from(out.body) : null, { status: out.status, headers: out.headers });
}
