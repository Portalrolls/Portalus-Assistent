import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LiquidPlate } from '@/components/liquid-plate';
import { PortalusIcon, type IconName } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Обзор', icon: 'island' },
  { name: 'assistant', title: 'Помощник', icon: 'chat' },
  { name: 'tools', title: 'Инструменты', icon: 'tools' },
  { name: 'settings', title: 'Настройки', icon: 'settings' },
];

export default function TabLayout() {
  const { colors, settings } = useIsland();
  const glass = settings.material === 'glass';
  const insets = useSafeAreaInsets();
  return <Tabs safeAreaInsets={{ bottom: 0 }} screenOptions={{
    headerShown: false,
    tabBarHideOnKeyboard: true,
    tabBarLabelPosition: 'below-icon',
    tabBarActiveTintColor: colors.text,
    tabBarInactiveTintColor: glass ? colors.text : colors.muted,
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },
    tabBarItemStyle: { borderRadius: 28, marginHorizontal: 1, overflow: 'hidden' },
    tabBarActiveBackgroundColor: glass ? colors.surface + 'AB' : colors.raised,
    tabBarStyle: { height: 68, marginHorizontal: 12, marginBottom: Math.max(insets.bottom, 8), borderRadius: 34, paddingVertical: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden', elevation: 0 },
    tabBarBackground: () => <View style={{ flex: 1, borderRadius: 34, overflow: 'hidden' }}><LiquidPlate surface="nav" /></View>,
  }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabBarAccessibilityLabel: tab.title, tabBarIcon: ({ focused, color }) => <PortalusIcon name={tab.icon} size={21} color={focused && !glass ? colors.accent : typeof color === 'string' ? color : colors.muted} /> }} />)}
  </Tabs>;
}
