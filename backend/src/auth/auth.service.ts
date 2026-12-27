/**
 * Service do domínio de autenticação; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { EmailService } from '../email/email.service';
import { AuditService } from '../audit/audit.service';
import * as crypto from 'crypto';

import { RefreshTokenService } from './refresh-token.service';
import { SubscriptionService } from '../subscription/subscription.service';

type AuthenticatedUser = {
  id: string;
  email: string;
  name?: string | null;
  isEmailVerified: boolean;
  isAdmin: boolean;
  password: string;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  hashedRefreshToken: string | null;
};

type ValidatedAuthUser = Omit<AuthenticatedUser, 'password'> & {
  passwordVersion: string;
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private prisma: PrismaService,
    private emailService: EmailService,
    private auditService: AuditService,
    private refreshTokenService: RefreshTokenService,
    private subscriptionService: SubscriptionService,
    private configService: ConfigService,
  ) {}

  async validateUser(email: string, pass: string): Promise<ValidatedAuthUser> {
    const user = (await this.usersService.findOneByEmail(
      email,
    )) as AuthenticatedUser | null;
    if (!user) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    // Check if account is locked
    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      const remainingMs = new Date(user.lockedUntil).getTime() - Date.now();
      const remainingMin = Math.ceil(remainingMs / 60000);
      throw new UnauthorizedException(
        `Conta temporariamente bloqueada. Tente novamente em ${remainingMin} minuto(s).`,
      );
    }

    if (await bcrypt.compare(pass, user.password)) {
      // Successful login — reset failed attempts and lock
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
      // Audit log - successful login
      void this.auditService.log({
        action: 'auth.login',
        actorId: user.id,
        targetType: 'User',
        targetId: user.id,
      });
      const { password, ...result } = user;
      return { ...result, passwordVersion: password };
    }

    // Failed login — increment counter
    const newAttempts = user.failedLoginAttempts + 1;
    const updateData: { failedLoginAttempts: number; lockedUntil?: Date } = {
      failedLoginAttempts: newAttempts,
    };

    if (newAttempts >= 5) {
      updateData.lockedUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: updateData,
    });

    // Audit log - failed login
    void this.auditService.log({
      action: 'auth.login_failed',
      actorId: user.id,
      targetType: 'User',
      targetId: user.id,
      severity: 'warn',
    });

    throw new UnauthorizedException('Credenciais inválidas');
  }

  /**
   * Pilar 1: Generate access token (JWT 15min) + opaque refresh token via RefreshTokenService.
   * The refresh token is NOT a JWT — it's a random opaque token tracked in the RefreshToken table.
   * This enables token rotation and replay detection (RFC 6819).
   *
   * When STRICT_JWT_CONTEXT=true, binds the token to the client's IP and User-Agent
   * via a context hash stored in the JWT payload. The JwtStrategy validates this on every request.
   */
  async generateTokens(
    userId: string,
    email: string,
    isEmailVerified: boolean,
    isAdmin: boolean = false,
    context?: { ip?: string | null; userAgent?: string | null },
    passwordVersion?: string,
  ) {
    const payload: Record<string, unknown> = {
      sub: userId,
      email,
      isEmailVerified,
      isAdmin,
    };

    // Bind token to client context when STRICT_JWT_CONTEXT is enabled
    const strictContext =
      this.configService.get<string>('STRICT_JWT_CONTEXT') === 'true';
    if (strictContext && context) {
      const { ip = 'unknown', userAgent = 'unknown' } = context;
      const ctxHash = crypto
        .createHash('sha256')
        .update(`${ip}|${(userAgent ?? 'unknown').substring(0, 128)}|jwt-ctx`)
        .digest('hex')
        .substring(0, 16);
      payload.ctx = ctxHash;
    }

    const accessToken = this.jwtService.sign(payload, { expiresIn: '15m' });

    // Use RefreshTokenService for opaque refresh tokens (Pilar 1: token family)
    const { token: refreshToken } = await this.refreshTokenService.createFamily(
      userId,
      passwordVersion,
    );

    return { accessToken, refreshToken };
  }

  async login(
    user: {
      id: string;
      email: string;
      passwordVersion?: string;
      name?: string | null;
      isEmailVerified: boolean;
      isAdmin: boolean;
    },
    context?: { ip?: string | null; userAgent?: string | null },
  ) {
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.isEmailVerified,
      user.isAdmin,
      context,
      user.passwordVersion,
    );

    return {
      access_token: tokens.accessToken, // Keeping for backward compatibility with mobile initially
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        isAdmin: user.isAdmin,
        isEmailVerified: user.isEmailVerified,
      },
    };
  }

  async logout(userId: string) {
    await this.refreshTokenService.revokeAll(userId);
    return { message: 'Desconectado com sucesso' };
  }

  async register(
    createUserDto: CreateUserDto,
    context?: { ip?: string | null; userAgent?: string | null },
  ) {
    if (!createUserDto.termsAccepted) {
      throw new ForbiddenException(
        'Você deve aceitar os termos de uso para criar uma conta',
      );
    }

    const hashedPassword = await bcrypt.hash(createUserDto.password, 12);
    const { email, name } = createUserDto;
    const user = await this.usersService.createWithEmailVerified({
      email,
      name: name || '',
      password: hashedPassword,
      isEmailVerified: false,
      termsAccepted: true,
      termsAcceptedAt: new Date(),
    });

    // Novo usuário entra em plano free por padrão.
    // O Premium agora só pode nascer por ativação admin/revendedor ou fluxo explícito de pagamento.
    await this.subscriptionService.upgrade(user.id, 'free');

    // Gerar token de verificação de email e enviar
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const hashedVerifyToken = this.digestVerificationToken(verifyToken);
    await this.prisma.verificationToken.create({
      data: {
        token: hashedVerifyToken,
        type: 'EMAIL_VERIFY',
        userId: user.id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 horas
      },
    });

    // Dispara email de verificação em background (fire-and-forget)
    this.emailService
      .sendVerificationEmail(user.email, user.name || 'Usuário', verifyToken)
      .catch(() => {
        if (process.env.NODE_ENV !== 'production') {
          console.error('Falha ao enviar verification email');
        }
      });

    const loginData = await this.login(user, context);

    return {
      message: 'Cadastro realizado com sucesso!',
      userId: user.id,
      ...loginData,
    };
  }

  private digestVerificationToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async verifyEmail(token: string) {
    const digest = this.digestVerificationToken(token);
    const candidate = await this.prisma.verificationToken.findUnique({
      where: { token: digest },
      select: { userId: true },
    });
    if (!candidate) throw new BadRequestException('Invalid verification token');

    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, candidate.userId);
      const consumed = await tx.verificationToken.deleteMany({
        where: {
          token: digest,
          type: 'EMAIL_VERIFY',
          expiresAt: { gte: new Date() },
        },
      });
      if (consumed.count !== 1)
        throw new BadRequestException('Invalid verification token');
      await tx.user.update({
        where: { id: candidate.userId },
        data: { isEmailVerified: true },
      });
    });
    return { message: 'Email successfully verified' };
  }

  async forgotPassword(email: string) {
    const user = await this.usersService.findOneByEmail(email);
    if (!user) {
      // Return success anyway to prevent email enumeration
      return {
        message: 'If that email is registered, a reset link will be sent.',
      };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const issued = await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, user.id);
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { emailHash: true },
      });
      if (current?.emailHash !== user.emailHash) return false;

      // Per-user rate limit: max 1 reset email per 5 minutes
      const recentToken = await tx.verificationToken.findFirst({
        where: {
          userId: user.id,
          type: 'PASSWORD_RESET',
          createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
        },
      });
      if (recentToken) return false;
      await tx.verificationToken.create({
        data: {
          token: this.digestVerificationToken(token),
          type: 'PASSWORD_RESET',
          userId: user.id,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      return true;
    });

    if (!issued)
      return {
        message: 'If that email is registered, a reset link will be sent.',
      };

    // Dispara o email em background (fire-and-forget) para não travar a requisição HTTP caso o SMTP falhe/demore
    this.emailService
      .sendPasswordResetEmail(user.email, user.name || 'Usuário', token)
      .catch(() => {
        if (process.env.NODE_ENV !== 'production') {
          console.error('Falha ao enviar password reset email');
        }
      });

    return {
      message: 'If that email is registered, a reset link will be sent.',
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const digest = this.digestVerificationToken(token);
    const verificationToken = await this.prisma.verificationToken.findUnique({
      where: { token: digest },
      select: { userId: true, type: true, expiresAt: true },
    });
    if (
      verificationToken?.type !== 'PASSWORD_RESET' ||
      verificationToken.expiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, verificationToken.userId);
      const consumed = await tx.verificationToken.deleteMany({
        where: {
          token: digest,
          type: 'PASSWORD_RESET',
          expiresAt: { gte: new Date() },
        },
      });
      if (consumed.count !== 1)
        throw new BadRequestException('Invalid or expired reset token');
      await tx.user.update({
        where: { id: verificationToken.userId },
        data: { password: hashedPassword, hashedRefreshToken: null },
      });
      await tx.refreshToken.deleteMany({
        where: { userId: verificationToken.userId },
      });
      await tx.verificationToken.deleteMany({
        where: { userId: verificationToken.userId, type: 'PASSWORD_RESET' },
      });
    });

    // Audit log - password reset
    void this.auditService.log({
      action: 'auth.password_change',
      actorId: verificationToken.userId,
      targetType: 'User',
      targetId: verificationToken.userId,
      severity: 'warn',
    });

    return { message: 'Password has been successfully updated' };
  }

  async getFullProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        isAdmin: true,
        isEmailVerified: true,
        subscription: {
          select: { plan: true, status: true, expiresAt: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const { subscription, ...rest } = user;
    return {
      ...rest,
      email: this.usersService.readStoredText(rest.email),
      name:
        rest.name === null ? null : this.usersService.readStoredText(rest.name),
      plan: subscription?.status === 'active' ? subscription.plan : 'free',
    };
  }

  async changeName(userId: string, name: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { name },
    });
    return { name };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new BadRequestException('Senha atual incorreta');
    }

    if (newPassword.length < 8) {
      throw new BadRequestException(
        'A nova senha deve ter pelo menos 8 caracteres',
      );
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, userId);
      const updated = await tx.user.updateMany({
        where: { id: userId, password: user.password },
        data: { password: hashedPassword, hashedRefreshToken: null },
      });
      if (updated.count !== 1)
        throw new BadRequestException('Senha atual incorreta');
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.verificationToken.deleteMany({
        where: { userId, type: 'PASSWORD_RESET' },
      });
    });

    void this.auditService.log({
      action: 'auth.password_change',
      actorId: userId,
      targetType: 'User',
      targetId: userId,
      severity: 'warn',
    });

    return { message: 'Senha alterada com sucesso' };
  }

  async changeEmail(userId: string, newEmail: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new BadRequestException('Senha incorreta');
    }

    // Check if email is already in use (via emailHash for encrypted storage)
    const emailHash = crypto
      .createHash('sha256')
      .update(newEmail.toLowerCase().trim())
      .digest('hex');
    const existing = await this.prisma.user.findFirst({
      where: { emailHash },
    });
    if (existing) {
      throw new BadRequestException('Este e-mail já está em uso');
    }

    const verifyToken = crypto.randomBytes(32).toString('hex');
    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, userId);
      const updated = await tx.user.updateMany({
        where: { id: userId, password: user.password },
        data: {
          ...this.usersService.emailForStorage(newEmail),
          isEmailVerified: false,
          hashedRefreshToken: null,
        },
      });
      if (updated.count !== 1) throw new BadRequestException('Senha incorreta');
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.verificationToken.deleteMany({ where: { userId } });
      await tx.verificationToken.create({
        data: {
          token: this.digestVerificationToken(verifyToken),
          type: 'EMAIL_VERIFY',
          userId,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    });

    this.emailService
      .sendVerificationEmail(
        newEmail,
        user.name ? this.usersService.readStoredText(user.name) : 'Usuário',
        verifyToken,
      )
      .catch(() => {
        if (process.env.NODE_ENV !== 'production') {
          console.error(
            'Falha ao enviar verification email para novo endereço',
          );
        }
      });

    return {
      message: 'E-mail alterado. Verifique seu novo endereço para confirmar.',
      email: newEmail,
    };
  }

  async deleteAccount(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new BadRequestException('Senha incorreta');
    }

    await this.refreshTokenService.revokeAll(userId);
    await this.usersService.remove(userId);

    return { message: 'Conta excluída com sucesso' };
  }

  // LGPD: Direito de portabilidade — exportação completa de dados pessoais
  async exportAllData(userId: string) {
    const [
      user,
      accounts,
      creditCards,
      transactions,
      categories,
      budgets,
      goals,
      notifications,
      aiLogs,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, createdAt: true },
      }),
      this.prisma.account.findMany({ where: { userId } }),
      this.prisma.creditCard.findMany({ where: { userId } }),
      this.prisma.transaction.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
      }),
      this.prisma.category.findMany({ where: { userId } }),
      this.prisma.budget.findMany({ where: { userId } }),
      this.prisma.goal.findMany({ where: { userId } }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.aiRequestLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      user,
      accounts,
      creditCards,
      transactions,
      categories,
      budgets,
      goals,
      notifications,
      aiRequestLogs: aiLogs,
    };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    if (user.isEmailVerified) {
      return { message: 'Email já verificado' };
    }

    const verifyToken = crypto.randomBytes(32).toString('hex');
    const issued = await this.prisma.$transaction(async (tx) => {
      await this.refreshTokenService.lockUser(tx, user.id);
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { email: true, isEmailVerified: true },
      });
      if (!current || current.email !== user.email || current.isEmailVerified)
        return false;
      await tx.verificationToken.deleteMany({
        where: { userId: user.id, type: 'EMAIL_VERIFY' },
      });
      await tx.verificationToken.create({
        data: {
          token: this.digestVerificationToken(verifyToken),
          type: 'EMAIL_VERIFY',
          userId: user.id,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      return true;
    });
    if (!issued)
      return {
        message:
          'Verificação não necessária ou e-mail alterado. Recarregue a página.',
      };

    // Fire-and-forget email
    this.emailService
      .sendVerificationEmail(
        this.usersService.readStoredText(user.email),
        user.name ? this.usersService.readStoredText(user.name) : 'Usuário',
        verifyToken,
      )
      .catch(() => {
        if (process.env.NODE_ENV !== 'production') {
          console.error('Falha ao enviar verification email');
        }
      });

    return { message: 'Email de verificação reenviado com sucesso' };
  }
}
