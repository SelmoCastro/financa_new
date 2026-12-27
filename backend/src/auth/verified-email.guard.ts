/**
 * Arquivo de suporte do domínio de autenticação; dá sustentação ao fluxo principal deste módulo.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { RequestWithUser } from '../common/types/request-with-user';

@Injectable()
export class VerifiedEmailGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (request.user?.isEmailVerified !== true) {
      throw new ForbiddenException('Email verification required');
    }
    return true;
  }
}
