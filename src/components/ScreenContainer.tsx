import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { MaxContentWidth } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

interface ScreenContainerProps {
  children: React.ReactNode;
  edges?: Edge[];
  header?: React.ReactNode;
}

export function ScreenContainer({
  children,
  edges = ['top'],
  header,
}: ScreenContainerProps) {
  const { palette } = useTheme();

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.headerBg }]}
      edges={edges}>
      {header}
      <View style={[styles.outerBody, { backgroundColor: palette.background }]}>
        <View style={styles.innerContent}>{children}</View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  outerBody: {
    flex: 1,
    alignItems: 'center',
  },
  innerContent: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
});
