import { describe, expect, it } from 'vitest';
import { formatNominatim } from './nominatim';
import { createPhoton } from './photon';

const near = { lat: -32.9468, lng: -60.6393 };

describe('calle de la dirección', () => {
  it('Photon devuelve la calle de un resultado con dirección', async () => {
    const body = {
      features: [
        {
          geometry: { coordinates: [-60.64387, -32.94928] },
          properties: { osm_type: 'N', osm_id: 1, street: 'San Juan', housenumber: '1405', city: 'Rosario' },
        },
        {
          geometry: { coordinates: [-60.64, -32.95] },
          properties: { osm_type: 'W', osm_id: 2, name: 'Plaza 25 de Mayo', city: 'Rosario' },
        },
      ],
    };
    const photon = createPhoton(async () => new Response(JSON.stringify(body)));
    const [address, plaza] = await photon.search('san juan 1405', { near });
    expect(address).toMatchObject({ name: 'San Juan 1405', street: 'San Juan' });
    expect(plaza!.street).toBeUndefined();
  });

  it('Nominatim usa la calle (road) de la dirección', () => {
    const r = formatNominatim({
      lat: '-32.94928',
      lon: '-60.64387',
      display_name: 'San Juan 1405, Rosario',
      address: { road: 'San Juan', house_number: '1405', city: 'Rosario' },
    });
    expect(r.street).toBe('San Juan');
  });
});
