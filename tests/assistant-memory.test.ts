import { describe, expect, it } from 'vitest';
import {
  addMemoryNote,
  clearAssistantMemory,
  normalizeAssistantMemory,
  removeMemoryNote,
} from '../lib/assistant-memory';

describe('assistant memory', () => {
  it('stores explicit notes, normalizes whitespace and avoids duplicates', () => {
    const first = addMemoryNote({}, 'preferences', '  Предпочитаю   короткие ответы  ');
    const second = addMemoryNote(first, 'preferences', 'предпочитаю короткие ответы');
    expect(second.preferences).toEqual(['Предпочитаю короткие ответы']);
  });

  it('rejects credentials and secret-like values', () => {
    expect(() => addMemoryNote({}, 'important', 'мой пароль от почты')).toThrow();
    expect(() => addMemoryNote({}, 'important', 'sk-12345678901234567890')).toThrow();
    expect(normalizeAssistantMemory({ routines: ['Bearer abcdefghijklmnop'] }).routines).toEqual([]);
  });

  it('limits each category to twenty short notes', () => {
    const memory = normalizeAssistantMemory({
      important: Array.from({ length: 30 }, (_, index) => `Факт ${index}`),
    });
    expect(memory.important).toHaveLength(20);
    expect(memory.important[0]).toBe('Факт 0');
    expect(addMemoryNote(memory, 'important', 'Новый факт').important).toHaveLength(20);
  });

  it('removes one note and can clear all memory', () => {
    const memory = addMemoryNote({}, 'routines', 'Проверять CI после push');
    expect(removeMemoryNote(memory, 'routines', 'проверять ci после push').routines).toEqual([]);
    expect(clearAssistantMemory()).toEqual({ preferences: [], routines: [], important: [] });
  });

  it('ignores malformed stored values', () => {
    expect(normalizeAssistantMemory(null)).toEqual({ preferences: [], routines: [], important: [] });
    expect(normalizeAssistantMemory({ preferences: 'not-an-array' }).preferences).toEqual([]);
  });
});
