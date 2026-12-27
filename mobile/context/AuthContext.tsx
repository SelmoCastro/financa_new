import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import * as SecureStore from 'expo-secure-store';
import { safeLog } from '../services/safeLog';
import { DeviceEventEmitter, AppState, AppStateStatus } from 'react-native';
import axios from 'axios';
import { API_URL } from '../services/appConfig';
import { changeSession, currentSessionEpoch, isCurrentSession } from '../services/sessionEpoch';
import api from '../services/api';
import { clearCurrentUserApiCache } from '../services/cache';
import { warmOfflineCache } from '../services/offlineWarmup';
import { useNetworkStatus } from './NetworkContext';
import { offlineTransactionQueue } from '../services/offlineTransactionQueue';
import { offlineRecurringQueue } from '../services/offlineRecurringQueue';
import { offlineBudgetQueue } from '../services/offlineBudgetQueue';
import { offlineGoalQueue } from '../services/offlineGoalQueue';

interface UserProfile {
    id: string;
    name: string;
    email: string;
    plan: string;
    isEmailVerified: boolean;
}

interface AuthContextType {
    token: string | null;
    isLoading: boolean;
    user: UserProfile | null;
    login: (token: string, refreshToken: string, userId: string) => Promise<void>;
    logout: () => Promise<void>;
    refreshProfile: () => Promise<void>;
    updateUserName: (name: string) => void;
    updateUserEmail: (email: string) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [token, setToken] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [user, setUser] = useState<UserProfile | null>(null);
    const appStateRef = useRef(AppState.currentState);
    const warmupDoneRef = useRef(false);
    const syncInFlightRef = useRef<number | null>(null);
    const { isOnline } = useNetworkStatus();

    const fetchProfile = useCallback(async () => {
        const epoch = currentSessionEpoch();
        try {
            const response = await api.get('/auth/me', { sessionEpoch: epoch });
            const userData = response.data?.user || response.data;
            if (userData && isCurrentSession(epoch)) {
                setUser({
                    id: userData.id,
                    name: userData.name || '',
                    email: userData.email || '',
                    plan: userData.plan || 'free',
                    isEmailVerified: userData.isEmailVerified ?? false,
                });
            }
        } catch (e) {
            safeLog('[AuthContext] Erro ao buscar perfil', e);
        }
    }, []);

    // Load stored token on mount
    useEffect(() => {
        let mounted = true;
        let isLoggingOut = false;

        async function initialize() {
            try {
                const [storedToken, storedRefresh, storedUser] = await Promise.all([
                    SecureStore.getItemAsync('token'),
                    SecureStore.getItemAsync('refreshToken'),
                    SecureStore.getItemAsync('userId'),
                ]);
                if (!storedToken || !storedRefresh || !storedUser) {
                    if (mounted) setIsLoading(false);
                    return;
                }

                // Set token immediately so it's available for the poke request
                setToken(storedToken);

                // Poke the API. If access token is expired (15m), the interceptor in api.ts
                // will catch the 401, refresh using refreshToken (7d), and then resolve this call.
                // if it fails (refresh token expired), interceptor triggers logout event.
                await fetchProfile();
                if (!warmupDoneRef.current) {
                    warmupDoneRef.current = true;
                    warmOfflineCache().catch(() => {});
                }
            } catch (e) {
                safeLog('[AuthContext] Init profile fetch failed', e);
            } finally {
                if (mounted) setIsLoading(false);
            }
        }

        initialize();

        const authSubscription = DeviceEventEmitter.addListener('auth:unauthorized', () => {
            if (isLoggingOut) return;
            isLoggingOut = true;
            setToken(null);
            setUser(null);
            changeSession(async () => {
                const userId = await SecureStore.getItemAsync('userId');
                await Promise.all(['token', 'refreshToken', 'userId'].map(key => SecureStore.deleteItemAsync(key)));
                await clearCurrentUserApiCache(userId);
            }).catch((error) => safeLog('[AuthContext] Falha ao limpar sessão expirada', error))
              .finally(() => { isLoggingOut = false; });
        });

        // Keep AuthContext in sync when the API interceptor refreshes tokens
        const tokenRefreshedSubscription = DeviceEventEmitter.addListener('auth:token-refreshed', (newToken: string) => {
            if (__DEV__) console.log('[AuthContext] Token refreshed via interceptor. Updating state...');
            setToken(newToken);
            fetchProfile().catch(() => {});
        });

        return () => {
            mounted = false;
            authSubscription.remove();
            tokenRefreshedSubscription.remove();
        };
    }, [fetchProfile]);

    // Refresh profile when app comes back from background (pokes the interceptor if needed)
    useEffect(() => {
        const handleAppState = async (nextState: AppStateStatus) => {
            const wasBackground = appStateRef.current === 'background' || appStateRef.current === 'inactive';
            const becameActive = nextState === 'active';

            appStateRef.current = nextState;

            if (!wasBackground || !becameActive || !token) return;

            if (__DEV__) console.log('[AuthContext] App came back from background. Checking session...');
            // Poke the API. Interceptor handles 401 -> refresh if needed.
            await fetchProfile();

            // Re-tenta sincronizar filas offline ao voltar pro primeiro plano
            const epoch = currentSessionEpoch();
            if (isOnline && isCurrentSession(epoch) && syncInFlightRef.current !== epoch) {
                syncInFlightRef.current = epoch;
                Promise.all([
                    offlineTransactionQueue.syncPendingTransactionQueue(),
                    offlineRecurringQueue.syncPendingRecurringQueue(),
                    offlineBudgetQueue.syncPendingBudgetQueue(),
                    offlineGoalQueue.syncPendingGoalQueue(),
                ]).catch((error) => {
                    if (__DEV__) console.warn('[AuthContext] Erro ao sincronizar filas offline (foreground):', error);
                }).finally(() => {
                    if (syncInFlightRef.current === epoch) syncInFlightRef.current = null;
                });
            }
        };

        const subscription = AppState.addEventListener('change', handleAppState);
        return () => subscription.remove();
    }, [token, fetchProfile]);

    const login = React.useCallback(async (newToken: string, newRefreshToken: string, newUserId: string) => {
        if (__DEV__) console.log('[AuthContext] Logging in...');
        setUser(null);
        warmupDoneRef.current = false;
        const transition = changeSession(async () => {
            // Publish the access token last. A partial write must not restore a mixed session.
            await SecureStore.deleteItemAsync('token');
            await SecureStore.setItemAsync('refreshToken', newRefreshToken);
            await SecureStore.setItemAsync('userId', newUserId);
            await SecureStore.setItemAsync('token', newToken);
        });
        const epoch = currentSessionEpoch();
        await transition;
        if (!isCurrentSession(epoch)) return;
        setToken(newToken);
        setTimeout(() => {
            if (!isCurrentSession(epoch)) return;
            fetchProfile();
            if (!warmupDoneRef.current) {
                warmupDoneRef.current = true;
                warmOfflineCache().catch(() => {});
            }
        }, 200);
    }, [fetchProfile]);

    useEffect(() => {
        const epoch = currentSessionEpoch();
        if (!token || !isOnline || !isCurrentSession(epoch) || syncInFlightRef.current === epoch) return;

        syncInFlightRef.current = epoch;
        Promise.all([
            offlineTransactionQueue.syncPendingTransactionQueue(),
            offlineRecurringQueue.syncPendingRecurringQueue(),
            offlineBudgetQueue.syncPendingBudgetQueue(),
            offlineGoalQueue.syncPendingGoalQueue(),
        ])
            .catch((error) => {
                if (__DEV__) console.warn('[AuthContext] Erro ao sincronizar filas offline:', error);
            })
            .finally(() => {
                if (syncInFlightRef.current === epoch) syncInFlightRef.current = null;
            });
    }, [token, isOnline]);

    const logout = React.useCallback(async () => {
        setToken(null);
        setUser(null);
        await changeSession(async () => {
            const [accessToken, refreshToken, userId] = await Promise.all([
                SecureStore.getItemAsync('token'),
                SecureStore.getItemAsync('refreshToken'),
                SecureStore.getItemAsync('userId'),
            ]);
            await Promise.all(['token', 'refreshToken', 'userId'].map(key => SecureStore.deleteItemAsync(key)));
            await clearCurrentUserApiCache(userId).catch(() => {});
            if (accessToken && refreshToken) {
                axios.post(API_URL + '/auth/logout', { refreshToken }, {
                    headers: { 'x-platform': 'mobile', Authorization: 'Bearer ' + accessToken },
                    timeout: 10000,
                }).catch((error) => safeLog('[AuthContext] Logout remoto falhou', error));
            }
        });
    }, []);

    const updateUserName = useCallback((name: string) => {
        setUser(prev => prev ? { ...prev, name } : null);
    }, []);

    const updateUserEmail = useCallback((email: string) => {
        setUser(prev => prev ? { ...prev, email, isEmailVerified: false } : null);
    }, []);

    const value = React.useMemo(() => ({
        token, isLoading, user, login, logout, refreshProfile: fetchProfile, updateUserName, updateUserEmail
    }), [token, isLoading, user, login, logout, fetchProfile, updateUserName, updateUserEmail]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};