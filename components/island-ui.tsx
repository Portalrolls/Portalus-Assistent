import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsland } from '@/lib/island-store';
import { PortalusIcon, type IconName } from './portalus-icon';
import { BlurView } from 'expo-blur';

const EASE = 200;
const RADIUS = { pill: 999, card: 18, control: 12 };

export function ToolButton({ icon, label, onPress, active = false, disabled = false, small = false }: { icon: IconName; label: string; onPress(): void; active?: boolean; disabled?: boolean; small?: boolean }) {
  const { colors } = useIsland(); const [hover, setHover] = useState(false);
  return <View style={{ position: 'relative' }}><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }} disabled={disabled} onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)} style={({ pressed }) => ({ minWidth: 44, minHeight: 44, width: small ? 44 : 52, height: small ? 44 : 52, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.control, backgroundColor: active ? colors.accent : colors.raised, opacity: disabled ? 0.4 : pressed ? 0.7 : 1, borderWidth: hover ? 1 : 0, borderColor: colors.accent })}><PortalusIcon name={icon} color={active ? colors.onAccent : colors.text} /></Pressable>{hover && <View pointerEvents="none" style={{ position: 'absolute', top: -30, alignSelf: 'center', padding: 5, borderRadius: 4, backgroundColor: colors.text, zIndex: 100, minWidth: 80 }}><Text style={{ color: colors.background, fontSize: 11, textAlign: 'center' }}>{label}</Text></View>}</View>;
}
export function Label({ children, muted = false, size = 15, style }: { children: React.ReactNode; muted?: boolean; size?: number; style?: any }) { const { colors } = useIsland(); return <Text style={[{ color: muted ? colors.muted : colors.text, fontSize: size, lineHeight: size * 1.45 }, style]}>{children}</Text>; }
export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors, settings } = useIsland();
  if (settings.material === 'glass') return <BlurView intensity={32} tint={settings.theme === 'light' ? 'light' : 'dark'} style={[styles.card, { overflow: 'hidden', borderColor: colors.border, backgroundColor: colors.surface + 'BB' }, style]}>{children}</BlurView>;
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, settings.material === 'soft' ? { shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 4, height: 6 }, elevation: 4 } : {}, style]}>{children}</View>;
}
export function Action({ label, onPress, secondary = false, disabled = false }: { label: string; onPress(): void; secondary?: boolean; disabled?: boolean }) { const { colors } = useIsland(); return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.control, backgroundColor: secondary ? colors.raised : colors.accent, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 })}><Text style={{ fontSize: 14, fontWeight: '600', color: secondary ? colors.text : colors.onAccent }}>{label}</Text></Pressable>; }
export function Input(props: TextInputProps) { const { colors } = useIsland(); return <TextInput placeholderTextColor={colors.muted} {...props} style={[{ minHeight: 48, color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, backgroundColor: colors.background }, props.style]} />; }
export function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { colors, notice, notify } = useIsland(); const insets = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: colors.background }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: Math.max(insets.top, 20) + 14, paddingHorizontal: 22, paddingBottom: 32, gap: 20, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><PortalusIcon name="island" size={26} color={colors.accent} /><Label size={16} style={{ fontWeight: '600', letterSpacing: 0.6 }}>portalus</Label><View style={{ flex: 1 }} /><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} /></View>
    <View style={{ gap: 7 }}><Label size={32} style={{ fontWeight: '600', letterSpacing: -1 }}>{title}</Label><Label muted size={14}>{subtitle}</Label></View>
    {notice !== '' && <Pressable accessibilityRole="button" accessibilityLabel="Закрыть сообщение" onPress={() => notify('')} style={{ backgroundColor: colors.raised, padding: 16, borderRadius: RADIUS.card, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><View style={{ flex: 1 }}><Label size={13}>{notice}</Label></View><PortalusIcon name="close" color={colors.muted} size={18} /></Pressable>}
    {children}
  </ScrollView></View>;
}
export const styles = StyleSheet.create({ card: { padding: 18, gap: 14, borderRadius: RADIUS.card, borderWidth: 1 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, heading: { fontWeight: '600', letterSpacing: -0.3 }, divider: { height: 1, marginVertical: 2 } });
export const motion = { ease: EASE, radius: RADIUS };
