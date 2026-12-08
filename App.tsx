import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BackHandler, Platform, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Outfit_300Light } from '@expo-google-fonts/outfit/300Light';
import { Outfit_400Regular } from '@expo-google-fonts/outfit/400Regular';
import { Outfit_500Medium } from '@expo-google-fonts/outfit/500Medium';
import { PlusJakartaSans_300Light } from '@expo-google-fonts/plus-jakarta-sans/300Light';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { ThemeProvider, useTheme } from './src/theme';
import { AppProvider, useApp } from './src/data/store';
import { AccessScreen } from './src/screens/AccessScreen';
import { OnboardingScreen, ONBOARD_KEY, markOnboarded } from './src/screens/OnboardingScreen';
import { PendingScreen } from './src/screens/PendingScreen';
import { BlockedScreen } from './src/screens/BlockedScreen';
import { ChangePasswordScreen } from './src/screens/ChangePasswordScreen';
import { Main } from './src/screens/Main';
import { Sheets } from './src/screens/Sheets';
import { DetailSheet } from './src/ui/Detail';
import { Toast } from './src/ui/Chrome';
import { ConfirmDialog, MenuSheet, Viewer } from './src/ui/Overlays';
import { Enter } from './src/ui/Motion';

function Shell() {
  const { c, dark } = useTheme();
  const app = useApp();
  const { width, height } = useWindowDimensions();
  // Introducción: solo la primera vez que se abre la app (antes de entrar con un código).
  const [seenIntro, setSeenIntro] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(ONBOARD_KEY)
      .then((v) => setSeenIntro(v === '1'))
      .catch(() => setSeenIntro(true));
  }, []);
  const finishIntro = () => {
    markOnboarded();
    setSeenIntro(true);
  };

  // Botón "atrás" de Android: cierra la hoja abierta o vuelve del login al código.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (app.viewer) {
        app.closeViewer();
        return true;
      }
      if (app.dialog) {
        app.closeDialog();
        return true;
      }
      if (app.menu) {
        app.closeMenu();
        return true;
      }
      if (app.detail) {
        app.closeDetail();
        return true;
      }
      if (app.sheet) {
        app.openSheet(null);
        return true;
      }
      if (!app.me && app.joining) {
        app.leaveCode();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [app]);

  // En web (solo para previsualizar) la app se muestra dentro de un marco de teléfono.
  const framed = Platform.OS === 'web' && width > 520;
  const frame = framed
    ? { width: 410, height: Math.min(height - 32, 880), borderRadius: 44, overflow: 'hidden' as const, borderWidth: 1, borderColor: c.line }
    : { flex: 1, width: '100%' as const };

  let body: React.ReactNode;
  let phase: string;
  if (!app.ready || seenIntro === null) {
    body = null;
    phase = 'boot';
  } else if (!app.me && !seenIntro) {
    body = <OnboardingScreen onDone={finishIntro} />;
    phase = 'intro';
  } else if (!app.me) {
    body = <AccessScreen />;
    phase = 'access';
  } else if (app.mustChangePassword) {
    body = <ChangePasswordScreen />;
    phase = 'password';
  } else if (app.me.status === 'active' && app.cong?.blocked) {
    body = <BlockedScreen />;
    phase = 'blocked';
  } else if (app.me.status !== 'active') {
    body = <PendingScreen />;
    phase = 'pending';
  } else {
    body = <Main />;
    phase = `main-${app.me.id}`;
  }

  return (
    <View style={{ flex: 1, backgroundColor: framed ? (dark ? '#050507' : '#E4E6EC') : c.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <View style={[{ backgroundColor: c.bg }, frame]}>
        <Enter key={phase}>{body}</Enter>
        <Sheets />
        <DetailSheet />
        <MenuSheet />
        <Viewer />
        <ConfirmDialog />
        <Toast toast={app.toast} onDone={app.dismissToast} />
      </View>
      <StatusBar style={dark ? 'light' : 'dark'} />
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({
    Outfit_300Light,
    Outfit_400Regular,
    Outfit_500Medium,
    PlusJakartaSans_300Light,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppProvider>
          <Shell />
        </AppProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
