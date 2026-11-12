import { useState, useEffect, useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { Link } from 'react-router-dom';
import { LuPlus, LuTrash2, LuSave, LuCheck, LuMapPin, LuBuilding2, LuBriefcase, LuLayoutTemplate, LuGraduationCap, LuShieldCheck } from 'react-icons/lu';
import { templateSummary } from '../utils/templates';
import { needsApproval, LIVE_STATUS } from '../utils/permissions';
import { generateId } from '../utils/helpers';
import PageHeader from '../components/PageHeader';
import EventTypesSettings from '../components/EventTypesSettings';

export default function Settings() {
  const {
    settings = {}, saveSetting, isCloudConnected, departments = [], saveDepartment, deleteDepartment, members = [], templates = [], deleteTemplate,
    projects = [], events = [], meetings = [], announcements = [], saveProject, saveEvent, saveMeeting, saveAnnouncement,
  } = useData();
  const { notify, confirm } = useNotify();

  // ----- Approvals (settings/approvals) -----
  const APPROVAL_TYPES = [
    { key: 'projects', label: 'Projects', hint: 'Internal work — only the people who join see it.', list: projects, save: saveProject },
    { key: 'events', label: 'Events', hint: 'Announced to every member on Telegram.', list: events, save: saveEvent },
    { key: 'meetings', label: 'Meetings', hint: 'Only the invited attendees see it.', list: meetings, save: saveMeeting },
    { key: 'announcements', label: 'Announcements', hint: 'Shown to everyone, in the union’s name.', list: announcements, save: saveAnnouncement },
  ];
  const [approvalBusy, setApprovalBusy] = useState('');
  const setApproval = async (t, required) => {
    setApprovalBusy(t.key);
    try {
      await saveSetting('approvals', { [t.key]: required });
      notify(`${t.label}: ${required ? 'members propose, a manager or admin approves' : 'members publish directly'}.`, 'success');
      if (!required) {
        const waiting = (t.list || []).filter((x) => x && x.status === 'proposed');
        if (waiting.length > 0 && await confirm({
          title: `Approve the ${waiting.length} waiting ${t.label.toLowerCase()} proposal${waiting.length === 1 ? '' : 's'} too?`,
          message: 'Approval is off now, so new ones go live directly. The ones already waiting can go live as well — or stay to be approved one by one.',
          confirmText: 'Approve them',
          cancelText: 'Leave them',
        })) {
          for (const item of waiting) await t.save({ ...item, status: LIVE_STATUS[t.key] }); // eslint-disable-line no-await-in-loop
          notify(`Approved ${waiting.length} waiting ${t.label.toLowerCase()}.`, 'success');
        }
      }
    } catch (err) {
      console.error(err);
      notify('Could not save the setting.', 'error');
    } finally {
      setApprovalBusy('');
    }
  };

  const regSettings = useMemo(() => {
    if (settings.registration) return settings.registration;
    const fromMembersCities = members.map(m => m && m.city).filter(Boolean);
    const fromMembersBranches = members.map(m => m && m.branch).filter(Boolean);
    const fromMembersDepts = members.map(m => m && m.department).filter(Boolean);
    const fromDepts = departments.map(d => d && (d.name || d.title)).filter(Boolean);
    return {
      cities: Array.from(new Set(fromMembersCities)),
      branches: Array.from(new Set(fromMembersBranches)),
      departments: Array.from(new Set([...fromDepts, ...fromMembersDepts]))
    };
  }, [settings, members, departments]);

  const [cities, setCities] = useState([]);
  const [branches, setBranches] = useState([]);

  const [newCity, setNewCity] = useState('');
  const [newBranch, setNewBranch] = useState('');
  const [newDepartment, setNewDepartment] = useState('');

  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (regSettings) {
      setCities(regSettings.cities || []);
      setBranches(regSettings.branches || []);
    }
    // regSettings is derived from settings, so `settings` is the real trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const handleSaveAll = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await saveSetting('registration', {
        cities: cities.filter(Boolean),
        branches: branches.filter(Boolean),
        departments: departments.map(d => d?.name).filter(Boolean)
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error('Failed to save settings:', err);
      notify('Error saving settings: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const addItem = (type) => {
    if (type === 'city' && newCity.trim()) {
      if (!cities.includes(newCity.trim())) {
        const updated = [...cities, newCity.trim()];
        setCities(updated);
        saveSetting('registration', { cities: updated });
      }
      setNewCity('');
    } else if (type === 'branch' && newBranch.trim()) {
      if (!branches.includes(newBranch.trim())) {
        const updated = [...branches, newBranch.trim()];
        setBranches(updated);
        saveSetting('registration', { branches: updated });
      }
      setNewBranch('');
    } else if (type === 'dept' && newDepartment.trim()) {
      const deptName = newDepartment.trim();
      if (!departments.some(d => d.name.toLowerCase() === deptName.toLowerCase())) {
        if (saveDepartment) {
          saveDepartment({
            id: generateId('dept'),
            name: deptName,
            description: 'Added via Settings'
          });
        }
      }
      setNewDepartment('');
    }
  };

  const removeItem = (type, item) => {
    if (type === 'city') {
      const updated = cities.filter(c => c !== item);
      setCities(updated);
      saveSetting('registration', { cities: updated });
    } else if (type === 'branch') {
      const updated = branches.filter(b => b !== item);
      setBranches(updated);
      saveSetting('registration', { branches: updated });
    } else if (type === 'dept') {
      const found = departments.find(d => d && (d.id === item || d.name === item));
      if (found && deleteDepartment) {
        deleteDepartment(found);
      }
    }
  };

  return (
    <div className="page-container">
      
      {/* Page Header */}
      <PageHeader
        title="Settings"
        subtitle="Dropdown options for registration (cities, campuses, departments) and general portal settings."
        actions={
          <button
            onClick={handleSaveAll}
            disabled={saving}
            className="btn-primary"
            style={saved ? { background: '#10b981' } : undefined}
          >
            {saved ? <LuCheck /> : <LuSave />}
            {saving ? 'Saving…' : saved ? 'All saved' : 'Save changes'}
          </button>
        }
      />

      {!isCloudConnected && (
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', color: '#92400e', padding: '14px 18px', borderRadius: '12px', fontSize: '0.9rem', fontWeight: 600, marginBottom: '24px' }}>
          ⚠️ Cloud Database not connected. Changes will be saved to browser storage until Firebase keys are configured.
        </div>
      )}

      {/* 3 Grid Column Layout for Options */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
        
        {/* 1. Cities Collection */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuMapPin size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Allowed Cities</h3>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Registration City Dropdown</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input
              type="text"
              placeholder="Add new city (e.g. Karshi)..."
              value={newCity}
              onChange={(e) => setNewCity(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addItem('city')}
              className="form-input"
              style={{ margin: 0, flex: 1, fontSize: '0.88rem' }}
            />
            <button
              type="button"
              onClick={() => addItem('city')}
              style={{ background: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <LuPlus size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {cities.map((c) => (
              <div key={c} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{c}</span>
                <button
                  type="button"
                  onClick={() => removeItem('city', c)}
                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', opacity: 0.7, transition: 'opacity 0.2s' }}
                  onMouseEnter={(e) => e.currentTarget.style.opacity = 1}
                  onMouseLeave={(e) => e.currentTarget.style.opacity = 0.7}
                  title="Remove City"
                >
                  <LuTrash2 size={16} />
                </button>
              </div>
            ))}
            {cities.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: '0.85rem' }}>No cities added yet.</div>
            )}
          </div>
        </div>

        {/* 2. Branches / Campuses Collection */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuBuilding2 size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Branches &amp; Campuses</h3>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Registration Branch Dropdown</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input
              type="text"
              placeholder="Add campus (e.g. East Wing)..."
              value={newBranch}
              onChange={(e) => setNewBranch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addItem('branch')}
              className="form-input"
              style={{ margin: 0, flex: 1, fontSize: '0.88rem' }}
            />
            <button
              type="button"
              onClick={() => addItem('branch')}
              style={{ background: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <LuPlus size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {branches.map((b) => (
              <div key={b} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{b}</span>
                <button
                  type="button"
                  onClick={() => removeItem('branch', b)}
                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', opacity: 0.7, transition: 'opacity 0.2s' }}
                  onMouseEnter={(e) => e.currentTarget.style.opacity = 1}
                  onMouseLeave={(e) => e.currentTarget.style.opacity = 0.7}
                  title="Remove Branch"
                >
                  <LuTrash2 size={16} />
                </button>
              </div>
            ))}
            {branches.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: '0.85rem' }}>No branches added yet.</div>
            )}
          </div>
        </div>

        {/* 3. Departments Option List */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuBriefcase size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Departments Option List</h3>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Registration Department Dropdown</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input
              type="text"
              placeholder="Add department (e.g. Tech)..."
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addItem('dept')}
              className="form-input"
              style={{ margin: 0, flex: 1, fontSize: '0.88rem' }}
            />
            <button
              type="button"
              onClick={() => addItem('dept')}
              style={{ background: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <LuPlus size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {departments.map((d) => (
              <div key={d.id || d.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{d.name}</span>
                <button
                  type="button"
                  onClick={() => removeItem('dept', d.id || d.name)}
                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', opacity: 0.7, transition: 'opacity 0.2s' }}
                  onMouseEnter={(e) => e.currentTarget.style.opacity = 1}
                  onMouseLeave={(e) => e.currentTarget.style.opacity = 0.7}
                  title="Remove Department"
                >
                  <LuTrash2 size={16} />
                </button>
              </div>
            ))}
            {departments.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8', fontSize: '0.85rem' }}>No departments added yet.</div>
            )}
          </div>
        </div>

        {/* Event types (used to live on the Events page) */}
        <EventTypesSettings />

        {/* Approvals */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuShieldCheck size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Approvals</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>What members must propose before it goes live</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {APPROVAL_TYPES.map((t) => {
              const required = needsApproval(settings, t.key);
              return (
                <label key={t.key} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={required} disabled={approvalBusy === t.key} onChange={(e) => setApproval(t, e.target.checked)}
                    aria-label={`${t.label} need approval`} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)' }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 650, color: 'var(--text-primary)' }}>
                      {t.label} {required ? 'need approval' : '— members publish directly'}
                    </span>
                    <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Admins never need approval. When approval is off, a member&apos;s new item goes live at once in their own name. Saved as soon as you tick or untick.
          </p>
        </div>

        {/* 4. Project templates */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuLayoutTemplate size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Project templates</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>To add one: open a project → “Save as template”</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {templates.map((t) => (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>{t.name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{templateSummary(t)}</div>
                </div>
                <button type="button" title="Delete template" aria-label={`Delete template ${t.name}`}
                  onClick={async () => {
                    if (!(await confirm({ title: 'Delete this template?', message: `“${t.name}” won't be offered for new projects any more. Projects already created from it are not affected.`, confirmText: 'Delete' }))) return;
                    try { await deleteTemplate(t); notify('Template deleted.', 'success'); } catch { notify('Could not delete the template.', 'error'); }
                  }}
                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', display: 'flex' }}>
                  <LuTrash2 size={16} />
                </button>
              </div>
            ))}
            {templates.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>No templates yet.</div>
            )}
          </div>
        </div>

        {/* 5. Term handover */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', padding: '10px', borderRadius: '10px', display: 'flex' }}>
              <LuGraduationCap size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>End of term</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Summary, archive finished work, hand over roles</span>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            A printable summary of the term, one click to archive everything finished, and a guided way to pass each role to the new board.
          </p>
          <Link to="/app/handover" className="btn-primary" style={{ alignSelf: 'flex-start', textDecoration: 'none' }}>Open term handover →</Link>
        </div>

      </div>
    </div>
  );
}
