import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LuSend, LuX } from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { tashkentDate } from '../utils/usage';
import { canRequest, slotLabel, slotsOf, requestFormErrors, sentRequests, resultRoute } from '../utils/requests';
import { givenName } from '../utils/names';
import Modal from './Modal';
import AvailabilityPicker from './AvailabilityPicker';
import { Card, SectionTitle, Badge, Field, FormSection, Segmented, Avatar } from './ui';

// Asking someone for a meeting (offering up to three times) or to take on a
// project. A request only asks: the person asked accepts it — here or with a
// Telegram button — and the server creates the meeting / project in THEIR
// name, live or as a proposal to their manager when approval is on
// (functions/requests.js). So nobody can put work in someone else's name.

const firstName = (m) => givenName(m?.name, 'them');
const byAccount = (members, id) => members.find((m) => m && (String(m.uid || '') === String(id) || String(m.id) === String(id)));

/** "Ask for a meeting" / "Ask for a project" — a button that opens the request form for `member`. */
export function RequestButton({ member, kind = 'meeting', className = 'ui-pill-btn', children }) {
  const { currentUser } = useSession();
  const [open, setOpen] = useState(false);
  if (!canRequest(currentUser, member)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children || (kind === 'meeting' ? 'Ask for a meeting' : 'Ask for a project')}
      </button>
      {open && <RequestModal member={member} initialKind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The form: what to ask `member` for. */
export function RequestModal({ member, initialKind = 'meeting', onClose }) {
  const { sendRequest } = useActions();
  const { currentUser } = useSession();
  const { notify } = useNotify();
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [location, setLocation] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [errors, setErrors] = useState(null);
  const [sending, setSending] = useState(false);
  const today = tashkentDate(Date.now());
  const who = firstName(member);

  // Pick up to three times from when you're both free (AvailabilityPicker); tap again to un-pick.
  const sameSlot = (a, b) => a.date === b.date && a.startTime === b.startTime;
  const toggleSlot = (slot) => setSlots((list) => (list.some((x) => sameSlot(x, slot))
    ? list.filter((x) => !sameSlot(x, slot))
    : [...list, slot].slice(0, 3).sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))));
  const calendars = [member.uid || member.id, currentUser?.id].filter(Boolean).map(String);
  const submit = async (e) => {
    e.preventDefault();
    const errs = requestFormErrors({ kind, title, slots, dueDate }, today);
    setErrors(errs);
    if (errs) return;
    setSending(true);
    try {
      await sendRequest({ to: member, kind, title, note, slots, dueDate, location });
      notify(`Request sent to ${who}${member.telegramChatId ? ' — they’ll get it on Telegram too' : ''}.`, 'success');
      onClose();
    } catch (err) {
      notify(err?.message || 'Could not send the request — try again.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Ask ${member.name || who}`}
      subtitle={`${who} decides. If they accept, it’s created in their name${kind === 'project' ? ' with you on it' : ' with you invited'}.`}>
      <form onSubmit={submit} className="ui-form" noValidate>
        <Segmented label="What to ask for" value={kind} onChange={(v) => { setKind(v); setErrors(null); }}
          options={[{ value: 'meeting', label: 'A meeting' }, { value: 'project', label: 'A project' }]} />
        <FormSection>
          <Field label={kind === 'meeting' ? 'What about' : 'Project'} required error={errors?.title}>
            <input type="text" className="form-input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'meeting' ? 'e.g. Plan the spring fair budget' : 'e.g. Posters for the spring fair'} autoFocus />
          </Field>
          <Field label="A few words" optional>
            <textarea className="form-textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={kind === 'meeting' ? 'What you’d like to cover' : 'What it involves, and why them'} />
          </Field>
        </FormSection>
        {kind === 'meeting' ? (
          <FormSection title="When suits you" description={`Pick up to three times when you’re both free — ${who} chooses one.`}>
            <AvailabilityPicker people={calendars} who={who} busyText={`Faded times: ${who} or you are busy.`}
              selected={slots} onToggle={(slot) => { toggleSlot(slot); setErrors(null); }} max={3} />
            {slots.length > 0 && (
              <div className="avail-picked" role="group" aria-label="Times you picked">
                {slots.map((s) => (
                  <span key={`${s.date}${s.startTime}`} className="ui-tag">
                    {slotLabel(s)}
                    <button type="button" className="card-action-btn" style={{ width: 22, height: 22, minHeight: 0 }} aria-label={`Remove ${slotLabel(s)}`} onClick={() => toggleSlot(s)}><LuX size={12} /></button>
                  </span>
                ))}
              </div>
            )}
            {errors?.slot0 && <p className="ui-field-error" role="alert">{errors.slot0}</p>}
            <Field label="Where" optional>
              <input type="text" className="form-input" maxLength={120} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Room 204, or online" />
            </Field>
          </FormSection>
        ) : (
          <FormSection>
            <Field label="Due" optional error={errors?.dueDate}>
              <input type="date" className="form-input" min={today} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </FormSection>
        )}
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={sending}>{sending ? 'Sending…' : 'Send request'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Answer a request sent to me: pick a time and accept, or decline with a note. */
export function RequestAnswerModal({ request, onClose }) {
  const { members = [] } = usePeople();
  const { decideRequest } = useActions();
  const { notify } = useNotify();
  const [slot, setSlot] = useState(0);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const from = byAccount(members, request.from);
  const fromName = from?.name || 'A teammate';
  const slots = slotsOf(request);
  const open = request.status === 'pending';

  const answer = async (accept) => {
    setBusy(true);
    try {
      const res = await decideRequest(request.id, { accept, slot: accept && request.kind === 'meeting' ? slot : null, note: accept ? '' : note });
      if (!accept) notify(`Declined — ${firstName(from)} has been told.`, 'success');
      else if (res?.status === 'proposed') notify('Accepted — it’s gone to your manager for approval.', 'success');
      else notify(`Accepted — the ${request.kind} is on your list.`, 'success');
      onClose();
    } catch (err) {
      notify(err?.message || 'That didn’t work — try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={request.title || 'Request'}
      subtitle={`${fromName} asks you for ${request.kind === 'meeting' ? 'a meeting' : 'a project'}`}>
      <div className="ui-form">
        {request.note && <p style={{ margin: 0, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>“{request.note}”</p>}
        {request.kind === 'project' && request.dueDate && <p style={{ margin: 0 }}>Due {slotLabel({ date: request.dueDate })}</p>}
        {request.kind === 'meeting' && request.location && <p style={{ margin: 0 }}>Where: {request.location}</p>}
        {!open ? (
          <p className="ui-empty" style={{ margin: 0 }}>This request is {request.status}.</p>
        ) : declining ? (
          <>
            <Field label="Tell them why" optional>
              <textarea className="form-textarea" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I’m away that week — try Malika?" autoFocus />
            </Field>
            <div className="ui-form-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeclining(false)} disabled={busy}>Back</button>
              <button type="button" className="btn-danger" onClick={() => answer(false)} disabled={busy}>{busy ? '…' : 'Decline'}</button>
            </div>
          </>
        ) : (
          <>
            {request.kind === 'meeting' && (
              <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <legend className="form-label">Pick a time</legend>
                {slots.map((s, i) => (
                  <label key={i} className="ui-list-item" style={{ justifyContent: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                    <input type="radio" name="request-slot" checked={slot === i} onChange={() => setSlot(i)} />
                    <span>{slotLabel(s)}</span>
                  </label>
                ))}
              </fieldset>
            )}
            <p className="ui-card-subtitle" style={{ margin: 0 }}>
              Accepting creates the {request.kind} in your name with {firstName(from)} {request.kind === 'meeting' ? 'invited' : 'on it'}.
            </p>
            <div className="ui-form-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeclining(true)} disabled={busy}>Decline…</button>
              <button type="button" className="btn-primary" onClick={() => answer(true)} disabled={busy || (request.kind === 'meeting' && !slots[slot])}>
                {busy ? '…' : 'Accept'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Dashboard: the requests I've sent lately, with their answers. Nothing when there are none. */
export function SentRequests() {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { requests = [] } = useWork();
  const { cancelRequest } = useActions();
  const { notify } = useNotify();
  const list = sentRequests(requests, currentUser?.id);
  if (list.length === 0) return null;
  const cancel = async (r) => {
    try { await cancelRequest(r.id); notify('Request withdrawn.', 'success'); } catch { notify('Could not withdraw it — try again.', 'error'); }
  };
  return (
    <Card variant="quiet" role="region" aria-label="Your requests">
      <SectionTitle icon={LuSend} count={list.length}>Your requests</SectionTitle>
      {list.map((r) => {
        const to = byAccount(members, r.to);
        const route = r.status === 'accepted' ? resultRoute(r) : null;
        return (
          <div key={r.id} className="ui-row">
            <Avatar member={to} size={32} />
            <div className="ui-row-main" style={{ cursor: 'default' }}>
              <span className="ui-row-title">{r.title}</span>
              <span className="ui-row-sub">
                {r.kind === 'meeting' ? 'Meeting' : 'Project'} · {to?.name || 'a member'}
                {r.status === 'accepted' && r.chosenSlot ? ` · ${slotLabel(r.chosenSlot)}` : ''}
                {r.status === 'declined' && r.declineNote ? ` · “${r.declineNote}”` : ''}
              </span>
            </div>
            <Badge status={r.status}>{r.status === 'pending' ? 'Waiting' : r.status === 'accepted' ? 'Accepted' : 'Declined'}</Badge>
            {r.status === 'pending' && <button type="button" className="ui-pill-btn" onClick={() => cancel(r)}>Withdraw</button>}
            {route && <Link className="ui-pill-btn" to={route}>Open</Link>}
          </div>
        );
      })}
    </Card>
  );
}
