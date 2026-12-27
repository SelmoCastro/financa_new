import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { getEncryptedJson, removeEncryptedItem, setEncryptedJson } from './secureLocalData';

const CACHE_PREFIX = '@finanza:api-cache';
const CACHE_INDEX_PREFIX = '@finanza:api-cache-index';

type CacheEnvelope<T> = {
  value: T;
  savedAt: number;
  ttlMs?: number;
};

function normalizePart(part: string) {
  return part.replace(/[^a-zA-Z0-9._~-]/g, '_');
}

async function getScopeKey() {
  const userId = await SecureStore.getItemAsync('userId');
  return normalizePart(userId ?? 'guest');
}

function serializeParams(params?: Record<string, unknown>) {
  if (!params || Object.keys(params).length === 0) return '';

  const sortedEntries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
  const normalized = sortedEntries.map(([key, value]) => [key, value] as const);
  return JSON.stringify(normalized);
}

export async function buildScopedCacheKey(method: string, url?: string, params?: Record<string, unknown>, userId?: string) {
  const scope = userId ? normalizePart(userId) : await getScopeKey();
  const cleanMethod = normalizePart((method || 'get').toLowerCase());
  const cleanUrl = normalizePart(url || 'unknown');
  const query = serializeParams(params);
  return `${CACHE_PREFIX}:${scope}:${cleanMethod}:${cleanUrl}:${query}`;
}

function cacheIndexForKey(key: string) {
  return CACHE_INDEX_PREFIX + ':' + key.split(':')[2];
}

async function readIndex(indexKey: string): Promise<string[]> {
  try {
    const parsed = await getEncryptedJson<unknown[]>(indexKey);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

async function trackKey(cacheKey: string) {
  const indexKey = cacheIndexForKey(cacheKey);
  const keys = await readIndex(indexKey);
  if (!keys.includes(cacheKey)) {
    await setEncryptedJson(indexKey, [...keys, cacheKey]);
  }
}

async function untrackKey(cacheKey: string) {
  const indexKey = cacheIndexForKey(cacheKey);
  const keys = await readIndex(indexKey);
  const filtered = keys.filter((item) => item !== cacheKey);
  if (filtered.length !== keys.length) await setEncryptedJson(indexKey, filtered);
}

export async function setCachedJson<T>(cacheKey: string, value: T, ttlMs?: number) {
  const envelope: CacheEnvelope<T> = {
    value,
    savedAt: Date.now(),
    ttlMs,
  };

  await setEncryptedJson(cacheKey, envelope as unknown as Record<string, unknown>);
  await trackKey(cacheKey);
}

export async function getCachedJson<T>(cacheKey: string): Promise<T | null> {
  try {
    const parsed = await getEncryptedJson<CacheEnvelope<T> & Record<string, unknown>>(cacheKey);
    if (!parsed) return null;
    if (parsed?.ttlMs && Date.now() - parsed.savedAt > parsed.ttlMs) {
      await removeCachedJson(cacheKey);
      return null;
    }

    return parsed?.value ?? null;
  } catch {
    return null;
  }
}

export async function removeCachedJson(cacheKey: string) {
  await removeEncryptedItem(cacheKey);
  await untrackKey(cacheKey);
}

export async function clearCurrentUserApiCache(userId: string | null) {
  if (!userId) return;
  const scope = normalizePart(userId);
  const indexKey = CACHE_INDEX_PREFIX + ':' + scope;
  const keys = (await readIndex(indexKey)).filter((key) => key.startsWith(CACHE_PREFIX + ':' + scope + ':'));
  await Promise.all(keys.map((key) => AsyncStorage.removeItem(key)));
  await AsyncStorage.removeItem(indexKey);
}
