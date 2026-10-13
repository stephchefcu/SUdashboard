// The activity summary lives in functions/activity.js so the admin-only
// memberActivity callable and scripts/activityReport.js share one definition.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const { summarizeActivity } = require('../../functions/activity.js');
