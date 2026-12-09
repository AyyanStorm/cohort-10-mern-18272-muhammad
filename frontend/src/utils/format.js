export function htmlToText(html) {
  if (!html) return '';
  // Block-level boundaries collapse into spaces so previews read naturally.
  const spaced = String(html).replace(
    /<\/(p|div|li|h[1-6]|blockquote|tr|td|br)>/gi,
    ' ',
  );
  const documentRef = new DOMParser().parseFromString(spaced, 'text/html');
  return (documentRef.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export function formatDate(value, options = {}) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  });
}

export default { htmlToText, formatDate };
