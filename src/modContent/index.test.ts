import { afterAll, expect, mock, spyOn, test } from 'bun:test';

afterAll(() => {
  mock.restore();
  delete (globalThis as Partial<{ window: Window }>).window;
});

test('a game without the Explore hook is reported as unavailable, not installed', async () => {
  Object.assign(globalThis, {
    MOD_METADATA: { name: 'lucky', version: 'test' },
    window: { modAPI: { hooks: {}, actions: {} } },
  });
  const warn = spyOn(console, 'warn').mockImplementation(() => undefined);
  // A query gives this test its own copy; Bun shares modules between test files.
  const freshIndex = './index?without-hook';
  await import(freshIndex);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(window.luckyAllAroundDebug?.getLastExplore()).toMatchObject({
    status: 'unavailable',
  });
});
