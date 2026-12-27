/**
 * Service do domínio de autenticação de revendedores; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ResellersService } from '../resellers/resellers.service';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import { Reseller } from '@prisma/client';

@Injectable()
export class ResellerAuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly resellersService: ResellersService,
  ) {}

  private normalizeEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private sanitizeReseller(reseller: Reseller) {
    return {
      id: reseller.id,
      email: reseller.email,
      displayName: reseller.displayName,
      companyName: reseller.companyName,
      phone: reseller.phone,
      notes: reseller.notes,
      status: reseller.status,
      creditVersion: reseller.creditVersion,
      lastLoginAt: reseller.lastLoginAt,
      createdAt: reseller.createdAt,
      updatedAt: reseller.updatedAt,
      createdByAdminId: reseller.createdByAdminId,
    };
  }

  // Gera access + refresh token e guarda apenas o hash do refresh no banco para reduzir impacto de vazamento.
  private async generateTokens(
    reseller: Reseller,
    expectedDigest?: string,
    sessionId: string = randomUUID(),
  ) {
    const payload = {
      sub: reseller.id,
      email: reseller.email,
      status: reseller.status,
      actorType: 'reseller',
    };

    const accessToken = this.jwtService.sign(payload, { expiresIn: '15m' });
    const refreshToken = this.jwtService.sign(
      {
        sub: reseller.id,
        email: reseller.email,
        actorType: 'reseller_refresh',
        sid: sessionId,
      },
      { expiresIn: '30d', jwtid: randomUUID() },
    );

    const hashedRefreshToken =
      sessionId + ':' + this.digestRefreshToken(refreshToken);
    const updated = await this.prisma.reseller.updateMany({
      where: {
        id: reseller.id,
        status: 'active',
        hashedRefreshToken: expectedDigest,
      },
      data: {
        hashedRefreshToken,
        lastLoginAt: new Date(),
      },
    });

    if (updated.count !== 1) throw new UnauthorizedException('Sessão inválida');
    return { accessToken, refreshToken };
  }

  async validateReseller(email: string, password: string) {
    const reseller = await this.resellersService.getResellerForAuth(
      this.normalizeEmail(email),
    );

    if (!reseller) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (reseller.lockedUntil && reseller.lockedUntil > new Date()) {
      const remainingMs = reseller.lockedUntil.getTime() - Date.now();
      const remainingMin = Math.ceil(remainingMs / 60000);
      throw new UnauthorizedException(
        `Conta temporariamente bloqueada. Tente novamente em ${remainingMin} minuto(s).`,
      );
    }

    const passwordMatches = await bcrypt.compare(password, reseller.password);
    if (!passwordMatches) {
      // Bloqueio progressivo simples para travar brute force sem complicar o fluxo de suporte.
      const failedLoginAttempts = reseller.failedLoginAttempts + 1;
      await this.prisma.reseller.update({
        where: { id: reseller.id },
        data: {
          failedLoginAttempts,
          lockedUntil:
            failedLoginAttempts >= 5
              ? new Date(Date.now() + 15 * 60 * 1000)
              : null,
        },
      });

      void this.auditService.log({
        action: 'reseller.login_failed',
        targetType: 'Reseller',
        targetId: reseller.id,
        severity: 'warn',
      });

      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (reseller.status === 'disabled') {
      throw new ForbiddenException('Revendedor desabilitado');
    }

    await this.prisma.reseller.update({
      where: { id: reseller.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });

    return reseller;
  }

  async login(reseller: Reseller) {
    if (reseller.status !== 'active') {
      throw new ForbiddenException(
        reseller.status === 'suspended'
          ? 'Revendedor suspenso'
          : 'Revendedor desabilitado',
      );
    }

    const tokens = await this.generateTokens(reseller);

    void this.auditService.log({
      action: 'reseller.login',
      targetType: 'Reseller',
      targetId: reseller.id,
      severity: 'info',
    });

    return {
      access_token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      reseller: this.sanitizeReseller({
        ...reseller,
        lastLoginAt: new Date(),
      }),
    };
  }

  async refreshTokens(refreshToken: string) {
    let payload: { sub?: string; actorType?: string; sid?: string };

    try {
      payload = this.jwtService.verify(refreshToken);
    } catch {
      throw new UnauthorizedException('Refresh token inválido');
    }

    if (
      !payload.sub ||
      !payload.sid ||
      payload.actorType !== 'reseller_refresh'
    ) {
      throw new UnauthorizedException('Refresh token inválido');
    }

    const reseller = await this.prisma.reseller.findUnique({
      where: { id: payload.sub },
    });

    if (!reseller?.hashedRefreshToken) {
      throw new UnauthorizedException('Sessão inválida');
    }

    const digest = payload.sid + ':' + this.digestRefreshToken(refreshToken);
    if (reseller.hashedRefreshToken !== digest) {
      throw new UnauthorizedException('Sessão inválida');
    }

    if (reseller.status !== 'active') {
      throw new ForbiddenException(
        'Revendedor sem permissão para renovar sessão',
      );
    }

    const tokens = await this.generateTokens(reseller, digest, payload.sid);

    return {
      access_token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  private digestRefreshToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  async logoutByRefreshToken(token: string) {
    const result = { message: 'Desconectado com sucesso' };
    let payload: { sub?: string; actorType?: string; sid?: string };
    try {
      payload = this.jwtService.verify(token);
    } catch {
      return result;
    }
    if (
      !payload.sub ||
      !payload.sid ||
      payload.actorType !== 'reseller_refresh'
    )
      return result;

    const revoked = await this.prisma.reseller.updateMany({
      where: {
        id: payload.sub,
        hashedRefreshToken: { startsWith: payload.sid + ':' },
      },
      data: { hashedRefreshToken: null },
    });
    if (revoked.count > 0) {
      void this.auditService.log({
        action: 'reseller.logout',
        targetType: 'Reseller',
        targetId: payload.sub,
        severity: 'info',
      });
    }
    return result;
  }

  async getProfile(resellerId: string) {
    const reseller = await this.prisma.reseller.findUnique({
      where: { id: resellerId },
    });

    if (!reseller) {
      throw new UnauthorizedException('Revendedor não encontrado');
    }

    return this.sanitizeReseller(reseller);
  }
}
