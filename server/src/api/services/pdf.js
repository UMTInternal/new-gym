// Minimal one-page PDF writer (Helvetica, text, lines, rectangles): enough for invoices,
// receipts and cards without a headless browser. Coordinates: points, origin top-left.

// Approximate Helvetica glyph widths (per 1000 units) for alignment
const WIDTHS = { " ": 278, ".": 278, ",": 278, ":": 278, "-": 333, "/": 278, "(": 333, ")": 333, "%": 889, "#": 556 };
const charWidth = (c, bold) => {
  if (WIDTHS[c]) return WIDTHS[c];
  if (/[0-9]/.test(c)) return 556;
  if (/[il]/.test(c)) return 222;
  if (/[mw]/.test(c)) return 833;
  if (/[MW]/.test(c)) return 889;
  if (/[A-Z]/.test(c)) return bold ? 722 : 667;
  return bold ? 556 : 500;
};

// PDF strings are latin-1 (WinAnsi): keep what fits, replace the rest
const clean = (value) =>
  String(value ?? "")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

const esc = (text) => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

const rgb = (color) => (color || [0, 0, 0]).map((c) => (c / 255).toFixed(3)).join(" ");

class PdfDoc {
  constructor(width = 595, height = 842) {
    this.width = width;
    this.height = height;
    this.ops = [];
  }

  static textWidth(text, size = 10, bold = false) {
    return ([...clean(text)].reduce((w, c) => w + charWidth(c, bold), 0) * size) / 1000;
  }

  // align: left (x = left edge) | right (x = right edge) | center
  text(x, y, value, { size = 10, bold = false, color, align = "left" } = {}) {
    const str = clean(value);
    let left = x;
    const w = PdfDoc.textWidth(str, size, bold);
    if (align === "right") left = x - w;
    if (align === "center") left = x - w / 2;
    this.ops.push(`${rgb(color)} rg BT /${bold ? "F2" : "F1"} ${size} Tf ${left.toFixed(2)} ${(this.height - y).toFixed(2)} Td (${esc(str)}) Tj ET`);
    return this;
  }

  // Wrap text to a width; returns the y below the last line
  paragraph(x, y, value, width, { size = 10, lineHeight = 1.35, ...opts } = {}) {
    const words = clean(value).split(/\s+/).filter(Boolean);
    let line = "";
    let cy = y;
    words.forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (PdfDoc.textWidth(next, size, opts.bold) > width && line) {
        this.text(x, cy, line, { size, ...opts });
        cy += size * lineHeight;
        line = word;
      } else line = next;
    });
    if (line) {
      this.text(x, cy, line, { size, ...opts });
      cy += size * lineHeight;
    }
    return cy;
  }

  rect(x, y, w, h, { fill = [240, 240, 240] } = {}) {
    this.ops.push(`${rgb(fill)} rg ${x} ${this.height - y - h} ${w} ${h} re f`);
    return this;
  }

  line(x1, y1, x2, y2, { color = [210, 210, 210], width = 0.8 } = {}) {
    this.ops.push(`${rgb(color)} RG ${width} w ${x1} ${this.height - y1} m ${x2} ${this.height - y2} l S`);
    return this;
  }

  toBuffer() {
    const stream = this.ops.join("\n");
    const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      font("Helvetica"),
      font("Helvetica-Bold"),
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [];
    objects.forEach((body, i) => {
      offsets.push(Buffer.byteLength(pdf, "latin1"));
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = Buffer.byteLength(pdf, "latin1");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((o) => {
      pdf += `${String(o).padStart(10, "0")} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf, "latin1");
  }
}

module.exports = PdfDoc;
