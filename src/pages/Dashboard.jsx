import { useState, useEffect } from 'react';
import { Cake, Megaphone } from 'lucide-react';
import { useVol } from '../App.jsx';
import {
  fetchAllActiveVolunteers, fetchMyOnboardingPacket, fetchOotNotices, fetchCalendarEvents, parseIcalDate, photoUrl,
  matchVolunteerAreas, fetchAnnouncements,
  fetchHours, getVolunteerHours, MONTHS, getZodiacSign, fetchOpResources, fetchCommitteeEvents,
  fetchRecentTourRequests, fetchUpcomingEventCards, updateCommitteeEvent,
  SOLD_OUT_RIBBON_WRAP, SOLD_OUT_RIBBON_BAND,
} from '../lib/db.js';
import { occurrencesInRange } from '../lib/calendarOccurrences.js';
import TourRequestsCard from '../components/TourRequestsCard.jsx';
import PublicTourRsvpsCard from '../components/PublicTourRsvpsCard.jsx';
import EventsVotingCard from '../components/EventsVotingCard.jsx';
import MediaChecklistCard from '../components/MediaChecklistCard.jsx';

const GOLD = '#886c44';

// Staff and board members also use the Portal; they get a shortcut to it in the top right.
const PORTAL_URL = 'https://northstarhouse.github.io/Portal/';
const CALENDAR_PUBLIC_URL = 'https://calendar.google.com/calendar/embed?src=thenorthstarhouse%40gmail.com';
// Thin gold line that runs on from a card title to the edge of the card.
const TitleRule = () => <span aria-hidden="true" style={{ flex: 1, height: 1, marginLeft: 6, background: 'linear-gradient(90deg, rgba(136,108,68,0.55), rgba(136,108,68,0.06))' }} />;
const hasPortal = (team) => String(team || '').split(/[|,]/).some(t => ['staff', 'board member'].includes(t.trim().toLowerCase()));

function PageHeader({ name, team }) {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <div style={{ padding: '22px 20px 16px', borderBottom: '0.5px solid var(--border-light)', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div>
        <div style={{ fontSize: 12, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: 500, marginBottom: 4 }}>{today}</div>
        <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "'Cardo','Georgia',serif", color: 'var(--gold)' }}>
          Hey, {name}
        </div>
      </div>
      {hasPortal(team) && (
        <a href={PORTAL_URL} target="_blank" rel="noopener noreferrer" className="btn-gold" style={{ textDecoration: 'none', fontSize: 13, padding: '9px 18px', flexShrink: 0 }}>Leadership Portal ↗</a>
      )}
    </div>
  );
}

// Same categories, colors and layout as "Happening This Week at North Star House" on the Portal home page.
const EVENT_TYPE = (title) => {
  const tl = title.toLowerCase();
  const isConstruction = /construction/.test(tl);
  const isWeekly = /research group/.test(tl);
  const isDocent = !isConstruction && !isWeekly && /docent/.test(tl);
  const isEstate = !isDocent && !isConstruction && !isWeekly && /estate|walk.?thr|sierra|\(j\)|tour/.test(tl);
  if (isWeekly) return { label: 'Weekly Program', color: '#5e35b1', bg: '#ede7f6' };
  if (isConstruction) return { label: 'Construction', color: '#6d4c41', bg: '#efe6e0' };
  if (isDocent) return { label: 'Docent Tour', color: '#2e7d32', bg: '#e8f5e9' };
  if (isEstate) return { label: 'Estate Tour', color: '#c2185b', bg: '#fce4ec' };
  if (/wedding/.test(tl)) return { label: 'Wedding', color: '#b71c1c', bg: '#ffebee' };
  if (/committee/.test(tl)) return { label: 'Committee', color: '#e65100', bg: '#fff3e0' };
  if (/meeting/.test(tl)) return { label: 'Meeting', color: '#f6c900', bg: '#fff9c4' };
  if (/creative|class/.test(tl)) return { label: 'Creative', color: '#00838f', bg: '#e0f7fa' };
  if (/event|party/.test(tl)) return { label: 'Event', color: '#1565c0', bg: '#e3f2fd' };
  if (/goal/.test(tl)) return { label: 'Goals', color: '#f57c00', bg: '#fff8e1' };
  return { label: 'Other', color: GOLD, bg: '#f0ebe2' };
};

const DAY_FMT = { weekday: 'short', month: 'short', day: 'numeric' };

function ThisWeekCard({ events }) {
  const todayStr = new Date().toLocaleDateString('en-US', DAY_FMT);
  const fmt = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return (
    <div className="card" style={{ height: '100%', boxSizing: 'border-box' }}>
      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--gold)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        Happening This Week at North Star House
        <TitleRule />
      </div>
      {events === null && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>}
      {events !== null && events.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>No upcoming events in the next 7 days.</div>
      )}
      {events !== null && events.map((ev, i) => {
        const start = ev._occStart || parseIcalDate(ev['DTSTART']);
        const isAllDay = ev['DTSTART'] && ev['DTSTART'].replace(/[^0-9TZ]/g, '').length === 8;
        const dayStr = start ? start.toLocaleDateString('en-US', DAY_FMT) : '';
        const isToday = !!start && dayStr === todayStr;
        const prev = i > 0 ? events[i - 1] : null;
        const prevStart = prev ? (prev._occStart || parseIcalDate(prev['DTSTART'])) : null;
        const newDay = !!(prevStart && start && prevStart.toLocaleDateString('en-US', DAY_FMT) !== dayStr);
        let end = ev._occEnd || (ev['DTEND'] ? parseIcalDate(ev['DTEND']) : null);
        if (!end && ev['DURATION'] && start) {
          const dur = ev['DURATION'];
          let ms = 0;
          const wk = dur.match(/(\d+)W/); if (wk) ms += parseInt(wk[1], 10) * 7 * 86400000;
          const dy = dur.match(/(\d+)D/); if (dy) ms += parseInt(dy[1], 10) * 86400000;
          const hr = dur.match(/(\d+)H/); if (hr) ms += parseInt(hr[1], 10) * 3600000;
          const mn = dur.match(/(\d+)M/); if (mn) ms += parseInt(mn[1], 10) * 60000;
          if (ms > 0) end = new Date(start.getTime() + ms);
        }
        const timeStr = isAllDay ? 'All day' : (end && end > start) ? `${fmt(start)} – ${fmt(end)}` : fmt(start);
        const title = (ev['SUMMARY'] || 'Untitled').replace(/\\,/g, ',').replace(/\\n/g, ' ');
        const { label, color, bg } = EVENT_TYPE(title);
        return (
          <div key={i} style={{
            display: 'flex', gap: 12, alignItems: 'flex-start',
            marginBottom: 10, marginTop: newDay ? 16 : 0,
            background: isToday ? '#fffbf0' : 'transparent',
            border: isToday ? '0.5px solid #e8d9b0' : 'none',
            borderTop: newDay && !isToday ? '1.5px solid #d9cfba' : undefined,
            borderRadius: isToday ? 8 : 0,
            padding: isToday ? '8px 10px' : (newDay ? '12px 0 0' : '2px 0'),
          }}>
            <div style={{ minWidth: 6, height: 6, borderRadius: '50%', background: color, marginTop: 6, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 14, fontWeight: isToday ? 700 : 500, color: 'var(--text)' }}>{title}</span>
                {isToday && <span style={{ fontSize: 11, fontWeight: 600, color: GOLD, textTransform: 'uppercase', letterSpacing: 0.8 }}>Today</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{dayStr}{timeStr !== 'All day' ? ` · ${timeStr}` : ''}</div>
            </div>
            <span style={{ fontSize: 12, background: bg, color, borderRadius: 20, fontWeight: 500, flexShrink: 0, width: 106, textAlign: 'center', display: 'inline-block', padding: '2px 0' }}>{label}</span>
          </div>
        );
      })}
      {events !== null && events.length > 0 && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '0.5px solid var(--border-light)', fontSize: 12, color: 'var(--muted)' }}>Synced from Google Calendar</div>
      )}
      <a href={CALENDAR_PUBLIC_URL} target="_blank" rel="noreferrer" className="btn-ghost" style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 12, textAlign: 'center', textDecoration: 'none' }}>View Full Calendar</a>
    </div>
  );
}

function Avatar({ v, size = 36 }) {
  const initials = `${(v['First Name'] || '')[0] || ''}${(v['Last Name'] || '')[0] || ''}`.toUpperCase();
  const url = photoUrl(v['Picture URL']);
  return url ? (
    <img src={url} alt={initials} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  ) : (
    <div style={{ width: size, height: size, borderRadius: '50%', background: '#f0ebe2', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.38, fontWeight: 700, color: GOLD, flexShrink: 0 }}>
      {initials || '?'}
    </div>
  );
}

function HoursBar({ value, max }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div style={{ height: 5, background: 'var(--light)', borderRadius: 3, overflow: 'hidden', flex: 1 }}>
      <div style={{ height: '100%', width: `${pct}%`, background: GOLD, borderRadius: 3 }} />
    </div>
  );
}

function HoursSnapshotCard({ data }) {
  const monthsWithHours = data ? MONTHS.map(m => ({ m, h: data.months[m] || 0 })).filter(x => x.h > 0) : [];
  const maxMonth = monthsWithHours.length > 0 ? Math.max(...monthsWithHours.map(x => x.h)) : 0;

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: GOLD, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 }}>
          {new Date().getFullYear()} Hours
        </div>
        {data === null ? (
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>Loading…</div>
        ) : (
          <>
            <div style={{ fontSize: 36, fontWeight: 700, fontFamily: "'Cardo','Georgia',serif", color: GOLD, lineHeight: 1 }}>
              {data.total % 1 === 0 ? data.total : data.total.toFixed(1)}
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>hours volunteered so far</div>
          </>
        )}
      </div>

      {monthsWithHours.length > 0 && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '0.5px solid var(--border-light)' }}>
          {MONTHS.map(m => {
            const h = data.months[m] || 0;
            if (h === 0) return null;
            return (
              <div key={m} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 26, fontSize: 11.5, color: 'var(--muted)', fontWeight: 500, flexShrink: 0 }}>{m}</div>
                <HoursBar value={h} max={maxMonth} />
                <div style={{ width: 30, fontSize: 12.5, fontWeight: 600, color: 'var(--text)', textAlign: 'right', flexShrink: 0 }}>
                  {h % 1 === 0 ? h : h.toFixed(1)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AnnouncementBoard() {
  const [items, setItems] = useState(null);

  useEffect(() => {
    fetchAnnouncements().then(setItems).catch(() => setItems([]));
  }, []);

  if (items !== null && items.length === 0) return null;

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: GOLD, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Megaphone size={13} color={GOLD} strokeWidth={2} />
        Announcements
        <TitleRule />
      </div>
      {items === null ? (
        <div style={{ fontSize: 14, color: 'var(--muted)' }}>Loading…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {items.map((a, i) => (
            <div key={a.id} style={{ paddingTop: i > 0 ? 14 : 0, borderTop: i > 0 ? '0.5px solid var(--border-light)' : 'none' }}>
              {a.image_url && (
                <img src={a.image_url} alt="" style={{ width: '100%', borderRadius: 8, display: 'block', marginBottom: a.text || a.button_text ? 10 : 0 }} />
              )}
              {a.text && (
                <div style={{ fontSize: 14, color: 'var(--text)', whiteSpace: 'pre-wrap', marginBottom: a.button_text ? 10 : 0 }}>{a.text}</div>
              )}
              {a.button_text && a.button_url && (
                <div style={{ textAlign: 'center' }}>
                  <a href={a.button_url} target="_blank" rel="noreferrer" className="btn-gold" style={{ display: 'inline-block', textDecoration: 'none' }}>
                    {a.button_text}
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BirthdayCard({ volunteers }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const upcoming = volunteers
    .filter(v => v['Birthday'])
    .map(v => {
      const parts = v['Birthday'].split('-');
      if (parts.length < 3) return null;
      const mo = parseInt(parts[1]) - 1, dy = parseInt(parts[2]);
      let bday = new Date(today.getFullYear(), mo, dy);
      if (bday < today) bday = new Date(today.getFullYear() + 1, mo, dy);
      return { ...v, _bday: bday, _days: Math.round((bday - today) / 86400000), _zodiac: getZodiacSign(mo + 1, dy) };
    })
    .filter(Boolean)
    .filter(v => v._days <= 30)
    .sort((a, b) => a._days - b._days)
    .slice(0, 6);

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Cake size={13} color={GOLD} strokeWidth={2} />
        Upcoming Birthdays
        <TitleRule />
      </div>
      {upcoming.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic' }}>No birthdays in the next 30 days.</div>
      ) : upcoming.map((v, i) => {
        const isToday = v._days === 0;
        return (
          <div key={i} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            marginBottom: i < upcoming.length - 1 ? 10 : 0,
            background: isToday ? '#fffbf0' : 'transparent',
            border: isToday ? '0.5px solid #e8d9b0' : 'none',
            borderRadius: isToday ? 8 : 0,
            padding: isToday ? '8px 10px' : '2px 0',
          }}>
            <Avatar v={v} size={34} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {v['First Name']} {v['Last Name']}{v['Team'] && ` - ${v['Team']}`}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 1 }}>
                {v._bday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{isToday ? ' 🎂' : ''}
                {v._zodiac && <span style={{ fontStyle: 'italic', opacity: 0.65 }}> · {v._zodiac.name} <span style={{ color: GOLD }}>{v._zodiac.symbol}</span></span>}
              </div>
            </div>
            {!isToday && <span style={{ fontSize: 11, fontWeight: 600, color: v._days <= 7 ? GOLD : 'var(--muted)', flexShrink: 0 }}>
              {v._days === 1 ? 'Tomorrow' : `${v._days}d`}
            </span>}
          </div>
        );
      })}
    </div>
  );
}

function OotCard({ notices, setView, volunteers }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const current  = notices.filter(n => new Date(n.start_date + 'T12:00:00') <= today && new Date(n.end_date + 'T12:00:00') >= today);
  const upcoming = notices.filter(n => new Date(n.start_date + 'T12:00:00') > today).slice(0, 4);
  // Tie each notice to the volunteer's profile (by id, else by name with spacing ignored) so the
  // same person always shows with their own name and picture, however the notice was entered.
  const squash = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const volName = v => `${v['First Name'] || ''} ${v['Last Name'] || ''}`.replace(/\s+/g, ' ').trim();
  const withVol = n => ({
    ...n,
    _vol: (n.volunteer_id && volunteers.find(v => v.id === n.volunteer_id))
      || volunteers.find(v => squash(volName(v)) === squash(n.name))
      || null,
  });
  const all = [...current.map(n => ({ ...withVol(n), _active: true })), ...upcoming.map(n => ({ ...withVol(n), _active: false }))];

  function fmtRange(n) {
    const s = new Date(n.start_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const e = new Date(n.end_date   + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${s} – ${e}`;
  }

  return (
    <div className="card">
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.48 2 2 0 0 1 3.58 1.27h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.82a16 16 0 0 0 6.29 6.29l1.12-.92a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
        Out of Town
        <TitleRule />
      </div>
      {all.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic' }}>No one out of town right now.</div>
      ) : all.map((n, i) => (
        <div key={i} style={{
          display: 'flex', alignItems: 'center', gap: 10,
          marginBottom: i < all.length - 1 ? 10 : 0,
          background: n._active ? '#fffbf0' : 'transparent',
          border: n._active ? '0.5px solid #e8d9b0' : 'none',
          borderRadius: n._active ? 8 : 0,
          padding: n._active ? '8px 10px' : '2px 0',
        }}>
          <Avatar v={n._vol || { 'First Name': n.name, 'Last Name': '' }} size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n._vol ? volName(n._vol) : n.name}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 1 }}>{fmtRange(n)}{n._active ? ' ✈️' : ''}</div>
            {n.notes && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.notes}</div>}
          </div>
        </div>
      ))}
      <button onClick={() => setView('profile')} className="btn-ghost" style={{ display: 'block', width: '100%', marginTop: 12 }}>
        Submit Dates
      </button>
    </div>
  );
}

function ResourcesCard({ areas }) {
  const [resources, setResources] = useState(null);

  useEffect(() => {
    if (areas.length === 0) { setResources([]); return; }
    Promise.all(areas.map(a => fetchOpResources(a).then(rows => rows.map(r => ({ ...r, _area: a })))))
      .then(lists => setResources(lists.flat()))
      .catch(() => setResources([]));
  }, [areas.join('|')]);

  if (resources !== null && resources.length === 0) return null;

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        Resources
        <TitleRule />
      </div>
      {resources === null ? (
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>
      ) : resources.map((r, i) => (
        <div key={r.id ?? i} style={{ marginBottom: i < resources.length - 1 ? 10 : 0 }}>
          {r.url ? (
            <a href={r.url} target="_blank" rel="noreferrer" style={{ fontSize: 14, color: GOLD, textDecoration: 'none' }}>{r.title || r.url}</a>
          ) : (
            <span style={{ fontSize: 14, color: 'var(--text)' }}>{r.title}</span>
          )}
          {r.description && <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 1 }}>{r.description}</div>}
          {areas.length > 1 && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.4 }}>{r._area}</div>}
        </div>
      ))}
    </div>
  );
}


const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Teaser of Portal's Event Overviews cards (flyer image + real ticket/
// earnings vs. expenses) -- a few upcoming shows, with a button through to
// the full Event Overviews page for the rest.
function UpcomingEventsCard({ setView, openCommitteeEvent }) {
  const [cards, setCards] = useState(null);

  useEffect(() => {
    fetchUpcomingEventCards(4).then(setCards).catch(() => setCards([]));
  }, []);

  if (cards !== null && cards.length === 0) return null;

  return (
    <div className="card" style={{ marginTop: 14, padding: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: GOLD, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        Upcoming Events
        <TitleRule />
      </div>
      {cards === null ? (
        <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>Loading…</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12, marginBottom: 12 }}>
          {cards.map(c => {
            const dateStr = c.date ? new Date(`${c.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date set';
            const cancelled = c.status === 'cancelled';
            return (
              <div key={c.name} onClick={() => openCommitteeEvent(c.name)}
                style={{ background: '#fff', border: '0.5px solid ' + (cancelled ? '#a04545' : 'var(--border-light)'), borderRadius: 12, overflow: 'hidden', cursor: 'pointer', position: 'relative', opacity: cancelled ? 0.75 : 1 }}>
                {cancelled && (
                  <div style={{ position: 'absolute', top: 8, right: 8, background: '#f5e2e2', color: '#a04545', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, textTransform: 'uppercase', letterSpacing: 0.4, zIndex: 1 }}>Cancelled</div>
                )}
                {!cancelled && c.sold_out && <div style={SOLD_OUT_RIBBON_WRAP}><div style={SOLD_OUT_RIBBON_BAND}>Sold Out</div></div>}
                <div style={{
                  width: '100%', aspectRatio: '3/4', backgroundColor: '#f0ebe2',
                  backgroundImage: c.image_url ? `url(${c.image_url})` : 'linear-gradient(135deg,#f0ebe2,#e4d9c6)',
                  backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
                  filter: cancelled ? 'grayscale(0.6)' : 'none',
                }} />
                <div style={{ padding: '10px 12px' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{dateStr}</div>
                  <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 11 }}>
                    {!cancelled && (c.rsvp_only ? <span style={{ background: '#f0ebe2', color: 'var(--gold)', fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 20, textTransform: 'uppercase', letterSpacing: 0.4 }}>RSVP</span> : <span style={{ color: '#4a5d3a', fontWeight: 600 }}>{money(c.earnings)}</span>)}
                    <span style={{ color: '#c07040', fontWeight: 600 }}>-{money(c.costs)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <button onClick={() => setView('events-committee-planning')} className="btn-ghost" style={{ width: '100%' }}>
        View all events →
      </button>
    </div>
  );
}

function MyEventTasksCard({ volunteerId, setView }) {
  const [tasks, setTasks] = useState(null);
  const [adding, setAdding] = useState(null);   // id of the task whose update box is open
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(null);
  const openUpdate = (t) => { setDraft(''); setAdding(t.id); };

  // Change one task on the event it belongs to. The event is read again first, so nobody else's edits are overwritten.
  async function changeTask(t, change) {
    setBusy(t.id);
    try {
      const rows = await fetchCommitteeEvents();
      const row = rows.find(r => r.id === t.eventId);
      if (!row) throw new Error('Event not found');
      const checklist = (row.checklist || []).map(x => (x.id === t.id ? change(x) : x));
      const res = await updateCommitteeEvent(t.eventId, { checklist });
      if (res && res.error) throw new Error(res.error);
      return true;
    } catch (e) {
      alert('Could not save. Please try again.');
      return false;
    } finally { setBusy(null); }
  }
  async function markDone(t) {
    if (await changeTask(t, x => ({ ...x, done: true }))) setTasks(prev => prev.filter(x => x.id !== t.id));
  }
  // An update is some text and when it was added, the same as the updates in the Events Committee checklist. It does not say who wrote it, since people often add them for someone else.
  async function saveUpdate(t) {
    const text = draft.trim();
    if (!text) return;
    const entry = { text, at: new Date().toISOString() };
    if (await changeTask(t, x => ({ ...x, updates: [...(x.updates || []), entry] }))) {
      setTasks(prev => prev.map(x => (x.id === t.id ? { ...x, updates: [...(x.updates || []), entry] } : x)));
      setAdding(null); setDraft('');
    }
  }

  useEffect(() => {
    if (!volunteerId) { setTasks([]); return; }
    fetchCommitteeEvents().then(rows => {
      const mine = [];
      // The automatic Chamber newsletter send-in only joins the list a week before it is due (or once it is overdue), so it is not sitting there for months.
      const soon = new Date(); soon.setDate(soon.getDate() + 7);
      const soonKey = soon.getFullYear() + '-' + String(soon.getMonth() + 1).padStart(2, '0') + '-' + String(soon.getDate()).padStart(2, '0');
      rows.forEach(row => {
        (row.checklist || []).forEach(t => {
          if (t.id === 'chamber-news' && t.due && t.due > soonKey) return;
          if (t.assigneeId === volunteerId && !t.done) mine.push({ ...t, eventName: row.name, eventId: row.id });
        });
      });
      mine.sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
      setTasks(mine);
    }).catch(() => setTasks([]));
  }, [volunteerId]);

  // Only volunteers who have event tasks assigned see this box; nothing shows while it is still checking.
  if (tasks === null || tasks.length === 0) return null;

  return (
    <div className="card" style={{ marginTop: 14, cursor: 'pointer' }} onClick={() => setView('events-committee-planning')}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        My Event Tasks
        <TitleRule />
      </div>
      {tasks === null ? (
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>Loading…</div>
      ) : tasks.map((t, i) => (
        <div key={t.id ?? i} style={{ marginBottom: i < tasks.length - 1 ? 10 : 0, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <svg width={14} height={14} viewBox="0 0 24 24" fill={GOLD} stroke={GOLD} strokeWidth={1.5} strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 3 }} aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, color: 'var(--text)' }}>{t.text}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 1 }}>{t.eventName}</div>
            {t.due && <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>Due {new Date(`${t.due}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>}
            {(t.updates || []).map(u => (
              <div key={u.at} style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, whiteSpace: 'pre-wrap' }}>
                <span style={{ fontWeight: 600 }}>{new Date(u.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span> · {u.text}
              </div>
            ))}
            {t.id != null && (adding === t.id ? (
              <div onClick={e => e.stopPropagation()} style={{ marginTop: 8 }}>
                <textarea autoFocus className="input" rows={3} value={draft} onChange={e => setDraft(e.target.value)} placeholder="What's new…" style={{ width: '100%', fontSize: 13, resize: 'vertical', marginBottom: 6 }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn-gold" disabled={busy === t.id || !draft.trim()} onClick={() => saveUpdate(t)} style={{ fontSize: 12, padding: '5px 14px' }}>{busy === t.id ? 'Saving…' : 'Save'}</button>
                  <button type="button" className="btn-ghost" onClick={() => { setAdding(null); setDraft(''); }} style={{ fontSize: 12, padding: '5px 14px' }}>Cancel</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 6 }}>
                <button type="button" onClick={e => { e.stopPropagation(); openUpdate(t); }} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--gold)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Update</button>
                <button type="button" className="btn-ghost" disabled={busy === t.id} onClick={e => { e.stopPropagation(); markDone(t); }} style={{ fontSize: 11, padding: '3px 10px' }}>{busy === t.id ? 'Saving…' : '✓ Mark done'}</button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function OnboardingCard({ email, setView }) {
  const [packet, setPacket] = useState(null);
  useEffect(() => { fetchMyOnboardingPacket(email).then(p => setPacket(p)).catch(() => setPacket(null)); }, [email]);
  if (!packet || packet.status !== 'sent') return null;
  return (
    <div className="card" style={{ marginBottom: 16, cursor: 'pointer', borderLeft: '4px solid var(--gold)' }} onClick={() => setView('onboarding')}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold)', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 }}>Action needed</div>
      <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>Complete your onboarding packet</div>
      <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>Emergency contact, direct deposit, and your policy acknowledgments. About ten minutes.</div>
      <button className="btn-ghost" style={{ marginTop: 12 }}>Start the packet</button>
    </div>
  );
}

export default function Dashboard() {
  const { volunteer, setView, openCommitteeEvent, session, previewing } = useVol();
  // The private checklist is only for the media@ account (also enforced in the database), and it stays hidden
  // while using "View the Hub as" so the preview shows what that kind of volunteer sees.
  const isMediaAccount = (session?.user?.email || '').toLowerCase() === 'media@thenorthstarhouse.org' && !previewing;
  const [volunteers, setVolunteers] = useState([]);
  const [oot, setOot]               = useState([]);
  const [calEvents, setCalEvents]   = useState(null);
  const [loading, setLoading]       = useState(true);
  const [hoursData, setHoursData]   = useState(null);
  const [tourRequests, setTourRequests] = useState([]);

  const myAreas = matchVolunteerAreas(volunteer.Team);
  const isDocent = myAreas.includes('Docents');

  useEffect(() => {
    Promise.all([fetchAllActiveVolunteers(), fetchOotNotices()]).then(([vols, notices]) => {
      setVolunteers(Array.isArray(vols) ? vols : []);
      setOot(Array.isArray(notices) ? notices : []);
      setLoading(false);
    });

    if (isDocent) fetchRecentTourRequests().then(setTourRequests);

    fetchHours().then(map => {
      const data = getVolunteerHours(map, volunteer['First Name'], volunteer['Last Name']);
      setHoursData(data || { total: 0, months: {} });
    }).catch(() => setHoursData({ total: 0, months: {} }));

    const now = new Date();
    const windowEnd = new Date(now.getTime() + 7 * 86400000);
    fetchCalendarEvents()
      .then(events => setCalEvents(occurrencesInRange(events, now, windowEnd)))
      .catch(() => setCalEvents([]));
  }, []);

  const myTeams = (volunteer.Team || '').split('|').map(t => t.trim());
  const isLeader = myTeams.includes('Team Lead') || myTeams.includes('Board Member');

  return (
    <div>
      <PageHeader name={volunteer['First Name']} team={volunteer.Team} />
      <div style={{ padding: '16px 20px 24px' }}>
        {!previewing && <OnboardingCard email={session?.user?.email} setView={setView} />}
        {/* Two-column on desktop, stacked on mobile */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.1fr)',
          gap: 16,
          alignItems: 'start',
        }}
          className="dashboard-grid"
        >
          {/* Left: Hours snapshot + My Area cards */}
          <div>
            {isMediaAccount && <MediaChecklistCard />}
            {isDocent && <PublicTourRsvpsCard />}
            {isDocent && <TourRequestsCard requests={tourRequests} />}
            {!myTeams.includes('Staff') && <HoursSnapshotCard data={hoursData} />}
            <ResourcesCard areas={myAreas} />
            <MyEventTasksCard volunteerId={volunteer.id} setView={setView} />
            {myAreas.includes('Events') && (
              <>
                <UpcomingEventsCard setView={setView} openCommitteeEvent={openCommitteeEvent} />
                <button onClick={() => setView('events-committee-planning')}
                  className="btn-gold" style={{ display: 'block', width: '100%', marginTop: 14 }}>
                  Event Planning & Overviews
                </button>
              </>
            )}
            <button onClick={() => setView('resources')}
              className="btn-gold" style={{ display: 'block', width: '100%', marginTop: 14 }}>
              Volunteer Resources
            </button>
            {isLeader && (
              <a href="https://northstarhouse.github.io/Portal/" target="_blank" rel="noreferrer"
                className="btn-gold" style={{ display: 'block', width: '100%', marginTop: 14, textAlign: 'center', textDecoration: 'none' }}>
                Go to Leadership Portal
              </a>
            )}
          </div>

          {/* Right: Calendar, Birthdays, and Out of Town */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {myAreas.includes('Events') && <EventsVotingCard flush />}
            <ThisWeekCard events={calEvents} />
            {loading ? (
              <div style={{ fontSize: 14, color: 'var(--muted)', textAlign: 'center', padding: 20 }}>Loading…</div>
            ) : (
              <>
                <BirthdayCard volunteers={volunteers} />
                <AnnouncementBoard />
                <OotCard notices={oot} setView={setView} volunteers={volunteers} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
