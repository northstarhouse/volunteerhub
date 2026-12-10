import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../supabase.js';

// The Docents mailbox (docents@thenorthstarhouse.org) inside the Hub: see the correspondence with each person and reply from here.
// Reads and sends through the docent-inbox function, which checks that you are signed in to the Hub.
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const GOLD = '#886c44';

async function call(payload) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${URL}/functions/v1/docent-inbox`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${data.session?.access_token || KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({ success: false, error: 'No response from the server.' }));
}

const fmt = iso => { try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
const inp = { fontSize: 13, padding: '8px 10px', borderRadius: 8, border: '0.5px solid var(--border)', background: '#fff', color: 'var(--text)', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' };
const btn = (primary, disabled) => ({ background: primary ? GOLD : '#fff', color: primary ? '#fff' : GOLD, border: primary ? 'none' : `1px solid ${GOLD}`, borderRadius: 8, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1 });

export default function DocentInboxCard() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(null);
  const [status, setStatus] = useState(null); // { bad, text }
  const [busy, setBusy] = useState('');
  const [sel, setSel] = useState(null);       // person_email, or 'new'
  const [reply, setReply] = useState('');
  const [subject, setSubject] = useState('');
  const [toEmail, setToEmail] = useState('');
  const [requesters, setRequesters] = useState([]);
  const bottom = useRef(null);

  async function load(sync) {
    setBusy(sync ? 'Checking the Docents inbox…' : 'Loading…'); setStatus(null);
    if (sync) {
      const s = await call({ action: 'sync' });
      if (!s.success) setStatus({ bad: true, text: s.error || 'Could not check the inbox.' });
    }
    call({ action: 'requesters' }).then(q => { if (q.success) setRequesters(q.requesters); });
    const l = await call({ action: 'list' });
    if (l.success) setMsgs(l.messages); else { setMsgs(m => m || []); setStatus({ bad: true, text: l.error || 'Could not load messages.' }); }
    setBusy('');
  }
  useEffect(() => { if (open && msgs === null) load(true); }, [open]);

  // conversations: one per person, newest activity first
  const convos = useMemo(() => {
    const by = {};
    (msgs || []).forEach(m => { (by[m.person_email] = by[m.person_email] || []).push(m); });
    return Object.keys(by).map(e => {
      const list = by[e].slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      const last = list[list.length - 1];
      const nm = (list.slice().reverse().find(x => x.direction === 'incoming') || last).person_name || e;
      return { email: e, name: nm, list, last };
    }).sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
  }, [msgs]);
  const cur = convos.find(c => c.email === sel) || null;
  useEffect(() => { if (cur && bottom.current) bottom.current.scrollIntoView({ block: 'nearest' }); }, [sel, msgs]);

  function pick(c) {
    setSel(c.email); setStatus(null); setReply('');
    const lastSubj = (c.last.subject || '').replace(/^(re:\s*)+/i, '');
    setSubject(lastSubj ? 'Re: ' + lastSubj : '');
  }

  async function send() {
    const to = sel === 'new' ? toEmail.trim() : sel;
    if (!to || !subject.trim() || !reply.trim()) { setStatus({ bad: true, text: 'Add who it is to, a subject, and a message.' }); return; }
    setBusy('Sending…'); setStatus(null);
    const r = await call({ action: 'send', to, subject: subject.trim(), body: reply.trim(), name: sel === 'new' ? ((requesters.find(x => x.email === to.toLowerCase()) || {}).name || '') : (cur && cur.name) });
    setBusy('');
    if (!r.success) { setStatus({ bad: true, text: r.error || 'Could not send.' }); return; }
    setReply('');
    if (r.message) setMsgs(m => [r.message, ...(m || [])]);
    if (sel === 'new') { setSel(to.toLowerCase()); setToEmail(''); }
    setStatus({ text: 'Sent from docents@. Their answer will show here after you tap Check for new mail.' });
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1.2 }}>Docents Inbox</div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Private tour requests only · emails with the people who requested a tour, sent from docents@</div>
        </div>
        <button type="button" onClick={() => setOpen(o => !o)} style={btn(!open, false)}>{open ? 'Close' : 'Open inbox'}</button>
      </div>

      {open && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <button type="button" disabled={!!busy} onClick={() => load(true)} style={btn(false, !!busy)}>Check for new mail</button>
            <button type="button" disabled={!!busy} onClick={() => { setSel('new'); setSubject(''); setReply(''); setStatus(null); }} style={btn(false, !!busy)}>Email a tour requester</button>
            {busy && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{busy}</span>}
            {status && <span role="status" style={{ fontSize: 12, color: status.bad ? '#a04545' : '#2e6b4f' }}>{status.text}</span>}
          </div>

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 230px', maxWidth: 320, border: '0.5px solid var(--border)', borderRadius: 10, overflow: 'hidden', maxHeight: 460, overflowY: 'auto', background: '#fff' }}>
              {msgs === null ? <div style={{ padding: 14, fontSize: 13, color: 'var(--muted)' }}>Loading…</div>
                : convos.length === 0 ? <div style={{ padding: 14, fontSize: 13, color: 'var(--muted)' }}>No correspondence yet with tour requesters.</div>
                : convos.map((c, i) => (
                  <button key={c.email} type="button" onClick={() => pick(c)} style={{ display: 'block', width: '100%', textAlign: 'left', background: sel === c.email ? '#f7f3ec' : '#fff', border: 'none', borderTop: i ? '0.5px solid var(--border)' : 'none', padding: '10px 12px', cursor: 'pointer' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                      <span style={{ fontSize: 10, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{fmt(c.last.created_at).replace(/, \d{4}/, '')}</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.last.direction === 'outgoing' ? 'You: ' : ''}{c.last.subject}</div>
                  </button>
                ))}
            </div>

            <div style={{ flex: '2 1 320px', minWidth: 0 }}>
              {sel === null && <div style={{ fontSize: 13, color: 'var(--muted)', padding: '10px 2px' }}>Choose a conversation, or email someone who requested a tour.</div>}
              {sel === 'new' && (
                <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
                  <select value={toEmail} onChange={e => setToEmail(e.target.value)} style={inp}>
                    <option value="">Choose a person who requested a tour…</option>
                    {requesters.map(q => <option key={q.email} value={q.email}>{q.name} · {q.email}</option>)}
                  </select>
                </div>
              )}
              {cur && (
                <>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{cur.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{cur.email}</div>
                  <div style={{ maxHeight: 340, overflowY: 'auto', display: 'grid', gap: 8, padding: '2px 2px 8px' }}>
                    {cur.list.map(m => (
                      <div key={m.id} style={{ justifySelf: m.direction === 'outgoing' ? 'end' : 'start', maxWidth: '88%', background: m.direction === 'outgoing' ? '#f1e9db' : '#fff', border: '0.5px solid var(--border)', borderRadius: 10, padding: '8px 11px' }}>
                        <div style={{ fontSize: 10.5, color: 'var(--muted)', marginBottom: 3 }}>{m.direction === 'outgoing' ? (m.sent_by || 'Docents') + ' → them' : cur.name} · {fmt(m.created_at)}</div>
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: '#555', marginBottom: 3 }}>{m.subject}</div>
                        <div style={{ fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.body}</div>
                      </div>
                    ))}
                    <div ref={bottom} />
                  </div>
                </>
              )}
              {sel !== null && (
                <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
                  <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" style={inp} />
                  <textarea value={reply} onChange={e => setReply(e.target.value)} rows={5} placeholder={cur ? 'Write your reply…' : 'Write your message…'} style={{ ...inp, resize: 'vertical' }} />
                  <div><button type="button" disabled={!!busy} onClick={send} style={btn(true, !!busy)}>{cur ? 'Send reply' : 'Send email'}</button>
                    <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 10 }}>Goes out from docents@; replies come back to the Docents mailbox.</span></div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
