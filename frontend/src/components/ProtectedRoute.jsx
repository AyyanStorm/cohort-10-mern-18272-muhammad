import { Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import AnnouncementBanner from './AnnouncementBanner.jsx';
import AppChrome from './AppChrome.jsx';
import FullPageLoader from './FullPageLoader.jsx';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader label="Checking your session…" />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return (
    <>
      <AnnouncementBanner />
      {children}
      <AppChrome />
    </>
  );
}
