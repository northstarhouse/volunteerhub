import { useState, useEffect } from 'react';
import { useVol } from '../App.jsx';
import QuarterHourSelect from './QuarterHourSelect.jsx';
import { call as docentMail } from '../lib/docentMail.js';
import { updateTourRequestStatus, updateTourRequestNotes, addTourToCalendar, setTourRequestCalendarEventId, setTourRequestArchived } from '../lib/db.js';

const GOLD = '#886c44';

// 'Handled by Venue Team' is set from the Portal when a request turns out to be a wedding or event inquiry and the venue
// team has replied (no docent tour needed).
const TOUR_STATUS_OPTIONS = ['Scheduled Tour', 'Contact Made', 'Dates Not Workable', 'Handled by Venue Team'];
export const STATUS_COLORS = {
  'Scheduled Tour':      { bg: '#e8f5e9', color: '#2e7d32' },
  'Contact Made':        { bg: '#fff8e1', color: '#8a6200' },
  'Dates Not Workable':  { bg: '#ffebee', color: '#b71c1c' },
  'Handled by Venue Team': { bg: '#ede7f6', color: '#5e35b1' },
};

export function fmtWhen(iso) {
  try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  catch { return iso; }
}

const inputSm = { fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '0.5px solid var(--border)', background: '#fff', color: 'var(--text)' };

function AddToCalendarRow({ request, onScheduled }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { ok: true, htmlLink } | { ok: false, error }

  const a = request.answers || {};
  const name = `${a.dt_first || ''} ${a.dt_last || ''}`.trim() || 'Someone';

  async function handleConfirm() {
    if (saving || !date || !time) return;
    setSaving(true);
    setResult(null);
    const description = [
      a.dt_email ? `Email: ${a.dt_email}` : null,
      a.dt_phone ? `Phone: ${a.dt_phone}` : null,
      a.dt_count ? `Participants: ${a.dt_count}` : null,
      a.dt_notes ? `Notes: ${a.dt_notes}` : null,
    ].filter(Boolean).join('\n');
    try {
      const res = await addTourToCalendar({
        summary: `Docent Tour with ${name}`,
        description,
        date,
        startTime: time,
        durationMin: 60,
      });
      if (res.ok) {
        setResult({ ok: true, htmlLink: res.htmlLink });
        setOpen(false);
        if (res.eventId) setTourRequestCalendarEventId(request.id, res.eventId, date).catch(() => {});
        onScheduled?.(res.eventId);
      } else {
        setResult({ ok: false, error: res.error || 'Failed to add to calendar.' });
      }
    } catch {
      setResult({ ok: false, error: 'Could not confirm the calendar update. Check the calendar before trying again.' });
    } finally {
      setSaving(false);
    }
  }

  // request.calendar_event_id is the persisted record of a past success
  // (survives a reload); result.ok is this session's own fresh success
  // (carries the htmlLink the persisted id alone doesn't).
  if (result?.ok || request.calendar_event_id) {
    return (
      <div style={{ fontSize: 12, color: '#2e7d32', marginTop: 8 }}>
        ✓ Added to Calendar{result?.htmlLink && <> — <a href={result.htmlLink} target="_blank" rel="noreferrer" style={{ color: '#2e7d32' }}>view</a></>}
      </div>
    );
  }

  return (
    <div style={{ marginTop: 8 }}>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost" style={{ fontSize: 11, padding: '5px 10px' }}>
          + Add Scheduled Docent Tour to Calendar
        </button>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <input type="date" aria-label="Tour date" disabled={saving} value={date} onChange={e => setDate(e.target.value)} style={inputSm} />
          <QuarterHourSelect ariaLabel="Tour time" disabled={saving} value={time} onChange={setTime} style={inputSm} />
          <button type="button" onClick={handleConfirm} disabled={saving || !date || !time} className="btn-gold" style={{ fontSize: 11, padding: '5px 12px', opacity: (saving || !date || !time) ? 0.6 : 1 }}>
            {saving ? 'Adding…' : 'Confirm'}
          </button>
          <button type="button" disabled={saving} onClick={() => { setOpen(false); setResult(null); }} className="btn-ghost" style={{ fontSize: 11, padding: '5px 10px' }}>Cancel</button>
        </div>
      )}
      {result?.ok === false && <div style={{ fontSize: 11, color: '#c0392b', marginTop: 4 }}>{result.error}</div>}
    </div>
  );
}

// Docents don't have Portal access, so this (shown on both their main
// Dashboard and their Docents area page) is the only place they can see --
// and now act on -- tour requests coming in from the public site's Docent
// Tour Form. Reads/writes nsh_form_responses directly (same table Portal's
// notification trigger inserts into), so it's always current.
// Email history with the person who made this request (newest first, tan = from North Star House, green = from them),
// plus a Send email button that writes to them from docents@.
function SendEmailRow({ request }) {
  const a = request.answers || {};
  const email = String(a.dt_email || '').trim();
  const first = String(a.dt_first || '').trim();
  const fullName = `${first} ${a.dt_last || ''}`.trim() || email;
  const greet = `Hi ${first || 'there'},\n\n\n\nThank you,\nNorth Star House Docents`;
  const [thread, setThread] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [compose, setCompose] = useState(false);
  const [subject, setSubject] = useState('Your North Star House tour request');
  const [body, setBody] = useState(greet);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (!email) return;
    docentMail({ action: 'list' }).then(l => setThread(l.success ? l.messages.filter(m => m.person_email === email.toLowerCase()).sort((x, y) => new Date(y.created_at) - new Date(x.created_at)) : []));
  }, [email]);
  if (!email) return null;

  async function send() {
    if (busy || !subject.trim() || !body.trim()) return;
    setBusy(true); setMsg(null);
    const r = await docentMail({ action: 'send', to: email, subject: subject.trim(), body: body.trim(), name: fullName });
    setBusy(false);
    if (!r.success) { setMsg({ bad: true, text: r.error || 'Could not send.' }); return; }
    setThread(t => [r.message, ...(t || [])].filter(Boolean));
    setMsg({ text: 'Sent from docents@.' }); setCompose(false); setBody(greet);
  }
  async function refresh() {
    const l = await docentMail({ action: 'sync' });
    const m = await docentMail({ action: 'list' });
    if (m.success) setThread(m.messages.filter(x => x.person_email === email.toLowerCase()).sort((x, y) => new Date(y.created_at) - new Date(x.created_at)));
    if (!l.success) setMsg({ bad: true, text: l.error || 'Could not check for new mail.' }); else setMsg({ text: l.imported ? l.imported + ' new message' + (l.imported === 1 ? '' : 's') + '.' : 'No new mail.' });
  }
  const swatch = c => <span style={{ display: 'inline-block', width: 11, height: 11, background: c, borderRadius: 2, marginRight: 6, verticalAlign: '-1px' }} />;
  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: '0.5px solid var(--border-light)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontFamily: "'Cardo','Georgia',serif", fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>Email history</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={refresh} className="btn-ghost" style={{ fontSize: 11, padding: '5px 10px' }}>Check for replies</button>
          <button type="button" onClick={() => { setCompose(c => !c); setMsg(null); }} className="btn-ghost" style={{ fontSize: 12, padding: '5px 12px' }}>✉ {compose ? 'Cancel' : 'Send email'}</button>
        </div>
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', margin: '6px 0 8px' }}>{swatch('#c9aa71')}From North Star House &nbsp; {swatch('#8fb08a')}From the client</div>
      {compose && (
        <div style={{ margin: '0 0 10px', padding: 10, background: '#faf7f1', border: '0.5px solid var(--border)', borderRadius: 8 }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>To: {fullName} · {email}</div>
          <input value={subject} onChange={e => setSubject(e.target.value)} style={{ ...inputSm, width: '100%', boxSizing: 'border-box', marginBottom: 6 }} />
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={6} style={{ ...inputSm, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }} />
          <div style={{ marginTop: 6 }}><button type="button" onClick={send} disabled={busy} className="btn-primary" style={{ fontSize: 12, padding: '6px 14px' }}>{busy ? 'Sending…' : 'Send'}</button></div>
        </div>
      )}
      {msg && <div style={{ fontSize: 12, marginBottom: 6, color: msg.bad ? '#a04545' : '#2e6b4f' }}>{msg.text}</div>}
      {thread === null ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>Loading…</div>
        : thread.length === 0 ? <div style={{ fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>No emails yet.</div>
        : thread.map(m => {
          const out = m.direction === 'outgoing';
          const open = openId === m.id;
          return (
            <div key={m.id} style={{ marginBottom: 6, background: out ? '#faf4ea' : '#eef4ec', borderLeft: '3px solid ' + (out ? '#c9aa71' : '#8fb08a'), borderRadius: 8 }}>
              <button type="button" onClick={() => setOpenId(open ? null : m.id)} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, textAlign: 'left', background: 'none', border: 'none', padding: '9px 12px', cursor: 'pointer', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10, color: out ? '#8a6a3a' : '#4a6b45' }}>{open ? '▼' : '▶'}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: out ? '#8a6a3a' : '#3f6a45' }}>{out ? 'Reply from ' + (m.sent_by || 'the docents') : 'Message from ' + (m.person_name || fullName)}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{out ? '· Sent to the client' : '· ' + m.person_email}</span>
                <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>{fmtWhen(m.created_at)}</span>
              </button>
              {open && (
                <div style={{ padding: '0 14px 12px 28px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#555', marginBottom: 4 }}>{m.subject}</div>
                  <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--text)' }}>{m.body}</div>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}

export default function TourRequestsCard({ requests }) {
  const { volunteer, session, setView } = useVol();
  const [items, setItems] = useState(requests);
  const [archivingId, setArchivingId] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [notesDraft, setNotesDraft] = useState({});
  const [savingNotesId, setSavingNotesId] = useState(null);
  const [editingNotesId, setEditingNotesId] = useState(null);

  useEffect(() => {
    setItems(requests);
    const drafts = {};
    requests.forEach(r => { drafts[r.id] = r.internal_notes || ''; });
    setNotesDraft(drafts);
  }, [requests]);

  async function handleStatusChange(id, value) {
    setSavingId(id);
    const ok = await updateTourRequestStatus(id, value || null, volunteer, session?.user?.id);
    if (ok) setItems(prev => prev.map(r => (r.id === id ? { ...r, tour_status: value || null } : r)));
    setSavingId(null);
  }

  async function handleArchive(id) {
    if (archivingId) return;
    setArchivingId(id);
    const ok = await setTourRequestArchived(id, true, volunteer, session?.user?.id);
    if (ok) setItems(prev => prev.filter(r => r.id !== id));
    setArchivingId(null);
  }

  function startEditingNotes(id) {
    setNotesDraft(prev => ({ ...prev, [id]: items.find(r => r.id === id)?.internal_notes || '' }));
    setEditingNotesId(id);
  }

  function cancelEditingNotes(id) {
    setNotesDraft(prev => ({ ...prev, [id]: items.find(r => r.id === id)?.internal_notes || '' }));
    setEditingNotesId(null);
  }

  async function handleSaveNotes(id) {
    if (savingNotesId === id) return;
    setSavingNotesId(id);
    const value = notesDraft[id] || '';
    const ok = await updateTourRequestNotes(id, value || null, volunteer, session?.user?.id);
    if (ok) {
      setItems(prev => prev.map(r => (r.id === id ? { ...r, internal_notes: value || null } : r)));
      setEditingNotesId(null);
    }
    setSavingNotesId(null);
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12 }}>
        Recent Tour Requests
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>No tour requests yet.</div>
      ) : items.map((r, i) => {
        const a = r.answers || {};
        const name = `${a.dt_first || ''} ${a.dt_last || ''}`.trim() || 'Someone';
        const statusStyle = r.tour_status ? (STATUS_COLORS[r.tour_status] || { bg: '#f0ebe2', color: GOLD }) : null;
        return (
          <div key={r.id} style={{ marginBottom: 16, padding: '16px 18px', background: '#fff', border: '0.5px solid var(--border)', borderLeft: '4px solid ' + (statusStyle ? statusStyle.color : '#d9cfbe'), borderRadius: 12, boxShadow: '0 1px 3px rgba(60,40,10,0.06)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontFamily: "'Cardo','Georgia',serif", fontSize: 20, fontWeight: 700, color: 'var(--text)', lineHeight: 1.2 }}>{name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>Requested {fmtWhen(r.created_at)}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {savingId === r.id && <span style={{ fontSize: 11, color: 'var(--muted)' }}>Saving…</span>}
                <select
                  value={r.tour_status || ''}
                  disabled={savingId === r.id}
                  onChange={e => handleStatusChange(r.id, e.target.value)}
                  style={{
                    fontSize: 12, fontWeight: statusStyle ? 700 : 500, padding: '6px 10px', borderRadius: 999,
                    border: statusStyle ? '1px solid transparent' : '0.5px solid var(--border)',
                    background: statusStyle ? statusStyle.bg : '#fff',
                    color: statusStyle ? statusStyle.color : 'var(--text)',
                    cursor: 'pointer',
                  }}
                >
                  <option value="">Set status…</option>
                  {TOUR_STATUS_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px 18px', marginTop: 14, padding: '12px 14px', background: '#faf7f1', borderRadius: 10 }}>
              {[
                ['Email', a.dt_email && <a href={'mailto:' + a.dt_email} style={{ color: GOLD, textDecoration: 'none', wordBreak: 'break-all' }}>{a.dt_email}</a>],
                ['Phone', a.dt_phone && <a href={'tel:' + String(a.dt_phone).replace(/[^0-9+]/g, '')} style={{ color: GOLD, textDecoration: 'none' }}>{a.dt_phone}</a>],
                ['Preferred dates', a.dt_dates],
                ['Participants', a.dt_count],
              ].filter(x => x[1]).map(([label, value]) => (
                <div key={label}>
                  <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.9, textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 13.5, color: 'var(--text)', fontWeight: 500 }}>{value}</div>
                </div>
              ))}
            </div>

            {(() => {
              const raw = String(a.dt_notes || '');
              const cut = raw.search(/Tour cost estimate:/i);
              const message = (cut >= 0 ? raw.slice(0, cut) : raw).trim();
              const estimate = cut >= 0 ? raw.slice(cut).replace(/^Tour cost estimate:\s*/i, '').trim() : '';
              return (
                <>
                  {message && (
                    <div style={{ marginTop: 12, padding: '10px 14px', borderLeft: '3px solid #c9aa71', background: '#fffdf8', fontSize: 14, lineHeight: 1.5, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{message}</div>
                  )}
                  {estimate && (
                    <div style={{ marginTop: 10, display: 'inline-block', fontSize: 12, fontWeight: 600, color: '#6b5232', background: '#f1e9db', borderRadius: 999, padding: '4px 12px' }}>Estimate: {estimate.replace(/\.$/, '')}</div>
                  )}
                </>
              );
            })()}

            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 auto' }}>
                <AddToCalendarRow request={r} onScheduled={eventId => {
              setItems(prev => prev.map(x => (x.id === r.id ? { ...x, calendar_event_id: eventId || x.calendar_event_id } : x)));
              if (!r.tour_status) handleStatusChange(r.id, 'Scheduled Tour');
            }} />
              </div>
              <button type="button" onClick={() => handleArchive(r.id)} disabled={archivingId === r.id}
                title="Move to Past Tours" className="btn-ghost" style={{ fontSize: 11, padding: '6px 12px' }}>
                {archivingId === r.id ? 'Archiving…' : 'Archive'}
              </button>
            </div>
            <SendEmailRow request={r} />
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '0.5px solid var(--border-light)' }}>
              <div style={{ fontFamily: "'Cardo','Georgia',serif", fontSize: 17, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>Internal notes</div>
              {editingNotesId === r.id ? (
                <>
                  <textarea
                    value={notesDraft[r.id] || ''}
                    onChange={e => setNotesDraft(prev => ({ ...prev, [r.id]: e.target.value }))}
                    placeholder="Add Internal Notes Here"
                    rows={2}
                    autoFocus
                    style={{ ...inputSm, width: '100%', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                    <button type="button" onClick={() => cancelEditingNotes(r.id)} disabled={savingNotesId === r.id}
                      className="btn-ghost" style={{ fontSize: 11, padding: '4px 10px' }}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveNotes(r.id)}
                      disabled={savingNotesId === r.id}
                      className="btn-gold"
                      style={{ fontSize: 11, padding: '4px 10px', opacity: savingNotesId === r.id ? 0.6 : 1 }}
                    >
                      {savingNotesId === r.id ? 'Saving…' : 'Save Note'}
                    </button>
                  </div>
                </>
              ) : r.internal_notes ? (
                <div style={{ background: 'var(--light)', border: '0.5px solid var(--border)', borderRadius: 8, padding: '8px 10px' }}>
                  <div style={{ fontSize: 12, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{r.internal_notes}</div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                    <button type="button" onClick={() => startEditingNotes(r.id)} className="btn-ghost" style={{ fontSize: 11, padding: '3px 10px' }}>
                      Edit Note
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => startEditingNotes(r.id)} className="btn-ghost" style={{ fontSize: 11, padding: '5px 10px' }}>
                  + Add Note
                </button>
              )}
            </div>
          </div>
        );
      })}
      <button type="button" onClick={() => setView('past-tours')} className="btn-ghost"
        style={{ display: 'block', width: '100%', marginTop: 14, fontSize: 12 }}>
        Past Tours
      </button>
    </div>
  );
}
