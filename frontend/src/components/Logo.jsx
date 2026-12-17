/**
 * MemoSpace brand lockup: folded "M" mark + wordmark. The mark's two tones
 * come from CSS custom properties (--logo-face / --logo-fold), so it flips
 * between the light logo (deep black + graphite) and the dark logo (pure
 * white + metallic silver) whenever data-theme changes.
 */
export default function Logo({ size = 30, showWordmark = true, className = '' }) {
  return (
    <span className={`logo${className ? ` ${className}` : ''}`}>
      <svg
        className="logo__mark"
        width={size}
        height={size}
        viewBox="0 0 116 97"
        aria-hidden="true"
        focusable="false"
      >
        <path
          fill="var(--logo-face)"
          d="M0 15 L14 0 L25 0 L58 33 L90 0 L101 0 L116 15 L116 78 L96 96 L90 96 L90 41 L59 72 Q58 73 57 72 L26 41 L26 94 Q26 97 23 97 L3 97 Q0 97 0 94 Z"
        />
        <path fill="var(--logo-fold)" d="M0 15 L14 0 L26 18 L26 41 Z" />
        <path
          fill="var(--logo-fold)"
          d="M90 0 L101 0 L116 15 L116 78 L96 96 L90 96 L90 41 L102 27 Z"
        />
        <path fill="var(--logo-fold)" opacity="0.9" d="M25 0 L58 33 L55 37 L23 6 Z" />
      </svg>
      {showWordmark && <span className="logo__wordmark">MemoSpace</span>}
    </span>
  );
}
