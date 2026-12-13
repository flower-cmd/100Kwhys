import type { Note } from '../types/note';

export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function stripMarkdownForExcerpt(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '• ')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/^---+$/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\n{2,}/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesNoteQuery(note: Note, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = [
    note.title,
    note.category,
    note.tags.join(' '),
    note.tags.map((t) => `#${t}`).join(' '),
    note.content,
    note.images.map((img) => img.caption).join(' '),
    note.sources.map((s) => `${s.label || ''} ${s.url}`).join(' '),
  ]
    .join('\n')
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
}

export function scoreNoteRelevance(note: Note, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const titleLower = note.title.toLowerCase();
  const tagsLower = note.tags.join(' ').toLowerCase();
  const catLower = note.category.toLowerCase();
  const contentLower = note.content.toLowerCase();

  let score = 0;
  for (const token of tokens) {
    if (titleLower.includes(token)) score += 10;
    if (tagsLower.includes(token)) score += 6;
    if (catLower.includes(token)) score += 4;
    if (contentLower.includes(token)) score += 2;
  }
  return score;
}

export function buildSearchExcerpt(content: string, query: string, maxLength = 120): string {
  const plain = stripMarkdownForExcerpt(content);
  if (!plain) return '';

  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return plain.length > maxLength ? `${plain.slice(0, maxLength)}…` : plain;
  }

  const lower = plain.toLowerCase();
  let earliest = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1 && (earliest === -1 || idx < earliest)) {
      earliest = idx;
    }
  }

  if (earliest === -1 || earliest < 32) {
    return plain.length > maxLength ? `${plain.slice(0, maxLength)}…` : plain;
  }

  const start = Math.max(0, earliest - 28);
  const end = Math.min(plain.length, start + maxLength);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < plain.length ? '…' : '';
  return `${prefix}${plain.slice(start, end)}${suffix}`;
}
