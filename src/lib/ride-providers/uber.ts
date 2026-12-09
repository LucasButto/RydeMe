import type { RideLinkResult, RidePlace, RideProvider, RideRequest } from './types';

/** Uber acepta el punto de partida y hasta 5 lugares más, contando el destino final. */
export const UBER_MAX_DROPS = 5;
/** Paradas intermedias además del destino. */
export const UBER_MAX_EXTRA_STOPS = UBER_MAX_DROPS - 1;

interface UberOptions {
  clientId?: string;
}

const round = (n: number) => Number(n.toFixed(6));

function placeJson(p: RidePlace): string {
  return encodeURIComponent(
    JSON.stringify({
      latitude: round(p.lat),
      longitude: round(p.lng),
      addressLine1: p.name,
      addressLine2: p.address,
    }),
  );
}

/**
 * Link de varias paradas:
 * https://m.uber.com/looking?pickup=<JSON>&drop[0]=<JSON>&drop[1]=<JSON>…
 * La última posición de drop[i] es el destino final.
 */
export function uberMultiStopLink(req: RideRequest, opts: UberOptions = {}): RideLinkResult {
  if (req.drops.length === 0) return { ok: false, reason: 'Falta el destino.' };
  const extra = req.drops.length - 1;
  if (extra > UBER_MAX_EXTRA_STOPS) {
    return {
      ok: false,
      reason: `Uber acepta hasta ${UBER_MAX_DROPS} paradas contando el destino final. Esta opción tiene ${req.drops.length}.`,
    };
  }
  let url = `https://m.uber.com/looking?pickup=${placeJson(req.pickup)}`;
  req.drops.forEach((d, i) => {
    url += `&drop[${i}]=${placeJson(d)}`;
  });
  if (opts.clientId) url += `&client_id=${encodeURIComponent(opts.clientId)}`;
  return { ok: true, url };
}

/** Link universal: abre la app nativa de Uber, solo con el destino final. */
export function uberUniversalLink(req: RideRequest, opts: UberOptions = {}): RideLinkResult {
  const dropoff = req.drops[req.drops.length - 1];
  if (!dropoff) return { ok: false, reason: 'Falta el destino.' };
  const e = encodeURIComponent;
  const parts = [
    'action=setPickup',
    `pickup[latitude]=${round(req.pickup.lat)}`,
    `pickup[longitude]=${round(req.pickup.lng)}`,
    `pickup[nickname]=${e(req.pickup.name)}`,
    `pickup[formatted_address]=${e(req.pickup.address)}`,
    `dropoff[latitude]=${round(dropoff.lat)}`,
    `dropoff[longitude]=${round(dropoff.lng)}`,
    `dropoff[nickname]=${e(dropoff.name)}`,
    `dropoff[formatted_address]=${e(dropoff.address)}`,
  ];
  if (opts.clientId) parts.push(`client_id=${e(opts.clientId)}`);
  return { ok: true, url: `https://m.uber.com/ul/?${parts.join('&')}` };
}

export function createUberProvider(opts: UberOptions = {}): RideProvider {
  return {
    id: 'uber',
    name: 'Uber',
    maxExtraStops: UBER_MAX_EXTRA_STOPS,
    multiStopLink: (req) => uberMultiStopLink(req, opts),
    singleDestinationLink: (req) => uberUniversalLink(req, opts),
  };
}
