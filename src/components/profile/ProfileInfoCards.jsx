import { useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LuUser, LuBuilding, LuGraduationCap, LuMessageSquare, LuLink, LuShare2, LuPencil } from 'react-icons/lu';
import { useData } from '../../context/DataContext';
import { getInitials, formatDate, toList, clickable, safeUrl, socialLink } from '../../utils/helpers';
import { InfoCard, FieldRow, Field } from './profileUi';

const handleOf = (telegram) => String(telegram).replace('@', '');
const linkStyle = { color: 'var(--accent-start)', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' };

/** Card 1: name, Telegram, email, phone, birthday and social links. */
export function IdentityCard({ member }) {
  const linkedin = member.socialLinks?.linkedin || member.linkedin;
  const instagram = member.socialLinks?.instagram || member.instagram;
  return (
    <InfoCard icon={LuUser} title={<>1. Identity &amp; Contact</>}>
      <FieldRow>
        <Field label="Full Name" value={member.name} />
        <Field label="Telegram" value={member.telegram && `@${handleOf(member.telegram)}`} />
      </FieldRow>
      <FieldRow columns={1} divided>
        <Field label="Email Address" value={member.email} breakAll />
      </FieldRow>
      <FieldRow divided>
        <Field label="Phone Number" value={member.phone} />
        <Field label="Birth Date" value={member.birthDate && formatDate(member.birthDate)} />
      </FieldRow>

      {(member.telegram || linkedin || instagram) && (
        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: '10px', marginTop: 'auto' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Social &amp; Contact Links</div>
          {member.telegram && (
            <a href={`https://t.me/${handleOf(member.telegram)}`} target="_blank" rel="noopener noreferrer" style={linkStyle}>
              <LuMessageSquare style={{ color: '#0088cc', fontSize: '1.1rem' }} /> @{handleOf(member.telegram)}
            </a>
          )}
          {linkedin && (
            <a href={safeUrl(socialLink('linkedin', linkedin))} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, wordBreak: 'break-all' }}>
              <LuLink style={{ color: '#0a66c2', fontSize: '1.1rem' }} /> LinkedIn Profile
            </a>
          )}
          {instagram && (
            <a href={safeUrl(socialLink('instagram', instagram))} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, wordBreak: 'break-all' }}>
              <LuShare2 style={{ color: '#e1306c', fontSize: '1.1rem' }} /> Instagram Profile
            </a>
          )}
        </div>
      )}
    </InfoCard>
  );
}

/** A clickable person chip in the reporting line (manager or direct report). */
function PersonChip({ person, from, large = false }) {
  const navigate = useNavigate();
  const size = large ? '32px' : '28px';
  return (
    <div
      {...clickable(() => navigate(`/app/profile/${person.id}`, { state: { from } }))}
      aria-label={`View ${person.name}'s profile`}
      className="hover-card-bg"
      style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: large ? '10px 12px' : '8px 12px', borderRadius: large ? '12px' : '10px', background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', transition: 'all 0.2s ease' }}
    >
      <div style={{ width: size, height: size, borderRadius: '50%', background: large ? '#9c1b2f' : '#1e293b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: large ? 700 : 600, fontSize: large ? '0.8rem' : '0.7rem', flexShrink: 0 }}>
        {person.avatar ? <img src={person.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(person.name)}
      </div>
      <div style={{ overflow: 'hidden', flex: 1 }}>
        <div style={{ fontSize: '0.85rem', fontWeight: large ? 700 : 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{person.name}</div>
        <div style={{ fontSize: large ? '0.72rem' : '0.7rem', color: large ? 'var(--text-secondary)' : 'var(--text-muted)' }}>{person.role}</div>
      </div>
    </div>
  );
}

const sectionLabel = { fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' };

/**
 * Card 2: department, role, city, branch and the reporting line. Archived
 * (former) members are left out of the reporting line — they're not in
 * activeMembers.
 */
export function AssignmentCard({ member }) {
  const location = useLocation();
  const { activeMembers = [] } = useData();
  const reportsTo = useMemo(
    () => (member.reportsTo ? activeMembers.find((m) => m.id === member.reportsTo) || null : null),
    [activeMembers, member.reportsTo],
  );
  const directReports = useMemo(() => activeMembers.filter((m) => m.reportsTo === member.id), [activeMembers, member.id]);
  const from = { label: member.name, path: location.pathname };

  return (
    <InfoCard icon={LuBuilding} title={<>2. Union Assignment &amp; Location</>}>
      <FieldRow>
        <Field label="Department" value={member.department || 'General'} />
        <Field label="Union Title / Role" value={member.role} />
      </FieldRow>
      <FieldRow divided>
        <Field label="City" value={member.city} />
        <Field label="Branch / Campus" value={member.branch} />
      </FieldRow>

      {(reportsTo || directReports.length > 0) && (
        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginTop: 'auto' }}>
          {reportsTo && (
            <div>
              <div style={sectionLabel}>Reports To (Manager / Lead)</div>
              <PersonChip person={reportsTo} from={from} large />
            </div>
          )}
          {directReports.length > 0 && (
            <div>
              <div style={sectionLabel}>Direct Reports ({directReports.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {directReports.map((dr) => <PersonChip key={dr.id} person={dr} from={from} />)}
              </div>
            </div>
          )}
        </div>
      )}
    </InfoCard>
  );
}

/** Card 3: school, dream university, major, interests and skills. */
export function BackgroundCard({ member, canEdit, onEdit }) {
  // Only what the member actually entered — never placeholder skills.
  const skillsList = toList(member.skills);
  const interestsList = toList(member.interests);
  return (
    <InfoCard icon={LuGraduationCap} title={<>3. Academic &amp; Personal Background</>}>
      <FieldRow>
        <Field label="Current School / College" value={member.currentSchool} />
        <Field label="Dream University / Ambition" value={member.dreamUniversity} />
      </FieldRow>
      <FieldRow columns={1} divided>
        <Field label="Major / Faculty" value={member.major || member.faculty} />
      </FieldRow>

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

      <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: 'auto' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Skills &amp; Competencies</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {skillsList.length === 0 && (
            canEdit ? (
              <button type="button" onClick={onEdit} className="btn-secondary" style={{ fontSize: '0.82rem' }}>
                <LuPencil /> Add skills
              </button>
            ) : (
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No skills added yet.</span>
            )
          )}
          {skillsList.map((skill) => (
            <span key={skill} style={{ padding: '6px 14px', borderRadius: '8px', background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', border: '1px solid rgba(156, 27, 47, 0.2)', fontSize: '0.82rem', fontWeight: 700 }}>
              {skill}
            </span>
          ))}
        </div>
      </div>
    </InfoCard>
  );
}
