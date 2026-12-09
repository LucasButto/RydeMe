import { handleDirections, toWebResponse } from './_lib/handlers.js';

/** Vercel Function (runtime Node). La key de ORS solo vive acá. */
export function POST(request: Request): Promise<Response> {
  return toWebResponse(handleDirections, request, { apiKey: process.env.ORS_API_KEY });
}

export function GET(request: Request): Promise<Response> {
  return toWebResponse(handleDirections, request, {});
}
