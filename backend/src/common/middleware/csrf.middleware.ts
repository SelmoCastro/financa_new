/**
 * Middleware compartilhado do backend; executa lógica transversal antes do ciclo normal dos controllers.
 */
import { Injectable, NestMiddleware, ForbiddenException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';
import { ExtractJwt } from 'passport-jwt';

type RequestWithCookies = Omit<Request, 'cookies'> & {
  cookies?: Record<string, string | undefined>;
};

/**
 * CSRF Protection via Double-Submit Cookie pattern.
 *
 * Como funciona:
 * 1. Na primeira request (ou se o cookie nao existe), gera um CSRF token e seta como cookie.
 * 2. Para requests de escrita (POST/PUT/PATCH/DELETE) com cookie auth (web), verifica
 *    que o header `x-csrf-token` bate com o cookie `csrf-token`.
 * 3. Para requests com Bearer token (mobile app), CSRF e dispensado —
 *    apps nativos nao sao vulneraveis a CSRF pois nao enviam cookies automaticamente.
 * 4. Rotas de autenticacao (login, register, forgot-password, reset-password)
 *    sao excluidas pois sao acessadas antes de ter CSRF token.
 *
 * O front end web deve:
 * - Ler o cookie `csrf-token` via document.cookie
 * - Enviar o valor como header `x-csrf-token` em todo request de escrita
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  // Rotas que nao exigem CSRF (acessadas antes do token existir)
  // Suporta tanto /v1/... quanto /api/v1/... (Vercel strip ou local)
  private readonly excludedPatterns = [
    '/auth/login',
    '/auth/register',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/verify-email',
    '/auth/refresh',
    '/reseller-portal/auth/login',
    '/reseller-portal/auth/refresh',
    '/errors/report', // Error reporter — must work even without auth
    '/payments/webhook', // Mercado Pago notifications — no CSRF, server-to-server
  ];

  private readonly sessionIssuers = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/refresh',
    '/reseller-portal/auth/login',
    '/reseller-portal/auth/refresh',
  ]);

  private readonly safeMethods = ['GET', 'HEAD', 'OPTIONS'];

  use(req: RequestWithCookies, res: Response, next: NextFunction) {
    const isProduction = process.env.NODE_ENV === 'production';

    // Se o cookie csrf-token nao existe, gerar um novo.
    // NAO regenerar a cada request — isso quebra o double-submit pattern.
    if (!req.cookies?.['csrf-token']) {
      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie('csrf-token', csrfToken, {
        httpOnly: false, // Front precisa ler via document.cookie
        secure: isProduction,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000, // 24h
        path: '/',
      });
    }

    // Verificar se a rota exige CSRF
    const pathname = (req.originalUrl || req.url)
      .split('?', 1)[0]
      .toLowerCase()
      .replace(/^\/api(?=\/)/, '')
      .replace(/^\/v1(?=\/)/, '')
      .replace(/\/$/, '');

    const isLogout =
      pathname === '/auth/logout' ||
      pathname === '/reseller-portal/auth/logout';
    // Browser session endpoints accept JSON only from explicitly trusted origins.
    if (
      req.method === 'POST' &&
      (this.sessionIssuers.has(pathname) || isLogout)
    ) {
      const origin = req.get('origin');
      const trusted = new Set([
        process.env.FRONTEND_URL || 'https://finanzaai.tech',
        'https://finanzaai.tech',
        'https://www.finanzaai.tech',
        ...(!isProduction
          ? ['http://localhost:5173', 'http://localhost:3000']
          : []),
      ]);
      if (
        origin
          ? !trusted.has(origin)
          : req.get('sec-fetch-site') === 'cross-site'
      ) {
        throw new ForbiddenException('Untrusted session request');
      }
      if (req.is('application/json')) return next();
      if (!isLogout) throw new ForbiddenException('Untrusted session request');
      // Older logout clients may still authenticate the request with double-submit CSRF.
    }

    const requiresCsrf =
      !this.safeMethods.includes(req.method) &&
      !this.excludedPatterns.includes(pathname);

    if (!requiresCsrf) {
      return next();
    }

    // Mobile/Bearer auth — Bearer token proves request is intentional,
    // residual cookies set by login response don't matter.
    // This also fixes CSRF 403 on multipart/form-data uploads where
    // okhttp auto-sends the access_token cookie alongside Bearer header.
    const hasBearerToken = Boolean(
      ExtractJwt.fromAuthHeaderAsBearerToken()(req),
    );
    if (hasBearerToken && !isLogout) {
      return next();
    }

    // Web/Cookie auth — validar double-submit
    const cookieToken = req.cookies?.['csrf-token'];
    const headerToken = req.header('x-csrf-token');

    if (!cookieToken || !headerToken) {
      throw new ForbiddenException(
        'CSRF token mismatch. Refresh the page and try again.',
      );
    }
    const cookieBuf = Buffer.from(String(cookieToken));
    const headerBuf = Buffer.from(String(headerToken));
    if (
      cookieBuf.length !== headerBuf.length ||
      !crypto.timingSafeEqual(cookieBuf, headerBuf)
    ) {
      throw new ForbiddenException(
        'CSRF token mismatch. Refresh the page and try again.',
      );
    }

    next();
  }
}
