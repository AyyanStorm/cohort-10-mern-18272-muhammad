import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import { formatDate } from '../utils/format.js';

export default function Profile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Profile</p>
          <h1>Your account</h1>
        </div>
        <Link className="ghost button-link" to="/">
          Back to notes
        </Link>
      </header>

      <section className="card profile-card">
        <dl>
          <dt>Name</dt>
          <dd>{user?.name}</dd>
          <dt>Email</dt>
          <dd>{user?.email}</dd>
          <dt>Joined</dt>
          <dd>{formatDate(user?.created_at) || '—'}</dd>
        </dl>
        <button type="button" className="danger" onClick={handleLogout}>
          Log out
        </button>
      </section>
    </main>
  );
}
