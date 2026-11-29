/**
 * Arquivo de suporte do domínio de assinaturas e plano premium; dá sustentação ao fluxo principal deste módulo.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { Reflector } from '@nestjs/core';
import { RequestWithUser } from '../common/types/request-with-user';

@Injectable()
export class AiRequestGuard implements CanActivate {
  constructor(
    private subscriptionService: SubscriptionService,
    private reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const userId = request.user?.userId;
    if (!userId) return false;

    const endpoint = this.reflector.get(AI_REQUEST, context.getHandler());
    const canUse = await this.subscriptionService.reserveAiRequest(
      userId,
      endpoint,
    );
    if (!canUse) {
      throw new ForbiddenException(
        'Limite diário de requisições de IA atingido. Faça upgrade do seu plano para mais.',
      );
    }

    return true;
  }
}

const AI_REQUEST = 'aiRequestEndpoint';
export const ReserveAiRequest = (endpoint: string) =>
  applyDecorators(SetMetadata(AI_REQUEST, endpoint), UseGuards(AiRequestGuard));
