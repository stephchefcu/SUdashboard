import { Link } from 'react-router-dom';

/**
 * Public privacy page (/privacy) — no sign-in. Google's consent screen links
 * here (Google Auth Platform → Branding), so it must say plainly what happens
 * with Google Calendar data, including the Limited Use statement.
 * Keep it true to the code: if what we keep changes, change this page.
 */
const UPDATED = '13 December 2026';

export default function Privacy() {
  return (
    <main className="privacy-page">
      <p className="privacy-back"><Link className="ui-link" to="/">← SU Dashboard</Link></p>
      <h1 className="page-title">Privacy</h1>
      <p className="ui-card-subtitle">Last updated {UPDATED}</p>

      <p>The SU Dashboard is the Student Union’s own tool for planning projects, events and meetings. Only approved members can sign in. This page says what it keeps, who can see it and what it never does.</p>

      <h2 className="ui-section-title">What it keeps</h2>
      <ul>
        <li><b>Your account:</b> your name and email address, and your password or Google sign-in (held by Firebase Authentication, never readable by us).</li>
        <li><b>Your profile:</b> what you or an admin fill in — department, role, campus, city, manager, photo, and if you add them, phone number and birthday.</li>
        <li><b>Your work in the SU:</b> projects, tasks, events, meetings, chat messages, polls, ideas, thank-yous and requests you take part in.</li>
        <li><b>Telegram</b>, if you connect it: your Telegram chat number, so the bot can message you, and your notification choices.</li>
        <li><b>Time on the website:</b> minutes per day while the tab is open and in use, to see how much the dashboard is used. No tracking cookies and no Google Analytics.</li>
        <li><b>Browser reminders</b>, if you turn them on: a token that lets us remind you to connect Telegram.</li>
      </ul>

      <h2 className="ui-section-title">Who can see it</h2>
      <ul>
        <li>Other members see names, roles, departments and photos, and the projects and events they share with you.</li>
        <li>A meeting is visible only to the people invited and its organiser. Ideas are visible only to their author and the admins.</li>
        <li>Admins of the Student Union can see members’ profiles to run the organisation.</li>
        <li>When someone picks a meeting time with you, they see only <b>when</b> you’re busy, never what you’re doing.</li>
      </ul>

      <h2 className="ui-section-title">Google Calendar, if you connect it</h2>
      <p>Connecting is optional, from your own profile. It asks Google for two permissions:</p>
      <ul>
        <li><b>See when you’re busy</b> (free/busy only). Used for one thing: when a member picks a meeting time with you, those times show as busy. Event titles, places and other details are never read.</li>
        <li><b>A separate “Student Union” calendar</b> that the dashboard creates in your Google account, with your SU meetings and events. It can’t see or change your other calendars.</li>
      </ul>
      <p>We keep only the key Google gives us, encrypted, and use it for nothing else. Your Google data isn’t sold, isn’t shared with anyone, isn’t used for advertising and isn’t used to train AI. <b>Disconnect</b> on your profile deletes the key and tells Google to cancel it; you can also remove access at <a className="ui-link" href="https://myaccount.google.com/permissions" rel="noopener noreferrer" target="_blank">myaccount.google.com/permissions</a>.</p>
      <p>The SU Dashboard’s use and transfer of information received from Google APIs to any other app will adhere to the <a className="ui-link" href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer" target="_blank">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>

      <h2 className="ui-section-title">Where it’s stored</h2>
      <p>On Google Firebase (Google Cloud). Bot messages go through Telegram. Approval emails are sent from the Student Union’s email account. Error reports, without your name or email, go to Sentry so we can fix bugs.</p>

      <h2 className="ui-section-title">What it never does</h2>
      <ul>
        <li>Sell or rent your data, or show you adverts.</li>
        <li>Share your data outside the Student Union, except with the services above that run the dashboard.</li>
      </ul>

      <h2 className="ui-section-title">Leaving, and deleting your data</h2>
      <p>When you leave, an admin archives your account: you can no longer sign in, and you disappear from lists and messages. Ask a Student Union admin if you want your account deleted completely, or want a copy of what’s kept about you.</p>

      <h2 className="ui-section-title">Questions</h2>
      <p>Ask any Student Union admin, or send one from the dashboard’s Suggestions page.</p>
    </main>
  );
}
