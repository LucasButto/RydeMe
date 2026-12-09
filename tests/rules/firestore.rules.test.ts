import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const place = {
  label: 'Casa',
  type: 'home',
  icon: '🏠',
  color: '#FF5C93',
  lat: -32.95,
  lng: -60.64,
  address: 'La Prida 846, Rosario',
  createdAt: 1,
  updatedAt: 1,
};
const route = {
  name: 'Vuelta del sábado',
  points: [{ id: 'a', lat: -32.9, lng: -60.6, name: 'A', address: 'A', source: 'search' }],
  destinationMode: 'fixed',
  returnToStart: false,
  criterion: 'distance',
  createdAt: 1,
  updatedAt: 1,
};
const recent = { lat: -32.9, lng: -60.6, address: 'Córdoba 1200', usedAt: 5 };

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-rydeme',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  });
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
});

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe('cada usuario solo accede a lo suyo', () => {
  it('el dueño puede escribir y leer sus datos', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice'), { displayName: 'Alice', photoURL: null, createdAt: 1 }));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/places/p1'), place));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/routes/r1'), route));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/recents/x1'), recent));
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/places/p1')));
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/places/p1')));
  });

  it('otro usuario no puede leer ni escribir datos ajenos', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users/alice/places/p1'), place);
    });
    await assertFails(getDoc(doc(bob(), 'users/alice/places/p1')));
    await assertFails(getDoc(doc(bob(), 'users/alice')));
    await assertFails(setDoc(doc(bob(), 'users/alice/places/p2'), place));
    await assertFails(setDoc(doc(bob(), 'users/alice/routes/r1'), route));
    await assertFails(deleteDoc(doc(bob(), 'users/alice/places/p1')));
  });

  it('sin login no hay acceso', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice/places/p1')));
    await assertFails(setDoc(doc(anon(), 'users/alice/places/p1'), place));
  });

  it('todo lo que no está bajo users/{uid} queda denegado', async () => {
    await assertFails(setDoc(doc(alice(), 'otros/x'), { a: 1 }));
    await assertFails(getDoc(doc(alice(), 'otros/x')));
    await assertFails(setDoc(doc(alice(), 'users/alice/secreto/x'), { a: 1 }));
  });
});

describe('validación de campos', () => {
  it.each([
    ['etiqueta vacía', { ...place, label: '' }],
    ['etiqueta demasiado larga', { ...place, label: 'x'.repeat(41) }],
    ['tipo inválido', { ...place, type: 'casa' }],
    ['color inválido', { ...place, color: 'rosa' }],
    ['latitud fuera de rango', { ...place, lat: 120 }],
    ['latitud como texto', { ...place, lat: '-32' }],
    ['dirección demasiado larga', { ...place, address: 'x'.repeat(301) }],
    ['campo extra', { ...place, admin: true }],
    ['falta un campo', (({ icon: _icon, ...rest }) => rest)(place)],
  ])('rechaza lugares con %s', async (_name, data) => {
    await assertFails(setDoc(doc(alice(), 'users/alice/places/p1'), data));
  });

  it.each([
    ['nombre vacío', { ...route, name: '' }],
    ['más de 10 puntos', { ...route, points: Array.from({ length: 11 }, () => route.points[0]) }],
    ['modo de destino inválido', { ...route, destinationMode: 'x' }],
    ['returnToStart no booleano', { ...route, returnToStart: 'sí' }],
    ['criterio inválido', { ...route, criterion: 'precio' }],
  ])('rechaza rutas con %s', async (_name, data) => {
    await assertFails(setDoc(doc(alice(), 'users/alice/routes/r1'), data));
  });

  it('rechaza recientes inválidos y usuarios con campos extra', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/recents/x'), { ...recent, lng: 999 }));
    await assertFails(setDoc(doc(alice(), 'users/alice/recents/x'), { ...recent, extra: 1 }));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { displayName: 'A', createdAt: 1, role: 'admin' }));
  });
});
