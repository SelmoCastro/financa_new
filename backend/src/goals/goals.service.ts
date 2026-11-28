/**
 * Service do domínio de metas financeiras; concentra as regras de negócio, validações e operações de banco ligadas a este fluxo.
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateGoalDto } from './dto/create-goal.dto';
import { UpdateGoalDto } from './dto/update-goal.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { EncryptionService } from '../common/services/encryption.service';
import { decryptAmount, encryptAmount } from '../common/services/balance-helper';

@Injectable()
export class GoalsService {
  constructor(
    private prisma: PrismaService,
    private subscriptionService: SubscriptionService,
    private encryption: EncryptionService,
  ) {}

  async create(createGoalDto: CreateGoalDto, userId: string) {
    // V16: Atomic limit check + create to prevent race conditions
    return this.subscriptionService.createWithLimitCheck(
      userId,
      'goal',
      async () => {
        const { deadline, targetAmount, currentAmount, ...rest } =
          createGoalDto;
        return this.prisma.goal.create({
          data: {
            ...rest,
            targetAmount: encryptAmount(targetAmount, this.encryption),
            currentAmount: currentAmount
              ? encryptAmount(currentAmount, this.encryption)
              : encryptAmount(0, this.encryption),
            deadline: deadline ? new Date(deadline) : undefined,
            userId,
          },
        });
      },
    );
  }

  findAll(userId: string) {
    return this.prisma.goal.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(id: string, userId: string) {
    return this.prisma.goal.findFirst({
      where: { id, userId, deletedAt: null },
    });
  }

  async deposit(id: string, amount: number, userId: string) {
    await this.subscriptionService.checkNotExceeding(userId, 'goal', id);
    return this.prisma.$transaction(async (tx) => {
      const [goal] = await tx.$queryRaw<{ currentAmount: string }[]>`
        SELECT "currentAmount" FROM "Goal"
        WHERE id = ${id} AND "userId" = ${userId} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (!goal) throw new NotFoundException('Meta não encontrada');

      const cents = Math.round(decryptAmount(goal.currentAmount, this.encryption) * 100);
      const depositCents = Math.round(amount * 100);
      return tx.goal.update({
        where: { id },
        data: { currentAmount: encryptAmount((cents + depositCents) / 100, this.encryption) },
      });
    });
  }

  update(id: string, updateGoalDto: UpdateGoalDto, userId: string) {
    const { targetAmount, deadline, ...rest } = updateGoalDto;
    const data = { ...rest, deadline: deadline === undefined ? undefined : deadline ? new Date(deadline) : null, targetAmount: undefined as string | undefined };
    if (targetAmount !== undefined)
      data.targetAmount = encryptAmount(targetAmount, this.encryption);

    return this.subscriptionService
      .checkNotExceeding(userId, 'goal', id)
      .then(() =>
        this.prisma.goal.updateMany({
          where: { id, userId, deletedAt: null },
          data,
        }),
      );
  }

  remove(id: string, userId: string) {
    return this.subscriptionService
      .checkNotExceeding(userId, 'goal', id)
      .then(() =>
        this.prisma.goal.updateMany({
          where: { id, userId, deletedAt: null },
          data: { deletedAt: new Date() },
        }),
      );
  }
}
