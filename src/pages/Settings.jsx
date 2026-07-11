import { useState, useEffect, useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { LuPlus, LuTrash2, LuSave, LuCheck, LuMapPin, LuBuilding2, LuBriefcase } from 'react-icons/lu';
import { generateId } from '../utils/helpers';

export default function Settings() {
  const { settings = {}, saveSetting, isCloudConnected, departments = [], saveDepartment, deleteDepartment, members = [] } = useData();
  const { notify } = useNotify();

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
    <div className="page-container" style={{ padding: '24px', maxWidth: '1100px', margin: '0 auto' }}>
      
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0', fontFamily: 'var(--font-heading)' }}>
            System Settings &amp; Dropdown Options
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', margin: 0 }}>
            Manage database options for registration dropdowns and general portal settings.
          </p>
        </div>

        <button
          onClick={handleSaveAll}
          disabled={saving}
          style={{
            background: saved ? '#10b981' : '#9c1b2f',
            color: '#ffffff',
            padding: '12px 24px',
            borderRadius: '12px',
            fontWeight: 700,
            fontSize: '0.95rem',
            border: 'none',
            cursor: saving ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 4px 12px rgba(156, 27, 47, 0.2)',
            transition: 'all 0.2s'
          }}
        >
          {saved ? <LuCheck /> : <LuSave />}
          {saving ? 'Saving to Database...' : saved ? 'All Saved!' : 'Save Options to Database'}
        </button>
      </div>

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

      </div>
    </div>
  );
}
