import React from 'react';
import { type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerTheme } from '@/theme/ThemeProvider';

function TabIcon({
  name,
  color,
  focused,
}: {
  name: 'home' | 'discover' | 'log' | 'recap';
  color: ColorValue;
  focused: boolean;
}) {
  const strokeWidth = focused ? 2.2 : 1.75;
  const strokeColor = typeof color === 'string' ? color : '#888888';

  if (name === 'home') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3 10.5L12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 20v-9.5z"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <Path d="M9 21.5V14h6v7.5" stroke={strokeColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
      </Svg>
    );
  }
  if (name === 'discover') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Circle cx={11} cy={11} r={7} stroke={strokeColor} strokeWidth={strokeWidth} />
        <Path d="M16.5 16.5L21 21" stroke={strokeColor} strokeWidth={strokeWidth} strokeLinecap="round" />
      </Svg>
    );
  }
  if (name === 'log') {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} stroke={strokeColor} strokeWidth={strokeWidth} />
        <Path d="M12 8V16M8 12H16" stroke={strokeColor} strokeWidth={strokeWidth} strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={3} width={16} height={18} rx={2.5} stroke={strokeColor} strokeWidth={strokeWidth} />
      <Circle cx={12} cy={10} r={3.5} stroke={strokeColor} strokeWidth={strokeWidth} />
      <Path d="M8 17H16" stroke={strokeColor} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Clean 4-tab bottom hardware deck (Profile lives prominently in the top-right LinerHeader).
 */
export default function TabsLayout() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useResponsiveLayout();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.accent,
        tabBarInactiveTintColor: theme.colors.muted,
        tabBarStyle: isDesktop
          ? { display: 'none' }
          : {
              backgroundColor: theme.colors.tabBarBg,
              borderTopColor: theme.colors.border,
              borderTopWidth: 1,
              height: 54 + bottomPad,
              paddingTop: 6,
              paddingBottom: bottomPad,
            },
        tabBarLabelStyle: {
          fontFamily: theme.fonts.mono,
          fontSize: 10,
          fontWeight: '700',
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="home" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: t('tabs.discover'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="discover" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="log"
        options={{
          title: t('tabs.log'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="log" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="recap"
        options={{
          title: t('tabs.recap'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="recap" color={color} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
