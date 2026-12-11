// Secret Santa (temporary): the festive bits — falling snow and the countdown.
import { useEffect, useState } from 'react';
import { timeLeft } from './santaTime';

const FLAKES = 26;

/** Gentle snow behind the page. Decoration only: hidden from screen readers, no clicks, still with reduced motion. */
export function Snow() {
  const [flakes] = useState(() => Array.from({ length: FLAKES }, (_, i) => ({
    id: i,
    style: {
      '--x': `${Math.random() * 100}vw`,
      '--size': `${0.6 + Math.random() * 0.9}rem`,
      '--dur': `${9 + Math.random() * 10}s`,
      '--delay': `${-Math.random() * 18}s`,
      '--drift': `${(Math.random() - 0.5) * 12}vw`,
    },
  })));
  return (
    <div className="santa-snow" aria-hidden="true">
      {flakes.map((f) => <span key={f.id} style={f.style}>❄</span>)}
    </div>
  );
}

/** Days / hours / minutes to the gift exchange; "Today's the day" on the day; nothing after. */
export function Countdown({ date, time }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const left = timeLeft(date, time, now);
  if (!left || left === 'past') return null;
  if (left === 'today') {
    return <div className="santa-countdown is-today" role="timer" aria-label="Gift exchange">🎁 Today’s the day!</div>;
  }
  const parts = [
    [left.days, left.days === 1 ? 'day' : 'days'],
    [left.hours, left.hours === 1 ? 'hour' : 'hours'],
    [left.minutes, left.minutes === 1 ? 'minute' : 'minutes'],
  ];
  return (
    <div className="santa-countdown" role="timer" aria-label={`Gift exchange in ${parts.map(([n, u]) => `${n} ${u}`).join(', ')}`}>
      {parts.map(([n, unit]) => (
        <div key={unit.replace(/s$/, '')} className="santa-count-tile">
          <span className="santa-count-n">{n}</span>
          <span className="santa-count-u">{unit}</span>
        </div>
      ))}
      <span className="santa-count-to">to the gift exchange</span>
    </div>
  );
}
