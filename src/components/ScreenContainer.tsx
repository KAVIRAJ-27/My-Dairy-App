import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { MaxContentWidth, Palette } from '@/constants/theme';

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
  return (
    <SafeAreaView style={styles.safeArea} edges={edges}>
      {header}
      <View style={styles.outerBody}>
        <View style={styles.innerContent}>{children}</View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.primary,
  },
  outerBody: {
    flex: 1,
    backgroundColor: Palette.background,
    alignItems: 'center',
  },
  innerContent: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
});
