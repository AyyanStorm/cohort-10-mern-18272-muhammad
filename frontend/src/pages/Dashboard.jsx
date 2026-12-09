import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';

export default function Dashboard() {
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
          <p className="eyebrow">Notes</p>
          <h1>Your notes</h1>
        </div>
        <div className="header-actions">
          <span className="badge">{user?.email}</span>
          <button type="button" className="ghost" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <section className="card">
        <p className="muted">
          Signed in as {user?.name}. The notes list and editor arrive in the next phase.
        </p>
      </section>
    </main>
  );
}
