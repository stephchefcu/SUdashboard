/**
 * Shared utility functions and design system constants for SU Dashboard.
 * Fixes WARN-02 (Duplicated utilities) and WARN-07 (Identical category colors).
 */

export const getInitials = (name) => {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const formatDate = (dateStr, options = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', options);
};

export const formatDateTime = (dateStr) => {
  return formatDate(dateStr, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const generateId = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

export const categoryColors = {
  Social: '#3b82f6',    // Vibrant Blue
  Academic: '#8b5cf6',  // Purple
  Sports: '#10b981',    // Emerald Green
  Welfare: '#f59e0b',   // Amber / Orange
  General: '#6366f1',   // Indigo
};
