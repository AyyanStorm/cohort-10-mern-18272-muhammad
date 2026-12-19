import { useNavigate } from 'react-router-dom';

import { BellIcon } from './Icons.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';

export default function NotificationBell({ className = '' }) {
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();
  const label =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <button
      type="button"
      className={`menu-button notification-bell ${className}`.trim()}
      aria-label={label}
      title="Notifications"
      onClick={() => navigate('/notifications')}
    >
      <BellIcon size={22} />
      {unreadCount > 0 && (
        <span className="notification-bell__badge" aria-hidden="true">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
