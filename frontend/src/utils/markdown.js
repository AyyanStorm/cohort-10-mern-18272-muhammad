/**
 * Small dependency-free Markdown <-> editor HTML converter for the note editor's
 * Markdown mode. It covers the formatting MemoSpace's editor supports and
 * always escapes raw text before adding tags, so pasted Markdown cannot inject
 * HTML. The backend sanitizer remains the final authority on save.
 */

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeHref(raw) {
  const url = String(raw || '').trim();
  if (/^(https?:|mailto:)/i.test(url)) return url;
  return '';
}

function inlineToHtml(text) {
  let out = escapeHtml(text);
  // Images and links first so formatting inside labels can still run after.
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, alt, src) => {
    const safe = safeHref(src);
    if (!safe) return match;
    return `<img src="${safe}" alt="${alt}">`;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
    const safe = safeHref(href);
    if (!safe) return match;
    return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/(^|[\s(])_([^_]+)_/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  return out;
}

export function markdownToHtml(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const code = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${inlineToHtml(heading[2].trim())}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      html.push('<hr>');
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      html.push(`<blockquote><p>${quote.map(inlineToHtml).join('<br>')}</p></blockquote>`);
      continue;
    }

    const taskMatch = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (taskMatch) {
      const items = [];
      while (index < lines.length) {
        const match = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(lines[index]);
        if (!match) break;
        const checked = match[1].toLowerCase() === 'x';
        items.push(
          `<li data-type="taskItem" data-checked="${checked}"><p>${inlineToHtml(match[2])}</p></li>`,
        );
        index += 1;
      }
      html.push(`<ul data-type="taskList">${items.join('')}</ul>`);
      continue;
    }

    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      const items = [];
      while (index < lines.length) {
        const match = /^[-*]\s+(.*)$/.exec(lines[index]);
        if (!match) break;
        items.push(`<li><p>${inlineToHtml(match[1])}</p></li>`);
        index += 1;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    const ordered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (ordered) {
      const items = [];
      while (index < lines.length) {
        const match = /^\d+[.)]\s+(.*)$/.exec(lines[index]);
        if (!match) break;
        items.push(`<li><p>${inlineToHtml(match[1])}</p></li>`);
        index += 1;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,3}\s|```|>\s?|[-*]\s+|\d+[.)]\s+|(-{3,}|\*{3,}|_{3,})\s*$)/.test(lines[index])
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    html.push(`<p>${paragraph.map(inlineToHtml).join('<br>')}</p>`);
  }

  return html.join('');
}

function childrenToMarkdown(node, options) {
  return Array.from(node.childNodes || [])
    .map((child) => nodeToMarkdown(child, options))
    .join('');
}

function inlineMarkdown(node) {
  if (node.nodeType === 3) return node.nodeValue || '';
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toLowerCase();
  const inner = Array.from(node.childNodes || []).map(inlineMarkdown).join('');
  if (tag === 'strong' || tag === 'b') return `**${inner}**`;
  if (tag === 'em' || tag === 'i') return `*${inner}*`;
  if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${inner}~~`;
  if (tag === 'code') return `\`${inner}\``;
  if (tag === 'a') return `[${inner}](${node.getAttribute('href') || ''})`;
  if (tag === 'img') return `![${node.getAttribute('alt') || ''}](${node.getAttribute('src') || ''})`;
  if (tag === 'br') return '  \n';
  return inner;
}

function nodeToMarkdown(node, options) {
  const indent = options?.indent || '';
  if (node.nodeType === 3) return node.nodeValue || '';
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toLowerCase();

  if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
    return `${'#'.repeat(Number(tag[1]))} ${inlineMarkdown(node)}\n\n`;
  }
  if (tag === 'p') return `${inlineMarkdown(node)}${indent ? '' : '\n\n'}`;
  if (tag === 'br') return '\n';
  if (tag === 'hr') return '\n---\n\n';
  if (tag === 'blockquote') {
    const inner = childrenToMarkdown(node, options).trim();
    return (
      inner
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n') + '\n\n'
    );
  }
  if (tag === 'pre') {
    const code = node.textContent || '';
    return `\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
  }
  if (tag === 'ul' && node.getAttribute('data-type') === 'taskList') {
    const items = Array.from(node.children)
      .filter((child) => child.tagName.toLowerCase() === 'li')
      .map((li) => {
        const checked =
          li.getAttribute('data-checked') === 'true' ||
          Boolean(li.querySelector('input[type="checkbox"]:checked'));
        const text = li.textContent.trim();
        return `- [${checked ? 'x' : ' '}] ${text}`;
      });
    return `${items.join('\n')}\n\n`;
  }
  if (tag === 'ul' || tag === 'ol') {
    const lines = Array.from(node.children)
      .filter((child) => child.tagName.toLowerCase() === 'li')
      .map((li, position) => {
        const marker = tag === 'ol' ? `${position + 1}.` : '-';
        return `${marker} ${childrenToMarkdown(li, options).trim().replace(/\n+/g, ' ')}`;
      });
    return `${lines.join('\n')}\n\n`;
  }
  if (tag === 'div' || tag === 'section') {
    return `${childrenToMarkdown(node, options)}\n`;
  }
  return inlineMarkdown(node);
}

const ADVANCED_BLOCK_PATTERN =
  /<(table|details|mark)\b|\bdata-callout=|\bdata-equation\b|style="[^"]*(?:color|background-color)/i;

/**
 * Markdown mode only models basic rich text; switching a note that uses
 * tables, equations, callouts, collapsibles, highlights or colours would drop
 * them, so the editor refuses the switch instead of losing content.
 */
export function canConvertToMarkdown(html) {
  return !ADVANCED_BLOCK_PATTERN.test(String(html || ''));
}

export function htmlToMarkdown(html) {
  if (typeof html !== 'string' || !html.trim()) return '';
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]+>/g, '');
  try {
    const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
    const root = doc.getElementById('root');
    if (!root) return '';
    return childrenToMarkdown(root)
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return '';
  }
}
