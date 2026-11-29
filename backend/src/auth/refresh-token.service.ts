/**
 * Service do domínio de autenticação; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';

@Injectable()
export class RefreshTokenService {
  constructor(private prisma: PrismaService) {}

  // All changes to a user's refresh families share this lock.
  async lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  }

  private digest(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async createFamily(userId: string, passwordVersion?: string) {
    const familyId = crypto.randomUUID();
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.digest(token);
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      if (passwordVersion !== undefined) {
        const current = await tx.user.findUnique({
          where: { id: userId },
          select: { password: true },
        });
        if (current?.password !== passwordVersion)
          throw new UnauthorizedException('Credenciais inválidas');
      }
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.refreshToken.create({
        data: { userId, familyId, tokenHash, expiresAt: this.expiresAt() },
      });
      await tx.user.update({
        where: { id: userId },
        data: { hashedRefreshToken: null },
      });
    });
    return { familyId, tokenHash, token };
  }

  async rotateByToken(
    refreshToken: string,
  ): Promise<{ token: string; userId: string }> {
    const tokenHash = this.digest(refreshToken);
    const owner = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!owner) throw new Error('REFRESH_TOKEN_INVALID');

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, owner.userId);
      const stored = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!stored) return { error: 'REFRESH_TOKEN_INVALID' } as const;
      const expired = stored.expiresAt <= new Date();
      if (expired || !stored.active) {
        await tx.refreshToken.updateMany({
          where: { userId: stored.userId, familyId: stored.familyId },
          data: { active: false },
        });
        // Return instead of throwing here so the revocation commits.
        return {
          error: expired ? 'REFRESH_TOKEN_EXPIRED' : 'REFRESH_TOKEN_REUSE',
        } as const;
      }

      const token = crypto.randomBytes(32).toString('hex');
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { active: false },
      });
      await tx.refreshToken.create({
        data: {
          userId: stored.userId,
          familyId: stored.familyId,
          tokenHash: this.digest(token),
          expiresAt: this.expiresAt(),
        },
      });
      return { token, userId: stored.userId } as const;
    });

    if (result.error) throw new Error(result.error);
    return { token: result.token, userId: result.userId };
  }

  async revokeByToken(token: string): Promise<void> {
    const tokenHash = this.digest(token);
    const owner = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });
    if (!owner) return;
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, owner.userId);
      const stored = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (stored) {
        await tx.refreshToken.updateMany({
          where: { userId: stored.userId, familyId: stored.familyId },
          data: { active: false },
        });
      }
    });
  }

  async revokeAll(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: { hashedRefreshToken: null },
      });
    });
  }

  private expiresAt(): Date {
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }
}
