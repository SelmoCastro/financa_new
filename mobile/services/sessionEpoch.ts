import { CanceledError } from 'axios';
import * as SecureStore from 'expo-secure-store';

let epoch = 0;
let transitioning = false;
let writes: Promise<unknown> = Promise.resolve();

export function currentSessionEpoch(): number {
  return epoch;
}

export function isCurrentSession(expected: number): boolean {
  return expected === epoch && !transitioning;
}

export function assertCurrentSession(expected: number): void {
  if (!isCurrentSession(expected)) throw new CanceledError('Session changed');
}

/** Serialize credential writes so a late refresh cannot repopulate storage after logout. */
export function writeSessionCredentials<T>(expected: number, write: () => Promise<T>): Promise<T | undefined> {
  const operation = writes.then(() => expected === epoch ? write() : undefined);
  writes = operation.catch(() => {});
  return operation;
}

export function changeSession<T>(write: () => Promise<T>) {
  const next = ++epoch;
  transitioning = true;
  return writeSessionCredentials(next, write).finally(() => {
    if (next === epoch) transitioning = false;
  });
}

export async function captureOfflineSession() {
  const epoch = currentSessionEpoch();
  assertCurrentSession(epoch);
  const [userId, token] = await Promise.all([
    SecureStore.getItemAsync('userId'),
    SecureStore.getItemAsync('token'),
  ]);
  assertCurrentSession(epoch);
  if (!userId || !token) throw new CanceledError('No account for offline operation');
  return { userId, sessionEpoch: epoch };
}

declare module 'axios' {
  interface AxiosRequestConfig {
    sessionEpoch?: number;
    offlineQueueAcknowledgment?: boolean;
  }
}
