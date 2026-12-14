import { cleanNumber, resultOf, targetText } from './smart';

/**
 * Ask for a finished project's result and save it. Resolves true when saved.
 * Shared by the project page and Needs you.
 */
export async function recordResult(project, { promptText, saveProject, notify }) {
  const raw = await promptText({
    title: `How did “${project.title || 'the project'}” go?`,
    message: `The target was ${targetText(project)}. How many did you get?`,
    label: 'Result', inputMode: 'decimal', placeholder: 'e.g. 162', confirmText: 'Save result',
  });
  if (raw === null || raw === undefined) return false;
  const n = cleanNumber(raw);
  if (n === null) { notify('Type a number, like 162.', 'error'); return false; }
  const ok = await saveProject({ ...project, actualValue: n }, { base: project, silent: true });
  if (ok === false) return false;
  const r = resultOf({ ...project, actualValue: n });
  notify(r?.hit ? `Target hit: ${r.text} 🎉` : `Result saved: ${r?.text || n}.`, 'success');
  return true;
}

