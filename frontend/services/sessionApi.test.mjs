import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { AxiosError } from 'axios';
import { createSessionApi } from './sessionApi.ts';

const portalOptions = [
  { authPath: '/auth', loginPath: '/login', verifyEmailPath: '/verify-email' },
  { authPath: '/reseller-portal/auth', loginPath: '/revendedor/login' },
];

function response(config, status, data) {
  return { config, status, data, statusText: String(status), headers: {} };
}

function unauthorized(config) {
  return new AxiosError('Sessão expirada', 'ERR_BAD_REQUEST', config, undefined,
    response(config, 401, {}));
}

beforeEach(() => {
  globalThis.document = { cookie: 'csrf-token=local%20token' };
  globalThis.window = { location: { pathname: '/', href: '/' } };
});

for (const options of portalOptions) {
  for (const refreshSucceeds of [true, false]) {
    test(`${options.authPath} liquida requisições concorrentes com refresh ${refreshSucceeds ? 'bem-sucedido' : 'rejeitado'}`,
      { timeout: 2_000 }, async () => {
        const api = createSessionApi(options);
        const refreshFailure = new Error('Refresh recusado');
        const refreshResult = Promise.withResolvers();
        const initialRequests = Promise.withResolvers();
        const attempts = new Map();
        let refreshCalls = 0;

        api.defaults.adapter = async (config) => {
          if (config.url === `${options.authPath}/refresh`) {
            refreshCalls += 1;
            assert.equal(config.headers.get('x-csrf-token'), 'local token');
            await refreshResult.promise;
            if (!refreshSucceeds) throw refreshFailure;
            return response(config, 200, {});
          }

          const attempt = (attempts.get(config.url) ?? 0) + 1;
          attempts.set(config.url, attempt);
          if (attempt === 1) {
            if (attempts.size === 2) initialRequests.resolve();
            throw unauthorized(config);
          }
          return response(config, 200, { data: config.url });
        };

        const pending = Promise.allSettled([
          api.get('/accounts').then((result) => result.data),
          api.get('/reports').then((result) => result.data),
        ]);
        await initialRequests.promise;
        refreshResult.resolve();
        const results = await pending;

        assert.equal(refreshCalls, 1);
        if (refreshSucceeds) {
          assert.deepEqual(results, [
            { status: 'fulfilled', value: '/accounts' },
            { status: 'fulfilled', value: '/reports' },
          ]);
          assert.deepEqual([...attempts.values()], [2, 2]);
          assert.equal(window.location.href, '/');
        } else {
          assert.deepEqual(results, [
            { status: 'rejected', reason: refreshFailure },
            { status: 'rejected', reason: refreshFailure },
          ]);
          assert.deepEqual([...attempts.values()], [1, 1]);
          assert.equal(window.location.href, options.loginPath);
        }
      });
  }
}

test('rejeita cada retry que ainda recebe 401 sem renovar a sessão de novo', { timeout: 2_000 }, async () => {
  const api = createSessionApi(portalOptions[0]);
  let refreshCalls = 0;

  api.defaults.adapter = async (config) => {
    if (config.url === '/auth/refresh') {
      refreshCalls += 1;
      return response(config, 200, {});
    }
    throw unauthorized(config);
  };

  const results = await Promise.allSettled([api.get('/accounts'), api.get('/reports')]);
  assert.ok(results.every((result) => result.status === 'rejected'));
  assert.equal(refreshCalls, 1);
  assert.equal(window.location.href, '/');
});

test('preserva o erro original quando o Axios não fornece config', async () => {
  const api = createSessionApi(portalOptions[0]);
  const error = new AxiosError('Erro de rede', 'ERR_NETWORK');
  api.defaults.adapter = () => Promise.reject(error);

  await assert.rejects(api.get('/accounts'), (actual) => actual === error);
});
