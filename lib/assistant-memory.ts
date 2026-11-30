export type MemoryCategory = 'preferences' | 'routines' | 'important';

export type AssistantMemory = Record<MemoryCategory, string[]>;

export const EMPTY_ASSISTANT_MEMORY: AssistantMemory = {
  preferences: [],
  routines: [],
  important: [],
};

const CATEGORIES: MemoryCategory[] = ['preferences', 'routines', 'important'];
const SECRET_WORDS = /парол|password|api[_ -]?key|токен|token|bearer|private[_ -]?key|cookie|секрет|cvv|cvc|номер\s+карты/i;
const SECRET_VALUE = /(?:sk-[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|xox[baprs]-[a-z0-9-]{12,}|bearer\s+[a-z0-9._~-]{12,})/i;
const MAX_NOTES = 20;
const MAX_LENGTH = 240;

function emptyMemory(): AssistantMemory {
  return { preferences: [], routines: [], important: [] };
}

function cleanNote(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const note = value.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH);
  if (!note || SECRET_WORDS.test(note) || SECRET_VALUE.test(note)) return null;
  return note;
}

export function normalizeAssistantMemory(value: unknown): AssistantMemory {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const result = emptyMemory();
  for (const category of CATEGORIES) {
    const items = source[category];
    if (!Array.isArray(items)) continue;
    const seen = new Set<string>();
    for (const item of items) {
      const note = cleanNote(item);
      if (!note) continue;
      const key = note.toLocaleLowerCase('ru-RU');
      if (seen.has(key)) continue;
      seen.add(key);
      result[category].push(note);
      if (result[category].length >= MAX_NOTES) break;
    }
  }
  return result;
}

export function addMemoryNote(
  memory: unknown,
  category: MemoryCategory,
  value: string,
): AssistantMemory {
  if (!CATEGORIES.includes(category)) throw new Error('Неизвестная категория памяти.');
  const note = cleanNote(value);
  if (!note) throw new Error('Запись пустая или содержит данные, которые нельзя сохранять.');
  const next = normalizeAssistantMemory(memory);
  const exists = next[category].some(item => item.toLocaleLowerCase('ru-RU') === note.toLocaleLowerCase('ru-RU'));
  if (!exists) next[category] = [...next[category], note].slice(-MAX_NOTES);
  return next;
}

export function removeMemoryNote(
  memory: unknown,
  category: MemoryCategory,
  value: string,
): AssistantMemory {
  if (!CATEGORIES.includes(category)) throw new Error('Неизвестная категория памяти.');
  const target = value.trim().toLocaleLowerCase('ru-RU');
  const next = normalizeAssistantMemory(memory);
  next[category] = next[category].filter(item => item.toLocaleLowerCase('ru-RU') !== target);
  return next;
}

export function clearAssistantMemory(): AssistantMemory {
  return emptyMemory();
}
