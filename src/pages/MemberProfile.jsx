import { useState, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { LuCheck } from 'react-icons/lu';
import { Breadcrumb } from '../components/ui';
import { useSession, usePeople } from '../context/DataContext';
import { findMemberByRef } from '../utils/permissions';
import ProfileHero from '../components/profile/ProfileHero';
import { IdentityCard, AssignmentCard, BackgroundCard } from '../components/profile/ProfileInfoCards';
import ProfileStats from '../components/profile/ProfileStats';
import NotifySettingsCard from '../components/profile/NotifySettingsCard';
import TelegramReminder from '../components/TelegramReminder';
import CalendarFeedCard from '../components/profile/CalendarFeedCard';
import ProfileEditModal from '../components/profile/ProfileEditModal';
import ChangePasswordModal from '../components/profile/ChangePasswordModal';

// A member's profile (/app/profile, /app/profile/:memberId, /app/team/:memberId).
// This page only works out whose profile it is and which dialog is open; the
// parts live in src/components/profile/.
export default function MemberProfile() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useSession();
  const { members = [] } = usePeople();

  const isMyProfile = !memberId || memberId === 'profile' || memberId === 'me' || memberId === currentUser?.id || memberId === currentUser?.uid;
  const canEdit = isMyProfile || currentUser?.isAdmin;

  // Breadcrumb source. Every link into a profile passes `state.from` describing
  // where the user came from, so the crumb reflects the real entry point rather
  // than always saying "Team Directory". Fall back sensibly when opened directly.
  const backTo = location.state?.from || (isMyProfile
    ? { label: 'Overview', path: '/app' }
    : { label: 'Team', path: '/app/team' });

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

  const [isEditing, setIsEditing] = useState(false);
  const [showPwModal, setShowPwModal] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const handleSaved = () => {
    setIsEditing(false);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2600);
  };

  if (!member) {
    return (
      <div className="empty-state" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
        <h3>Member not found</h3>
        <p style={{ color: 'var(--text-secondary)' }}>The member profile you are looking for does not exist or was removed.</p>
        <button className="btn-primary" onClick={() => navigate('/app/team')} style={{ marginTop: '16px' }}>
          Back to Team
        </button>
      </div>
    );
  }

  const openEdit = () => setIsEditing(true);

  return (
    <div className="profile-page" style={{ paddingBottom: '40px' }}>
      <Breadcrumb items={[{ label: backTo.label, to: backTo.path }]} current={member.name} />

      <ProfileHero member={member} isMyProfile={isMyProfile} canEdit={canEdit} onEdit={openEdit} onChangePassword={() => setShowPwModal(true)} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '24px', alignItems: 'stretch' }}>
        <IdentityCard member={member} />
        <AssignmentCard member={member} />
        <BackgroundCard member={member} canEdit={canEdit} onEdit={openEdit} />
      </div>

      <ProfileStats member={member} isMyProfile={isMyProfile} />

      {isMyProfile && member.telegramChatId && <NotifySettingsCard member={member} />}
      {isMyProfile && !member.telegramChatId && <TelegramReminder />}
      {isMyProfile && <CalendarFeedCard />}

      {isEditing && <ProfileEditModal member={member} onClose={() => setIsEditing(false)} onSaved={handleSaved} />}

      {profileSaved && (
        <div style={{ position: 'fixed', top: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 2000, background: 'var(--success-solid)', color: '#ffffff', padding: '13px 26px', borderRadius: 'var(--radius-card)', boxShadow: 'var(--shadow-lg)', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700, fontSize: '0.92rem', animation: 'fadeIn 0.3s ease' }}>
          <LuCheck size={18} /> Profile changes saved successfully!
        </div>
      )}

      {showPwModal && <ChangePasswordModal onClose={() => setShowPwModal(false)} />}
    </div>
  );
}
