import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from 'openai/resources/chat/completions';
import type { AiContext } from './ai-context';
import { SYSTEM_PROMPTS } from './prompts';

interface InsightsMonthSummary {
  income?: number;
  expense?: number;
  incomeTrend?: number;
  expenseTrend?: number;
}

interface RuleSummaryValue {
  value: number;
  percent: number;
}

interface Rule503020Summary {
  needs?: RuleSummaryValue;
  wants?: RuleSummaryValue;
  savings?: RuleSummaryValue;
  uncategorized?: RuleSummaryValue;
}

interface InsightsUserSummary {
  currentMonth?: InsightsMonthSummary;
  currentIncome?: number;
  currentExpense?: number;
  balance?: number;
  available?: number;
  availableReal?: number;
  creditCardDebt?: number;
  incomeTrend?: number;
  expenseTrend?: number;
  rule503020?: Rule503020Summary;
  rule50_30_20?: Rule503020Summary;
  categorySummary?: readonly { name: string; value: number }[];
  monthlyHistory?: readonly {
    month: string;
    income: number;
    expenses: number;
  }[];
}

interface InsightsProfileSummary extends InsightsUserSummary {
  userSummary?: InsightsUserSummary;
  topMonthlyExpenses?: readonly { category: string; amount: number }[];
  activeGoals?: readonly {
    title: string;
    targetAmount: string | number;
    currentAmount: string | number;
    deadline: string | Date | null;
  }[];
  activeBudgets?: readonly {
    categoryId: string | null;
    amount: string | number;
  }[];
  data?: readonly unknown[];
  recentTransactions?: readonly {
    description: string;
    amount: string | number;
    date: string | Date;
    type: 'INCOME' | 'EXPENSE';
  }[];
}

export type InsightsInput = InsightsProfileSummary | readonly unknown[];

export async function getFinancialInsights(
  { openai, logger, textModel }: AiContext,
  summary: InsightsInput,
): Promise<string> {
  if (!openai) {
    return 'Serviço AI não disponível no momento.';
  }

  const compactSummary = buildInsightsSummary(summary);
  const prompt = SYSTEM_PROMPTS.INSIGHTS(compactSummary);

  try {
    logger.log(
      `AI: Gerando insights financeiros (${compactSummary.length} chars de contexto)...`,
    );

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.2,
      reasoning_effort: 'low',
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    return (
      response.choices[0]?.message?.content ||
      'Não foi possível gerar insights agora. Tente novamente mais tarde.'
    );
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro ao gerar insights via IA:',
        error.stack ?? error.message,
      );
    } else {
      logger.error('Erro ao gerar insights via IA:', String(error));
    }
    return 'Erro na conexão com a inteligência artificial.';
  }
}

export async function chat(
  { openai, logger, textModel }: AiContext,
  message: string,
  profile: InsightsInput,
): Promise<string> {
  if (!openai) {
    return 'Serviço de chat não disponível.';
  }

  const prompt = SYSTEM_PROMPTS.CHAT(JSON.stringify(profile, null, 2));

  try {
    logger.log(
      `OpenRouter: Processando chat - "${message.substring(0, 30)}..."`,
    );

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: message },
      ],
      temperature: 0.7,
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    return (
      response.choices[0]?.message?.content ||
      'Desculpe, não consegui processar sua pergunta agora.'
    );
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro no chat via OpenRouter:',
        error.stack ?? error.message,
      );
    } else {
      logger.error('Erro no chat via OpenRouter:', String(error));
    }
    return 'Ocorreu um erro ao conversar com a IA.';
  }
}

export async function getSpendingForecast(
  { openai, logger, textModel }: AiContext,
  historicalData: InsightsInput,
): Promise<string> {
  if (!openai) {
    return 'Serviço de previsão AI não disponível no momento.';
  }

  const prompt = SYSTEM_PROMPTS.FORECASTING(
    JSON.stringify(historicalData, null, 2),
  );

  try {
    logger.log('OpenRouter: Gerando previsão de gastos (forecasting)...');

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    return (
      response.choices[0]?.message?.content ||
      'Não foi possível gerar a previsão no momento.'
    );
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro ao gerar previsão via OpenRouter:',
        error.stack ?? error.message,
      );
    } else {
      logger.error('Erro ao gerar previsão via OpenRouter:', String(error));
    }
    return 'Erro na conexão com a inteligência artificial.';
  }
}

export async function findRecurringSubscriptions(
  { openai, logger, textModel }: AiContext,
  recentTransactions: InsightsInput,
): Promise<string> {
  if (!openai) {
    return 'Scanner de assinaturas não disponível no momento.';
  }

  const prompt = SYSTEM_PROMPTS.FIND_SUBSCRIPTIONS(
    JSON.stringify(recentTransactions, null, 2),
  );

  try {
    logger.log('OpenRouter: Procurando por contas recorrentes/assinaturas...');

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    return (
      response.choices[0]?.message?.content ||
      'Não foi possível encontrar assinaturas no momento.'
    );
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro ao procurar assinaturas via OpenRouter:',
        error.stack ?? error.message,
      );
    } else {
      logger.error(
        'Erro ao procurar assinaturas via OpenRouter:',
        String(error),
      );
    }
    return 'Erro na conexão com a inteligência artificial.';
  }
}

function buildInsightsSummary(summary: InsightsInput): string {
  const profile = normalizeInsightsProfile(summary);
  const userSummary: InsightsUserSummary = profile.userSummary ?? profile;
  const currentMonth: InsightsMonthSummary = userSummary.currentMonth ?? {};
  const rule503020: Rule503020Summary =
    userSummary.rule503020 ?? userSummary.rule50_30_20 ?? {};
  const categorySummary = Array.isArray(userSummary.categorySummary)
    ? userSummary.categorySummary.slice(0, 6)
    : [];
  const topMonthlyExpenses = Array.isArray(profile.topMonthlyExpenses)
    ? profile.topMonthlyExpenses.slice(0, 5)
    : [];
  const monthlyHistory = Array.isArray(userSummary.monthlyHistory)
    ? userSummary.monthlyHistory.slice(-4)
    : [];

  const activeGoalsCount = Array.isArray(profile.activeGoals)
    ? profile.activeGoals.length
    : 0;
  const activeBudgetsCount = Array.isArray(profile.activeBudgets)
    ? profile.activeBudgets.length
    : 0;

  return JSON.stringify(
    {
      currentMonth: {
        income: currentMonth.income ?? userSummary.currentIncome ?? 0,
        expenses: currentMonth.expense ?? userSummary.currentExpense ?? 0,
        balance: userSummary.balance ?? 0,
        available:
          userSummary.available ?? userSummary.availableReal ?? undefined,
        creditCardDebt: userSummary.creditCardDebt ?? 0,
      },
      trends: {
        incomeTrend: userSummary.incomeTrend ?? 0,
        expenseTrend: userSummary.expenseTrend ?? 0,
      },
      rule503020,
      topMonthlyExpenses,
      categorySummary,
      monthlyHistory,
      activeGoalsCount,
      activeBudgetsCount,
    },
    null,
    2,
  );
}

function normalizeInsightsProfile(
  summary: InsightsInput,
): InsightsProfileSummary {
  if (Array.isArray(summary)) {
    const data: readonly unknown[] = summary;
    return { data };
  }

  return summary as InsightsProfileSummary;
}
