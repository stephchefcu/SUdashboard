import { useEffect, useMemo, useState } from 'react';
import { LuChartNoAxesColumn } from 'react-icons/lu';
import { useSession, usePeople, useActions } from '../context/DataContext';

/**
 * A poll inside a chat message: live counts, your choice highlighted, tap an
 * option to vote (or change), tap your choice again to take the vote back.
 * Voter names show on hover. `mine`: the message is the current user's own
 * (accent bubble), so colours invert.
 */
export default function PollCard({ kind, chatId, message, mine = false }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { subscribeVotes, castVote } = useActions();
  const [votes, setVotes] = useState([]);
  const [busy, setBusy] = useState(false);
  const poll = message.poll;

  useEffect(() => {
    if (!subscribeVotes || message.pending) return undefined;
    return subscribeVotes(kind, chatId, message.id, setVotes);
  }, [kind, chatId, message.id, message.pending, subscribeVotes]);

  const myVote = votes.find((v) => v.uid === currentUser?.id)?.option;
  const counts = useMemo(() => poll.options.map((_, i) => votes.filter((v) => v.option === i)), [poll.options, votes]);
  const total = votes.length;
  const nameOf = (uid) => members.find((m) => m.id === uid)?.name || 'Member';

  const vote = async (i) => {
    if (busy || message.pending) return;
    setBusy(true);
    try { await castVote(kind, chatId, message.id, myVote === i ? null : i); } finally { setBusy(false); }
  };

  const fg = mine ? '#fff' : 'var(--text-primary)';
  return (
    <div style={{ minWidth: '220px' }}>
      <div style={{ fontWeight: 700, marginBottom: '8px', color: fg, display: 'flex', alignItems: 'center', gap: '6px' }}><LuChartNoAxesColumn aria-hidden="true" style={{ flexShrink: 0 }} /> {poll.question}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {poll.options.map((opt, i) => {
          const n = counts[i].length;
          const pct = total ? Math.round((n / total) * 100) : 0;
          const chosen = myVote === i;
          return (
            <button key={i} type="button" onClick={() => vote(i)} disabled={busy || message.pending}
              title={n ? counts[i].map((v) => nameOf(v.uid)).join(', ') : 'No votes yet'}
              aria-pressed={chosen}
              style={{
                position: 'relative', overflow: 'hidden', textAlign: 'left', cursor: 'pointer', borderRadius: 'var(--radius-md)', padding: '7px 10px',
                border: chosen ? `2px solid ${mine ? '#fff' : 'var(--accent-start)'}` : `1px solid ${mine ? 'rgba(255,255,255,0.45)' : 'var(--border-subtle)'}`,
                background: mine ? 'rgba(255,255,255,0.12)' : 'var(--bg-secondary)', color: fg, fontSize: '0.84rem',
              }}>
              <span aria-hidden style={{ position: 'absolute', inset: 0, width: `${pct}%`, background: mine ? 'rgba(255,255,255,0.22)' : 'color-mix(in srgb, var(--accent-start) 14%, transparent)' }} />
              <span style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                <span style={{ fontWeight: chosen ? 700 : 500 }}>{chosen ? '✓ ' : ''}{opt}</span>
                <span style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>{n} · {pct}%</span>
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: '0.72rem', marginTop: '6px', color: mine ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)' }}>
        {total} vote{total === 1 ? '' : 's'}{myVote != null ? ' · tap your choice again to take it back' : ''}
      </div>
    </div>
  );
}
