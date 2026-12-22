import { LuExternalLink } from 'react-icons/lu';

/** What to do with a one-time "add the bot" link (regionGroupLink) — on the region's page and in the map's Connect dialog. */
export default function ConnectSteps({ region, link, onDone }) {
  return (
    <>
      <ol className="region-steps">
        <li>Open the link in Telegram — yours, or the head of region's.</li>
        <li>Choose <b>{region.name}</b>'s community group and add the bot as an admin.</li>
        <li>That's it — you'll get a message from the bot. The link works once, for 30 minutes, from any Telegram account (it tells you who added it).</li>
      </ol>
      {link.code && link.url && (
        <p className="ui-muted">
          Bot already in the group, or it greeted the group with “Set up”? Send this in the group, from any account:{' '}
          <code className="ui-tag">/start{link.botUsername ? `@${link.botUsername}` : ''} {link.code}</code>
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {link.url
          ? <a className="btn-primary" href={link.url} target="_blank" rel="noopener noreferrer"><LuExternalLink aria-hidden="true" /> Add the bot to the group</a>
          : <code className="ui-tag">/start {link.code}</code>}
        <button type="button" className="btn-secondary" onClick={onDone}>Done</button>
      </div>
    </>
  );
}
