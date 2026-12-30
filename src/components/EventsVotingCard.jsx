import { PORTAL_URL } from '../lib/portalEvents.js';

// Dashboard card for Events Committee members: committee discussions and votes now live in the Portal ("Events Communication").
export default function EventsVotingCard({ flush = false }) {
  return (
    <div className="card" style={{ marginTop: flush ? 0 : 14, padding: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'var(--gold)', padding: '9px 18px' }}>
        <span style={{ fontSize: 17, fontFamily: "'Cardo','Georgia',serif", fontWeight: 700, color: '#fff' }}>Events Communication</span>
      </div>
      <div style={{ padding: '14px 18px 18px' }}>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>Committee discussions and votes are in the Portal now.</div>
        <a href={PORTAL_URL + '#events-comm'} className="btn-ghost" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>Open Events Communication</a>
      </div>
    </div>
  );
}
