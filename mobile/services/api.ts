import axios, { AxiosResponse } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { DeviceEventEmitter } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { buildScopedCacheKey, getCachedJson, setCachedJson } from './cache';
import { API_URL } from './appConfig';
import {
  assertCurrentSession,
  currentSessionEpoch,
  isCurrentSession,
  writeSessionCredentials,
} from './sessionEpoch';

const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    'x-platform': 'mobile',
  },
});

type CacheAwareConfig = any;

const isOnline = async () => {
  const netState = await NetInfo.fetch();
  return Boolean(netState.isConnected) && netState.isInternetReachable !== false;
};

const createCachedResponse = <T,>(config: CacheAwareConfig, data: T): AxiosResponse<T> => ({
  data,
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
  request: { offlineCache: true },
});

api.interceptors.request.use(async (config) => {
  const requestConfig = config as CacheAwareConfig;
  const epoch = requestConfig.sessionEpoch ?? currentSessionEpoch();
  requestConfig.sessionEpoch = epoch;
  assertCurrentSession(epoch);
  const token = await SecureStore.getItemAsync('token');
  const method = (requestConfig.method || 'get').toLowerCase();

  requestConfig.headers = requestConfig.headers || {};
  if (token) {
    requestConfig.headers.Authorization = `Bearer ${token}`;
  }

  const userId = token && method === 'get' ? await SecureStore.getItemAsync('userId') : null;
  if (method === 'get' && userId) {
    requestConfig.__cacheKey = await buildScopedCacheKey(method, requestConfig.url, requestConfig.params as Record<string, unknown> | undefined, userId);

    const online = await isOnline();
    if (!online) {
      const cached = await getCachedJson(requestConfig.__cacheKey);
      if (cached !== null) {
        requestConfig.__offlineCacheHit = true;
        requestConfig.adapter = async () => createCachedResponse(requestConfig, cached);
        assertCurrentSession(epoch);
        return requestConfig;
      }

      const offlineError = new Error('Sem internet e sem cache local') as Error & { code?: string; config?: CacheAwareConfig; isOffline?: boolean };
      offlineError.code = 'ERR_OFFLINE';
      offlineError.config = requestConfig;
      offlineError.isOffline = true;
      throw offlineError;
    }
  }

  assertCurrentSession(epoch);
  return requestConfig;
});

api.interceptors.response.use(
  async (response) => {
    const responseConfig = response.config as CacheAwareConfig;
    const epoch = responseConfig.sessionEpoch;
    if (!responseConfig.offlineQueueAcknowledgment) assertCurrentSession(epoch);
    const method = (responseConfig.method || 'get').toLowerCase();

    if (method === 'get' && responseConfig.__cacheKey) {
      await setCachedJson(responseConfig.__cacheKey, response.data);
    }

    if (!responseConfig.offlineQueueAcknowledgment) assertCurrentSession(epoch);
    if (response.data && response.data.data !== undefined) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error) => {
    if (axios.isCancel(error)) throw error;
    const originalRequest = (error.config || {}) as CacheAwareConfig;
    const epoch = originalRequest.sessionEpoch;
    if (epoch !== undefined) assertCurrentSession(epoch);

    const status = error.response?.status;
    const method = (originalRequest.method || 'get').toLowerCase();
    const isAuthRoute = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']
      .includes(originalRequest.url);

    if (epoch !== undefined && !isAuthRoute && status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      let refresh = refreshRequests.get(epoch);
      if (!refresh) {
        refresh = refreshSession(epoch).finally(() => refreshRequests.delete(epoch));
        refreshRequests.set(epoch, refresh);
      }
      await refresh;
      assertCurrentSession(epoch);
      return api(originalRequest);
    }

    // Offline/5xx fallback for GET requests when cache exists
    if (method === 'get' && originalRequest.__cacheKey && (status == null || status >= 500)) {
      const cached = await getCachedJson(originalRequest.__cacheKey);
      if (cached !== null) {
        assertCurrentSession(epoch);
        return createCachedResponse(originalRequest, cached);
      }
    }

    return Promise.reject(error);
  }
);

const refreshRequests = new Map<number, Promise<void>>();

async function refreshSession(epoch: number): Promise<void> {
  const refreshToken = await SecureStore.getItemAsync('refreshToken');
  assertCurrentSession(epoch);
  if (!refreshToken) {
    DeviceEventEmitter.emit('auth:unauthorized');
    assertCurrentSession(epoch);
    throw new Error('No refresh token available');
  }

  try {
    const { data } = await axios.post(API_URL + '/auth/refresh', { refreshToken }, {
      headers: { 'x-platform': 'mobile' },
      timeout: 10000,
    });
    assertCurrentSession(epoch);
    const result = data?.data ?? data;
    if (!result?.access_token) throw new Error('No access token in refresh response');

    await writeSessionCredentials(epoch, async () => {
      await SecureStore.setItemAsync('token', result.access_token);
      if (result.refreshToken) {
        await SecureStore.setItemAsync('refreshToken', result.refreshToken);
      }
    });
    assertCurrentSession(epoch);
    DeviceEventEmitter.emit('auth:token-refreshed', result.access_token);
  } catch (error) {
    if (!isCurrentSession(epoch)) assertCurrentSession(epoch);
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) {
      DeviceEventEmitter.emit('auth:unauthorized');
      assertCurrentSession(epoch);
    }
    throw error;
  }
}

export default api;
