import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useIsland } from '@/lib/island-store';

const plates = {
  hero: { light: require('@/assets/images/lens-hero-light.webp'), dark: require('@/assets/images/lens-hero-dark.webp') },
  nav: { light: require('@/assets/images/lens-nav-light.webp'), dark: require('@/assets/images/lens-nav-dark.webp') },
  pill: { light: require('@/assets/images/lens-pill-light.webp'), dark: require('@/assets/images/lens-pill-dark.webp') },
};

export function LiquidPlate({ surface }: { surface: keyof typeof plates }) {
  const { settings } = useIsland();
  if (settings.material !== 'glass') return null;
  const source = plates[surface][settings.theme === 'light' ? 'light' : 'dark'];
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <Image source={source} contentFit="fill" accessible={false} style={StyleSheet.absoluteFill} />
  </View>;
}
