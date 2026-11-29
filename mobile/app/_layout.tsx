import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack } from 'expo-router';
import * as ExpoRouter from 'expo-router';
import { Component, useEffect, PropsWithChildren, useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, DeviceEventEmitter, LogBox, StyleSheet, Text, TouchableOpacity, View, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { NetworkProvider } from '../context/NetworkContext';
import { CurrencyProvider } from '../context/CurrencyContext';
import { LanguageProvider } from '../context/LanguageContext';
import { useLanguage } from '../context/LanguageContext';
import { UpdateDialog } from '../components/UpdateDialog';
import { ConsentModal } from '../components/ConsentModal';
import { initErrorReporter, reportReactError } from '../utils/errorReporter';
import { initLocalDb } from '../services/localDb';
import { applyThemePreference, getThemePreference } from '../services/themePreference';
import { authenticateBiometric, getBiometricLockEnabled } from '../services/biometricLock';
import { initSslPinning } from '../services/sslPinning';
import { currentSessionEpoch, isCurrentSession } from '../services/sessionEpoch';
import '../global.css';

// Suppress expo-file-system deprecation warnings (SDK 54+ legacy API, used internally by expo)
LogBox.ignoreLogs(['Method .*Async imported from "expo-file-system" is deprecated']);

// Initialize global JS error handler
initErrorReporter();

// Custom ErrorBoundary that wraps expo-router's and reports React errors
class ErrorBoundary extends Component<
  PropsWithChildren<{ error?: any }>,
  { error: Error | null }
> {
  constructor(props: any) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    reportReactError(error, { componentStack: errorInfo.componentStack ?? undefined });
  }

  render() {
    if (this.state.error) {
      // Delegate rendering to expo-router's built-in ErrorBoundary UI
      const ExpoErrorBoundary = (ExpoRouter as any).ErrorBoundary;
      if (ExpoErrorBoundary) {
        return <ExpoErrorBoundary error={this.state.error} />;
      }
      return null;
    }
    return this.props.children;
  }
}

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // Load your custom fonts here if needed
  });
  const [themeReady, setThemeReady] = useState(false);
  const [securityReady, setSecurityReady] = useState(false);

  useEffect(() => {
    Promise.all([
      initLocalDb().catch((dbError) => {
        if (__DEV__) console.warn('[localDb] Falha ao inicializar banco offline:', dbError);
      }),
      initSslPinning().catch(() => {
        console.warn('[sslPinning] initialization failed');
      }),
    ]).finally(() => {
      setSecurityReady(true);
    });
  }, []);

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    getThemePreference()
      .then((preference) => {
        applyThemePreference(preference);
      })
      .finally(() => {
        setThemeReady(true);
      });
  }, []);

  useEffect(() => {
    if (loaded && themeReady && securityReady) {
      SplashScreen.hideAsync();
    }
  }, [loaded, themeReady, securityReady]);

  if (!loaded || !themeReady || !securityReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <NetworkProvider>
        <AuthProvider>
          <LanguageProvider>
            <CurrencyProvider>
              <RootLayoutNav />
            </CurrencyProvider>
          </LanguageProvider>
        </AuthProvider>
      </NetworkProvider>
    </SafeAreaProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { token, isLoading, logout } = useAuth();
  const { t } = useLanguage();
  const authenticated = Boolean(token);
  const epoch = currentSessionEpoch();
  const [preference, setPreference] = useState<{ epoch: number; enabled: boolean } | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(true);
  const [biometricUnlocking, setBiometricUnlocking] = useState(false);
  const unlockInFlightRef = useRef(false);
  const lockRevision = useRef(0);
  const pendingUnlock = useRef<{ epoch: number; revision: number } | null>(null);
  const preferenceReady = preference?.epoch === epoch;
  const locked = authenticated && (!preferenceReady || (preference.enabled && needsUnlock));

  const requestBiometricUnlock = useCallback(async () => {
    if (!authenticated || !preferenceReady || !preference.enabled || unlockInFlightRef.current) return;

    const revision = lockRevision.current;
    unlockInFlightRef.current = true;
    setBiometricUnlocking(true);
    try {
      const result = await authenticateBiometric({
        promptMessage: t('settings.biometric.unlockTitle'),
        cancelLabel: t('settings.cancel'),
      });

      if (result.success && revision === lockRevision.current && isCurrentSession(epoch)) {
        // The Android device-credential dialog can pause the host activity.
        if (AppState.currentState === 'active') setNeedsUnlock(false);
        else pendingUnlock.current = { epoch, revision };
      }
    } finally {
      unlockInFlightRef.current = false;
      setBiometricUnlocking(false);
    }
  }, [authenticated, epoch, preferenceReady, preference, t]);

  useEffect(() => {
    if (!authenticated) return;
    let mounted = true;
    const setEnabled = (enabled: boolean) => {
      if (!mounted || !isCurrentSession(epoch)) return;
      lockRevision.current += 1;
      setNeedsUnlock(true);
      setPreference({ epoch, enabled });
    };
    let preferenceChanged = false;
    getBiometricLockEnabled().then((enabled) => {
      if (!preferenceChanged) setEnabled(enabled);
    }).catch(() => {
      // A failed preference read keeps the protected screens unmounted.
    });
    const subscription = DeviceEventEmitter.addListener('security:biometric-preference-changed', (enabled: boolean) => {
      preferenceChanged = true;
      setEnabled(enabled);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [authenticated, epoch]);

  useEffect(() => {
    if (locked && preferenceReady && AppState.currentState === 'active') {
      requestBiometricUnlock().catch(() => {});
    }
  }, [locked, preferenceReady, requestBiometricUnlock]);

  useEffect(() => {
    if (!authenticated) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        if (!unlockInFlightRef.current) lockRevision.current += 1;
        setNeedsUnlock(true);
      } else if (state === 'inactive') {
        setNeedsUnlock(true);
      } else if (state === 'active') {
        const success = pendingUnlock.current;
        pendingUnlock.current = null;
        if (success?.epoch === epoch && success.revision === lockRevision.current && isCurrentSession(epoch)) {
          setNeedsUnlock(false);
        } else if (needsUnlock) {
          requestBiometricUnlock().catch(() => {});
        }
      }
    });
    return () => subscription.remove();
  }, [authenticated, epoch, needsUnlock, requestBiometricUnlock]);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      {!isLoading && !locked && <UpdateDialog />}
      {!isLoading && !locked && <ConsentModal />}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!isLoading && !authenticated}>
          <Stack.Screen name="index" />
          <Stack.Screen name="signup" />
        </Stack.Protected>
        <Stack.Protected guard={!isLoading && authenticated && !locked}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="modal" />
        </Stack.Protected>
        <Stack.Protected guard={isLoading || locked}>
          <Stack.Screen name="session-lock" />
        </Stack.Protected>
      </Stack>
      {locked && (
        <View style={lockStyles.overlay}>
          <View style={lockStyles.card}>
            <Text style={lockStyles.icon}>🔒</Text>
            <Text style={lockStyles.title}>{t('settings.biometric.unlockTitle')}</Text>
            <Text style={lockStyles.subtitle}>{t('settings.biometric.unlockSubtitle')}</Text>

            <TouchableOpacity
              style={[lockStyles.primaryButton, biometricUnlocking && lockStyles.buttonDisabled]}
              onPress={requestBiometricUnlock}
              disabled={biometricUnlocking}
            >
              {biometricUnlocking ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={lockStyles.primaryButtonText}>{t('settings.biometric.unlockButton')}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={lockStyles.secondaryButton} onPress={logout}>
              <Text style={lockStyles.secondaryButtonText}>{t('settings.logout')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ThemeProvider>
  );
}

const lockStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 9999,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#334155',
    padding: 24,
    alignItems: 'center',
  },
  icon: {
    fontSize: 44,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#f8fafc',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#cbd5e1',
    textAlign: 'center',
    marginBottom: 20,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: '#4f46e5',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryButton: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    color: '#cbd5e1',
    fontSize: 14,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
});