import { expect, test, type Page } from '@playwright/test';
import { FAKE_SPEECH, HERE, mockNetwork } from './fixtures';

test.use({ geolocation: HERE, permissions: ['geolocation'], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });

const panel = (page: Page) => page.getByRole('region', { name: 'Panel de la ruta' });

async function pickSuggestion(page: Page, field: ReturnType<Page['getByRole']>, text: string, option: RegExp) {
  await field.click();
  await field.fill(text);
  const opt = page.getByRole('option', { name: option }).first();
  await expect(opt).toBeVisible();
  await opt.click();
}

test('flujo completo: ubicación, lugares, dictado, optimización, links y compartir', async ({ page, context }) => {
  await mockNetwork(page);
  await page.addInitScript(FAKE_SPEECH);
  await page.goto('/');

  // 1. Con el permiso ya concedido, el inicio NO se completa solo: lo elige el usuario.
  const start = page.getByRole('combobox', { name: 'Inicio' });
  await expect(start).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('button', { name: /^Inicio: / })).toHaveCount(0);
  await start.click();
  await page.getByRole('option', { name: /Mi ubicación actual/ }).click();
  await expect(page.getByRole('button', { name: /^Inicio: Tu ubicación · Córdoba 1200/ })).toBeVisible();

  // 2. "Mi ubicación actual" como destino.
  await page.getByRole('radio', { name: 'Destino fijo' }).click();
  await page.getByRole('combobox', { name: 'Destino' }).click();
  await page.getByRole('option', { name: /Mi ubicación actual/ }).click();
  await expect(page.getByRole('button', { name: /^Destino: Tu ubicación · Córdoba 1200/ })).toBeVisible();

  // 3. Guardar un lugar "Casa".
  await page.getByRole('button', { name: 'Tus lugares y rutas' }).click();
  await page.getByRole('button', { name: '+ Agregá un lugar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Guardar lugar' });
  await expect(dialog.getByLabel('Nombre')).toHaveValue('Casa');
  await pickSuggestion(page, dialog.getByRole('combobox', { name: 'Ubicación del lugar' }), 'Oroño 1500', /Bv. Oroño 1500/);
  await dialog.getByRole('button', { name: 'Guardar lugar' }).click();
  await expect(dialog).toBeHidden();

  // 4. Escribir "casa": el lugar guardado aparece primero y destacado.
  await page.getByRole('button', { name: 'Agregá una parada' }).click();
  const stop1 = page.getByRole('combobox', { name: 'Parada 1' });
  await stop1.fill('casa');
  await expect(page.getByRole('option', { name: /Casa Pueblo/ })).toBeVisible();
  const options = page.getByRole('listbox', { name: /Sugerencias para parada 1/ }).getByRole('option');
  // la opción 0 es "Mi ubicación actual"; la 1 es el lugar guardado
  await expect(options.nth(1)).toContainText('Casa');
  await expect(options.nth(1)).toContainText('Guardado');
  await expect(options.nth(1)).toHaveAttribute('data-kind', 'saved');
  await expect(options.nth(2)).toContainText('Casa Pueblo');
  await options.nth(1).click();
  await expect(page.getByRole('button', { name: /^Parada 1: Casa/ })).toBeVisible();

  // 5. Dictado simulado: "La Prida ochocientos cuarenta y seis Rosario" → se carga sola.
  await page.evaluate(() => ((window as unknown as { __fakeSpeech: string }).__fakeSpeech = 'La Prida ochocientos cuarenta y seis Rosario.'));
  await page.getByRole('button', { name: 'Agregá una parada' }).click();
  await page.getByRole('button', { name: 'Dictar parada 2' }).click();
  await expect(page.getByRole('button', { name: /^Parada 2: La Prida 846/ })).toBeVisible();

  // 6. Dos paradas más → 4 paradas.
  await page.getByRole('button', { name: 'Agregá una parada' }).click();
  await pickSuggestion(page, page.getByRole('combobox', { name: 'Parada 3' }), 'Mendoza 300', /Mendoza 300/);
  await page.getByRole('button', { name: 'Agregá una parada' }).click();
  await pickSuggestion(page, page.getByRole('combobox', { name: 'Parada 4' }), 'Córdoba 2000', /Córdoba 2000/);
  await expect(panel(page).getByText('(4 de 8)')).toBeVisible();

  // 7. Optimizar → 3 opciones.
  await page.getByRole('button', { name: 'Calcular el mejor orden' }).click();
  await expect(page.getByTestId('option-0')).toBeVisible();
  await expect(page.getByTestId('option-1')).toBeVisible();
  await expect(page.getByTestId('option-2')).toBeVisible();
  await expect(page.getByTestId('option-0')).toContainText('Es la opción más corta');
  await expect(page.getByTestId('option-2').getByTestId('delta')).toContainText(/\+\d+,\d km · \+\d+ min/);

  // 8. Menos km ↔ Menos tiempo.
  await page.getByRole('radio', { name: 'Menos tiempo' }).click();
  await expect(page.getByRole('radio', { name: 'Menos tiempo' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('option-2')).toBeVisible();
  await page.getByRole('radio', { name: 'Menos km' }).click();
  await expect(page.getByRole('radio', { name: 'Menos km' })).toHaveAttribute('aria-checked', 'true');

  // 9. Reordenar a mano (con el teclado sobre la manija) → [D, A, C, B] y ver la diferencia.
  // Después de cada movimiento se espera el orden nuevo y que el foco haya seguido a la parada movida
  // (la app lo mueve en el cuadro siguiente): si no, ese foco tardío le gana a la próxima manija.
  const order = page.getByRole('list', { name: 'Paradas' }).getByRole('button', { name: /^Parada \d: .*Tocá para cambiar/ });
  const expectOrder = (names: RegExp[]) => expect(order).toHaveText(names);
  const A = /Casa/, B = /La Prida 846/, C = /Mendoza 300/, D = /Córdoba 2000/;
  await expectOrder([A, B, C, D]);
  const steps = [
    [A, B, D, C],
    [A, D, B, C],
    [D, A, B, C],
  ];
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-drag-handle]').nth(3 - i).focus();
    await page.keyboard.press('ArrowUp');
    await expectOrder(steps[i]!);
    await expect(page.locator('[data-drag-handle]').nth(2 - i)).toBeFocused();
  }
  await page.locator('[data-drag-handle]').nth(3).focus();
  await page.keyboard.press('ArrowUp');
  await expectOrder([D, A, C, B]);
  const manual = page.getByTestId('option-manual');
  await expect(manual).toBeVisible();
  await expect(manual.getByTestId('delta')).toContainText(/\+\d+,\d km · \+\d+ min vs. la mejor/);

  // 10. Links: "Ver en Uber" y "Abrir en Google Maps".
  const uber = page.getByTestId('option-0').getByRole('link', { name: /en Uber/ });
  const uberHref = (await uber.getAttribute('href'))!;
  expect(uberHref.startsWith('https://m.uber.com/looking?pickup=')).toBe(true);
  const drops = [...uberHref.matchAll(/drop\[(\d)\]=([^&]+)/g)];
  expect(drops.map((m) => m[1])).toEqual(['0', '1', '2', '3', '4']);
  const pickup = JSON.parse(decodeURIComponent(uberHref.split('pickup=')[1]!.split('&')[0]!));
  expect(pickup).toMatchObject({ latitude: HERE.latitude, longitude: HERE.longitude });
  expect(JSON.parse(decodeURIComponent(drops[4]![2]!)).latitude).toBe(HERE.latitude);

  const maps = page.getByRole('link', { name: /Abrir en Google Maps/ });
  await expect(maps).toHaveCount(2); // móvil: más de 3 paradas → 2 tramos
  const mapsHref = (await maps.first().getAttribute('href'))!;
  expect(mapsHref).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=-32\.9468,-60\.6393&destination=[-\d.,]+&waypoints=[-\d.,]+(%7C[-\d.,]+){2}&travelmode=driving$/);
  await expect(page.getByRole('link', { name: 'Abrir app de Uber (solo destino final)' })).toHaveAttribute('href', /^https:\/\/m\.uber\.com\/ul\/\?action=setPickup/);
  // El aviso de que la web de Uber mueve las paradas es solo para la compu.
  await expect(page.getByTestId('uber-web-note')).toHaveCount(0);

  // 11. Compartir y abrir el link compartido (sin login).
  await context.grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write']).catch(() => undefined);
  await page.getByRole('button', { name: 'Compartir ruta' }).click();
  const link = await page.getByTestId('share-link').inputValue();
  expect(link).toMatch(/\/r\?d=[A-Za-z0-9_-]+$/);

  const other = await context.browser()!.newContext({ ...test.info().project.use, locale: 'es-AR' });
  const page2 = await other.newPage();
  await mockNetwork(page2);
  await page2.goto(link);
  await expect(page2).toHaveURL(/\/$/);
  await expect(page2.getByRole('button', { name: /^Parada 1: Córdoba 2000/ })).toBeVisible();
  await expect(page2.getByRole('button', { name: /^Parada 4: La Prida 846/ })).toBeVisible();
  await expect(page2.getByRole('button', { name: /^Inicio: Ubicación compartida a las \d\d:\d\d/ })).toBeVisible();
  await other.close();
});
