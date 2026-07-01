import { useState } from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const categoryColors = {
  Social: '#9c1b2f',
  Academic: '#9c1b2f',
  Sports: '#9c1b2f',
  Welfare: '#9c1b2f',
  General: '#9c1b2f',
};

function isSameDay(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

export default function Calendar({ events = [], onDateClick, selectedDate }) {
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);

  // Monday = 0 ... Sunday = 6
  const startDow = (firstDay.getDay() + 6) % 7;

  const prevMonth = () =>
    setCurrentMonth(new Date(year, month - 1, 1));
  const nextMonth = () =>
    setCurrentMonth(new Date(year, month + 1, 1));

  const monthLabel = currentMonth.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });

  // Build grid cells
  const cells = [];
  const totalCells = startDow + lastDay.getDate();
  const rows = Math.ceil(totalCells / 7) * 7;

  for (let i = 0; i < rows; i++) {
    const dayNum = i - startDow + 1;
    const isCurrentMonth = dayNum >= 1 && dayNum <= lastDay.getDate();

    let date;
    if (dayNum < 1) {
      date = new Date(year, month, dayNum); // prev month overflow
    } else if (dayNum > lastDay.getDate()) {
      date = new Date(year, month, dayNum); // next month overflow
    } else {
      date = new Date(year, month, dayNum);
    }

    const today = new Date();
    const isToday = isSameDay(date, today);

    const dayEvents = events.filter((e) => {
      const eDate = new Date(e.date);
      return isSameDay(eDate, date);
    });

    const isSelected = selectedDate && isSameDay(date, selectedDate);

    cells.push(
      <div
        key={i}
        className={`calendar-day${isToday ? ' calendar-day-today' : ''}${
          isSelected ? ' calendar-day-selected' : ''
        }${
          !isCurrentMonth ? ' calendar-day-other-month' : ''
        }`}
        onClick={() => onDateClick?.(date)}
      >
        <span>{date.getDate()}</span>
        {dayEvents.length > 0 && (
          <div className="calendar-day-dots">
            {dayEvents.slice(0, 3).map((ev, idx) => (
              <span
                key={idx}
                className="calendar-event-dot"
                style={{
                  background: categoryColors[ev.category] || '#6366f1',
                }}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="calendar">
      <div className="calendar-header">
        <button onClick={prevMonth} aria-label="Previous month">
          <LuChevronLeft />
        </button>
        <h3>{monthLabel}</h3>
        <button onClick={nextMonth} aria-label="Next month">
          <LuChevronRight />
        </button>
      </div>

      <div className="calendar-grid">
        {DAY_NAMES.map((d) => (
          <div key={d} className="calendar-day-name">
            {d}
          </div>
        ))}
        {cells}
      </div>
    </div>
  );
}
