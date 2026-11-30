import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassFinish } from '@/components/island-ui';
import { PortalusIcon, type IconName } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Обзор', icon: 'island' },
  { name: 'assistant', title: 'Помощник', icon: 'chat' },
  { name: 'tools', title: 'Инструменты', icon: 'tools' },
  { name: 'settings', title: 'Настройки', icon: 'settings' },
];

export default function TabLayout() {
  const { colors } = useIsland();
  const insets = useSafeAreaInsets();
  return <Tabs safeAreaInsets={{ bottom: 0 }} screenOptions={{
    headerShown: false,
    tabBarHideOnKeyboard: true,
    tabBarLabelPosition: 'below-icon',
    tabBarActiveTintColor: colors.text,
    tabBarInactiveTintColor: colors.muted,
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },
    tabBarItemStyle: { borderRadius: 28, marginHorizontal: 1, overflow: 'hidden' },
    tabBarActiveBackgroundColor: colors.raised,
    tabBarStyle: { height: 68, marginHorizontal: 12, marginBottom: Math.max(insets.bottom, 8), borderRadius: 34, paddingVertical: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden', elevation: 0 },
    tabBarBackground: () => <View style={{ flex: 1, borderRadius: 34, overflow: 'hidden' }}><GlassFinish id="tab-dock" /></View>,
  }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabBarAccessibilityLabel: tab.title, tabBarIcon: ({ focused, color }) => <PortalusIcon name={tab.icon} size={21} color={focused ? colors.accent : typeof color === 'string' ? color : colors.muted} /> }} />)}
  </Tabs>;
}
