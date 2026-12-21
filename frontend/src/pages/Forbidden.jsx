import { Link } from 'react-router-dom';

export default function Forbidden() {
  return (
    <main id="main-content" className="shell admin-forbidden">
      <p className="eyebrow">403</p>
      <h1>You don’t have <em className="heading-accent">access</em> to this area</h1>
      <p className="muted">This page is restricted to a role your account does not have. If you think this is a mistake, contact a MemoSpace administrator.</p>
      <Link className="ghost button-link" to="/">Back to notes</Link>
    </main>
  );
}
