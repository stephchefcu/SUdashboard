import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  LuChevronRight,
  LuGraduationCap,
  LuUser,
  LuBriefcase,
  LuLink,
  LuMapPin,
  LuPencil,
  LuX,
  LuCheck,
  LuMessageSquare,
  LuBuilding,
  LuShare2,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { findMemberByRef } from '../utils/permissions';
import { buildTree, descendantsOf } from '../utils/orgChart';
import { getInitials, formatDate, toList, compressImage, getMissingFields, isValidEmail, clickable, safeUrl, socialLink } from '../utils/helpers';
import TagInput from '../components/TagInput';
import ThankButton from '../components/ThankButton';
import KudosList from '../components/KudosList';
import { receivedBy, tashkentDayKey } from '../utils/kudos';
import { memberStats } from '../utils/memberStats';
import { yearsLabel } from '../utils/anniversaries';

export default function MemberProfile() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { members = [], activeMembers = [], kudos = [], events = [], projects = [], meetings = [], subscribeMyTasks, currentUser, saveMember, settings, departments = [], changePassword, checkPasswordPolicy, getMinPasswordLength, changeMemberEmail, connectTelegram, adminTelegramLink } = useData();
  const [tgMsg, setTgMsg] = useState('');
  const [tgBusy, setTgBusy] = useState(false);
  // Admin-generated invite link for a member who hasn't linked Telegram.
  const [inviteLink, setInviteLink] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteErr, setInviteErr] = useState('');

  // Admin-only email change (email is the Auth sign-in identity, changed via a
  // Cloud Function that updates Auth + the member doc together).
  const [emailEdit, setEmailEdit] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState('');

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

  const handleChangeEmail = async () => {
    setEmailMsg('');
    const clean = (newEmail || '').trim();
    if (!isValidEmail(clean)) { setEmailMsg('Please enter a valid email address.'); return; }
    setEmailBusy(true);
    try {
      await changeMemberEmail(member.id, clean);
      setEditForm((prev) => ({ ...prev, email: clean }));
      setEmailEdit(false);
      setEmailMsg('Sign-in email updated.');
    } catch (err) {
      setEmailMsg(err?.message || 'Could not change the email.');
    } finally {
      setEmailBusy(false);
    }
  };

  const isMyProfile = !memberId || memberId === 'profile' || memberId === 'me' || memberId === currentUser?.id || memberId === currentUser?.uid;

  // Breadcrumb source. Every link into a profile passes `state.from` describing
  // where the user came from, so the crumb reflects the real entry point rather
  // than always saying "Team Directory". Fall back sensibly when opened directly.
  const backTo = location.state?.from || (isMyProfile
    ? { label: 'Overview', path: '/app' }
    : { label: 'Team Directory', path: '/app/team' });

  const member = useMemo(() => {
    if (isMyProfile) {
      if (!currentUser) return null;
      // currentUser.id is already the doc DataContext resolved for this account
      // (findOwnMember). Re-matching here by email/username — both
      // self-editable — could land on someone else's doc.
      return members.find((m) => m && m.id === currentUser.id) || currentUser;
    }
    // Unknown ids fall through to the "member not found" screen — never to a
    // fabricated placeholder profile.
    return findMemberByRef(members, memberId) || null;
  }, [members, memberId, isMyProfile, currentUser]);

  // Their tasks (collection group, assignedTo == uid) for "By the numbers".
  const [memberTasks, setMemberTasks] = useState([]);
  const memberDocId = member?.id;
  useEffect(() => {
    if (!memberDocId || !subscribeMyTasks) return undefined;
    return subscribeMyTasks(memberDocId, setMemberTasks);
  }, [memberDocId, subscribeMyTasks]);
  const stats = useMemo(
    () => (member ? memberStats(member, { events, projects, meetings, kudos, tasks: memberTasks }) : null),
    [member, events, projects, meetings, kudos, memberTasks],
  );

  const canEdit = isMyProfile || currentUser?.isAdmin;

  // Dynamically extract unique departments, cities, and branches from existing info in DB (members, departments, settings)
  const availableDepartments = useMemo(() => {
    const fromSettings = settings?.registration?.departments || settings?.departments || [];
    const fromDepts = departments.map(d => d && (d.name || d.title)).filter(Boolean);
    const fromMembers = members.map(m => m && m.department).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromDepts, ...fromMembers])).filter(Boolean);
    return combined.length > 0 ? combined : ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General'];
  }, [settings, departments, members]);

  const availableCities = useMemo(() => {
    const fromSettings = settings?.registration?.cities || settings?.cities || [];
    const fromMembers = members.map(m => m && m.city).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromMembers])).filter(Boolean);
    return combined.length > 0 ? combined : ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'];
  }, [settings, members]);

  const availableBranches = useMemo(() => {
    const fromSettings = settings?.registration?.branches || settings?.branches || [];
    const fromMembers = members.map(m => m && m.branch).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromMembers])).filter(Boolean);
    return combined.length > 0 ? combined : ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'];
  }, [settings, members]);

  // Edit State (Matching exact registration structure)
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  // The member as the edit form first saw it — the base for a field-level save
  // (see SaveOptions in DataContext), so changes made elsewhere while the form
  // is open (e.g. a Telegram link) aren't overwritten.
  const [editBase, setEditBase] = useState(null);
  const [managerSearch, setManagerSearch] = useState('');
  const [showManagerDropdown, setShowManagerDropdown] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  // Profile-save feedback state
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Change-password modal state
  const [showPwModal, setShowPwModal] = useState(false);
  // Live minimum from the server policy, for the field hint. Null => omit it
  // rather than print a number that might contradict what Firebase enforces.
  const [minPwLength, setMinPwLength] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMinPasswordLength?.().then((n) => { if (!cancelled) setMinPwLength(n); });
    return () => { cancelled = true; };
  }, [getMinPasswordLength]);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [pwDone, setPwDone] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    // Validated against the live server policy (fails open — the server still
    // enforces and its rejection is translated in changeAccountPassword).
    const pwPolicyError = await checkPasswordPolicy?.(pwForm.next);
    if (pwPolicyError) {
      setPwError(pwPolicyError);
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await changePassword(pwForm.current, pwForm.next);
      setPwDone(true);
      setPwForm({ current: '', next: '', confirm: '' });
      setTimeout(() => { setShowPwModal(false); setPwDone(false); }, 1500);
    } catch (err) {
      setPwError(err.message || 'Failed to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleOpenEdit = () => {
    // Always extract latest info directly from db — by exact id only, so the
    // form can never be filled from (and saved over) a different member's doc.
    const dbMember = members.find((m) => m && m.id === member.id) || member;
    setEditBase(dbMember);

    setEditForm({
      name: dbMember.name || '',
      username: dbMember.username || '',
      email: dbMember.email || '',
      telegram: dbMember.telegram || '',
      phone: dbMember.phone || '',
      birthDate: dbMember.birthDate || '',
      department: dbMember.department || availableDepartments[0] || 'General',
      role: dbMember.role || '',
      reportsTo: dbMember.reportsTo || null,
      city: dbMember.city || availableCities[0] || 'Tashkent',
      branch: dbMember.branch || availableBranches[0] || 'Main Campus',
      currentSchool: dbMember.currentSchool || '',
      dreamUniversity: dbMember.dreamUniversity || '',
      major: dbMember.major || dbMember.faculty || '',
      skills: Array.isArray(dbMember.skills)
        ? dbMember.skills
        : (dbMember.skills ? String(dbMember.skills).split(',').map(s => s.trim()).filter(Boolean) : []),
      interests: Array.isArray(dbMember.interests)
        ? dbMember.interests
        : (dbMember.interests ? String(dbMember.interests).split(',').map(s => s.trim()).filter(Boolean) : []),
      avatar: dbMember.avatar || '',
      socialLinkedin: dbMember.socialLinks?.linkedin || dbMember.linkedin || '',
      socialInstagram: dbMember.socialLinks?.instagram || dbMember.instagram || ''
    });
    setAvatarError('');
    setSaveError('');
    setEmailEdit(false);
    setEmailMsg('');
    setIsEditing(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again after an error retries
    if (!file) return;
    setAvatarError('');
    try {
      const compressed = await compressImage(file, 400, 0.7);
      setEditForm(prev => ({ ...prev, avatar: compressed }));
    } catch (err) {
      console.error('Image compression error:', err);
      setAvatarError(err?.message || 'Could not use this photo. Please try a different one.');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();

    // Mandatory fields must stay filled on edit, exactly like registration —
    // don't let a member clear a required field and still save. Validated here
    // (not just via native `required`) so the tag-input fields, selects and
    // avatar are covered too.
    // Email is intentionally omitted — it's the read-only sign-in address, so
    // validating (and potentially blocking on) a value the user can't edit would
    // trap anyone whose stored email is legacy/malformed.
    // Same essentials as registration — everything else is optional, so a
    // member who joined with the short form can still save a partial profile.
    const missing = getMissingFields(editForm, [
      { key: 'name', label: 'Full Name' },
      { key: 'username', label: 'Username' },
      { key: 'telegram', label: 'Telegram' },
      { key: 'department', label: 'Department' },
    ]);

    if (missing.length > 0) {
      setSaveError(`Please fill in: ${missing.join(', ')}.`);
      return;
    }

    const skillsArray = editForm.skills;
    const interestsArray = editForm.interests;

    const updatedMember = {
      ...member,
      ...editForm,
      id: member.id,
      faculty: editForm.major, // Keep synchronized
      skills: skillsArray,
      interests: interestsArray,
      socialLinks: {
        linkedin: socialLink('linkedin', editForm.socialLinkedin),
        instagram: socialLink('instagram', editForm.socialInstagram)
      }
    };
    // Form-only keys — the links are stored under socialLinks.
    delete updatedMember.socialLinkedin;
    delete updatedMember.socialInstagram;

    // reportsTo (who approves this member's proposals) is admin-managed org
    // structure — the rules reject a non-admin write that touches it. Preserve
    // the stored value byte-for-byte (including its absence) so a self-edit
    // never trips that rule.
    if (!currentUser?.isAdmin) {
      delete updatedMember.reportsTo;
      if (member && Object.prototype.hasOwnProperty.call(member, 'reportsTo')) {
        updatedMember.reportsTo = member.reportsTo;
      }
    }

    setSaveError('');
    setSavingProfile(true);
    try {
      if (saveMember) {
        await saveMember(updatedMember, editBase ? { base: editBase } : undefined);
      }
      setIsEditing(false);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2600);
    } catch (err) {
      console.error('Failed to save profile:', err);
      setSaveError(err.message || 'Failed to save changes. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  // Archived (former) members (absent from activeMembers) don't appear in
  // anyone's reporting line, and can't be picked as a manager — an archived
  // member can't approve anything.
  const reportsTo = useMemo(() => {
    if (!member || !member.reportsTo) return null;
    return activeMembers.find((m) => m.id === member.reportsTo) || null;
  }, [activeMembers, member]);

  const directReports = useMemo(() => {
    if (!member) return [];
    return activeMembers.filter((m) => m.reportsTo === member.id);
  }, [activeMembers, member]);

  // Manager candidates: never the member themselves or anyone below them —
  // either would make a reporting loop that breaks the org chart and routes
  // their proposals back down to their own reports. Same guard as Team's form.
  const managerCandidates = useMemo(() => {
    if (!member) return activeMembers;
    const excluded = descendantsOf(buildTree(members).childrenOf, member.id);
    excluded.add(member.id);
    return activeMembers.filter((m) => !excluded.has(m.id));
  }, [activeMembers, members, member]);

  const filteredManagers = useMemo(() => {
    if (!managerSearch.trim()) return managerCandidates;
    const q = managerSearch.toLowerCase();
    return managerCandidates.filter(m => 
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.role && m.role.toLowerCase().includes(q)) ||
      (m.department && m.department.toLowerCase().includes(q))
    );
  }, [managerCandidates, managerSearch]);

  const selectedManager = useMemo(() => {
    if (!editForm.reportsTo) return null;
    return members.find(m => m.id === editForm.reportsTo) || null;
  }, [members, editForm.reportsTo]);

  if (!member) {
    return (
      <div className="empty-state" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
        <h3>Member not found</h3>
        <p style={{ color: 'var(--text-secondary)' }}>The member profile you are looking for does not exist or was removed.</p>
        <button className="btn-primary" onClick={() => navigate('/app/team')} style={{ marginTop: '16px' }}>
          Back to Team Directory
        </button>
      </div>
    );
  }

  // Only what the member actually entered — never placeholder skills.
  const skillsList = toList(member.skills);
  const interestsList = toList(member.interests);

  return (
    <div className="profile-page" style={{ paddingBottom: '40px' }}>
      {/* Breadcrumb Header */}
      <div className="profile-breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
        <Link to={backTo.path} style={{ color: 'var(--text-secondary)', textDecoration: 'none', transition: 'color 0.2s' }} className="hover-accent">
          {backTo.label}
        </Link>
        <LuChevronRight style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }} />
        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{member.name}</span>
      </div>

      {/* Hero Banner Section */}
      <div style={{
        position: 'relative',
        borderRadius: '20px',
        overflow: 'hidden',
        background: 'linear-gradient(135deg, #9c1b2f 0%, #63101e 50%, #1e293b 100%)',
        border: '1px solid var(--border-subtle)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
        marginBottom: '28px',
        padding: '36px 32px'
      }}>
        {/* Hero Content Box */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '24px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px' }}>
            {/* Avatar */}
            <div style={{
              width: '120px',
              height: '120px',
              borderRadius: '50%',
              border: '4px solid rgba(255, 255, 255, 0.2)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
              background: '#9c1b2f',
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

            {/* Basic Info */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                {/* NAME IS WHITE AS REQUESTED */}
                <h1 style={{ fontSize: '2.4rem', fontWeight: 800, color: '#ffffff', margin: 0, letterSpacing: '-0.5px' }}>
                  {member.name}
                </h1>
              </div>
              
              {/* Union Title / Role */}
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

          {/* Action Buttons (Only Edit Profile - Send Email Removed) */}
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            {canEdit && (
              <button
                onClick={handleOpenEdit}
                className="btn-primary"
                style={{ /* theme-allow: white button on the fixed dark-gradient profile hero */ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', borderRadius: '12px', background: '#ffffff', color: '#9c1b2f', border: 'none', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2)' }}
              >
                <LuPencil /> Edit Profile
              </button>
            )}
            {!isMyProfile && (
              <ThankButton member={member} kind="general" itemId={tashkentDayKey()} label="🙏 Say thanks" />
            )}
            {isMyProfile && (
              <button
                onClick={() => { setShowPwModal(true); setPwError(''); setPwDone(false); }}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px', borderRadius: '12px', background: 'rgba(255,255,255,0.15)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.4)', fontWeight: 700, cursor: 'pointer' }}
              >
                Change Password
              </button>
            )}
            {isMyProfile && (
              <button
                onClick={handleConnectTelegram}
                disabled={tgBusy}
                title="Receive Student Union notifications on Telegram"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px', borderRadius: '12px', background: member.telegramChatId ? '#229ED9' : 'rgba(34,158,217,0.14)', color: '#ffffff', border: '1.5px solid #229ED9', fontWeight: 700, cursor: tgBusy ? 'not-allowed' : 'pointer' }}
              >
                {member.telegramChatId ? '✓ Telegram Connected' : (tgBusy ? 'Connecting…' : 'Connect Telegram')}
              </button>
            )}
            {/* Admin viewing someone else who isn't reachable on Telegram yet.
                They can't link themselves without signing in — so hand them a link. */}
            {!isMyProfile && currentUser?.isAdmin && !member.telegramChatId && (
              <button
                onClick={handleGenerateInvite}
                disabled={inviteBusy}
                title="Generate a Telegram link to send this member directly"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px', borderRadius: '12px', background: 'rgba(34,158,217,0.14)', color: '#ffffff', border: '1.5px solid #229ED9', fontWeight: 700, cursor: inviteBusy ? 'not-allowed' : 'pointer' }}
              >
                {inviteBusy ? 'Generating…' : 'Get Telegram invite link'}
              </button>
            )}
            {!isMyProfile && currentUser?.isAdmin && member.telegramChatId && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px', borderRadius: '12px', background: 'rgba(34,158,217,0.9)', color: '#ffffff', border: '1.5px solid #229ED9', fontWeight: 700 }}>
                ✓ Telegram Connected
              </span>
            )}
          </div>
          {isMyProfile && tgMsg && (
            <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#ffffff', background: 'rgba(0,0,0,0.18)', padding: '8px 12px', borderRadius: '8px', display: 'inline-block' }}>
              {tgMsg}
            </div>
          )}
          {!isMyProfile && inviteErr && (
            <div style={{ marginTop: '10px', fontSize: '0.82rem', color: '#ffffff', background: 'rgba(0,0,0,0.28)', padding: '8px 12px', borderRadius: '8px', display: 'inline-block' }}>
              {inviteErr}
            </div>
          )}
          {!isMyProfile && inviteLink && (
            <div style={{ marginTop: '10px', fontSize: '0.8rem', color: '#ffffff', background: 'rgba(0,0,0,0.28)', padding: '10px 12px', borderRadius: '8px', maxWidth: '520px' }}>
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>Copied — send this to {member.name?.split(' ')[0] || 'them'} (valid 7 days, single use):</div>
              <code style={{ wordBreak: 'break-all', fontSize: '0.75rem', opacity: 0.95 }}>{inviteLink}</code>
              <div style={{ marginTop: '6px', opacity: 0.8 }}>They tap it and press <strong>Start</strong> — no sign-in needed. Make sure it goes to the right person.</div>
            </div>
          )}
        </div>
      </div>

      {/* Database Information Grid (All DB Info Displayed - 3 Equal Boxes in 1 Row) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px', alignItems: 'stretch' }}>
        
        {/* Card 1: Identity & Contact */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px', height: '100%' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuUser style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 1. Identity &amp; Contact
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Full Name</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.name || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Telegram</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.telegram ? `@${String(member.telegram).replace('@', '')}` : '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Email Address</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', wordBreak: 'break-all' }}>{member.email || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Phone Number</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.phone || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Birth Date</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.birthDate ? formatDate(member.birthDate) : '—'}</div>
            </div>
          </div>

          {/* Social Links & Contact */}
          {(member.telegram || member.socialLinks?.linkedin || member.linkedin || member.socialLinks?.instagram || member.instagram) && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: '10px', marginTop: 'auto' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Social &amp; Contact Links</div>
              {member.telegram && (
                <a href={`https://t.me/${String(member.telegram).replace('@', '')}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-start)', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <LuMessageSquare style={{ color: '#0088cc', fontSize: '1.1rem' }} /> @{String(member.telegram).replace('@', '')}
                </a>
              )}
              {(member.socialLinks?.linkedin || member.linkedin) && (
                <a href={safeUrl(socialLink('linkedin', member.socialLinks?.linkedin || member.linkedin))} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-start)', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px', wordBreak: 'break-all' }}>
                  <LuLink style={{ color: '#0a66c2', fontSize: '1.1rem' }} /> LinkedIn Profile
                </a>
              )}
              {(member.socialLinks?.instagram || member.instagram) && (
                <a href={safeUrl(socialLink('instagram', member.socialLinks?.instagram || member.instagram))} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-start)', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px', wordBreak: 'break-all' }}>
                  <LuShare2 style={{ color: '#e1306c', fontSize: '1.1rem' }} /> Instagram Profile
                </a>
              )}
            </div>
          )}
        </div>

        {/* Card 2: Union Assignment & Location */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px', height: '100%' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuBuilding style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 2. Union Assignment &amp; Location
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Department</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.department || 'General'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Union Title / Role</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.role || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>City</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.city || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Branch / Campus</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.branch || '—'}</div>
            </div>
          </div>

          {/* Reporting Structure */}
          {(reportsTo || directReports.length > 0) && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginTop: 'auto' }}>
              {reportsTo && (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                    Reports To (Manager / Lead)
                  </div>
                  <div
                    {...clickable(() => navigate(`/app/profile/${reportsTo.id}`, { state: { from: { label: member.name, path: location.pathname } } }))}
                    aria-label={`View ${reportsTo.name}'s profile`}
                    className="hover-card-bg"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#9c1b2f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem', flexShrink: 0 }}>
                      {reportsTo.avatar ? <img src={reportsTo.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(reportsTo.name)}
                    </div>
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{reportsTo.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{reportsTo.role}</div>
                    </div>
                  </div>
                </div>
              )}

              {directReports.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                    Direct Reports ({directReports.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {directReports.map((dr) => (
                      <div
                        key={dr.id}
                        {...clickable(() => navigate(`/app/profile/${dr.id}`, { state: { from: { label: member.name, path: location.pathname } } }))}
                        aria-label={`View ${dr.name}'s profile`}
                        className="hover-card-bg"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '8px 12px',
                          borderRadius: '10px',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#1e293b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: '0.7rem', flexShrink: 0 }}>
                          {dr.avatar ? <img src={dr.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(dr.name)}
                        </div>
                        <div style={{ overflow: 'hidden', flex: 1 }}>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{dr.name}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dr.role}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 3: Academic & Personal Background */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px', height: '100%' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuGraduationCap style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 3. Academic &amp; Personal Background
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Current School / College</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.currentSchool || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Dream University / Ambition</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.dreamUniversity || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Major / Faculty</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.major || member.faculty || '—'}</div>
            </div>
          </div>

          {/* Interests Pills */}
          {interestsList.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Interests &amp; Hobbies</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {interestsList.map((interest, idx) => (
                  <span key={idx} style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', padding: '5px 12px', borderRadius: '16px', fontSize: '0.8rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Skills & Competencies */}
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: 'auto' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Skills &amp; Competencies</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {skillsList.length === 0 && (
                canEdit ? (
                  <button type="button" onClick={handleOpenEdit} className="btn-secondary" style={{ fontSize: '0.82rem' }}>
                    <LuPencil /> Add skills
                  </button>
                ) : (
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No skills added yet.</span>
                )
              )}
              {skillsList.map((skill) => (
                <span
                  key={skill}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    background: 'rgba(156, 27, 47, 0.1)',
                    color: 'var(--accent-start)',
                    border: '1px solid rgba(156, 27, 47, 0.2)',
                    fontSize: '0.82rem',
                    fontWeight: 700
                  }}
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        </div>

      </div>

      {/* By the numbers */}
      {stats && (
        <div style={{ marginTop: '24px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1.05rem', fontWeight: 750, color: 'var(--text-primary)' }}>📊 By the numbers</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
            {[
              ['Events attended', stats.eventsAttended],
              ['Projects', stats.projects, stats.projectsFinished ? `${stats.projectsFinished} finished` : ''],
              ['Tasks done', stats.tasksDone],
              ['Meetings', stats.meetings],
              ['Thanks received', stats.thanks],
              ['In the SU', stats.yearsInSu == null ? '—' : stats.yearsInSu < 1 ? '< 1 year' : yearsLabel(stats.yearsInSu)],
            ].map(([label, value, hint]) => (
              <div key={label} style={{ background: 'var(--bg-tertiary)', borderRadius: '12px', padding: '12px 14px' }}>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>{value}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>{label}{hint ? ` · ${hint}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Thanks received (kudos) */}
      {(() => {
        const received = receivedBy(kudos, member.id);
        return (
          <div style={{ marginTop: '24px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px' }}>
            <h3 style={{ margin: '0 0 14px', fontSize: '1.05rem', fontWeight: 750, color: 'var(--text-primary)' }}>
              🙏 Thanks received {received.length > 0 && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>({received.length})</span>}
            </h3>
            <KudosList items={received} members={members} max={30} viewerId={currentUser?.id}
              empty={isMyProfile ? 'No thanks yet — they appear here when teammates thank you for your work.' : 'No thanks yet. Be the first — use “Say thanks” above.'} />
          </div>
        );
      })()}

      {/* Edit Profile Modal (Exactly as in Registration Form) */}
      {isEditing && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '1080px',
            maxHeight: '92vh',
            overflowY: 'auto',
            background: 'var(--bg-card)',
            borderRadius: '24px',
            padding: '36px',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
            color: 'var(--text-primary)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '18px' }}>
              <div>
                <h2 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
                  Edit Member Profile
                </h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', margin: '4px 0 0 0' }}>
                  Update official Student Union database information
                </p>
              </div>
              <button
                onClick={() => setIsEditing(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.6rem', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <LuX />
              </button>
            </div>

            {/* noValidate: handleSaveProfile checks the required fields itself and
                shows what's missing next to Save. The browser's own bubbles appear
                on a field that may be scrolled far out of view, so a blocked save
                looked like a Save button that did nothing. */}
            <form onSubmit={handleSaveProfile} noValidate>
              
              {/* 4 Sections Exactly Like Registration */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '32px' }}>
                
                {/* SECTION 1: IDENTITY & CONTACT */}
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '20px', padding: '32px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    1. Identity &amp; Contact
                  </h3>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Full Name *</label>
                      <input
                        required
                        type="text"
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Username *</label>
                      <input
                        required
                        type="text"
                        value={editForm.username}
                        onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Email Address</label>
                      {currentUser?.isAdmin && emailEdit ? (
                        <>
                          <input
                            type="email"
                            value={newEmail}
                            onChange={(e) => setNewEmail(e.target.value)}
                            placeholder="new.email@example.com"
                            className="form-input"
                            style={{ margin: 0 }}
                            autoFocus
                          />
                          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                            <button
                              type="button"
                              onClick={handleChangeEmail}
                              disabled={emailBusy}
                              style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#9c1b2f', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: emailBusy ? 'not-allowed' : 'pointer' }}
                            >
                              {emailBusy ? 'Saving…' : 'Save email'}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEmailEdit(false); setEmailMsg(''); }}
                              disabled={emailBusy}
                              style={{ padding: '7px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                          </div>
                        </>
                      ) : (
                        <input
                          type="email"
                          value={editForm.email}
                          readOnly
                          title="Sign-in email"
                          className="form-input"
                          style={{ margin: 0, background: 'var(--bg-tertiary)', color: 'var(--text-muted)', cursor: 'not-allowed' }}
                        />
                      )}
                      {emailMsg && (
                        <span style={{ fontSize: '0.72rem', color: emailMsg.includes('updated') ? '#16a34a' : '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{emailMsg}</span>
                      )}
                      {currentUser?.isAdmin && !emailEdit ? (
                        <button
                          type="button"
                          onClick={() => { setNewEmail(editForm.email || ''); setEmailMsg(''); setEmailEdit(true); }}
                          style={{ background: 'none', border: 'none', padding: 0, marginTop: '4px', color: '#9c1b2f', fontWeight: 600, fontSize: '0.72rem', cursor: 'pointer' }}
                        >
                          Change sign-in email
                        </button>
                      ) : (!currentUser?.isAdmin && (
                        <span style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '4px', display: 'block' }}>
                          Sign-in email — contact an admin to change it.
                        </span>
                      ))}
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Telegram *</label>
                      <input
                        type="text"
                        placeholder="@username"
                        value={editForm.telegram}
                        onChange={(e) => setEditForm({ ...editForm, telegram: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Phone Number <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <input
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Birth Date <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <input
                        type="date"
                        value={editForm.birthDate}
                        onChange={(e) => setEditForm({ ...editForm, birthDate: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: UNION ASSIGNMENT & LOCATION */}
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '20px', padding: '32px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    2. Union Assignment &amp; Location
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Department *</label>
                      <select
                        required
                        value={editForm.department}
                        onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {Array.from(new Set([editForm.department, ...availableDepartments].filter(Boolean))).map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Union Title / Role <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <input
                        type="text"
                        value={editForm.role}
                        onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                        className="form-input"
                        style={{ margin: 0, ...(currentUser?.isAdmin ? {} : { background: 'var(--bg-secondary)', cursor: 'not-allowed' }) }}
                        disabled={!currentUser?.isAdmin}
                        title={currentUser?.isAdmin ? undefined : 'Only an admin can change your role'}
                      />
                      {!currentUser?.isAdmin && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                          Set by an administrator.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Reports To Searchable Dropdown (admin-only: it decides who
                      approves this member's proposals, so members can't pick
                      their own manager — mirrors the firestore.rules block) */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      Reports To (Manager / Lead)
                    </label>
                    {!currentUser?.isAdmin ? (
                      <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {selectedManager ? selectedManager.name : 'None / Executive Leadership'}
                        </div>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                          Set by an administrator.
                        </span>
                      </div>
                    ) : selectedManager ? (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '12px',
                        width: '100%'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: '#9c1b2f',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: '0.9rem'
                          }}>
                            {selectedManager.name ? selectedManager.name.charAt(0).toUpperCase() : 'M'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{selectedManager.name}</div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{selectedManager.role || 'Member'} • {selectedManager.department || 'General'}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditForm({ ...editForm, reportsTo: null })}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#9c1b2f',
                            cursor: 'pointer',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            padding: '6px 12px',
                            borderRadius: '6px',
                            textDecoration: 'underline'
                          }}
                        >
                          Change / Clear
                        </button>
                      </div>
                    ) : (
                      <div style={{ position: 'relative' }}>
                        <input
                          type="text"
                          placeholder="🔍 Search people by name, role, or department... (Leave blank if None)"
                          value={managerSearch}
                          onChange={(e) => { setManagerSearch(e.target.value); setShowManagerDropdown(true); }}
                          onFocus={() => setShowManagerDropdown(true)}
                          onBlur={() => setTimeout(() => setShowManagerDropdown(false), 250)}
                          className="form-input"
                          style={{ margin: 0, width: '100%', paddingLeft: '14px', background: 'var(--bg-input)' }}
                        />
                        {showManagerDropdown && (
                          <div style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '12px',
                            boxShadow: '0 12px 30px rgba(0,0,0,0.12)',
                            zIndex: 100,
                            maxHeight: '240px',
                            overflowY: 'auto',
                            marginTop: '6px'
                          }}>
                            <div
                              onClick={() => {
                                setEditForm({ ...editForm, reportsTo: null });
                                setShowManagerDropdown(false);
                                setManagerSearch('');
                              }}
                              style={{
                                padding: '12px 16px',
                                cursor: 'pointer',
                                borderBottom: '1px solid var(--border-subtle)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                background: 'var(--bg-secondary)',
                                color: 'var(--accent-start)',
                                fontWeight: 700,
                                fontSize: '0.84rem'
                              }}
                            >
                              <span>🏢 None / Executive Leadership (Report directly to Board)</span>
                            </div>
                            {filteredManagers.map(m => (
                              <div
                                key={m.id}
                                onClick={() => {
                                  setEditForm({ ...editForm, reportsTo: m.id });
                                  setShowManagerDropdown(false);
                                  setManagerSearch('');
                                }}
                                style={{
                                  padding: '12px 16px',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid var(--border-subtle)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  background: 'var(--bg-card)'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
                                onMouseLeave={(e) => e.currentTarget.style.background = 'var(--bg-card)'}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>{m.name}</div>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.role || 'Member'} • {m.department || 'General'}</div>
                                </div>
                                <span style={{ fontSize: '0.72rem', background: 'var(--bg-tertiary)', padding: '4px 10px', borderRadius: '12px', color: 'var(--text-secondary)', fontWeight: 700 }}>Select</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>City <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <select
                        value={editForm.city}
                        onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {Array.from(new Set([editForm.city, ...availableCities].filter(Boolean))).map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Branch / Campus <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <select
                        value={editForm.branch}
                        onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {Array.from(new Set([editForm.branch, ...availableBranches].filter(Boolean))).map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: ACADEMIC & PERSONAL BACKGROUND */}
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '20px', padding: '32px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    3. Academic &amp; Personal Background
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Current School / College <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <input
                        type="text"
                        value={editForm.currentSchool}
                        onChange={(e) => setEditForm({ ...editForm, currentSchool: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Dream University / Ambition <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <input
                        type="text"
                        value={editForm.dreamUniversity}
                        onChange={(e) => setEditForm({ ...editForm, dreamUniversity: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Major / Faculty <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                    <input
                      type="text"
                      value={editForm.major}
                      onChange={(e) => setEditForm({ ...editForm, major: e.target.value })}
                      className="form-input"
                      style={{ margin: 0 }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Interests <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <TagInput
                        value={editForm.interests}
                        onChange={(next) => setEditForm({ ...editForm, interests: next })}
                        placeholder="e.g. Coding, Football, Music"
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Skills &amp; Competencies <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></label>
                      <TagInput
                        value={editForm.skills}
                        onChange={(next) => setEditForm({ ...editForm, skills: next })}
                        placeholder="e.g. Leadership, Event Planning"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 4: PROFILE PICTURE & SOCIAL LINKS */}
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '20px', padding: '32px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    4. Profile Picture &amp; Social Links
                  </h3>

                  <div style={{ padding: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px' }}>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '14px' }}>
                      Profile Picture *
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
                      <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {editForm.avatar ? (
                          <img src={editForm.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          'No Photo'
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div>
                          <label style={{ background: '#9c1b2f', color: '#ffffff', padding: '10px 20px', borderRadius: '8px', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer', display: 'inline-block', transition: 'all 0.2s', boxShadow: '0 2px 8px rgba(156, 27, 47, 0.25)' }}>
                            Upload Photo From Device
                            <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                          </label>
                        </div>
                        {avatarError && <span style={{ fontSize: '0.78rem', color: '#9c1b2f', fontWeight: 600 }}>{avatarError}</span>}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>LinkedIn (optional)</label>
                      <input
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        placeholder="linkedin.com/in/yourname"
                        value={editForm.socialLinkedin}
                        onChange={(e) => setEditForm({ ...editForm, socialLinkedin: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Instagram (optional)</label>
                      <input
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        placeholder="@yourhandle"
                        value={editForm.socialInstagram}
                        onChange={(e) => setEditForm({ ...editForm, socialInstagram: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>
                </div>

              </div>

              {/* Modal Save/Cancel Buttons */}
              {saveError && (
                <p style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: 600, textAlign: 'right', margin: '0 0 12px' }}>{saveError}</p>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', borderTop: '1px solid var(--border-subtle)', paddingTop: '24px' }}>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  disabled={savingProfile}
                  style={{ padding: '12px 24px', borderRadius: '12px', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', fontWeight: 700, cursor: savingProfile ? 'not-allowed' : 'pointer', fontSize: '0.95rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 32px', borderRadius: '12px', background: '#9c1b2f', color: '#ffffff', border: 'none', fontWeight: 700, cursor: savingProfile ? 'not-allowed' : 'pointer', fontSize: '0.95rem', opacity: savingProfile ? 0.75 : 1, boxShadow: '0 4px 16px rgba(156, 27, 47, 0.3)' }}
                >
                  <LuCheck size={18} /> {savingProfile ? 'Saving…' : 'Save Profile Changes'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Success toast after saving profile changes */}
      {profileSaved && (
        <div style={{ position: 'fixed', top: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 2000, background: '#10b981', color: '#ffffff', padding: '13px 26px', borderRadius: '12px', boxShadow: '0 10px 30px rgba(16,185,129,0.35)', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700, fontSize: '0.92rem', animation: 'fadeIn 0.3s ease' }}>
          <LuCheck size={18} /> Profile changes saved successfully!
        </div>
      )}

      {/* Change Password Modal (own profile only) */}
      {showPwModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }} onClick={() => setShowPwModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '420px', background: 'var(--bg-primary, #fff)', borderRadius: '16px', padding: '28px' }}>
            <h2 style={{ margin: '0 0 16px', fontSize: '1.3rem', color: 'var(--text-primary)' }}>Change Password</h2>
            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <input type="password" required placeholder="Current password" value={pwForm.current} onChange={(e) => setPwForm((p) => ({ ...p, current: e.target.value }))} className="form-input" style={{ width: '100%' }} />
              <input type="password" required placeholder={minPwLength ? `New password (min ${minPwLength} characters)` : 'New password'} value={pwForm.next} onChange={(e) => setPwForm((p) => ({ ...p, next: e.target.value }))} className="form-input" style={{ width: '100%' }} />
              <input type="password" required placeholder="Confirm new password" value={pwForm.confirm} onChange={(e) => setPwForm((p) => ({ ...p, confirm: e.target.value }))} className="form-input" style={{ width: '100%' }} />
              {pwError && <p style={{ color: 'var(--color-urgent, #ef4444)', fontSize: '0.82rem', margin: 0, fontWeight: 500 }}>{pwError}</p>}
              {pwDone && <p style={{ color: 'var(--color-done, #10b981)', fontSize: '0.82rem', margin: 0, fontWeight: 600 }}>Password updated!</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" onClick={() => setShowPwModal(false)} style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
                <button type="submit" disabled={pwSaving} className="btn-primary" style={{ padding: '10px 22px', borderRadius: '8px', background: '#9c1b2f', color: '#fff', border: 'none', cursor: pwSaving ? 'not-allowed' : 'pointer', fontWeight: 700 }}>{pwSaving ? 'Saving…' : 'Update Password'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
