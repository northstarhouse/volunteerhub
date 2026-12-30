import { useEffect } from 'react';
import { PORTAL_URL } from '../lib/portalEvents.js';

// Events Committee voting moved to the Portal as "Events Communication" (discussion threads with votes, replies, thumbs up and more).
// Old links and shortcuts land here and carry straight on to it.
const TARGET = PORTAL_URL + '#events-comm';

export default function EventsVoting() {
  useEffect(() => { const t = setTimeout(() => { window.location.href = TARGET; }, 600); return () => clearTimeout(t); }, []);
  return (
    <div className="card" style={{ maxWidth: 520, margin: '40px auto', padding: 28, textAlign: 'center' }}>
      <h2 style={{ fontFamily: "'Cardo','Georgia',serif", margin: '0 0 10px' }}>Committee voting has moved</h2>
      <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 18px' }}>Events Committee discussions and votes now live in the Portal as <b>Events Communication</b>. Taking you there now.</p>
      <a href={TARGET} className="btn-gold" style={{ display: 'inline-block', textDecoration: 'none' }}>Open Events Communication</a>
    </div>
  );
}
