import { useEffect, useState } from 'react';

import { getActiveAnnouncements } from '../api/admin.js';

const STORAGE_PREFIX = 'memospace:dismissed-announcement:';

function wasDismissed(id) {
  try { return window.localStorage.getItem(`${STORAGE_PREFIX}${id}`) === '1'; } catch { return false; }
}

export default function AnnouncementBanner() {
  const [items, setItems] = useState([]);
  const [dismissed, setDismissed] = useState(() => new Set());

  useEffect(() => {
    let active = true;
    getActiveAnnouncements()
      .then((res) => { if (active) setItems(res.announcements || []); })
      .catch(() => { /* banners are non-critical */ });
    return () => { active = false; };
  }, []);

  const dismiss = (item) => {
    try { window.localStorage.setItem(`${STORAGE_PREFIX}${item.id}`, '1'); } catch { /* ignore */ }
    setDismissed((prev) => new Set(prev).add(item.id));
  };

  const visible = items.filter((item) => item.type === 'maintenance' || (!wasDismissed(item.id) && !dismissed.has(item.id)));
  if (visible.length === 0) return null;

  return (
    <div className="announcement-stack" aria-label="Announcements">
      {visible.map((item) => (
        <div key={item.id} className={`announcement-banner announcement-banner--${item.type}`} role={item.type === 'maintenance' ? 'alert' : 'status'}>
          <span>{item.message}</span>
          {item.type !== 'maintenance' && (
            <button type="button" className="announcement-banner__close" aria-label="Dismiss announcement" onClick={() => dismiss(item)}>×</button>
          )}
        </div>
      ))}
    </div>
  );
}
