import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

type SessionApiOptions = {
  authPath: string;
  loginPath: string;
  verifyEmailPath?: string;
};

type SessionRequest = InternalAxiosRequestConfig & {
  retriedAfterRefresh?: boolean;
};

export function createSessionApi({
  authPath,
  loginPath,
  verifyEmailPath,
}: SessionApiOptions) {
  const apiUrl = import.meta.env?.VITE_API_URL;
  const api = axios.create({
    baseURL: apiUrl ? apiUrl.replace(/\/$/, '') + '/v1' : '/api/v1',
    withCredentials: true,
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });

  api.interceptors.request.use((config) => {
    if (['post', 'put', 'patch', 'delete'].includes(config.method || 'get')) {
      const match = document.cookie.match(/(?:^|;\s*)csrf-token=([^;]*)/);
      if (match) {
        config.headers.set('x-csrf-token', decodeURIComponent(match[1]));
      }
    }
    return config;
  });

  let refreshRequest: Promise<unknown> | undefined;
  const refreshPath = `${authPath}/refresh`;
  const sessionRoutes = [refreshPath, `${authPath}/logout`, `${authPath}/login`];

  api.interceptors.response.use(
    (response) => {
      if (response.data?.data !== undefined) {
        response.data = response.data.data;
      }
      return response;
    },
    async (error: AxiosError<{ message?: unknown }>) => {
      const status = error.response?.status;
      const message = error.response?.data?.message;
      if (
        status === 403 &&
        verifyEmailPath &&
        typeof message === 'string' &&
        message.includes('Email verification required')
      ) {
        if (!window.location.pathname.includes(verifyEmailPath)) {
          window.location.href = verifyEmailPath;
        }
        throw error;
      }

      const request: SessionRequest | undefined = error.config;
      if (
        status !== 401 ||
        !request ||
        request.retriedAfterRefresh ||
        sessionRoutes.some((route) => request.url?.includes(route))
      ) {
        throw error;
      }

      request.retriedAfterRefresh = true;
      // Todas as chamadas aguardam a mesma renovação e recebem também a mesma falha.
      refreshRequest ??= api
        .post(refreshPath, {}, { timeout: 15_000 })
        .catch((refreshError) => {
          window.location.href = loginPath;
          throw refreshError;
        })
        .finally(() => {
          refreshRequest = undefined;
        });

      await refreshRequest;
      return api(request);
    },
  );

  return api;
}
