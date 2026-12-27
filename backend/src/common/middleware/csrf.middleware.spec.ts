import { Request, Response } from 'express';
import { CsrfMiddleware } from './csrf.middleware';

describe('Browser session and CSRF policy', () => {
  const policy = new CsrfMiddleware();

  function check(
    path: string,
    contentType: string,
    headers: Record<string, string> = {},
    csrf?: string,
  ) {
    const next = jest.fn();
    const req = {
      method: 'POST',
      originalUrl: path,
      headers,
      cookies: csrf ? { 'csrf-token': csrf } : {},
      is: (type: string) => type === contentType,
      get: (name: string) => headers[name],
      header: (name: string) => headers[name],
    } as unknown as Request;
    policy.use(req, { cookie: jest.fn() } as unknown as Response, next);
    return next;
  }

  it('permits trusted browser JSON login and native JSON refresh', () => {
    expect(
      check('/api/v1/auth/login', 'application/json', {
        origin: 'https://finanzaai.tech',
      }),
    ).toHaveBeenCalled();
    expect(check('/v1/auth/refresh', 'application/json')).toHaveBeenCalled();
  });

  it('requires approved browser origins and a JSON session request', () => {
    expect(() =>
      check('/v1/auth/login', 'application/json', {
        origin: 'https://example.invalid',
      }),
    ).toThrow('Untrusted session request');
    expect(() =>
      check(
        '/v1/reseller-portal/auth/login',
        'application/x-www-form-urlencoded',
      ),
    ).toThrow('Untrusted session request');
  });

  it('permits same-origin logout without relying on a current CSRF cookie', () => {
    expect(
      check('/v1/auth/logout', 'application/json', {
        origin: 'https://finanzaai.tech',
      }),
    ).toHaveBeenCalled();
  });

  it('still requires double-submit for cookie-authenticated data writes', () => {
    expect(() => check('/v1/transactions', 'application/json')).toThrow(
      'CSRF token mismatch',
    );
    expect(
      check(
        '/v1/transactions',
        'application/json',
        { 'x-csrf-token': 'test-value' },
        'test-value',
      ),
    ).toHaveBeenCalled();
  });
});
