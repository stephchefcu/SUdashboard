// Secret Santa (temporary) — the public page at /santa. No app shell, no
// sign-in: anyone with the link joins with a name and a wishlist and gets a
// personal link. Admins (signed in, by claim) also see SantaAdmin below.
// Nothing here touches the dashboard. See functions/santa.js.
import { useCallback, useEffect, useState } from 'react';
import { LuGift, LuCalendar, LuMapPin, LuWallet, LuUsers, LuCopy, LuPencil } from 'react-icons/lu';
import { useSession } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { Badge } from '../components/ui';
import Modal from '../components/Modal';
import SantaAdmin from './SantaAdmin';
import WishlistFields from './WishlistFields';
import { santa, takeKey, saveKey, forgetKey, linkFor, copyText } from './santaApi';
import { dateLabel } from './santaTime';
import { Snow, Countdown } from './Festive';
import './santa.css';
import santaFace from './assets/santa-face.webp';

const EMPTY = { name: '', likes: '', dislikes: '', size: '' };

/** Someone's wishlist, read-only. */
function Wishlist({ person }) {
  const rows = [
    ['Likes', person.likes],
    ['Avoid', person.dislikes],
    ['Size', person.size],
  ].filter(([, v]) => v);
  if (!rows.length) return <p className="ui-empty">No wishlist yet — a little surprise it is.</p>;
  return (
    <dl className="santa-wishlist">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="ui-field-label">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Details({ info }) {
  const when = [dateLabel(info.date), info.time].filter(Boolean).join(', ');
  const items = [
    info.budget && [LuWallet, `Budget: ${info.budget}`],
    when && [LuCalendar, when],
    info.place && [LuMapPin, info.place],
    [LuUsers, info.count === 1 ? '1 person has joined' : `${info.count} people have joined`],
  ].filter(Boolean);
  return (
    <ul className="santa-details">
      {items.map(([Icon, text]) => <li key={text}><Icon aria-hidden="true" />{text}</li>)}
    </ul>
  );
}

function YourLink({ link }) {
  const { notify } = useNotify();
  return (
    <div className="santa-link">
      <div className="ui-field-label">Your personal link — save it</div>
      <p className="santa-muted">It’s the only way back to your page from another phone or browser. Don’t share it: it shows who you’re buying for.</p>
      <div className="santa-link-row">
        <input className="form-input" readOnly value={link} aria-label="Your personal link" onFocus={(e) => e.target.select()} />
        <button type="button" className="btn-secondary" onClick={async () => notify(await copyText(link) ? 'Link copied.' : 'Copy it from the box.', 'success')}>
          <LuCopy aria-hidden="true" /> Copy
        </button>
      </div>
    </div>
  );
}

export default function SantaPage() {
  const { currentUser, authLoading } = useSession();
  const { notify, confirm } = useNotify();
  const [key, setKey] = useState(() => takeKey());
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [justJoined, setJustJoined] = useState(false);

  useEffect(() => { document.title = 'Secret Santa'; }, []);

  const load = useCallback(async (k = key) => {
    try {
      setInfo(await santa({ op: 'info', key: k }));
      setLoadError('');
    } catch (err) {
      setLoadError(err?.message || 'Couldn’t load Secret Santa.');
    }
  }, [key]);

  useEffect(() => { load(); }, [load]);

  const join = async (e, sameNameOk = false) => {
    e?.preventDefault();
    if (!form.name.trim()) { setFormError('Please write your name.'); return; }
    setBusy(true);
    try {
      const res = await santa({ op: 'join', ...form, sameNameOk });
      saveKey(res.key);
      setKey(res.key);
      setInfo(res);
      setJustJoined(true);
      setForm(EMPTY);
      setFormError('');
    } catch (err) {
      if (err?.code === 'functions/already-exists' && !sameNameOk) {
        // Most likely they joined before and lost their link: say so before a second entry.
        setBusy(false);
        const twin = err.details?.sameName || form.name.trim();
        const again = await confirm({
          title: `${twin} has already joined`,
          message: `If that’s you, don’t join again — open the personal link you saved, or ask an organiser for a new one. If you’re someone else with the same name, join anyway (adding your surname helps the organisers tell you apart).`,
          confirmText: 'I’m someone else — join',
          cancelText: 'Go back',
        });
        if (again) join(null, true);
        return;
      }
      notify(err?.message || 'Couldn’t join — please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const update = async (patch) => {
    setBusy(true);
    try {
      setInfo(await santa({ op: 'update', key, ...patch }));
      return true;
    } catch (err) {
      notify(err?.message || 'Couldn’t save — please try again.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editing.name.trim()) { setFormError('Please write your name.'); return; }
    if (await update(editing)) { setEditing(null); setFormError(''); notify('Wishlist saved.', 'success'); }
  };

  const forget = () => { forgetKey(); setKey(''); setJustJoined(false); load(''); };

  const me = info?.me;
  const isAdmin = !authLoading && currentUser?.isAdmin === true;

  return (
    <main className="santa-page">
      <Snow />
      <header className="santa-hero">
        <div className="santa-hero-top">
          <img className="santa-face" src={santaFace} alt="" width="85" height="112" />
          <div>
            <h1 className="santa-hero-title">Secret Santa</h1>
            <p>Everyone buys one gift for someone drawn at random — and nobody knows who has them.</p>
          </div>
        </div>
        {info?.running && <Countdown date={info.date} time={info.time} />}
      </header>

      {!info && !loadError && <div className="ui-card ui-card-lg santa-muted" aria-busy="true">Loading…</div>}
      {loadError && (
        <div className="ui-card ui-card-lg">
          <p>{loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => load()}>Try again</button>
        </div>
      )}

      {info && !info.running && (
        <section className="ui-card ui-card-lg">
          <h2 className="ui-section-title is-lg">Not running right now</h2>
          <p className="santa-muted">Secret Santa isn’t open at the moment. Check back when the organisers share the link.</p>
        </section>
      )}

      {info?.running && (
        <>
          <section className="ui-card ui-card-lg"><Details info={info} /></section>

          {info.badKey && (
            <section className="ui-card ui-card-lg" role="alert">
              <h2 className="ui-section-title is-lg">This link doesn’t work any more</h2>
              <p className="santa-muted">Ask an organiser for a new one — or, if you never joined, join below.</p>
              <button type="button" className="btn-secondary" onClick={forget}>Join as someone new</button>
            </section>
          )}

          {me && info.started && (
            <section className="ui-card ui-card-lg santa-match" aria-label="Your Secret Santa match">
              <div className="ui-field-label">You’re Secret Santa for</div>
              <h2 className="ui-detail-title santa-match-name"><LuGift aria-hidden="true" /> {info.match ? info.match.name : '…'}</h2>
              {info.match ? <Wishlist person={info.match} /> : <p className="santa-muted">Your person is being drawn again — reload in a moment.</p>}
              <label className="santa-check">
                <input type="checkbox" checked={me.giftReady} disabled={busy} onChange={(e) => { const giftReady = e.target.checked; setInfo((i) => ({ ...i, me: { ...i.me, giftReady } })); update({ giftReady }).then((ok) => { if (!ok) load(); }); }} />
                <span>My gift is ready</span>
              </label>
            </section>
          )}

          {me && (
            <section className="ui-card ui-card-lg">
              <div className="santa-row-head">
                <h2 className="ui-section-title is-lg">{justJoined ? `You’re in, ${me.name}!` : `Hi, ${me.name}`}</h2>
                {!info.started && <Badge tone="success">Joined</Badge>}
              </div>
              {!info.started && <p className="santa-muted">Names will be drawn soon. Come back to this page — your person will appear here.</p>}
              <YourLink link={linkFor(key)} />
              <div className="santa-section-label">Your wishlist</div>
              <Wishlist person={me} />
              <div className="santa-actions">
                <button type="button" className="btn-secondary" onClick={() => { setEditing({ name: me.name, likes: me.likes, dislikes: me.dislikes, size: me.size }); setFormError(''); }}>
                  <LuPencil aria-hidden="true" /> Edit my wishlist
                </button>
                <button type="button" className="ui-link" onClick={forget}>Not you? Forget this device</button>
              </div>
            </section>
          )}

          {!me && (info.open ? (
            <section className="ui-card ui-card-lg">
              <h2 className="ui-section-title is-lg">Join</h2>
              {info.started && <p className="santa-muted">Names are already drawn — join now and you’ll be slotted in straight away.</p>}
              <form className="ui-form" onSubmit={join} noValidate>
                <WishlistFields value={form} onChange={setForm} error={formError} />
                <div className="santa-actions">
                  <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Joining…' : 'Join Secret Santa'}</button>
                </div>
              </form>
            </section>
          ) : (
            <section className="ui-card ui-card-lg">
              <h2 className="ui-section-title is-lg">Joining is closed</h2>
              <p className="santa-muted">Already joined? Open your personal link. Lost it? Ask an organiser for a new one.</p>
            </section>
          ))}
        </>
      )}

      {isAdmin && <SantaAdmin onChanged={() => load()} />}

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title="Edit my wishlist">
        {editing && (
          <form className="ui-form" onSubmit={saveEdit} noValidate>
            <WishlistFields value={editing} onChange={setEditing} error={formError} />
            <div className="ui-form-actions santa-actions">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>Save</button>
            </div>
          </form>
        )}
      </Modal>
    </main>
  );
}
