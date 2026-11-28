import { describe, it, expect } from 'vitest';
import { parseCommand, validateEndpoint, remainingSeconds, formatDuration, nextAlarm } from '../lib/island-core';

describe('explicit allowlisted commands', () => {
  it('launches only known aliases', () => { expect(parseCommand('Portalus: Запусти календарь')).toEqual({ kind: 'launch', app: 'calendar' }); });
  it('does not treat arbitrary paths as executable actions', () => { expect(parseCommand('Запусти powershell.exe -enc payload').kind).toBe('chat'); });
  it('recognizes timer seconds and minutes', () => { expect(parseCommand('таймер на 5 минут')).toEqual({ kind: 'timer', seconds: 300 }); expect(parseCommand('timer 20 seconds')).toEqual({ kind: 'timer', seconds: 20 }); });
  it('rejects zero and oversized timers', () => { expect(parseCommand('таймер 0').kind).toBe('chat'); expect(parseCommand('timer 9999 minutes').kind).toBe('chat'); });
  it('routes search to an explicit browser action', () => { expect(parseCommand('найди прогноз погоды')).toEqual({ kind: 'search', query: 'прогноз погоды' }); });
});
describe('endpoint security', () => {
  it('allows loopback and private LAN', () => { expect(validateEndpoint('http://127.0.0.1:11434/')).toBe('http://127.0.0.1:11434'); expect(validateEndpoint('http://192.168.1.8:11434')).toBe('http://192.168.1.8:11434'); });
  it('accepts HTTPS without embedded credentials', () => { expect(validateEndpoint('https://ai.example.org')).toBe('https://ai.example.org'); });
  it.each(['http://public.example.com', 'http://169.254.169.254', 'http://0.0.0.0:11434', 'https://user:pass@example.com', 'https://example.com?token=secret', 'https://example.com/api', 'file:///etc/passwd', 'javascript:alert(1)'])('rejects unsafe endpoint %s', input => { expect(() => validateEndpoint(input)).toThrow(); });
});
describe('deadline based time', () => {
  it('does not drift across background suspensions', () => { expect(remainingSeconds(100000, 0, 95001)).toBe(5); expect(remainingSeconds(100000, 0, 120000)).toBe(0); });
  it('keeps paused time', () => { expect(remainingSeconds(null, 25, 999999)).toBe(25); });
  it('formats exact durations', () => { expect(formatDuration(305)).toBe('05:05'); expect(formatDuration(-5)).toBe('00:00'); });
  it('rolls alarm to next day and rejects invalid times', () => { const now = new Date(2026, 10, 28, 19, 0); const alarm = nextAlarm(7, 30, now); expect(alarm.getDate()).toBe(29); expect(alarm.getHours()).toBe(7); expect(() => nextAlarm(24, 0)).toThrow(); });
});
