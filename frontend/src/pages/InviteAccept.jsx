import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { acceptShareInvite } from '../api/sharing.js';
import { getErrorMessage } from '../utils/errors.js';

export default function InviteAccept() {
  const { token } = useParams();
  const [status, setStatus] = useState('accepting');
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(null);

  useEffect(() => {
    let active = true;
    acceptShareInvite(token)
      .then((data) => {
        if (!active) return;
        setAccepted(data);
        setStatus('done');
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err, 'This invitation could not be accepted.'));
        setStatus('error');
      });
    return () => { active = false; };
  }, [token]);

  return (
    <main className="auth-shell">
      <section className="card auth-card">
        {status === 'accepting' && <p>Accepting your invitation…</p>}
        {status === 'done' && (
          <>
            <h1>Invitation accepted</h1>
            <p>You now have {accepted?.role} access to this shared {accepted?.resourceType}.</p>
            <p><Link to="/">Open MemoSpace</Link></p>
          </>
        )}
        {status === 'error' && (
          <>
            <h1>Invitation problem</h1>
            <p role="alert" className="alert">{error}</p>
            <p><Link to="/login">Back to log in</Link></p>
          </>
        )}
      </section>
    </main>
  );
}
