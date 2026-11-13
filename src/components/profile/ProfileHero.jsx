import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LuBriefcase, LuBuilding, LuMapPin, LuPencil, LuSun, LuBellOff } from 'react-icons/lu';
import { useData } from '../../context/DataContext';
import { getInitials } from '../../utils/helpers';
import { tashkentDayKey } from '../../utils/kudos';
import ThankButton from '../ThankButton';

/**
 * The profile's banner: photo, name, role, department / branch / city, and the
 * actions — Edit, Say thanks, Change password, and Telegram (link your own
 * account, or, for an admin on someone else's profile, get an invite link).
 */
export default function ProfileHero({ member, isMyProfile, canEdit, onEdit, onChangePassword }) {
  const { currentUser, connectTelegram, adminTelegramLink, saveMember } = useData();
  const [tgMsg, setTgMsg] = useState('');
  const [tgBusy, setTgBusy] = useState(false);
  // Admin-generated invite link for a member who hasn't linked Telegram.
  const [inviteLink, setInviteLink] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteErr, setInviteErr] = useState('');

  const handleConnectTelegram = async () => {
    setTgMsg('');
    setTgBusy(true);
    try {
      const url = await connectTelegram();
      window.open(url, '_blank', 'noopener');
      setTgMsg('Opening Telegram… tap START in the chat to finish linking.');
    } catch (err) {
      setTgMsg(err.message || 'Could not start Telegram linking.');
    } finally {
      setTgBusy(false);
    }
  };

  // Generate a Telegram invite link for THIS member so an admin can send it to
  // them directly (the union's Telegram group, a DM, wherever they actually
  // are). Members who never sign in can't generate one themselves, which is
  // exactly why they never get notifications and never come back.
  const handleGenerateInvite = async () => {
    setInviteErr('');
    setInviteBusy(true);
    try {
      const { url } = await adminTelegramLink(member.id);
      setInviteLink(url);
      try { await navigator.clipboard.writeText(url); } catch { /* clipboard blocked — the link is shown below anyway */ }
    } catch (err) {
      setInviteErr(err?.message || 'Could not generate a Telegram link.');
    } finally {
      setInviteBusy(false);
    }
  };

  return (
    <div style={{
      position: 'relative',
      borderRadius: 'var(--radius-xl)',
      overflow: 'hidden',
      background: 'linear-gradient(135deg, #9c1b2f 0%, #63101e 50%, #1e293b 100%)',
      border: '1px solid var(--border-subtle)',
      boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
      marginBottom: '28px',
      padding: '36px 32px'
    }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '24px', position: 'relative', zIndex: 2 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px' }}>
          {/* Avatar */}
          <div style={{
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            border: '4px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
            background: 'var(--accent-start)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: '2.5rem',
            overflow: 'hidden',
            flexShrink: 0
          }}>
            {member.avatar ? (
              <img src={member.avatar} alt={member.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              getInitials(member.name)
            )}
          </div>

          {/* Name, role, where */}
          <div>
            <h1 style={{ fontSize: '2.4rem', fontWeight: 800, color: '#ffffff', margin: 0, letterSpacing: '-0.5px' }}>
              {member.name}
            </h1>
            {member.role && (
              <div style={{ fontSize: '1.15rem', color: '#fca5a5', fontWeight: 600, marginTop: '6px' }}>
                {member.role}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '12px', fontSize: '0.88rem', color: 'rgba(255, 255, 255, 0.85)' }}>
              {member.department && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <LuBriefcase style={{ color: '#fca5a5' }} />
                  <Link to={`/app/departments/${encodeURIComponent(member.department)}`} style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>{member.department} Department</Link>
                </span>
              )}
              {member.branch && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <LuBuilding style={{ color: '#fca5a5' }} /> {member.branch}
                </span>
              )}
              {member.city && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <LuMapPin style={{ color: '#fca5a5' }} /> {member.city}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          {canEdit && (
            <button type="button" onClick={onEdit} className="ui-hero-btn is-light">
              <LuPencil /> Edit profile
            </button>
          )}
          {!isMyProfile && (
            <ThankButton member={member} kind="general" itemId={tashkentDayKey()} label="🙏 Say thanks" />
          )}
          {isMyProfile && (
            <button type="button" onClick={onChangePassword} className="ui-hero-btn">
              Change password
            </button>
          )}
          {isMyProfile && (
            <button type="button" onClick={handleConnectTelegram} disabled={tgBusy} title="Receive Student Union notifications on Telegram"
              className={`ui-hero-btn is-telegram${member.telegramChatId ? ' is-on' : ''}`}>
              {member.telegramChatId ? '✓ Telegram connected' : (tgBusy ? 'Connecting…' : 'Connect Telegram')}
            </button>
          )}
          {/* The 8:00 morning message (functions/morningBrief.js); missing = on. */}
          {isMyProfile && member.telegramChatId && (
            <button
              type="button"
              onClick={() => saveMember({ ...member, morningBrief: member.morningBrief === false })}
              aria-pressed={member.morningBrief !== false}
              title="A short Telegram message at 8:00 with what's due and on today — only when there is something"
              className="ui-hero-btn"
            >
              {member.morningBrief === false ? <><LuBellOff aria-hidden="true" /> Morning message: off</> : <><LuSun aria-hidden="true" /> Morning message: on</>}
            </button>
          )}
          {/* Admin viewing someone else who isn't reachable on Telegram yet.
              They can't link themselves without signing in — so hand them a link. */}
          {!isMyProfile && currentUser?.isAdmin && !member.telegramChatId && (
            <button type="button" onClick={handleGenerateInvite} disabled={inviteBusy} title="Generate a Telegram link to send this member directly" className="ui-hero-btn is-telegram">
              {inviteBusy ? 'Generating…' : 'Get Telegram invite link'}
            </button>
          )}
          {!isMyProfile && currentUser?.isAdmin && member.telegramChatId && (
            <span className="ui-hero-btn is-telegram is-on">
              ✓ Telegram connected
            </span>
          )}
        </div>
        {isMyProfile && tgMsg && (
          <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#ffffff', background: 'rgba(0,0,0,0.18)', padding: '8px 12px', borderRadius: 'var(--radius-md)', display: 'inline-block' }}>
            {tgMsg}
          </div>
        )}
        {!isMyProfile && inviteErr && (
          <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#ffffff', background: 'rgba(0,0,0,0.28)', padding: '8px 12px', borderRadius: 'var(--radius-md)', display: 'inline-block' }}>
            {inviteErr}
          </div>
        )}
        {!isMyProfile && inviteLink && (
          <div style={{ marginTop: '10px', fontSize: '0.8rem', color: '#ffffff', background: 'rgba(0,0,0,0.28)', padding: '10px 12px', borderRadius: 'var(--radius-md)', maxWidth: '520px' }}>
            <div style={{ fontWeight: 700, marginBottom: '4px' }}>Copied — send this to {member.name?.split(' ')[0] || 'them'} (valid 7 days, single use):</div>
            <code style={{ wordBreak: 'break-all', fontSize: '0.75rem', opacity: 0.95 }}>{inviteLink}</code>
            <div style={{ marginTop: '6px', opacity: 0.8 }}>They tap it and press <strong>Start</strong> — no sign-in needed. Make sure it goes to the right person.</div>
          </div>
        )}
      </div>
    </div>
  );
}
