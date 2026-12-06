// A few official forms have a digital-signature box that cannot be typed into. For those, the employee types their
// name and it is stamped into the signature box in cursive. SIGN_FIELDS lists, per form, the employee's signature box.
import { PDFDocument, PDFSignature, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export const SIGN_FIELDS = {
  phys_form: /Employee_Signature\[0\]$/,
  chiro_form: /Signature\[0\]$/,
};

// The name already stamped on a saved copy (kept in the PDF's keywords), or ''.
export async function stampedName(bytes) {
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const m = String(pdf.getKeywords() || '').match(/signed-by:(.+)$/);
    return m ? m[1].trim() : '';
  } catch (e) { return ''; }
}

// Returns the form's bytes with the typed name drawn in the employee's signature box (or the bytes untouched if there is no such box).
export async function stampSignature({ bytes, docKey, name, fontBytes }) {
  const re = SIGN_FIELDS[docKey];
  const typed = String(name || '').trim();
  if (!re || !typed) return bytes;
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const fld = pdf.getForm().getFields().find(f => f instanceof PDFSignature && re.test(f.getName()));
  if (!fld) return bytes;
  const widget = fld.acroField.getWidgets()[0];
  const r = widget.getRectangle();
  const pages = pdf.getPages();
  const page = pages.find(p => p.ref === widget.P()) || pages[0];
  let font = null;
  if (fontBytes) { try { pdf.registerFontkit(fontkit); font = await pdf.embedFont(fontBytes, { subset: true }); } catch (e) { font = null; } }
  if (!font) font = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  // Wipe a previous stamp, then draw the name as large as the box is wide.
  page.drawRectangle({ x: r.x, y: r.y, width: r.width, height: r.height, color: rgb(1, 1, 1) });
  let size = 22;
  while (size > 8 && font.widthOfTextAtSize(typed, size) > r.width - 8) size -= 1;
  page.drawText(typed, { x: r.x + 4, y: r.y + 2, size, font, color: rgb(0.05, 0.1, 0.35) });
  pdf.setKeywords(['signed-by:' + typed]);
  return pdf.save();
}
