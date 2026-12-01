import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useIsland } from '@/lib/island-store';
import { PortalusIcon, type IconName } from './portalus-icon';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

// iOS-like spring: a touch of bounce, no mush.
const SPRING = { damping: 17, stiffness: 230, mass: .9 };
const RADIUS = { pill: 999, card: 28, control: 24 };
export const motion = { spring: SPRING, radius: RADIUS };

function tapFeedback() {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function ToolButton({ icon, label, onPress, active = false, disabled = false, small = false }: { icon: IconName; label: string; onPress(): void; active?: boolean; disabled?: boolean; small?: boolean }) {
  const { colors, settings } = useIsland();
  const [hover, setHover] = useState(false);
  const pressed = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pressed.value }] }));
  return <View style={{ position: 'relative', zIndex: hover ? 2 : 0 }}>
    <AnimatedPressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPressIn={() => { if (!settings.reduceMotion) pressed.value = withSpring(.94, SPRING); tapFeedback(); }}
      onPressOut={() => { pressed.value = settings.reduceMotion ? 1 : withSpring(1, SPRING); }}
      onPress={onPress}
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      onFocus={() => setHover(true)} onBlur={() => setHover(false)}
      style={[{ minWidth: 48, minHeight: 48, width: small ? 48 : 54, height: small ? 48 : 54, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.pill, backgroundColor: active ? colors.accent : colors.raised, opacity: disabled ? .4 : 1, borderWidth: 1, borderColor: hover ? colors.text : active ? colors.accent : colors.border }, style]}>
      <PortalusIcon name={icon} color={active ? colors.onAccent : colors.text} />
    </AnimatedPressable>
    {hover && <View pointerEvents="none" style={{ position: 'absolute', top: -30, alignSelf: 'center', padding: 5, borderRadius: RADIUS.pill, backgroundColor: colors.text, zIndex: 100, minWidth: 80 }}><Text style={{ color: colors.background, fontSize: 11, textAlign: 'center' }}>{label}</Text></View>}
  </View>;
}
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Label({ children, muted = false, size = 15, style }: { children: React.ReactNode; muted?: boolean; size?: number; style?: any }) {
  const { colors } = useIsland();
  return <Text style={[{ color: muted ? colors.muted : colors.text, fontSize: size, lineHeight: size * 1.45 }, style]}>{children}</Text>;
}

// The shared canvas supplies the light. Chromatic color is restricted to the upper bevel.
export function GlassFinish({ id, ambient = false }: { id: string; ambient?: boolean }) {
  const { settings } = useIsland();
  if (settings.material !== 'glass') return null;
  const light = settings.theme === 'light';
  const key = (part: string) => `${id}-${part}`;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" accessible={false}>
      <Defs>
        <LinearGradient id={key('body')} x1="0%" y1="0%" x2="92%" y2="100%">
          <Stop offset="0" stopColor={light ? '#FFFFFF' : '#A9BEFF'} stopOpacity={light ? .74 : .19} />
          <Stop offset=".50" stopColor="#FFFFFF" stopOpacity={.015} />
          <Stop offset="1" stopColor="#101626" stopOpacity={light ? .06 : .22} />
        </LinearGradient>
        <RadialGradient id={key('light')} cx="21%" cy="0%" rx="80%" ry="70%">
          <Stop offset="0" stopColor={light ? '#9BB9F2' : '#7498EF'} stopOpacity={light ? .42 : .24} />
          <Stop offset="1" stopColor="#7498EF" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={key('edge')} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset=".15" stopColor="#FFB1B9" stopOpacity={.56} />
          <Stop offset=".25" stopColor="#FFFFFF" stopOpacity={.76} />
          <Stop offset=".36" stopColor="#B7EFDE" stopOpacity={.42} />
          <Stop offset=".47" stopColor="#A2BCFF" stopOpacity={.32} />
          <Stop offset=".64" stopColor="#A2BCFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${key(ambient ? 'light' : 'body')})`} />
      {!ambient && <Rect y={0} width="100%" height={1.5} fill={`url(#${key('edge')})`} />}
    </Svg>
  </View>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors, settings } = useIsland();
  const id = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const glass = settings.material === 'glass';
  return <View style={[styles.card, { backgroundColor: glass ? colors.surface + 'D9' : colors.surface, borderColor: colors.border }, glass && { overflow: 'hidden' }, settings.material === 'soft' && { shadowColor: '#000000', shadowOpacity: .16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 5 }, style]}><GlassFinish id={`card-${id}`} />{children}</View>;
}

export function Action({ label, onPress, secondary = false, disabled = false, selected }: { label: string; onPress(): void; secondary?: boolean; disabled?: boolean; selected?: boolean }) {
  const { colors, settings } = useIsland();
  const pressed = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pressed.value }] }));
  return <AnimatedPressable
    accessibilityRole={selected === undefined ? 'button' : 'radio'} accessibilityState={{ disabled, checked: selected }} aria-checked={selected} disabled={disabled}
    onPressIn={() => { if (!settings.reduceMotion) pressed.value = withSpring(.94, SPRING); tapFeedback(); }}
    onPressOut={() => { pressed.value = settings.reduceMotion ? 1 : withSpring(1, SPRING); }}
    onPress={onPress}
    style={[{ minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.pill, backgroundColor: secondary ? colors.raised : colors.accent, opacity: disabled ? .45 : 1, borderWidth: 1, borderColor: secondary ? colors.border : colors.accent }, style]}>
    <Text style={{ fontSize: 14, fontWeight: '600', color: secondary ? colors.text : colors.onAccent }}>{label}</Text>
  </AnimatedPressable>;
}

export function Input(props: TextInputProps) {
  const { colors } = useIsland();
  const [focused, setFocused] = useState(false);
  return <TextInput placeholderTextColor={colors.muted} {...props} onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }} style={[{ minWidth: 0, minHeight: 48, color: colors.text, borderColor: focused ? colors.text : colors.border, borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: 16, paddingVertical: 12, fontSize: 15, backgroundColor: colors.background }, props.style]} />;
}

export function Shell({ title, children, footer, scrollToBottomKey }: { title: string; children: React.ReactNode; footer?: React.ReactNode; scrollToBottomKey?: string | number }) {
  const { colors, notice, notify } = useIsland();
  const insets = useSafeAreaInsets();
  const id = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const scroll = React.useRef<ScrollView>(null);
  React.useEffect(() => {
    if (scrollToBottomKey === undefined) return;
    const frame = requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [scrollToBottomKey]);
  return <View style={{ flex: 1, backgroundColor: colors.background }}><GlassFinish id={`shell-${id}`} ambient />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} contentContainerStyle={{ paddingTop: Math.max(insets.top, 20) + 14, paddingHorizontal: 22, paddingBottom: footer ? 14 : 32, gap: 20, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}><Text accessibilityRole="header" style={{ color: colors.text, fontSize: 32, lineHeight: 39, flexShrink: 1, fontWeight: '600', letterSpacing: -.8 }}>{title}</Text><View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}><PortalusIcon name="island" size={25} color={colors.accent} /></View></View>
        {notice !== '' && <Pressable accessibilityRole="button" accessibilityLabel="Закрыть сообщение" onPress={() => notify('')} style={{ backgroundColor: colors.raised, padding: 16, borderRadius: RADIUS.card, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><View style={{ flex: 1 }}><Label size={13}>{notice}</Label></View><PortalusIcon name="close" color={colors.muted} size={18} /></Pressable>}
        {children}
      </ScrollView>
      {footer ? <View style={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.background }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  </View>;
}

export const styles = StyleSheet.create({ card: { padding: 18, gap: 14, borderRadius: RADIUS.card, borderWidth: 1 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, heading: { fontWeight: '600', letterSpacing: -.3 }, divider: { height: 1, marginVertical: 2 } });
