import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { getUpcomingEvents } from '../api/events.js';
import { CalendarIcon } from './Icons.jsx';
import { formatEventDate, formatEventTime } from '../utils/calendar.js';

export default function UpcomingEvents() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await getUpcomingEvents({ limit: 4 });
        if (active) setEvents(data.events || []);
      } catch {
        if (active) setError('Could not load upcoming events');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="upcoming-events card" aria-label="Upcoming events">
      <div className="upcoming-events__head">
        <h2>
          <CalendarIcon size={17} />
          <span>Upcoming</span>
        </h2>
        <button type="button" className="ghost upcoming-events__open" onClick={() => navigate('/calendar')}>
          Open calendar
        </button>
      </div>
      {loading && <p className="muted upcoming-events__state">Checking your calendar…</p>}
      {!loading && error && (
        <p className="muted upcoming-events__state" role="status">
          {error} — open the calendar to try again.
        </p>
      )}
      {!loading && !error && events.length === 0 && (
        <p className="muted upcoming-events__state">
          No upcoming events yet. Add one from the calendar when plans take shape.
        </p>
      )}
      {!loading && !error && events.length > 0 && (
        <ul className="upcoming-events__list">
          {events.map((event) => (
            <li key={event.id}>
              <button type="button" onClick={() => navigate('/calendar')}>
                <span className={`calendar-event-dot calendar-event-dot--${event.color}`} aria-hidden="true" />
                <span className="upcoming-events__info">
                  <span className="upcoming-events__title">{event.title}</span>
                  <span className="upcoming-events__meta">
                    {formatEventDate(event)} · {formatEventTime(event)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
