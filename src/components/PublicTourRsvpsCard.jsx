import { useState, useEffect } from 'react';
import { fetchUpcomingPublicTourRsvps } from '../lib/db.js';
import { call as docentMail } from '../lib/docentMail.js';

const fld = { fontSize: 12, padding: '7px 9px', borderRadius: 6, border: '0.5px solid var(--border)', background: '#fff', color: 'var(--text)', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' };

function fmtTourDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

// Who has RSVP'd for the upcoming public docent tours (2nd & 4th Thursday,
// 1-3 PM), from the public site's "View upcoming tour dates" pop-up. One list
// per tour date; past dates drop off automatically.
export default function PublicTourRsvpsCard() {
  const [rows, setRows] = useState(null);
  const [composing, setComposing] = useState(false);
  const [which, setWhich] = useState('all');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('Hi {name},\n\n\n\nThank you,\nNorth Star House Docents');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => { fetchUpcomingPublicTourRsvps().then(setRows); }, []);

  const byDate = new Map();
  (rows || []).forEach(r => {
    const date = r.answers?.pt_tour_date;
    if (!date) return;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(r);
  });
  const dates = [...byDate.keys()].sort();
  const withEmail = d => new Set((d ? byDate.get(d) || [] : (rows || [])).map(r => String(r.answers?.pt_email || '').trim().toLowerCase()).filter(Boolean)).size;

  async function sendAll() {
    if (busy || !subject.trim() || !text.trim()) { setMsg({ bad: true, text: 'Add a subject and a message.' }); return; }
    const n = withEmail(which === 'all' ? null : which);
    if (!window.confirm('Send this message to ' + n + ' ' + (n === 1 ? 'person' : 'people') + ' who RSVP\'d' + (which === 'all' ? ' for upcoming public tours' : ' for ' + fmtTourDate(which)) + '? Each person gets their own copy.')) return;
    setBusy(true); setMsg(null);
    const r = await docentMail({ action: 'broadcast', subject: subject.trim(), body: text.trim(), dates: which === 'all' ? null : [which] });
    setBusy(false);
    if (!r.success) { setMsg({ bad: true, text: r.error || 'Could not send.' }); return; }
    setMsg({ bad: r.failed > 0, text: 'Sent to ' + r.sent + ' of ' + r.total + (r.failed ? ' (' + r.failed + ' did not go through)' : '') + '.' });
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8 }}>Public Tour RSVPs</div>
        {dates.length > 0 && <button type="button" className="btn-ghost" onClick={() => { setComposing(c => !c); setMsg(null); }} style={{ fontSize: 11, padding: '5px 10px' }}>{composing ? 'Close' : '✉ Send message to all'}</button>}
      </div>
      {composing && (
        <div style={{ marginBottom: 14, padding: 10, background: '#faf7f1', border: '0.5px solid var(--border)', borderRadius: 8, display: 'grid', gap: 6 }}>
          <select value={which} onChange={e => setWhich(e.target.value)} style={fld}>
            <option value="all">Everyone who RSVP'd for an upcoming public tour ({withEmail(null)})</option>
            {dates.map(d => <option key={d} value={d}>Only {fmtTourDate(d)} ({withEmail(d)})</option>)}
          </select>
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" style={fld} />
          <textarea value={text} onChange={e => setText(e.target.value)} rows={6} style={{ ...fld, resize: 'vertical' }} />
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>Each person gets their own copy from docents@ (they can't see each other). {'{name}'} becomes their first name.</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn-primary" disabled={busy} onClick={sendAll} style={{ fontSize: 12, padding: '6px 14px' }}>{busy ? 'Sending…' : 'Send'}</button>
            {msg && <span style={{ fontSize: 12, color: msg.bad ? '#a04545' : '#2e6b4f' }}>{msg.text}</span>}
          </div>
        </div>
      )}
      {rows === null ? (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>
      ) : dates.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>No RSVPs for upcoming public tours yet.</div>
      ) : dates.map((date, i) => {
        const list = byDate.get(date);
        const total = list.reduce((n, r) => n + (Number(r.answers?.pt_count) || 0), 0);
        return (
          <div key={date} style={{ marginTop: i ? 16 : 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, paddingBottom: 6, borderBottom: '0.5px solid var(--border-light)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{fmtTourDate(date)} · 1–3 PM</div>
              <div style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>{total} {total === 1 ? 'person' : 'people'}</div>
            </div>
            {list.map(r => {
              const a = r.answers || {};
              return (
                <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 12, padding: '6px 0', borderBottom: '0.5px solid var(--border-light)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: 'var(--text)', fontWeight: 500 }}>{a.pt_name || 'Someone'}</div>
                    {a.pt_email
                      ? <div><a href={`mailto:${a.pt_email}`} style={{ color: 'var(--gold)', wordBreak: 'break-all' }}>{a.pt_email}</a></div>
                      : <div style={{ color: 'var(--muted)', fontStyle: 'italic' }}>No email given</div>}
                    {a.pt_notes && (
                      <div style={{ marginTop: 4, color: 'var(--text)', whiteSpace: 'pre-wrap', background: 'var(--bg)', borderLeft: '2px solid var(--gold)', padding: '4px 8px', borderRadius: 4 }}>
                        {a.pt_notes}
                      </div>
                    )}
                  </div>
                  <div style={{ color: 'var(--muted)', flexShrink: 0 }}>{a.pt_count || 1} {Number(a.pt_count) === 1 ? 'person' : 'people'}</div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
