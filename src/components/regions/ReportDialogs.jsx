import { useMemo, useRef, useState } from 'react';
import { LuSend, LuCheck, LuPencil } from 'react-icons/lu';
import Modal from '../Modal';
import { Badge, Field, FormSection, StatTile } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { saveReport, reviewReport, useReportPhotos } from '../../firebase/regions';
import ReportPhotos from './ReportPhotos';
import { REPORT_LABEL, WEEKDAYS, addDays, eventsOfWeek, reportStatus, tashkentDay, weekDue } from '../../utils/regionHealth';
import { formatDate } from '../../utils/helpers';
import { weekLabel, isRegionHead as isWriterOf } from '../../utils/regions';

const MAX_ANSWER = 2000;

/** The status badge for one week's report. */
export function ReportBadge({ report, week, rules, hasHead = true }) {
  const st = reportStatus(report, { week, rules, hasHead });
  const l = REPORT_LABEL[st.key];
  if (st.key === 'before') return <span className="ui-muted">—</span>;
  return <Badge tone={l.tone}>{l.label}{['sent', 'approved', 'changes'].includes(st.key) && st.late ? ' · late' : ''}</Badge>;
}

/**
 * The head of region's form: the bot's numbers (nothing to type), the
 * department's questions, the region's events that week. Save as a draft, or send.
 */
export function ReportForm({ isOpen, onClose, region, week, report, ctx }) {
  const { dept, reportRules: rules, me } = ctx;
  const { notify } = useNotify();
  const { events = [] } = ctx;
  const [answers, setAnswers] = useState(() => ({ ...(report?.answers || {}) }));
  const [picked, setPicked] = useState(() => new Set(report?.eventIds || []));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const weekEvents = useMemo(() => eventsOfWeek(events, region.id, week, tashkentDay()), [events, region.id, week]);
  const w = region.last7;
  const dueDay = addDays(week, rules.dueDay - 1);
  const photos = useReportPhotos(region.id, week, isOpen);
  const created = useRef(false);
  const uid = me?.uid || me?.id;
  const cleanAnswers = () => Object.fromEntries(rules.questions.map((q) => [q.id, String(answers[q.id] || '').trim().slice(0, MAX_ANSWER)]).filter(([, v]) => v));
  const pickedIds = () => weekEvents.filter((e) => picked.has(e.id)).map((e) => e.id);

  // Photos hang off the report: the first one saves what's typed so far as a draft.
  const ensureReport = async () => {
    if (report || created.current) return true;
    try {
      await saveReport({ regionId: region.id, deptId: dept.id, week, uid, answers: cleanAnswers(), eventIds: pickedIds(), send: false, existing: null });
      created.current = true;
      return true;
    } catch (err) {
      notify(err?.message || 'Could not save the draft. Try again.', 'error');
      return false;
    }
  };

  const submit = async (send) => {
    if (send) {
      const errs = {};
      rules.questions.forEach((q) => { if (q.required && !String(answers[q.id] || '').trim()) errs[q.id] = 'Needed before you send it.'; });
      setErrors(errs);
      const first = Object.keys(errs)[0];
      if (first) { document.getElementById(`report-q-${first}`)?.focus(); return; }
    }
    setBusy(true);
    try {
      await saveReport({
        regionId: region.id, deptId: dept.id, week, uid, answers: cleanAnswers(),
        eventIds: pickedIds(), send, existing: report || (created.current ? { status: 'draft' } : null),
      });
      notify(send ? 'Sent. Your manager will review it.' : 'Draft saved.', 'success');
      onClose();
    } catch (err) {
      notify(err?.message || 'Could not save it. Try again.', 'error');
    } finally { setBusy(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !busy && onClose()} size="lg" title={`Weekly report · ${region.name}`}
      subtitle={`${weekLabel(week)} · due ${WEEKDAYS[rules.dueDay - 1]} ${formatDate(dueDay, { day: 'numeric', month: 'short' })}`}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(true); }}>
        {report?.status === 'changes' && report.reviewNote && (
          <div className="ui-notice" data-tone="warning" style={{ marginBottom: 12 }}><b>Changes asked:</b> “{report.reviewNote}”</div>
        )}
        <FormSection title="Members" description="Filled in by the bot from the community group. Nothing to type.">
          <div className="region-stats" style={{ marginBottom: 0 }}>
            <StatTile label="Members now" value={region.memberCount ?? '—'} hint={region.memberCount != null ? 'counted by the bot' : 'Not counted yet'} />
            <StatTile label="Last 7 days" value={w ? `+${w.joins || 0}` : '—'} hint={w ? `${w.joins || 0} joined · ${w.leaves || 0} left` : 'After the first night with the bot'} />
            <StatTile label="People who posted" value={w ? w.posters : '—'} hint={w && region.memberCount ? `${Math.round((w.posters / Math.max(1, region.memberCount)) * 100)}% of members` : ''} />
          </div>
        </FormSection>
        <FormSection title="The week">
          {rules.questions.map((q) => (
            <Field key={q.id} label={q.text} required={q.required} optional={!q.required} error={errors[q.id]} htmlFor={`report-q-${q.id}`}>
              <textarea id={`report-q-${q.id}`} className="form-textarea" rows={3} maxLength={MAX_ANSWER} value={answers[q.id] || ''}
                onChange={(e) => { setAnswers((a) => ({ ...a, [q.id]: e.target.value })); setErrors((x) => ({ ...x, [q.id]: undefined })); }} />
            </Field>
          ))}
          <fieldset className="region-fieldset">
            <legend className="form-label">Events held</legend>
            {weekEvents.length === 0
              ? <p className="ui-muted" style={{ margin: 0 }}>No event tagged with {region.name} this week. Pick {region.name} in an event's “Region” field and it shows here.</p>
              : weekEvents.map((e) => (
                <label key={e.id} className="region-check">
                  <input type="checkbox" checked={picked.has(e.id)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} />
                  <span>{e.title || 'Untitled'} · {formatDate(e.date, { day: 'numeric', month: 'short' })}{e.category ? ` (${e.category})` : ''}</span>
                </label>
              ))}
          </fieldset>
        </FormSection>
        <FormSection title="Photos" description={`Up to 6 — from an event, the group, the week. Each is saved as soon as you add it${report ? '' : ' (with a draft of the report)'}.`}>
          <ReportPhotos region={region} week={week} photos={photos} uid={uid} onEnsureReport={ensureReport} />
        </FormSection>
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={() => submit(false)} disabled={busy}>Save draft</button>
          <button type="submit" className="btn-primary" disabled={busy}><LuSend aria-hidden="true" /> {report && ['sent', 'changes'].includes(report.status) ? 'Send again' : 'Send report'}</button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * One report, read-only, with the reviewer's buttons (Approve / Ask for changes)
 * while it waits, and the head of region's Edit until it's approved.
 */
export function ReportView({ isOpen, onClose, region, week, report, ctx, onEdit, canReview }) {
  const { reportRules: rules, me, byId, events = [] } = ctx;
  const { notify } = useNotify();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const writer = byId.get(report?.by) || byId.get(region.headId);
  const reviewer = byId.get(report?.reviewedBy);
  const mine = isWriterOf(region, me);
  const qs = rules.questions;
  const extra = Object.keys(report?.answers || {}).filter((k) => !qs.some((q) => q.id === k));
  const evs = (report?.eventIds || []).map((id) => events.find((e) => e.id === id)).filter(Boolean);
  const sent = report?.firstSentAt?.toMillis ? report.firstSentAt.toMillis() : null;
  const photos = useReportPhotos(region.id, week, isOpen && !!report);

  const decide = async (status) => {
    if (status === 'changes' && note.trim().length < 3) { setError('Say what to change — the head of region gets it on Telegram.'); return; }
    setBusy(true);
    try {
      await reviewReport({ regionId: region.id, week, uid: me?.uid || me?.id, status, note });
      notify(status === 'approved' ? `${region.name}'s report approved.` : 'Sent back with your note.', 'success');
      setNote(''); onClose();
    } catch (err) {
      notify(err?.message || 'Could not save it. Try again.', 'error');
    } finally { setBusy(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !busy && onClose()} size="lg" title={`${region.name} · ${weekLabel(week)}`}
      subtitle={[writer ? `From ${writer.name}` : null, sent ? `sent ${formatDate(new Date(sent + 5 * 3600e3).toISOString().slice(0, 10), { day: 'numeric', month: 'short' })}` : null].filter(Boolean).join(' · ') || undefined}>
      {!report ? <div className="ui-empty">No report for this week{Date.now() > weekDue(week, rules.dueDay) ? ' — it was due and never sent.' : ' yet.'}</div> : (
        <>
          <div style={{ marginBottom: 12 }}><ReportBadge report={report} week={week} rules={rules} /></div>
          {report.status === 'changes' && report.reviewNote && <div className="ui-notice" data-tone="warning" style={{ marginBottom: 12 }}><b>{reviewer ? reviewer.name : 'The reviewer'} asked:</b> “{report.reviewNote}”</div>}
          {report.status === 'approved' && <p className="ui-muted" style={{ marginTop: 0 }}>Approved{reviewer ? ` by ${reviewer.name}` : ''}{report.reviewNote ? ` — “${report.reviewNote}”` : ''}.</p>}
          {[...qs.map((q) => [q.id, q.text]), ...extra.map((k) => [k, k])].map(([id, text]) => (
            <div key={id} className="region-answer">
              <span className="ui-field-label">{text}</span>
              <p>{report.answers?.[id] || <span className="ui-muted">—</span>}</p>
            </div>
          ))}
          <div className="region-answer">
            <span className="ui-field-label">Events held</span>
            <p>{evs.length ? evs.map((e) => `${e.title || 'Untitled'} (${formatDate(e.date, { day: 'numeric', month: 'short' })})`).join(', ') : <span className="ui-muted">None listed</span>}</p>
          </div>
          {photos.length > 0 && (
            <div className="region-answer">
              <span className="ui-field-label">Photos</span>
              <ReportPhotos region={region} week={week} photos={photos} />
            </div>
          )}
        </>
      )}
      {canReview && report?.status === 'sent' && (
        <div style={{ marginTop: 12 }}>
          <Field label="Note to the head of region" optional={!error} error={error} hint="Needed when you ask for changes.">
            <textarea className="form-textarea" rows={2} maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); setError(''); }} />
          </Field>
          <div className="ui-form-actions">
            <button type="button" className="ui-pill-btn" onClick={() => decide('changes')} disabled={busy}>Ask for changes</button>
            <button type="button" className="ui-pill-btn is-primary" onClick={() => decide('approved')} disabled={busy}><LuCheck aria-hidden="true" /> Approve</button>
          </div>
        </div>
      )}
      {mine && report?.status !== 'approved' && onEdit && (
        <div className="ui-form-actions"><button type="button" className="btn-primary" onClick={onEdit}><LuPencil aria-hidden="true" /> {report ? 'Edit' : 'Write it'}</button></div>
      )}
    </Modal>
  );
}
