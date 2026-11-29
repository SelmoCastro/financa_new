import { DeviceEventEmitter } from 'react-native';
import api from './api';
import { assertCurrentSession, captureOfflineSession, isCurrentSession } from './sessionEpoch';
import {
  OfflineQueueRow,
  deleteLocalEntity,
  deleteQueueItem,
  enqueueOfflineMutation,
  listLocalEntities,
  listPendingQueue,
  markQueueFailed,
  upsertLocalEntity,
} from './localDb';
import { Goal } from '../types';

export type OfflineGoal = Goal & {
  pendingSync?: boolean;
  offlineLocalId?: string;
};

type GoalPayload = {
  title: string;
  targetAmount: number;
};

const ENTITY_TYPE = 'goal' as const;
const syncEvent = 'offlineGoalQueue:syncComplete';

function makeLocalId() {
  return `goal-local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toOptimisticGoal(localId: string, payload: GoalPayload, existing?: Partial<Goal>): OfflineGoal {
  const targetAmount = Number(payload.targetAmount) || 0;
  const currentAmount = Number(existing?.currentAmount) || 0;
  const progress = targetAmount > 0 ? Math.min((currentAmount / targetAmount) * 100, 100) : 0;

  return {
    id: existing?.id || localId,
    title: payload.title,
    targetAmount,
    currentAmount,
    progress,
    remainingAmount: Math.max(targetAmount - currentAmount, 0),
    deadline: existing?.deadline,
    pendingSync: true,
    offlineLocalId: localId,
  };
}

function applyDeposit(goal: Goal, amount: number, localId: string): OfflineGoal {
  const currentAmount = (Number(goal.currentAmount) || 0) + amount;
  const targetAmount = Number(goal.targetAmount) || 0;
  const progress = targetAmount > 0 ? Math.min((currentAmount / targetAmount) * 100, 100) : 0;

  return {
    ...goal,
    currentAmount,
    progress,
    remainingAmount: Math.max(targetAmount - currentAmount, 0),
    pendingSync: true,
    offlineLocalId: localId,
  };
}

async function queueGoalCreate(payload: GoalPayload) {
  const { userId, sessionEpoch } = await captureOfflineSession();
  const localId = makeLocalId();
  const optimistic = toOptimisticGoal(localId, payload);

  await upsertLocalEntity({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    data: optimistic,
    pendingSync: true,
  });

  await enqueueOfflineMutation({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    operation: 'create',
    endpoint: '/goals',
    method: 'POST',
    payload,
    localEntityId: localId,
  });

  assertCurrentSession(sessionEpoch);
  return optimistic;
}

async function queueGoalUpdate(goal: Goal, payload: GoalPayload) {
  const { userId, sessionEpoch } = await captureOfflineSession();
  const localId = makeLocalId();
  const optimistic = toOptimisticGoal(localId, payload, goal);

  await upsertLocalEntity({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    serverId: goal.id,
    data: optimistic,
    pendingSync: true,
  });

  await enqueueOfflineMutation({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    operation: 'update',
    endpoint: `/goals/${goal.id}`,
    method: 'PATCH',
    payload,
    localEntityId: localId,
  });

  assertCurrentSession(sessionEpoch);
  return optimistic;
}

async function queueGoalDelete(goal: Goal) {
  const { userId, sessionEpoch } = await captureOfflineSession();
  const localId = makeLocalId();
  const optimistic: OfflineGoal = { ...goal, pendingSync: true, offlineLocalId: localId };

  await upsertLocalEntity({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    serverId: goal.id,
    data: optimistic,
    pendingSync: true,
    deletedLocally: true,
  });

  await enqueueOfflineMutation({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    operation: 'delete',
    endpoint: `/goals/${goal.id}`,
    method: 'DELETE',
    localEntityId: localId,
  });

  assertCurrentSession(sessionEpoch);
  return localId;
}

async function queueGoalDeposit(goal: Goal, amount: number) {
  const { userId, sessionEpoch } = await captureOfflineSession();
  const localId = makeLocalId();
  const optimistic = applyDeposit(goal, amount, localId);

  await upsertLocalEntity({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    serverId: goal.id,
    data: optimistic,
    pendingSync: true,
  });

  await enqueueOfflineMutation({ userId,
    id: localId,
    entityType: ENTITY_TYPE,
    operation: 'deposit',
    endpoint: `/goals/${goal.id}/deposit`,
    method: 'POST',
    payload: { amount },
    localEntityId: localId,
  });

  assertCurrentSession(sessionEpoch);
  return optimistic;
}

async function getPendingOptimisticGoals() {
  const rows = await listLocalEntities<OfflineGoal>(ENTITY_TYPE, { includeDeleted: true });
  return rows
    .filter((row) => row.pending_sync === 1 && row.deleted_locally === 0 && row.data)
    .map((row) => ({ ...(row.data as OfflineGoal), pendingSync: true, offlineLocalId: row.id }));
}

async function getDeletedGoalIds() {
  const rows = await listLocalEntities<OfflineGoal>(ENTITY_TYPE, { includeDeleted: true });
  return rows
    .filter((row) => row.pending_sync === 1 && row.deleted_locally === 1 && row.server_id)
    .map((row) => row.server_id as string);
}

async function getPendingGoalCount() {
  const rows = await listPendingQueue([ENTITY_TYPE]);
  return rows.length;
}

async function syncPendingGoalQueue() {
  const { userId, sessionEpoch } = await captureOfflineSession();
    let queue: OfflineQueueRow[] = [];
    try {
        queue = await listPendingQueue([ENTITY_TYPE], userId);
    } catch {
        if (__DEV__) console.warn('[offlineGoalQueue] Erro ao ler fila pendente, ignorando');
        return { synced: 0, remaining: 0 };
    }
    let synced = 0;

  for (const item of queue) {
    if (!isCurrentSession(sessionEpoch)) break;
    try {
      const payload = item.payload_json ? JSON.parse(item.payload_json) : undefined;

      if (item.method === 'POST') {
        await api.post(item.endpoint, payload, { sessionEpoch, offlineQueueAcknowledgment: true });
      } else if (item.method === 'PATCH') {
        await api.patch(item.endpoint, payload, { sessionEpoch, offlineQueueAcknowledgment: true });
      } else if (item.method === 'DELETE') {
        await api.delete(item.endpoint, { sessionEpoch, offlineQueueAcknowledgment: true });
      }

      await deleteQueueItem(item.id, userId);
      if (item.local_entity_id) await deleteLocalEntity(item.local_entity_id, userId);
      synced += 1;
    } catch (error: any) {
      if (!isCurrentSession(sessionEpoch)) break;
      const message = error?.message || 'Erro ao sincronizar meta';
      await markQueueFailed(item.id, message, userId);

      const status = error?.response?.status;
      const code = error?.code;
      if (status == null || code === 'ERR_NETWORK' || code === 'ECONNABORTED') continue;
      continue;
    }
  }

  if (synced > 0 && isCurrentSession(sessionEpoch)) DeviceEventEmitter.emit(syncEvent);
  return { synced, remaining: Math.max(queue.length - synced, 0) };
}

export const offlineGoalQueue = {
  syncEvent,
  queueGoalCreate,
  queueGoalUpdate,
  queueGoalDelete,
  queueGoalDeposit,
  getPendingOptimisticGoals,
  getDeletedGoalIds,
  getPendingGoalCount,
  syncPendingGoalQueue,
};
