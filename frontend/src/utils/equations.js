import katex from 'katex';

export function renderLatex(latex, displayMode = false) {
  try {
    return katex.renderToString(String(latex ?? ''), {
      throwOnError: false,
      displayMode,
      trust: false,
    });
  } catch {
    return '';
  }
}

/** Replace serialized equation nodes with rendered KaTeX HTML for previews. */
export function renderEquationsInHtml(html) {
  if (typeof html !== 'string' || !html.trim() || typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<div id="equation-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('equation-root');
  if (!root) return html;
  root.querySelectorAll('span[data-equation]').forEach((node) => {
    const latex = node.getAttribute('data-latex') ?? node.textContent ?? '';
    const wrapper = doc.createElement('span');
    wrapper.className = 'equation-node';
    wrapper.innerHTML = renderLatex(latex);
    node.replaceWith(wrapper);
  });
  return root.innerHTML;
}

export default renderEquationsInHtml;
