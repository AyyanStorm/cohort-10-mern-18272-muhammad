/**
 * MemoSpace brand lockup: orbit "M" mark + wordmark. Two exported marks come
 * from the same artwork: cream/orange for dark backgrounds and ink/orange for
 * light ones. CSS swaps them on html[data-theme] so the logo follows the theme.
 */
export default function Logo({ size = 30, showWordmark = true, className = '' }) {
  return (
    <span className={`logo${className ? ` ${className}` : ''}`}>
      <img
        className="logo__mark logo__mark--dark"
        src="/logo-mark-dark.png"
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
      />
      <img
        className="logo__mark logo__mark--light"
        src="/logo-mark-light.png"
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
      />
      {showWordmark && <span className="logo__wordmark">MemoSpace</span>}
    </span>
  );
}
