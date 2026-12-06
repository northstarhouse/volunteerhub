import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFViewer, EventBus, PDFLinkService } from 'pdfjs-dist/legacy/web/pdf_viewer.mjs';
import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { fetchOnboardingDoc, saveOnboardingDoc } from '../lib/db.js';
import { SIGN_FIELDS, stampSignature, stampedName } from '../lib/signStamp.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Fills in and locks the fields North Star completes itself (e.g. the employer section of the wage notice).
async function preparedSource(url, prefill) {
  const buf = await (await fetch(url)).arrayBuffer();
  if (!prefill) return { data: new Uint8Array(buf) };
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.load(buf);
  const form = pdf.getForm();
  Object.entries(prefill.text || {}).forEach(([n, v]) => { try { form.getTextField(n).setText(v); } catch (e) { /* field missing */ } });
  Object.entries(prefill.radio || {}).forEach(([n, v]) => { try { form.getRadioGroup(n).select(v); } catch (e) { /* field missing */ } });
  (prefill.check || []).forEach(n => { try { form.getCheckBox(n).check(); } catch (e) { /* field missing */ } });
  (prefill.lock || []).forEach(n => { try { form.getField(n).enableReadOnly(); } catch (e) { /* field missing */ } });
  return { data: await pdf.save() };
}

// The official PDF with its form fields live: type straight onto it, then Save puts the filled copy in the packet.
export default function PdfFillDrawer({ url, packetId, docKey, readOnly, prefill, onSaved }) {
  const box = useRef(null);
  const viewerEl = useRef(null);
  const docRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [msg, setMsg] = useState('');
  const timer = useRef(null);
  const busy = useRef(false);
  const saveRef = useRef(null);
  const needsSig = !!SIGN_FIELDS[docKey];
  const [signName, setSignName] = useState('');
  const signRef = useRef('');
  signRef.current = signName;

  useEffect(() => {
    let dead = false, task = null;
    (async () => {
      try {
        const saved = await fetchOnboardingDoc(packetId, docKey).catch(() => null);
        const src = saved ? { data: fromBase64(saved) } : await preparedSource(url, prefill);
        if (saved && needsSig) stampedName(src.data).then(n => { if (n && !dead) setSignName(n); });
        task = pdfjsLib.getDocument({ ...src, isEvalSupported: false });
        const doc = await task.promise;
        if (dead) return;
        docRef.current = doc;
        const eventBus = new EventBus();
        const linkService = new PDFLinkService({ eventBus });
        const viewer = new PDFViewer({ container: box.current, viewer: viewerEl.current, eventBus, linkService, annotationMode: readOnly ? 1 : 2, removePageBorders: true });
        linkService.setViewer(viewer);
        eventBus.on('pagesinit', () => { viewer.currentScaleValue = 'page-width'; });
        viewer.setDocument(doc);
        linkService.setDocument(doc, null);
        setStatus('ready');
      } catch (e) { console.error('PDFERR', e && (e.stack || e.message || e)); if (!dead) { setStatus('error'); setMsg('This form could not be opened.'); } }
    })();
    return () => { dead = true; try { task && task.destroy(); } catch (e) { /* closing */ } };
  }, [url, packetId, docKey, readOnly]);

  // Saves the filled form to the packet. It runs by itself a moment after any field changes, and the button does the same.
  const save = async (auto) => {
    if (!docRef.current || busy.current) return;
    busy.current = true;
    setStatus('saving'); setMsg('');
    try {
      let bytes = await docRef.current.saveDocument();
      // A typed signature is stamped into the form's signature box (it cannot be typed into directly).
      if (needsSig && signRef.current.trim()) {
        let fontBytes = null;
        try { const r = await fetch('/onboarding/GreatVibes-Regular.ttf'); if (r.ok) fontBytes = new Uint8Array(await r.arrayBuffer()); } catch (e) { /* falls back to italic */ }
        bytes = await stampSignature({ bytes: new Uint8Array(bytes), docKey, name: signRef.current, fontBytes });
      }
      const ok = await saveOnboardingDoc(packetId, docKey, toBase64(bytes));
      if (!ok) throw new Error('save failed');
      setStatus('ready'); setMsg(auto === true ? 'Saved automatically.' : 'Saved to your packet.');
      onSaved && onSaved();
    } catch (e) { setStatus('ready'); setMsg('Could not save. Please try again.'); }
    busy.current = false;
  };
  saveRef.current = save;

  useEffect(() => {
    if (!needsSig || readOnly || status !== 'ready' || !signName.trim()) return undefined;
    const t = setTimeout(() => saveRef.current(true), 1500);
    return () => clearTimeout(t);
  }, [signName]);

  useEffect(() => {
    const el = box.current;
    if (!el || readOnly) return undefined;
    const onEdit = e => {
      if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => saveRef.current(true), 1200);
    };
    el.addEventListener('change', onEdit, true);
    el.addEventListener('focusout', onEdit, true);
    return () => { el.removeEventListener('change', onEdit, true); el.removeEventListener('focusout', onEdit, true); clearTimeout(timer.current); };
  }, [readOnly]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {prefill && prefill.gray && prefill.gray.length > 0 && <style>{prefill.gray.map(n => '.annotationLayer input[name="' + n + '"]{background:#d6d2ca !important;cursor:not-allowed}').join('')}</style>}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, background: '#e9e4da' }}>
        <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
          <div ref={viewerEl} className="pdfViewer" />
        </div>
        {status === 'loading' && <div style={{ position: 'absolute', top: 16, left: 16, fontSize: 13, color: '#6b5f4c' }}>Opening form…</div>}
      </div>
      {!readOnly && needsSig && (
        <div style={{ padding: '10px 14px', borderTop: '1px solid #e0d8cc', background: '#fbf8f2' }}>
          <div style={{ fontSize: 12, color: '#6b5f4c', marginBottom: 4 }}>Signature box: type your full name to sign this form. It is placed in the signature box in cursive when you save.</div>
          <input value={signName} onChange={e => setSignName(e.target.value)} placeholder="Type your full name" style={{ width: '100%', boxSizing: 'border-box', border: 'none', borderBottom: '1.5px solid #8a7e6b', background: 'transparent', fontFamily: "'Great Vibes', 'Brush Script MT', cursive", fontSize: 28, outline: 'none', padding: '2px 4px' }} />
        </div>
      )}
      {!readOnly && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderTop: '1px solid #e0d8cc', background: '#fff' }}>
          <div style={{ fontSize: 12, color: msg.startsWith('Saved') ? '#15803d' : '#c0392b' }}>{msg}</div>
          <button className="btn-gold" disabled={status !== 'ready'} onClick={() => save(false)}>{status === 'saving' ? 'Saving…' : 'Save now'}</button>
        </div>
      )}
      {status === 'error' && <div style={{ padding: 14, color: '#c0392b', fontSize: 13 }}>{msg}</div>}
    </div>
  );
}
