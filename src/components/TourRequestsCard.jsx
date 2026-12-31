import { useState, useEffect } from 'react';
import { useVol } from '../App.jsx';
import QuarterHourSelect from './QuarterHourSelect.jsx';
import { call as docentMail } from '../lib/docentMail.js';
import { updateTourRequestStatus, updateTourRequestNotes, addTourToCalendar, setTourRequestCalendarEventId, setTourRequestArchived } from '../lib/db.js';

const GOLD = '#886c44';
const BROWN = '#6b5232';
const CREAM = '#faf7f1';
const TAN = '#c9aa71';
const GREEN = '#8fb08a';
const LINE = '#e8dcc6';
const SERIF = "'Cardo','Georgia',serif";

// 'Handled by Venue Team' is set from the Portal when a request turns out to be a wedding or event inquiry and the venue
// team has replied (no docent tour needed).
const TOUR_STATUS_OPTIONS = ['Scheduled Tour', 'Contact Made', 'Dates Not Workable', 'Handled by Venue Team'];
export const STATUS_COLORS = {
  'Scheduled Tour':      { bg: '#e8f5e9', color: '#2e7d32' },
  'Contact Made':        { bg: '#fff8e1', color: '#8a6200' },
  'Dates Not Workable':  { bg: '#ffebee', color: '#b71c1c' },
  'Handled by Venue Team': { bg: '#ede7f6', color: '#5e35b1' },
};

// Date only (no time of day), for when a request came in.
export function fmtDay(iso) {
  try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return iso; }
}

export function fmtWhen(iso) {
  try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  catch { return iso; }
}

const inputSm = { fontSize: 12, padding: '6px 9px', borderRadius: 8, border: '0.5px solid var(--border)', background: '#fff', color: 'var(--text)' };

const ICONS = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14.5a6 6 0 013.5 5.5" /></>,
  chat: <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.3A8 8 0 1121 12z" />,
  coins: <><ellipse cx="9" cy="7" rx="6" ry="3" /><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M15 10.5c3 0 6 1.2 6 2.8v4c0 1.7-2.7 3-6 3-2 0-3.8-.5-4.9-1.3" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9M10 13h4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
};
function Ic({ n, size = 18, color = GOLD, sw = 1.7 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>{ICONS[n]}</svg>;
}
const btnOutline = { display: 'inline-flex', alignItems: 'center', gap: 7, background: '#fff', color: BROWN, border: `1px solid ${TAN}`, borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
// Buttons in the Actions row share the width evenly.
// Each action button keeps the width of its own label; the row wraps to a second line when the card is narrow instead of squeezing them together.
const FILL = { width: '100%', minWidth: 0, boxSizing: 'border-box', justifyContent: 'center', whiteSpace: 'nowrap' };
const btnPrimary = { ...btnOutline, background: `linear-gradient(180deg, ${GOLD}, ${BROWN})`, color: '#fff', border: `1px solid ${BROWN}`, boxShadow: '0 1px 2px rgba(60,40,10,0.25)' };
const cap = { fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: GOLD };

function Flourish({ children, right, size = 15, light = false, plain = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: plain ? 7 : 10, flexWrap: 'wrap', rowGap: 4, minWidth: 0 }}>
      {plain && <span style={{ color: '#fff', fontSize: 15, width: 15, textAlign: 'center', flexShrink: 0 }}>✦</span>}
      <div style={{ fontFamily: SERIF, fontSize: size, fontWeight: 700, color: light ? '#fff' : BROWN, lineHeight: 1.1, whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</div>
      {plain ? <span style={{ color: '#fff', opacity: 0.85 }}>–</span> : (<>
      <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${light ? 'rgba(255,255,255,0.75)' : TAN}, transparent)`, minWidth: 14 }} />
      <span style={{ color: light ? '#fff' : GOLD, fontSize: 15 }}>✦</span>
      <div style={{ flex: 1, height: 1, background: `linear-gradient(270deg, ${light ? 'rgba(255,255,255,0.75)' : TAN}, transparent)`, minWidth: 14 }} />
      </>)}
      {right}
    </div>
  );
}

function AddToCalendar({ request, onScheduled }) {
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
      const res = await addTourToCalendar({ summary: `Docent Tour with ${name}`, description, date, startTime: time, durationMin: 60 });
      if (res.ok) {
        setResult({ ok: true, htmlLink: res.htmlLink });
        setOpen(false);
        if (res.eventId) setTourRequestCalendarEventId(request.id, res.eventId, date, time).catch(() => {});
        onScheduled?.(res.eventId, date, time);
      } else {
        setResult({ ok: false, error: res.error || 'Failed to add to calendar.' });
      }
    } catch {
      setResult({ ok: false, error: 'Could not confirm the calendar update. Check the calendar before trying again.' });
    } finally {
      setSaving(false);
    }
  }

  if (result?.ok || request.calendar_event_id) {
    const dayTxt = request.tour_date && !isNaN(new Date(String(request.tour_date).slice(0, 10) + 'T12:00:00'))
      ? new Date(String(request.tour_date).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
      : '';
    const tm = /^(\d{1,2}):(\d{2})/.exec(String(request.tour_time || ''));
    const timeTxt = tm ? new Date(2000, 0, 1, +tm[1], +tm[2]).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    return (
      <span style={{ ...btnOutline, ...FILL, cursor: 'default', color: '#2e7d32', borderColor: '#b9d9bb', background: '#f3faf3' }}>
        <Ic n="calendar" size={16} color="#2e7d32" /> {dayTxt ? dayTxt + (timeTxt ? ' · ' + timeTxt : '') : 'Added to Calendar'}{result?.htmlLink && <a href={result.htmlLink} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 500 }}>view</a>}
      </span>
    );
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} style={{ ...btnOutline, ...FILL }}><Ic n="calendar" size={16} /> Add to Calendar</button>;
  }
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <input type="date" aria-label="Tour date" disabled={saving} value={date} onChange={e => setDate(e.target.value)} style={inputSm} />
      <QuarterHourSelect ariaLabel="Tour time" disabled={saving} value={time} onChange={setTime} style={inputSm} />
      <button type="button" onClick={handleConfirm} disabled={saving || !date || !time} style={{ ...btnPrimary, padding: '7px 14px', opacity: (saving || !date || !time) ? 0.6 : 1 }}>{saving ? 'Adding…' : 'Confirm'}</button>
      <button type="button" disabled={saving} onClick={() => { setOpen(false); setResult(null); }} style={{ ...btnOutline, padding: '7px 12px' }}>Cancel</button>
      {result?.ok === false && <span style={{ fontSize: 11, color: '#c0392b' }}>{result.error}</span>}
    </span>
  );
}

// Email history with the person who made this request (newest first, tan = from North Star House, green = from them),
// the compose box (opened by Send Email / Suggest New Date), and the internal note.
function EmailHistoryCard({ request, composeReq, note, onClose }) {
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
    if (!email) return undefined;
    let alive = true;
    const load = () => docentMail({ action: 'list' }).then(l => { if (alive) setThread(l.success ? l.messages.filter(m => m.person_email === email.toLowerCase()).sort((x, y) => new Date(y.created_at) - new Date(x.created_at)) : []); });
    // Show what is saved, then pull in new replies from the Docents mailbox, and keep checking while this is open.
    const check = () => docentMail({ action: 'sync' }).then(l => { if (l && l.success && l.imported) return load(); return null; }).catch(() => null);
    load().then(check);
    const t = setInterval(check, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [email]);
  useEffect(() => {
    if (!composeReq) return;
    setSubject(composeReq.subject); setBody(composeReq.body); setCompose(true); setMsg(null);
  }, [composeReq]);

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
    setMsg(!l.success ? { bad: true, text: l.error || 'Could not check for new mail.' } : { text: l.imported ? l.imported + ' new message' + (l.imported === 1 ? '' : 's') + '.' : 'No new mail.' });
  }
  const swatch = c => <span style={{ display: 'inline-block', width: 13, height: 13, background: c, borderRadius: 3, marginRight: 7, verticalAlign: '-2px' }} />;
  const { r, editingNotesId, notesDraft, setNotesDraft, savingNotesId, startEditingNotes, cancelEditingNotes, handleSaveNotes } = note;

  return (
    <div style={{ marginTop: 0, padding: '10px 16px 12px', background: '#fff', border: `1px solid ${LINE}`, borderTop: `1px dashed ${TAN}`, borderRadius: '0 0 14px 14px', boxShadow: '0 1px 4px rgba(60,40,10,0.07)', animation: 'nshHistoryPop .22s ease-out', transformOrigin: 'top' }}>
      <style>{'@keyframes nshHistoryPop{from{opacity:0;transform:translateY(-8px) scaleY(.96)}to{opacity:1;transform:none}}'}</style>
      <Flourish size={13} right={
        <span style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
          {editingNotesId !== r.id && <button type="button" onClick={() => startEditingNotes(r.id)} style={{ ...btnOutline, padding: '5px 9px' }}><Ic n="plus" size={14} /> {r.internal_notes ? 'Note' : 'Add Note'}</button>}
        </span>
      }>Email History</Flourish>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', margin: '12px 0', fontSize: 12.5, color: '#6b5f4d' }}>
        <span>{swatch(TAN)}From North Star House</span><span>{swatch(GREEN)}From the client</span>
        {email && <button type="button" onClick={refresh} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: GOLD, fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>Check for replies</button>}
      </div>

      {(r.internal_notes || editingNotesId === r.id) && (
        <div style={{ marginBottom: 12, padding: '10px 14px', background: CREAM, border: `1px solid ${LINE}`, borderRadius: 10 }}>
          <div style={{ ...cap, marginBottom: 5 }}>Internal note</div>
          {editingNotesId === r.id ? (
            <>
              <textarea value={notesDraft[r.id] || ''} onChange={e => setNotesDraft(prev => ({ ...prev, [r.id]: e.target.value }))} placeholder="Add Internal Notes Here" rows={3} autoFocus
                style={{ ...inputSm, width: '100%', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit' }} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" onClick={() => cancelEditingNotes(r.id)} disabled={savingNotesId === r.id} style={{ ...btnOutline, padding: '5px 12px', fontSize: 12 }}>Cancel</button>
                <button type="button" onClick={() => handleSaveNotes(r.id)} disabled={savingNotesId === r.id} style={{ ...btnPrimary, padding: '5px 14px', fontSize: 12, opacity: savingNotesId === r.id ? 0.6 : 1 }}>{savingNotesId === r.id ? 'Saving…' : 'Save Note'}</button>
              </div>
            </>
          ) : <div style={{ fontSize: 13.5, color: 'var(--text)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{r.internal_notes}</div>}
        </div>
      )}

      {compose && (
        <div style={{ margin: '0 0 12px', padding: 12, background: CREAM, border: `1px solid ${LINE}`, borderRadius: 10 }}>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>To: {fullName} · {email} · from docents@</div>
          <input value={subject} onChange={e => setSubject(e.target.value)} style={{ ...inputSm, width: '100%', boxSizing: 'border-box', marginBottom: 6 }} />
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={7} style={{ ...inputSm, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }} />
          <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
            <button type="button" onClick={send} disabled={busy} style={{ ...btnPrimary, padding: '7px 18px', opacity: busy ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send'}</button>
            <button type="button" onClick={() => setCompose(false)} style={{ ...btnOutline, padding: '7px 14px' }}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <div style={{ fontSize: 12.5, marginBottom: 8, color: msg.bad ? '#a04545' : '#2e6b4f' }}>{msg.text}</div>}

      {thread === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>
        : thread.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '22px 10px', background: CREAM, borderRadius: 12 }}>
            <Ic n="mail" size={34} color={GOLD} sw={1.4} />
            <div style={{ fontStyle: 'italic', fontSize: 14, color: '#5a4a33', marginTop: 6 }}>No emails yet.</div>
          </div>
        ) : thread.map(m => {
          const out = m.direction === 'outgoing';
          const open = openId === m.id;
          return (
            <div key={m.id} style={{ marginBottom: 8, background: out ? '#faf4ea' : '#eef4ec', borderLeft: '4px solid ' + (out ? TAN : GREEN), borderRadius: 10 }}>
              <button type="button" onClick={() => setOpenId(open ? null : m.id)} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, textAlign: 'left', background: 'none', border: 'none', padding: '11px 14px', cursor: 'pointer', flexWrap: 'wrap', fontFamily: 'inherit' }}>
                <span style={{ fontSize: 10, color: out ? '#8a6a3a' : '#4a6b45' }}>{open ? '▼' : '▶'}</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: out ? '#8a6a3a' : '#3f6a45' }}>{out ? 'Reply from ' + (m.sent_by || 'the docents') : 'Message from ' + (m.person_name || fullName)}</span>
                <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{out ? '· Sent to the client' : '· ' + m.person_email}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 'auto' }}>{fmtWhen(m.created_at)}</span>
              </button>
              {open && (
                <div style={{ padding: '0 16px 14px 30px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: '#555', marginBottom: 4 }}>{m.subject}</div>
                  <div style={{ fontSize: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--text)', lineHeight: 1.5 }}>{m.body}</div>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}

// Docents don't have Portal access, so this (shown on both their main
// Dashboard and their Docents area page) is the only place they can see --
// and act on -- tour requests coming in from the public site's Docent
// Tour Form.
export default function TourRequestsCard({ requests }) {
  const { volunteer, session, setView } = useVol();
  const [items, setItems] = useState(requests);
  const [archivingId, setArchivingId] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [notesDraft, setNotesDraft] = useState({});
  const [savingNotesId, setSavingNotesId] = useState(null);
  const [editingNotesId, setEditingNotesId] = useState(null);
  const [composeReqs, setComposeReqs] = useState({});
  const [histOpen, setHistOpen] = useState({});
  const [waiting, setWaiting] = useState({}); // email -> true when their latest message is a reply we haven't answered

  useEffect(() => {
    let alive = true;
    const load = () => docentMail({ action: 'list' }).then(l => {
      if (!alive || !l || !l.success) return;
      const latest = {};
      (l.messages || []).forEach(m => { const k = String(m.person_email || '').toLowerCase(); if (!latest[k] || new Date(m.created_at) > new Date(latest[k].created_at)) latest[k] = m; });
      const w = {}; Object.keys(latest).forEach(k => { if (latest[k].direction === 'incoming') w[k] = true; });
      setWaiting(w);
    }).catch(() => null);
    const check = () => docentMail({ action: 'sync' }).then(() => load()).catch(() => load());
    check();
    const t = setInterval(check, 60000);
    return () => { alive = false; clearInterval(t); };
  }, []);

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
  function openCompose(r, kind) {
    const a = r.answers || {};
    const first = String(a.dt_first || '').trim() || 'there';
    const subject = kind === 'newdate' ? 'Rescheduling your North Star House tour' : 'Your North Star House tour request';
    const body = kind === 'newdate'
      ? `Hi ${first},\n\nThank you for your interest in a private tour of North Star House. Unfortunately we are not able to host a tour on ${a.dt_dates || 'the date you requested'}. Would another date work for your group? Please send us a few dates that suit you and we will do our best to make one work.\n\nThank you,\nNorth Star House Docents`
      : `Hi ${first},\n\n\n\nThank you,\nNorth Star House Docents`;
    setComposeReqs(prev => ({ ...prev, [r.id]: { subject, body, n: ((prev[r.id] || {}).n || 0) + 1 } }));
    setHistOpen(prev => ({ ...prev, [r.id]: true }));
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontFamily: SERIF, fontSize: 13, fontWeight: 700, color: GOLD, textTransform: 'uppercase', letterSpacing: 1.6, margin: '0 2px 12px' }}>
        Recent Tour Requests
      </div>
      {items.length === 0 ? (
        <div className="card" style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic' }}>No tour requests yet.</div>
      ) : items.map(r => {
        const a = r.answers || {};
        const name = `${a.dt_first || ''} ${a.dt_last || ''}`.trim() || 'Someone';
        const statusStyle = r.tour_status ? (STATUS_COLORS[r.tour_status] || { bg: '#f0ebe2', color: GOLD }) : null;
        const raw = String(a.dt_notes || '');
        const cut = raw.search(/Tour cost estimate:/i);
        const message = (cut >= 0 ? raw.slice(0, cut) : raw).trim();
        const estimate = cut >= 0 ? raw.slice(cut).replace(/^Tour cost estimate:\s*/i, '').trim() : '';
        const facts = [
          ['mail', 'Email', a.dt_email && <a href={'mailto:' + a.dt_email} style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' }}>{a.dt_email}</a>, true],
          ['phone', 'Phone', a.dt_phone && <a href={'tel:' + String(a.dt_phone).replace(/[^0-9+]/g, '')} style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' }}>{a.dt_phone}</a>, true],
          ['calendar', 'Preferred date(s)', a.dt_dates, true],
          ['users', 'Participants', a.dt_count],
        ].filter(x => x[2]);
        const estimateAmt = estimate ? (estimate.match(/\$[\d,]+(?:\.\d+)?/) || [estimate.replace(/\.$/, '')])[0] : '';
        if (estimate) facts.push(['coins', 'Estimate', estimateAmt]);
        const isPair = f => f[0] === 'users' || f[0] === 'coins';
        const pairItems = facts.filter(isPair);
        const gridFacts = facts.filter(f => !isPair(f));
        const statusEl = (
          <select
            value={r.tour_status || ''}
            disabled={savingId === r.id}
            onChange={e => handleStatusChange(r.id, e.target.value)}
            title="Tour status"
            className="tr-status"
            style={{ ...btnOutline, ...FILL, background: '#fdfbf6', color: r.tour_status ? GOLD : BROWN, fontWeight: 600 }}
          >
            <option value="">Set status…</option>
            {TOUR_STATUS_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        );
        return (
          <div key={r.id} style={{ marginBottom: 22 }}>
            <div style={{ padding: '14px 16px', background: '#fff', border: `1px solid ${TAN}`, borderRadius: histOpen[r.id] ? '14px 14px 0 0' : 14, boxShadow: '0 1px 4px rgba(60,40,10,0.07)' }}>
              <div style={{ marginBottom: message ? 10 : 0 }}>
                <div style={{ padding: '9px 16px 9px 44px', background: 'linear-gradient(180deg, rgba(136,108,68,0.95), rgba(107,82,50,0.95))', borderRadius: '13px 13px 0 0', margin: '-14px -16px 0' }}>
                  <Flourish light plain size={14} right={<div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#fff', whiteSpace: 'nowrap' }}>{fmtDay(r.created_at)}{waiting[String(a.dt_email || '').trim().toLowerCase()] && <button type="button" onClick={() => setHistOpen(prev => ({ ...prev, [r.id]: true }))} style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 10.5, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: '#fff', background: '#b8463a', borderRadius: 999, padding: '3px 9px' }}>New reply</button>}</div>}>{name}</Flourish>
                </div>
              {gridFacts.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', overflow: 'hidden' }}>
                  {(() => { let col = 0; return gridFacts.map(([icon, label, value, full]) => { const c = full ? 0 : col; col = full ? 0 : (col + 1) % 2; const thin = icon === 'users' || icon === 'coins'; const first = gridFacts[0][0] === icon; if (thin) return (
                    <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 11px', boxShadow: c ? `-1px 0 0 ${LINE}` : 'none', borderTop: first ? 'none' : `1px solid ${LINE}`, minWidth: 0, fontSize: 12.5, flexWrap: 'wrap' }}>
                      <span style={{ width: 22, height: 22, borderRadius: 6, background: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Ic n={icon} size={14} /></span>
                      <span style={{ ...cap, color: '#8a7a5f', fontSize: 9.5 }}>{label}</span>
                      <span style={{ fontWeight: 600, color: 'var(--text)' }}>{value}</span>
                    </div>
                  ); return (
                    <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 11px', gridColumn: full ? '1 / -1' : 'auto', boxShadow: c ? `-1px 0 0 ${LINE}` : 'none', borderTop: first ? 'none' : `1px solid ${LINE}`, minWidth: 0 }}>
                      <span style={{ width: 30, height: 30, borderRadius: 8, background: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Ic n={icon} size={16} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ ...cap, color: '#8a7a5f', fontSize: 9.5 }}>{label}</div>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginTop: 1, overflowWrap: 'anywhere', lineHeight: 1.25 }}>{value}</div>
                      </div>
                    </div>
                  ); }); })()}
                </div>
              )}
              {pairItems.length > 0 && (
                <div className="tr-pair" style={{ display: 'flex', overflow: 'hidden', borderTop: gridFacts.length > 0 ? `1px solid ${LINE}` : 'none' }}>
                  {pairItems.map(([icon, label, value], i) => (
                    <div key={label} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'center', gap: 9, padding: '8px 11px', boxShadow: i ? `-1px 0 0 ${LINE}` : 'none', fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden' }}>
                      <span style={{ width: 30, display: 'inline-flex', justifyContent: 'center', flexShrink: 0 }}><Ic n={icon} size={16} /></span>
                      <span className="tr-word" style={{ ...cap, color: '#8a7a5f', fontSize: 9.5 }}>{label}</span>
                      <span style={{ fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</span>
                    </div>
                  ))}
                </div>
              )}
              </div>

              {message && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 10, padding: '9px 12px', background: '#fdfbf6', border: `1px solid ${LINE}`, borderLeft: `3px solid ${GOLD}`, borderRadius: 10 }}>
                  <Ic n="chat" size={20} sw={1.5} />
                  <div style={{ minWidth: 0 }}>
                    <div style={cap}>Client question</div>
                    <div style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--text)', marginTop: 2, whiteSpace: 'pre-wrap' }}>{message}</div>
                  </div>
                </div>
              )}

              <div style={{ marginTop: message ? 6 : 0, paddingTop: 10, borderTop: `1px solid ${LINE}`, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, alignItems: 'stretch' }}>
                    {a.dt_email && <button type="button" onClick={() => openCompose(r, 'send')} style={{ ...btnPrimary, ...FILL }}><Ic n="mail" size={16} color="#fff" /> Send Email</button>}
                    <button type="button" onClick={() => setHistOpen(prev => ({ ...prev, [r.id]: !prev[r.id] }))} style={{ ...btnOutline, ...FILL }}><Ic n="chat" size={16} /> {histOpen[r.id] ? 'Hide History' : 'Email History'}</button>
                    {statusEl}
                    <AddToCalendar request={r} onScheduled={(eventId, tourDay, tourTime) => {
                      setItems(prev => prev.map(x => (x.id === r.id ? { ...x, calendar_event_id: eventId || x.calendar_event_id, tour_date: tourDay || x.tour_date, tour_time: tourTime || x.tour_time } : x)));
                      if (!r.tour_status) handleStatusChange(r.id, 'Scheduled Tour');
                    }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                    <button type="button" onClick={() => handleArchive(r.id)} disabled={archivingId === r.id} title="Move to Past Tours" style={{ background: 'none', border: 'none', padding: '4px 6px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 11.5, color: '#9a8f7c', textDecoration: 'underline' }}>{archivingId === r.id ? 'Archiving…' : 'Archive'}</button>
                  </div>
                </div>
              </div>
            </div>

            {histOpen[r.id] && <EmailHistoryCard onClose={() => setHistOpen(prev => ({ ...prev, [r.id]: false }))} request={r} composeReq={composeReqs[r.id]} note={{ r, editingNotesId, notesDraft, setNotesDraft, savingNotesId, startEditingNotes, cancelEditingNotes, handleSaveNotes }} />}
          </div>
        );
      })}
      <button type="button" onClick={() => setView('past-tours')} className="btn-ghost"
        style={{ display: 'block', width: '100%', marginTop: 6, fontSize: 12 }}>
        Past Tours
      </button>
    </div>
  );
}
