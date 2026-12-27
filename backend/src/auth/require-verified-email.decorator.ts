/**
 * Arquivo de suporte do domínio de autenticação; dá sustentação ao fluxo principal deste módulo.
 */
import { UseGuards } from '@nestjs/common';
import { VerifiedEmailGuard } from './verified-email.guard';

export const RequireVerifiedEmail = () => UseGuards(VerifiedEmailGuard);
