import { createHash } from 'node:crypto';

/**
 * Fingerprint of what the user actually wrote, taken *after* sanitising so
 * formatting-only changes (a stripped <script>, normalised whitespace) do not
 * look like new content and burn an AI call.
 *
 * The NUL separator keeps ("ab", "c") and ("a", "bc") distinct.
 */
export function contentHash(title, content) {
  return createHash('sha256')
    .update(`${title ?? ''}\u0000${content ?? ''}`)
    .digest('hex');
}

export default contentHash;
