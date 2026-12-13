import React from 'react';
import { tokenizeQuery } from './search';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightText(text: string, query: string): React.ReactNode {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0 || !text) return text;

  const uniqueTokens = Array.from(new Set(tokens)).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${uniqueTokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);

  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    const isMatch = uniqueTokens.some((t) => part.toLowerCase() === t);
    if (isMatch) {
      return (
        <mark key={idx} className="search-mark">
          {part}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function sanitizeHref(url: string): string | null {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function renderInline(text: string, query: string, keyPrefix: string): React.ReactNode[] {
  // Matches: [label](url), **bold**, *italic*, `code`, or bare https:// URL
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*\n]+)\*|`([^`]+)`|(https?:\/\/[^\s<>"')]+))/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIndex = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index);
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${partIndex++}`}>
          {highlightText(plain, query)}
        </React.Fragment>
      );
    }

    if (match[2] && match[3]) {
      const href = sanitizeHref(match[3]);
      if (href) {
        nodes.push(
          <a
            key={`${keyPrefix}-a-${partIndex++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {highlightText(match[2], query)}
          </a>
        );
      } else {
        nodes.push(highlightText(match[0], query));
      }
    } else if (match[4]) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIndex++}`}>
          {highlightText(match[4], query)}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={`${keyPrefix}-i-${partIndex++}`}>
          {highlightText(match[5], query)}
        </em>
      );
    } else if (match[6]) {
      nodes.push(
        <code key={`${keyPrefix}-c-${partIndex++}`} className="md-inline-code">
          {highlightText(match[6], query)}
        </code>
      );
    } else if (match[7]) {
      const href = sanitizeHref(match[7]);
      if (href) {
        nodes.push(
          <a
            key={`${keyPrefix}-u-${partIndex++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {highlightText(match[7], query)}
          </a>
        );
      } else {
        nodes.push(highlightText(match[0], query));
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-end-${partIndex++}`}>
        {highlightText(text.slice(lastIndex), query)}
      </React.Fragment>
    );
  }

  return nodes;
}

export function renderMarkdownContent(content: string, highlightQuery = ''): React.ReactNode {
  if (!content.trim()) {
    return <p className="md-empty">尚未填寫內容。</p>;
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="md-hr" />);
      i += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level === 1) {
        elements.push(
          <h2 key={`h1-${i}`} className="md-h2">
            {renderInline(headingText, highlightQuery, `h1-${i}`)}
          </h2>
        );
      } else if (level === 2) {
        elements.push(
          <h3 key={`h2-${i}`} className="md-h3">
            {renderInline(headingText, highlightQuery, `h2-${i}`)}
          </h3>
        );
      } else {
        elements.push(
          <h4 key={`h3-${i}`} className="md-h4">
            {renderInline(headingText, highlightQuery, `h3-${i}`)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      const start = i;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote key={`bq-${start}`} className="md-quote">
          {quoteLines.map((ql, qIdx) => (
            <p key={`bq-${start}-${qIdx}`}>
              {renderInline(ql, highlightQuery, `bq-${start}-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`ul-${start}`} className="md-ul">
          {items.map((item, idx) => (
            <li key={`ul-${start}-${idx}`}>
              {renderInline(item, highlightQuery, `ul-${start}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`ol-${start}`} className="md-ol">
          {items.map((item, idx) => (
            <li key={`ol-${start}-${idx}`}>
              {renderInline(item, highlightQuery, `ol-${start}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    elements.push(
      <p key={`p-${start}`} className="md-p">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={`p-${start}-${pIdx}`}>
            {pIdx > 0 && <br />}
            {renderInline(pl, highlightQuery, `p-${start}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="md-body">{elements}</div>;
}
