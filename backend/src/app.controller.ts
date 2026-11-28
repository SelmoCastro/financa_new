/**
 * Controller raiz do backend; expõe endpoints simples de infraestrutura e sanidade da aplicação.
 */
import {
  Controller,
  Get,
  ServiceUnavailableException,
  UseGuards,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { AppService } from './app.service';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from './common/guards/admin.guard';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from './prisma/prisma.service';

@Controller({
  version: VERSION_NEUTRAL,
})
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return 'Finanza API Online';
  }

  @Get('health')
  @SkipThrottle()
  async checkHealth() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    return { status: 'ok' };
  }

  @Get('health/email')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  checkEmailConfig() {
    const hasKey = !!process.env.RESEND_API_KEY;
    return {
      resendConfigured: hasKey,
      hint: hasKey
        ? 'Resend API key found. If emails are not arriving, check domain verification on resend.com'
        : 'RESEND_API_KEY is missing. Add it to environment variables.',
    };
  }
}
