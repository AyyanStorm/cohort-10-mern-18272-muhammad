/**
 * Highlights matches for a search query inside plain text. Returns plain text
 * unchanged when there is no query, so note cards stay cheap when not searching.
 */
export default function Highlight({ text, query }) {
  const value = String(text ?? '');
  const terms = String(query ?? '')
    .trim()
    .split(/\s+/)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);

  if (terms.length === 0) return value;

  const regex = new RegExp(`(${terms.join('|')})`, 'gi');
  const lowered = new Set(terms.map((term) => term.toLowerCase()));
  const parts = value.split(regex);

  return parts.map((part, index) => {
    if (!part) return null;
    if (lowered.has(part.toLowerCase())) {
      return <mark key={`${part}-${index}`} className="search-highlight">{part}</mark>;
    }
    return <span key={`${part}-${index}`}>{part}</span>;
  });
}
