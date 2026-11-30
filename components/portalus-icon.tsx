import Svg, { Path, Rect, Circle } from 'react-native-svg';
export type IconName = 'island' | 'chat' | 'tools' | 'settings' | 'mic' | 'send' | 'play' | 'pause' | 'reset' | 'bell' | 'music' | 'next' | 'prev' | 'calendar' | 'headphones' | 'shield' | 'arrow' | 'close' | 'search' | 'check' | 'image' | 'copy' | 'power' | 'chevron';
const paths: Partial<Record<IconName, string>> = {
  chat: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-5 3V6a2 2 0 0 1 2-2Z M7 9h10 M7 13h7',
  tools: 'M9 3h6v4H9z M3 11h6v4H3z M15 11h6v4h-6z M9 19h6v2H9z M12 7v12 M6 11V9h12v2',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M8 22h8',
  send: 'm3 3 19 9-19 9 4-9-4-9Z M7 12h15', play: 'm8 5 11 7-11 7Z', pause: 'M8 5v14 M16 5v14',
  reset: 'M4 10a8 8 0 1 1 2 8 M4 4v6h6', bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5Z M10 21h4',
  music: 'M10 17V5l10-2v12 M10 7l10-2 M4 16h6v4H4z M14 14h6v4h-6z',
  next: 'm5 5 10 7-10 7Z M19 5v14', prev: 'm19 5-10 7 10 7Z M5 5v14',
  calendar: 'M5 5h14v16H5Z M5 10h14 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 18h2',
  headphones: 'M4 15V11a8 8 0 0 1 16 0v4 M4 13h4v8H4Z M16 13h4v8h-4Z',
  shield: 'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7Z m-4 9 3 3 5-6',
  chevron: 'm6 9 6 6 6-6', arrow: 'M5 12h14 m-6-6 6 6-6 6', close: 'm6 6 12 12 M18 6 6 18', search: 'm16 16 5 5 M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
  check: 'm5 12 4 4L19 6', image: 'M3 4h18v16H3Z m0 13 6-6 4 4 3-3 5 5 M15 8h1',
  copy: 'M9 8h12v13H9Z M15 8V3H3v13h6', power: 'M12 2v10 M6 5a9 9 0 1 0 12 0',
};
export function PortalusIcon({ name, size = 22, color = '#B8ACFF' }: { name: IconName; size?: number; color?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
    {name === 'island' ? <><Rect x="2" y="5" width="20" height="14" rx="7" /><Path d="M9 9v6 M15 8v8" /></> : <Path d={paths[name]} />}
  </Svg>;
}
