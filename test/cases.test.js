import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { verify, verifyFormData, requireCripcha } from '../dist/index.js';

// the shared cases: spec/ of the monorepo, or a copy next to the tests in the public repository (scripts/publish-split.sh)
const specUrl = [new URL('../../spec/cases.json', import.meta.url), new URL('./cases.json', import.meta.url)].find((url) => existsSync(url));
const spec = JSON.parse(readFileSync(specUrl));

for (const c of spec.cases) {
  test(`shared case: ${c.name}`, async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push([url, Object.fromEntries(new URLSearchParams(init.body))]);
      if (c.response === 'network-error') throw new TypeError('fetch failed');
      return new Response(c.response.body, { status: c.response.status });
    };
    const result = await verify(c.token, { secret: 'cs_secret', apiUrl: 'https://api.example.test/api/v1/', fetch: fakeFetch });
    assert.deepEqual(result, {
      success: c.expected.success,
      errorCodes: c.expected.error_codes,
      challengeTs: c.expected.challenge_ts,
      siteKey: c.expected.sitekey,
    });
    assert.deepEqual(calls, c.response === null ? [] : [['https://api.example.test/api/v1/siteverify', { secret: 'cs_secret', response: c.token }]]);
  });
}

const ok = async (url, init) => new Response(new URLSearchParams(init.body).get('response') === 'good' ? '{"success":true}' : '{"success":false}');

test('no secret: refused without calling the API', async () => {
  let calls = 0;
  const fetch = async () => { calls++; return new Response('{"success":true}'); };
  for (const secret of ['', '  ', undefined]) {
    const result = await verify('tok', { secret, fetch });
    assert.equal(result.success, false);
    assert.deepEqual(result.errorCodes, ['missing-input-secret']);
  }
  assert.equal(calls, 0);
});

test('FormData (Next.js)', async () => {
  const form = new FormData();
  form.set('cripcha-response', 'good');
  assert.equal((await verifyFormData(form, { secret: 's', fetch: ok })).success, true);
});

test('Express middleware', async () => {
  const middleware = requireCripcha({ secret: 's', fetch: ok });
  let nextCalled = false;
  let status = null;
  const res = { status(code) { status = code; return this; }, json() {} };
  await middleware({ body: { 'cripcha-response': 'good' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  nextCalled = false;
  await middleware({ body: { 'cripcha-response': 'bad' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(status, 403);
});

test('against the API (CRIPCHA_E2E_API)', { skip: !process.env.CRIPCHA_E2E_API }, async () => {
  const apiUrl = process.env.CRIPCHA_E2E_API;
  assert.equal((await verify('test.test.0.0', { secret: 'cs_test_always_pass', apiUrl })).success, true);
  assert.equal((await verify('test.test.0.0', { secret: 'cs_test_always_fail', apiUrl })).success, false);
  assert.deepEqual((await verify('test.test.0.0', { secret: 'cs_wrong', apiUrl })).errorCodes, ['invalid-input-secret']);
});
