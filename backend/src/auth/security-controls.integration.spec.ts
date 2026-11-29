import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { ResellerAuthService } from '../reseller-auth/reseller-auth.service';
import { ResellersService } from '../resellers/resellers.service';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { RefreshTokenService } from './refresh-token.service';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('Security controls with PostgreSQL', () => {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL_TEST } },
  }) as PrismaService;
  const refresh = new RefreshTokenService(prisma);
  const subscriptions = new SubscriptionService(prisma);
  const audit = new AuditService(prisma);
  const users: string[] = [];

  async function createUser() {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        email: id + '@example.invalid',
        emailHash: digest(id),
        password: 'test-version',
        name: 'Test',
      },
    });
    users.push(id);
    return id;
  }

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: { actorIdAtWrite: { in: users } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  });

  it('persists only the current refresh successor and revokes the entire family on logout', async () => {
    const userId = await createUser();
    const initial = await refresh.createFamily(userId, 'test-version');
    const next = await refresh.rotateByToken(initial.token);
    expect(next.userId).toBe(userId);
    expect(next.token).not.toBe(initial.token);
    expect(
      await prisma.refreshToken.count({ where: { userId, active: true } }),
    ).toBe(1);
    expect(
      await prisma.refreshToken.findUnique({
        where: { tokenHash: digest(next.token) },
      }),
    ).toMatchObject({ active: true, familyId: initial.familyId });

    await refresh.revokeByToken(initial.token);
    expect(
      await prisma.refreshToken.count({ where: { userId, active: true } }),
    ).toBe(0);
    await expect(
      refresh.createFamily(userId, 'obsolete-version'),
    ).rejects.toThrow('Credenciais inválidas');
  });

  it('consumes verification and recovery links once and invalidates refresh sessions on recovery', async () => {
    const userId = await createUser();
    const jwt = new JwtService({ secret: randomUUID() });
    const auth = new AuthService(
      {} as UsersService,
      jwt,
      prisma,
      {} as EmailService,
      { log: jest.fn() } as unknown as AuditService,
      refresh,
      subscriptions,
      new ConfigService(),
    );
    const verify = randomUUID();
    const recover = randomUUID();
    const expiresAt = new Date(Date.now() + 60_000);
    await prisma.verificationToken.createMany({
      data: [
        { userId, token: digest(verify), type: 'EMAIL_VERIFY', expiresAt },
        { userId, token: digest(recover), type: 'PASSWORD_RESET', expiresAt },
      ],
    });
    await auth.verifyEmail(verify);
    expect(
      await prisma.user.findUnique({ where: { id: userId } }),
    ).toMatchObject({ isEmailVerified: true });
    await expect(auth.verifyEmail(verify)).rejects.toThrow(
      'Invalid verification token',
    );

    await refresh.createFamily(userId, 'test-version');
    await auth.resetPassword(recover, 'New test password');
    expect(await prisma.refreshToken.count({ where: { userId } })).toBe(0);
    await expect(
      auth.resetPassword(recover, 'New test password'),
    ).rejects.toThrow('Invalid or expired reset token');
  });

  it('reserves one shared free quota across chat and imports', async () => {
    const userId = await createUser();
    const reserved = await Promise.all(
      Array.from({ length: 14 }, (_, i) =>
        subscriptions.reserveAiRequest(
          userId,
          i % 2 ? 'chat' : 'import/receipt',
        ),
      ),
    );
    expect(reserved.filter(Boolean)).toHaveLength(10);
    expect(await prisma.aiRequestLog.count({ where: { userId } })).toBe(10);
    await subscriptions.upgrade(userId, 'premium');
    await expect(
      subscriptions.reserveAiRequest(userId, 'import/validate'),
    ).resolves.toBe(true);
  });

  it('retains a valid paginated audit chain after concurrent logging and account deletion', async () => {
    const userId = await createUser();
    const previous = await prisma.auditLog.count();
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        audit.log({
          actorId: userId,
          action: 'security.test',
          details: { sequence: i, context: { z: 1, a: 2 } },
        }),
      ),
    );
    expect(
      await prisma.auditLog.count({ where: { actorIdAtWrite: userId } }),
    ).toBe(6);
    await prisma.user.delete({ where: { id: userId } });
    await expect(audit.verifyChain(2)).resolves.toEqual({
      valid: true,
      brokenAt: null,
      checked: previous + 6,
    });
  });

  it('revokes the current reseller session even when logout carries its earlier refresh token', async () => {
    const id = randomUUID();
    const reseller = await prisma.reseller.create({
      data: {
        id,
        email: id + '@example.invalid',
        displayName: 'Test',
        password: 'test',
      },
    });
    try {
      const auth = new ResellerAuthService(
        new JwtService({ secret: randomUUID() }),
        prisma,
        { log: jest.fn() } as unknown as AuditService,
        {} as ResellersService,
      );
      const first = await auth.login(reseller);
      const next = await auth.refreshTokens(first.refreshToken);
      expect(next.refreshToken).not.toBe(first.refreshToken);
      await auth.logoutByRefreshToken(first.refreshToken);
      expect(await prisma.reseller.findUnique({ where: { id } })).toMatchObject(
        { hashedRefreshToken: null },
      );
    } finally {
      await prisma.reseller.delete({ where: { id } });
    }
  });
});
