import { LuPencil, LuTrash2, LuArchive, LuShieldCheck } from 'react-icons/lu';
import { getInitials } from '../utils/helpers';
import { Avatar, Badge } from './ui';

/**
 * Admin DB-list view of members — a fixed-layout table with per-row edit/delete.
 * Presentational: the parent owns the data and supplies the row/edit/delete
 * callbacks. Extracted from Team.jsx to keep that page focused.
 *
 * @param {Object} props
 * @param {Object[]} props.members            Rows to render (already filtered/sorted).
 * @param {?Object} props.currentUser         Drives which action buttons show per row.
 * @param {(member: Object) => void} props.onRowClick  Row click (e.g. open profile).
 * @param {(member: Object) => void} props.onEdit      Edit action.
 * @param {(member: Object) => void} [props.onArchive] Archive action (admin only).
 * @param {(member: Object) => void} [props.onPromote] Promote-to-admin action (admin only).
 * @param {(member: Object) => void} props.onDelete    Delete action (admin only).
 */
export default function MemberTable({ members, currentUser, onRowClick, onEdit, onArchive, onPromote, onDelete }) {
  return (
    <div className="ui-card ui-card-flush" style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '1080px', tableLayout: 'fixed' }}>
        <thead>
          <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.78rem', letterSpacing: '0.5px' }}>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '70px' }}>Avatar</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '15%' }}>Name</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '12%' }}>Department</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Branch</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '9%' }}>City</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '17%' }}>Email</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '12%' }}>Number</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Major</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Dream Uni</th>
            <th style={{ padding: '14px 16px', fontWeight: 600, textAlign: 'right', width: '150px' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => {
            return (
              <tr
                key={member.id}
                style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.15s ease', cursor: 'pointer' }}
                onClick={() => onRowClick?.(member)}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.03)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <td style={{ padding: '12px 8px 12px 16px' }}>
                  {member.avatar ? (
                    <img src={member.avatar} alt={member.name} style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
                  ) : (
                    <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'var(--accent-start)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                      {getInitials(member.name)}
                    </div>
                  )}
                </td>
                <td style={{ padding: '12px 16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <Avatar member={member} size={30} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>{member.name}</div>
                      {member.role && <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{member.role}</div>}
                    </div>
                  </div>
                </td>
                <td style={{ padding: '12px 16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <Badge>{member.department || 'General'}</Badge>
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {member.branch || '-'}
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  {member.city || '-'}
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {member.email || '-'}
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                  {member.phone || '-'}
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {member.major || member.faculty || '-'}
                </td>
                <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {member.dreamUniversity || '-'}
                </td>
                <td style={{ padding: '12px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                  {(currentUser?.isAdmin || currentUser?.id === member.id) ? (
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                      <button
                        onClick={() => onEdit?.(member)}
                        className="btn-icon"
                        title="Edit member"
                        style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '6px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: 'var(--text-secondary)' }}
                      >
                        <LuPencil />
                      </button>
                      {currentUser?.isAdmin && onArchive && (
                        <button
                          onClick={() => onArchive(member)}
                          className="btn-icon"
                          title="Archive member (move to former members)"
                          style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '6px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: 'var(--text-secondary)' }}
                        >
                          <LuArchive />
                        </button>
                      )}
                      {/* Hidden for existing admins and for yourself. member.isAdmin is the
                          doc mirror, fine for deciding what to SHOW — the Cloud Function is
                          what actually enforces admin-only, and re-promoting is harmless. */}
                      {currentUser?.isAdmin && onPromote && !member.isAdmin && member.id !== currentUser.id && (
                        <button
                          onClick={() => onPromote(member)}
                          className="btn-icon"
                          title="Promote to administrator"
                          style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '6px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: 'var(--text-secondary)' }}
                        >
                          <LuShieldCheck />
                        </button>
                      )}
                      {currentUser?.isAdmin && (
                        <button
                          onClick={() => onDelete?.(member)}
                          className="btn-icon delete"
                          title="Delete member"
                          style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', padding: '6px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', color: 'var(--danger)' }}
                        >
                          <LuTrash2 />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>View Only</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
