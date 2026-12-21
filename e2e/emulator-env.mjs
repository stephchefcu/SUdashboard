// Runs before the emulators start (npm run test:e2e). The Functions emulator
// reads functions/.secret.local for secrets and functions/.env.<project> for
// config. Browser tests must never run with real ones — a real bot token or
// SMTP password would let a test message real people — so:
//  - .secret.local is created with dummy values, or refused if it holds anything
//    else (move a real one aside first);
//  - .env.demo-su-e2e (overrides .env for the demo project) gets dummy mail config.
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('functions');
const MARK = '# e2e dummy values — safe to delete';
const secrets = path.join(dir, '.secret.local');
const dummy = `${MARK}\nSMTP_PASSWORD=dummy\nTELEGRAM_BOT_TOKEN=dummy\nTELEGRAM_WEBHOOK_SECRET=e2e-webhook-secret\nGOOGLE_CALENDAR_SECRET=e2e-dummy-google-secret\n`;

if (fs.existsSync(secrets) && !fs.readFileSync(secrets, 'utf8').startsWith(MARK)) {
  console.error('functions/.secret.local exists and is not the e2e dummy file.\n'
    + 'Browser tests run Cloud Functions locally and must not see real secrets — move it aside, then run again.');
  process.exit(1);
}
fs.writeFileSync(secrets, dummy);
fs.writeFileSync(path.join(dir, '.env.demo-su-e2e'), `${MARK}\nMAIL_USER=e2e@example.com\nMAIL_FROM=SU e2e\nOWNER_UIDS=boss\nSANTA_ORGANISERS=boss@x.com\n`);
console.log('e2e: dummy Functions secrets/config in place.');
