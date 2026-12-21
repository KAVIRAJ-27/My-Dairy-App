import React, { useSyncExternalStore } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Palette } from '@/constants/theme';

interface WebMobileShellProps {
  children: React.ReactNode;
}

const emptySubscribe = () => () => {};

/**
 * On desktop/laptop web viewports, frames the app inside a centered mobile-phone
 * shell so the live web demo preserves Android mobile proportions, tab bar,
 * and card spacing. On mobile browsers and native Android/iOS, renders edge-to-edge.
 */
export function WebMobileShell({ children }: WebMobileShellProps) {
  const { width, height } = useWindowDimensions();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (Platform.OS !== 'web') {
    return <>{children}</>;
  }

  const isDesktopFrame = isHydrated && width >= 520;
  const targetHeight = Math.min(Math.max(height - 32, 600), 860);

  return (
    <View style={isDesktopFrame ? styles.desktopBackdrop : styles.mobileFull}>
      <View
        style={
          isDesktopFrame
            ? [styles.phoneFrame, { height: targetHeight }]
            : styles.mobileFull
        }>
        {isDesktopFrame ? (
          <View style={styles.topBezelBar}>
            <View style={styles.speakerPill} />
          </View>
        ) : null}
        <View style={styles.appViewport}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mobileFull: {
    flex: 1,
    width: '100%',
    backgroundColor: Palette.background,
  },
  desktopBackdrop: {
    flex: 1,
    backgroundColor: '#D6E4F7',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  phoneFrame: {
    width: 412,
    maxWidth: '100%',
    borderRadius: 34,
    borderWidth: 6,
    borderColor: '#0F172A',
    backgroundColor: Palette.background,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.24,
    shadowRadius: 32,
  },
  topBezelBar: {
    height: 18,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerPill: {
    width: 64,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#334155',
  },
  appViewport: {
    flex: 1,
    backgroundColor: Palette.background,
    overflow: 'hidden',
  },
});
