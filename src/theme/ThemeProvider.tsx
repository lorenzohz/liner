import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useLinerStore } from '@/store/useLinerStore';
import { ACRYLIC_THEME, MIDNIGHT_THEME, type LinerTheme } from '@/theme/tokens';

const LinerThemeContext = createContext<LinerTheme>(ACRYLIC_THEME);

export function LinerThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const themePreference = useLinerStore((s) => s.settings.themePreference);

  const resolvedTheme = useMemo<LinerTheme>(() => {
    if (themePreference === 'acrylic') return ACRYLIC_THEME;
    if (themePreference === 'midnight') return MIDNIGHT_THEME;
    return systemScheme === 'dark' ? MIDNIGHT_THEME : ACRYLIC_THEME;
  }, [themePreference, systemScheme]);

  return (
    <LinerThemeContext.Provider value={resolvedTheme}>{children}</LinerThemeContext.Provider>
  );
}

export function useLinerTheme(): LinerTheme {
  return useContext(LinerThemeContext);
}
