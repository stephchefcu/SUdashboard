import { useState, useEffect } from 'react';
import { LuStar, LuX } from 'react-icons/lu';

/**
 * Optional completion report captured when a member finishes a project, event
 * or meeting. Filling it in is never required — the item is already finished;
 * this just records how it went for the team analytics.
 * - Project: satisfaction (1-10), budget (UZS), personal opinion.
 * - Event / Meeting: the above plus number of attendees.
 * The report object is saved onto the entity doc (project/event/meeting .report)
 * and later aggregated by the Analytics dashboard.
 */
const REPORT_TITLES = { project: 'Project', event: 'Event', meeting: 'Meeting' };
export default function CompletionReportModal({ open, type = 'project', initial = null, onClose, onSubmit }) {
  const [satisfaction, setSatisfaction] = useState(0);
  const [budget, setBudget] = useState('');
  const [attendeesCount, setAttendeesCount] = useState('');
  const [opinion, setOpinion] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSatisfaction(initial?.satisfaction || 0);
      setBudget(initial?.budget != null ? String(initial.budget) : '');
      setAttendeesCount(initial?.attendeesCount != null ? String(initial.attendeesCount) : '');
      setOpinion(initial?.opinion || '');
      setSaving(false);
    }
  }, [open, initial]);

  if (!open) return null;

  // Events and meetings both capture an attendee count; projects don't.
  const showAttendees = type === 'meeting' || type === 'event';
  const budgetNum = parseInt(String(budget).replace(/\D/g, ''), 10) || 0;
  const formattedBudget = budgetNum ? budgetNum.toLocaleString('en-US').replace(/,/g, ' ') : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const report = {
      satisfaction: satisfaction || 0,
      budget: budgetNum,
      opinion: opinion.trim(),
      submittedAt: new Date().toISOString(),
    };
    if (showAttendees) report.attendeesCount = parseInt(attendeesCount, 10) || 0;
    try {
      await onSubmit(report);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: '20px' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-primary, #fff)', borderRadius: '16px', padding: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
          <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--text-primary)' }}>
            {(REPORT_TITLES[type] || 'Project')} Completion Report
          </h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><LuX size={20} /></button>
        </div>
        <p style={{ margin: '0 0 18px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Take a moment to record how it went — this feeds the team analytics.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Satisfaction 1-10 circle scale */}
          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '10px' }}>
              Satisfaction level {satisfaction > 0 && <span style={{ color: 'var(--accent-start)' }}>({satisfaction}/10)</span>}
            </label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                const active = n <= satisfaction;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSatisfaction(n)}
                    title={`${n} / 10`}
                    style={{
                      width: '34px', height: '34px', borderRadius: '50%',
                      border: active ? '1px solid var(--accent-start)' : '1px solid var(--border-subtle)',
                      background: active ? 'var(--accent-start)' : 'var(--bg-secondary)',
                      color: active ? '#fff' : 'var(--text-secondary)',
                      fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', transition: 'all 0.12s ease',
                    }}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Budget in UZS */}
          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Budget spent (UZS)
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                inputMode="numeric"
                value={formattedBudget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 1 500 000"
                className="form-input"
                style={{ width: '100%', paddingRight: '54px' }}
              />
              <span style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>so'm</span>
            </div>
          </div>

          {/* Event / meeting: number of attendees */}
          {showAttendees && (
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Number of attendees
              </label>
              <input
                type="number"
                min="0"
                value={attendeesCount}
                onChange={(e) => setAttendeesCount(e.target.value)}
                placeholder="e.g. 12"
                className="form-input"
                style={{ width: '100%' }}
              />
            </div>
          )}

          {/* Personal opinion */}
          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Personal opinion
            </label>
            <textarea
              value={opinion}
              onChange={(e) => setOpinion(e.target.value)}
              placeholder="What went well? What could be improved next time?"
              rows={4}
              className="form-input"
              style={{ width: '100%', resize: 'vertical' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '4px' }}>
            <button type="button" onClick={onClose} style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', fontWeight: 600 }}>
              Skip for now
            </button>
            <button type="submit" disabled={saving} className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 22px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', cursor: saving ? 'not-allowed' : 'pointer', fontWeight: 700, opacity: saving ? 0.75 : 1 }}>
              <LuStar size={16} /> {saving ? 'Saving…' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
