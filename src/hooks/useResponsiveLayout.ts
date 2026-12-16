import { Platform, useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  /** True on PC / Desktop Web viewports (>= 900px) */
  isDesktop: boolean;
  /** True on wide PC monitors (>= 1180px) */
  isWideDesktop: boolean;
  /** Max centered content container width on desktop */
  contentMaxWidth: number;
}

/**
 * Shared responsive breakpoint hook so LINER automatically serves the
 * compact mobile UI on phones (Android / iOS / PWA mobile) and the wide
 * multi-column editorial desktop experience on PC browsers.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 900;
  const isWideDesktop = Platform.OS === 'web' && width >= 1180;

  return {
    width,
    height,
    isDesktop,
    isWideDesktop,
    contentMaxWidth: 1220,
  };
}
