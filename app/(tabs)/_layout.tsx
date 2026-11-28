import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalusIcon, type IconName } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';
export default function TabLayout() {
  const { colors } = useIsland(); const insets = useSafeAreaInsets();
  const padding = Platform.OS === 'web' ? 12 : Math.max(insets.bottom, 10);
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted, tabBarLabelStyle: { fontSize: 11, marginTop: 3 }, tabBarStyle: { height: 60 + padding, paddingTop: 10, paddingBottom: padding, backgroundColor: colors.background, borderTopColor: colors.border } }}>
    {([{ name: 'index', title: 'Остров', icon: 'island' }, { name: 'assistant', title: 'Помощник', icon: 'chat' }, { name: 'tools', title: 'Инструменты', icon: 'tools' }, { name: 'settings', title: 'Настройки', icon: 'settings' }] as { name: string; title: string; icon: IconName }[]).map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabBarAccessibilityLabel: tab.title, tabBarIcon: ({ color }) => <PortalusIcon name={tab.icon} size={23} color={typeof color === 'string' ? color : colors.muted} /> }} />)}
  </Tabs>;
}
