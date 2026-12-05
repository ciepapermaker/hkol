// Self-contained PDF writer and paper layout. No libraries.
const PDF = (() => {
  const enc = new TextEncoder();
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const f = n => +n.toFixed(2);
  const rgb = hex => [1, 3, 5].map(i => f(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
  const measure = document.createElement('canvas').getContext('2d');
  const font = (size, bold) => `${bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`;
  // characters the built-in Helvetica font can show
  const plain = s => /^[\x20-\x7E\xA0-\xFF–—‘’“”•…€]*$/.test(s);
  const WIN = { '–': 150, '—': 151, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '…': 133, '€': 128 };
  const escape = s => [...s].map(c => {
    const n = WIN[c] || c.charCodeAt(0);
    if (n > 126) return '\\' + n.toString(8).padStart(3, '0');
    return '()\\'.includes(c) ? '\\' + c : c;
  }).join('');

  // Concatenate the compressed image data of a PNG so the PDF can use it unchanged
  function idat(png) {
    const out = [];
    for (let p = 8; p < png.length;) {
      const len = new DataView(png.buffer, p, 4).getUint32(0);
      if (String.fromCharCode(...png.subarray(p + 4, p + 8)) === 'IDAT') out.push(png.subarray(p + 8, p + 8 + len));
      p += len + 12;
    }
    return out;
  }

    // black and white printing: map any colour to a grey that still prints (never lighter than `lim` brightness)
function bwInk(c, lim) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '');
  if (!m) return '#000000';
  const y = (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255;
  const v = Math.round(Math.min(y, lim) * 255).toString(16).padStart(2, '0');
  return '#' + v + v + v;
}
function doc(W, H) {
    const pages = [], images = [];
    let page;
    const api = {
      W, H, pages, bw: false,
      add() { page = { ops: [], used: new Set() }; pages.push(page); return page; },
      use(p) { page = p; },
      image(data, filter, w, h) { images.push({ data, filter, w, h }); return images.length - 1; },
      png(img) { return api.image(idat(bytes(img.d)), `/ColorSpace /DeviceGray /BitsPerComponent 4 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 4 /Columns ${img.w} >>`, img.w, img.h); },
      jpeg(canvas) { return api.image([bytes(canvas.toDataURL('image/jpeg', 0.92).split(',')[1])], '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', canvas.width, canvas.height); },
      draw(id, x, top, w, h) { page.used.add(id); page.ops.push(`q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(H - top - h)} cm /I${id} Do Q`); },
      // see-through diagonal text across the middle of the current page
      watermark(s, colour, alpha) {
        const diag = Math.hypot(W, H), cos = W / diag, sin = H / diag;
        const size = Math.min(110, 100 * diag * 0.72 / api.width(s, 100, true)), w = api.width(s, size, true);
        page.alpha = alpha;
        if (plain(s)) {
          const x = W / 2 - w / 2 * cos + size * 0.35 * sin, y = H / 2 - w / 2 * sin - size * 0.35 * cos;
          // black-and-white printing: letters drawn as outlines only
          const paint = api.bw ? `1 Tr ${rgb(colour)} RG 0.9 w` : `${rgb(colour)} rg`;
          page.ops.push(`q /Wm gs BT /F2 ${f(size)} Tf ${paint} ${f(cos)} ${f(sin)} ${f(-sin)} ${f(cos)} ${f(x)} ${f(y)} Tm (${escape(s)}) Tj ET Q`);
          return;
        }
        const k = 3, c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = Math.ceil(w * k) + 4; c.height = Math.ceil(size * 1.6 * k);
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.font = font(size * k, true); g.fillStyle = colour; g.strokeStyle = colour; g.lineWidth = k * 0.9; g.textBaseline = 'middle';
        if (api.bw) g.strokeText(s, 2, c.height / 2); else g.fillText(s, 2, c.height / 2);
        const id = api.jpeg(c), iw = c.width / k, ih = c.height / k;
        page.used.add(id);
        page.ops.push(`q /Wm gs ${f(iw * cos)} ${f(iw * sin)} ${f(-ih * sin)} ${f(ih * cos)} ${f(W / 2 - iw / 2 * cos + ih / 2 * sin)} ${f(H / 2 - iw / 2 * sin - ih / 2 * cos)} cm /I${id} Do Q`);
      },
      // in black-and-white mode a block of colour becomes an outline; thin lines stay solid black
      rect(x, top, w, h, colour) {
        if (api.bw && h > 3 && w > 3) page.ops.push(`${rgb(bwInk(colour, 0.35))} RG 1 w ${f(x + 0.5)} ${f(H - top - h + 0.5)} ${f(w - 1)} ${f(h - 1)} re S`);
        else page.ops.push(`${rgb(api.bw ? bwInk(colour, 0.8) : colour)} rg ${f(x)} ${f(H - top - h)} ${f(w)} ${f(h)} re f`);
      },
      width(s, size, bold) { measure.font = font(size, bold); return measure.measureText(s).width; },
      text(s, x, top, size, { bold = false, colour = '#111111', align = 'left', max = W - 80 } = {}) {
        if (!s) return;
        if (api.bw && colour === '#ffffff') colour = '#000000'; // white lettering sat on a colour block
        let w = api.width(s, size, bold);
        if (w > max) { size *= max / w; w = max; }
        if (align === 'center') x -= w / 2; else if (align === 'right') x -= w;
        if (plain(s)) {
          page.ops.push(`BT /F${bold ? 2 : 1} ${f(size)} Tf ${rgb(colour)} rg ${f(x)} ${f(H - top - size * 0.8)} Td (${escape(s)}) Tj ET`);
          return;
        }
        // Arabic and other scripts: draw as a picture
        const k = 4, c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = Math.ceil(w * k) + 4; c.height = Math.ceil(size * 1.5 * k);
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.font = font(size * k, bold); g.fillStyle = colour; g.textBaseline = 'alphabetic';
        g.fillText(s, 2, size * k);
        api.draw(api.jpeg(c), x, top - size * 0.2, c.width / k, c.height / k);
      },
      blob() {
        const parts = [], offsets = [];
        let length = 0;
        const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); length += b.length; };
        const obj = (id, dict, streams) => {
          offsets[id] = length; push(`${id} 0 obj\n${dict}\n`);
          if (streams) { push('stream\n'); streams.forEach(push); push('\nendstream\n'); }
          push('endobj\n');
        };
        const imgBase = 5, pageBase = imgBase + images.length;
        push('%PDF-1.5\n');
        obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
        obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(' ')}] >>`);
        obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        images.forEach((im, i) => obj(imgBase + i, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} ${im.filter} /Length ${im.data.reduce((a, b) => a + b.length, 0)} >>`, im.data));
        pages.forEach((p, i) => {
          const id = pageBase + i * 2, body = p.ops.join('\n');
          const x = [...p.used].map(n => `/I${n} ${imgBase + n} 0 R`).join(' ');
          obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${x} >>${p.alpha ? ` /ExtGState << /Wm << /Type /ExtGState /ca ${p.alpha} /CA ${p.alpha} /BM /Multiply >> >>` : ''} >> /Contents ${id + 1} 0 R >>`);
          obj(id + 1, `<< /Length ${body.length} >>`, [body]);
        });
        const xref = length, n = offsets.length;
        push(`xref\n0 ${n}\n0000000000 65535 f \n`);
        for (let i = 1; i < n; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
        push(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
        return new Blob(parts, { type: 'application/pdf' });
      }
    };
    return api;
  }

  const label = (style, n) => ({ '1': `${n}`, '1.': `${n}.`, 'Q1': `Q${n}`, '1)': `${n})` }[style]);
  const K = 72 / 300; // image pixels to points

  function decorate(d, s, from) {
    const logo = s.logoImage && d.jpeg(s.logoImage), lw = s.logoImage ? 27 * s.logoImage.width / s.logoImage.height : 0;
    d.pages.slice(from).forEach((p, i) => {
      d.use(p);
      const size = +s.size, edge = 40;
      if (logo) d.draw(logo, edge, 4, lw, 27);
      if (s.teacher) d.text(s.teacher, edge + (logo ? lw + 7 : 0), 13, size + 2, { bold: true, colour: s.colour });
      d.text(s.headR, d.W - edge, 15, size, { colour: s.colour, align: 'right', max: d.W / 2 - 40 });
      d.rect(edge, 33, d.W - edge * 2, 1.6, s.edge);
      d.rect(edge, d.H - 31, d.W - edge * 2, 1.6, s.edge);
      const foot = [s.teacher, s.foot].filter(Boolean).join('  •  ');
      if (foot) d.text(foot, edge, d.H - 23, size, { colour: s.colour, max: d.W - 150 });
      if (s.pageNo) d.text(`Page ${i + 1} of ${d.pages.length - from}`, d.W - edge, d.H - 23, size, { align: 'right', colour: s.colour });
    });
  }

  // split text into lines no wider than max
  function wrap(d, text, size, bold, max) {
    const lines = [];
    let t = '';
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      const next = t ? `${t} ${word}` : word;
      if (t && d.width(next, size, bold) > max) { lines.push(t); t = word; } else t = next;
    }
    if (t) lines.push(t);
    return lines;
  }

  // keeps text inside the page: starts a new page when the next block will not fit
  function flow(d, top, bottom, y) {
    return {
      y,
      need(h) { if (this.y + h > bottom) { d.add(); this.y = top; } }
    };
  }

  // list of the chapters (and subchapters) that are in this paper, in two columns
  function topicList(d, s, info, page, x, width) {
    const detail = s.coverTopics === 'sub', col = (width - 20) / 2;
    const blocks = info.topics.map(t => {
      const lines = detail && t.subs.length ? wrap(d, t.subs.join(', '), 9.5, false, col - 12) : [];
      return { name: t.name, lines, h: 15 + lines.length * 12 };
    });
    // balance the columns: fill the left one up to half of the total height
    const half = blocks.reduce((a, b) => a + b.h, 0) / 2, columns = [[], []];
    let used = 0;
    for (const b of blocks) { columns[used + b.h / 2 <= half ? 0 : 1].push(b); used += b.h; }
    const tall = Math.max(...columns.map(c => c.reduce((a, b) => a + b.h, 0)));
    page.need(22 + tall);
    d.text(detail ? 'Chapters and subchapters in this paper' : 'Chapters in this paper', x, page.y, 13, { bold: true, colour: s.colour, max: width });
    page.y += 22;
    columns.forEach((list, n) => {
      let y = page.y;
      const left = x + n * (col + 20);
      for (const b of list) {
        d.text('• ' + b.name, left, y, 10.5, { bold: detail, max: col }); y += 15;
        for (const l of b.lines) { d.text(l, left + 10, y, 9.5, { colour: '#333333', max: col - 10 }); y += 12; }
      }
    });
    page.y += tall + 12;
  }

  function cover(d, s, info, scheme) {
    d.add();
    const wide = d.W > d.H, mid = d.W / 2, left = wide ? 150 : 80, width = d.W - left * 2;
    d.rect(0, 0, d.W, 14, s.colour);
    d.rect(0, 14, d.W, 4, s.edge);
    const page = flow(d, 50, d.H - 44, wide ? 30 : 42);
    if (s.logoImage) {
      const k = Math.min(210 / s.logoImage.width, (wide ? (s.coverTopics ? 74 : 100) : (s.coverTopics ? 100 : 180)) / s.logoImage.height);
      const w = s.logoImage.width * k, h = s.logoImage.height * k;
      d.draw(d.jpeg(s.logoImage), mid - w / 2, page.y, w, h); page.y += h + (wide ? 10 : 18);
    } else page.y += wide ? 20 : 60;
    const line = (t, size, opt = {}) => {
      if (!t) return;
      page.need(size * 1.6);
      d.text(t, mid, page.y, size, { align: 'center', ...opt }); page.y += size * 1.6;
    };
    line(s.school, 17, { bold: true });
    page.y += wide ? 2 : 12;
    line(s.title, wide ? 24 : 28, { bold: true, colour: s.colour });
    if (scheme) line('Mark Scheme', 17, { bold: true });
    line(info.subtitle, 13);
    line(s.teacher, 15, { bold: true, colour: s.line });
    page.y += wide ? 8 : 18;
    if (s.nameLines && !scheme) for (const t of ['Name', 'Class', 'Date']) {
      page.need(34);
      d.text(t, left, page.y, 13, { bold: true }); d.rect(left + 55, page.y + 13, width - 55, 0.6, '#555555'); page.y += 34;
    }
    page.y += 10;
    page.need(48);
    d.rect(left, page.y, width, 48, s.colour);
    d.text(`Total marks: ${info.marks}` + (s.showTime && !scheme ? `      Suggested time: ${info.time}` : ''), mid, page.y + 17, 13, { bold: true, colour: '#ffffff', align: 'center', max: width - 20 });
    page.y += s.coverTopics ? 62 : 70;
    if (s.coverTopics) topicList(d, s, info, page, left, width);
    if (s.instructions.trim() && !scheme) {
      const rows = s.instructions.split('\n').flatMap(raw => wrap(d, raw, 11.5, false, width - 15).map((t, i) => (i ? '   ' : '• ') + t));
      const step = s.coverTopics ? 15 : 18;
      // keep the instructions together: never leave a line or two alone on the next page
      if (24 + rows.length * step <= d.H - 94) page.need(24 + rows.length * step);
      d.text('Instructions', left, page.y, 13, { bold: true, colour: s.colour }); page.y += 22;
      for (const t of rows) { page.need(step); d.text(t, left, page.y, s.coverTopics ? 10.5 : 11.5, { max: width }); page.y += step; }
    }
  }

  // a page that announces the next chapter
  function separator(d, s, items, i) {
    const g = items[i].group;
    let n = i, total = 0;
    while (n < items.length && items[n].group.key === g.key) total += items[n++].q.marks;
    d.add();
    const mid = d.W / 2, size = 34;
    const lines = wrap(d, g.title, size, true, d.W - 140);
    let y = d.H / 2 - lines.length * size * 0.7 - 30;
    d.rect(mid - 110, y, 220, 3, s.line); y += 24;
    if (g.over) { d.text(g.over, mid, y, 17, { align: 'center', max: d.W - 140 }); y += 32; }
    for (const l of lines) { d.text(l, mid, y, size, { bold: true, colour: s.colour, align: 'center', max: d.W - 100 }); y += size * 1.35; }
    y += 8;
    d.text(`${n - i > 1 ? `Questions ${items[i].num} to ${items[n - 1].num}` : `Question ${items[i].num}`}   •   ${total} mark${total > 1 ? 's' : ''}`, mid, y, 13, { align: 'center' });
    d.rect(mid - 110, y + 32, 220, 3, s.line);
  }
  const opens = (s, items, i) => (s.sep || s.sepD) && (i === 0 || items[i].group.key !== items[i - 1].group.key);

  function finish(d, s, from) {
    decorate(d, s, from);
    const mark = s.watermark && s.wmText.trim();
    if (mark) d.pages.forEach(p => { d.use(p); d.watermark(mark, s.colour, +s.wmStrength); });
    return d.blob();
  }

  // items: [{q: index entry, data: {p: [...], m: [...]}}]
  function questionPaper(items, s, info) {
    const d = doc(595.28, 841.89), top = 42, bottom = d.H - 40;
    d.bw = !!s.bw;
    const END = 24; // room for the "total for paper" line
    if (s.cover) cover(d, s, info, false);
    const start = d.pages.length;
    let y = bottom + 1;
    if (!s.cover && s.coverTopics) {
      d.add();
      const page = flow(d, top, bottom, top + 6);
      topicList(d, s, info, page, 40, d.W - 80);
      y = page.y;
    }
    items.forEach(({ q, data }, i) => {
      if (opens(s, items, i)) { separator(d, s, items, i); y = bottom + 1; }
      else if (+s.gap === 0 && i) y = bottom + 1;
      const end = i === items.length - 1 ? END : 0;
      // keep a question on one page when it can fit on one
      const heights = data.p.map(p => p.h * K), src = s.source ? 12 : 0;
      const whole = heights.reduce((a, b) => a + b, 0) + 27 + src + end;
      if (whole <= bottom - top && y + whole > bottom) { d.add(); y = top; }
      // do not leave a short opening piece alone at the foot of a page
      else if (heights.length > 1 && heights[0] < (bottom - top) * 0.35) {
        const two = heights[0] + heights[1] + src + (heights.length === 2 ? 27 + end : 0);
        if (two <= bottom - top && y + two > bottom) { d.add(); y = top; }
      }
      let letter = 0;
      data.p.forEach((img, j) => {
        const last = j === data.p.length - 1;
        // the last piece carries the question total (and the paper total) with it
        const extra = (j === 0 ? src : 0) + (last ? 27 + end : 0);
        const k = K * Math.min(1, (bottom - top - extra) / (img.h * K));
        const w = img.w * k, h = img.h * k;
        if (y + h + extra > bottom) { d.add(); y = top; }
        const x = (d.W - w) / 2;
        if (j === 0 && s.source) { d.text(items[i].source, d.W - 40, y, 8, { align: 'right', colour: '#666666' }); y += 12; }
        d.draw(d.png(img), x, y, w, h);
        if (img.n) d.text(label(s.numbering, i + 1), x + img.n[0] * k + 8, y + img.n[1] * k - 0.5, 11, { bold: true, colour: s.colour, align: 'right', max: 30 });
        for (const [lx, ly] of img.l || []) d.text(`(${'abcdefgh'[letter++]})`, x + lx * k, y + ly * k + 1, 10.5, { colour: s.colour, max: 20 });
        y += h;
        if (last) {
          d.text(q.ans ? `[${q.marks}]` : `[Total: ${q.marks}]`, d.W - 42, y + 5, 10.5, { bold: true, align: 'right' });
          d.rect(40, y + 21, d.W - 80, 1.6, s.line);
          y += 27;
          if (end) d.text(`Total for paper: ${info.marks} marks`, d.W - 42, y + 6, 12, { bold: true, align: 'right', colour: s.colour });
          else y += +s.gap;
        }
      });
    });
    return finish(d, s, start);
  }

  function markScheme(items, heads, s, info) {
    const d = doc(841.89, 595.28), top = 44, bottom = d.H - 38;
    d.bw = !!s.bw;
    const headIds = {};
    if (s.cover) cover(d, s, info, true);
    const start = d.pages.length;
    let y = bottom + 1, titled = false;
    if (!s.cover && s.coverTopics) {
      d.add();
      d.text(`${s.title} - Mark Scheme (${info.marks} marks)`, d.W / 2, top, 15, { bold: true, align: 'center', colour: s.colour });
      const page = flow(d, top, bottom, top + 30);
      topicList(d, s, info, page, 40, d.W - 80);
      y = page.y; titled = true;
    }
    const mcq = items.filter(it => it.q.ans), all = items;
    items = items.filter(it => !it.q.ans);
    items.forEach(({ q, data, source, num }, i) => {
      if (opens(s, items, i)) { separator(d, s, items, i); y = bottom + 1; }
      const head = heads[q.f];
      let letter = 0;
      data.m.forEach((img, j) => {
        const hh = head.h * K;
        const k = K * Math.min(1, (d.W - 60) / (img.w * K), (bottom - top - hh - 22) / (img.h * K));
        const w = img.w * k, h = img.h * k, titleH = j === 0 ? 20 : 0;
        const columns = img.w > head.w * 0.9;
        const fresh = y + titleH + h + (columns && j === 0 ? hh : 0) > bottom;
        if (fresh) { d.add(); y = top; }
        if (!titled) { d.text(`${s.title} - Mark Scheme (${info.marks} marks)`, d.W / 2, y, 15, { bold: true, align: 'center', colour: s.colour }); y += 26; titled = true; }
        if (j === 0) { d.text(`Question ${num}   (${q.marks} mark${q.marks > 1 ? 's' : ''})   ${source}`, 40, y + 4, 11, { bold: true, colour: s.colour }); y += 20; }
        // column headings, on table pieces only
        if ((fresh || j === 0) && columns) {
          if (y + hh + h > bottom) { d.add(); y = top; }
          headIds[q.f] ??= d.png(head);
          d.draw(headIds[q.f], (d.W - head.w * K) / 2, y, head.w * K, hh); y += hh;
        }
        const x = (d.W - w) / 2;
        d.draw(d.png(img), x, y, w, h);
        for (const [tx, ty, suf] of img.t || []) d.text(`${num}${suf}`, x + tx * k, y + ty * k, 9.5, { bold: true, max: 54 });
        y += h;
      });
      d.rect(40, Math.min(y + 5, bottom), d.W - 80, 1.2, s.line);
      y += 14;
    });
    if (mcq.length) {
      // answer key for the multiple-choice questions
      const rowH = 19, perCol = 20, colW = 120, cols = Math.min(Math.ceil(mcq.length / perCol), Math.floor((d.W - 80) / (colW + 20)));
      const rows = Math.min(perCol, mcq.length), need = 34 + (rows + 1) * rowH;
      if (y + need > bottom) { d.add(); y = top; }
      if (!titled) { d.text(`${s.title} - Mark Scheme (${info.marks} marks)`, d.W / 2, y, 15, { bold: true, align: 'center', colour: s.colour }); y += 26; titled = true; }
      d.text('Multiple-choice answers (1 mark each)', 40, y + 4, 11, { bold: true, colour: s.colour }); y += 24;
      let at = 0;
      while (at < mcq.length) {
        const block = mcq.slice(at, at + perCol * cols), n = Math.ceil(block.length / perCol);
        const h = (Math.min(perCol, block.length) + 1) * rowH;
        if (y + h > bottom) { d.add(); y = top; }
        const x0 = (d.W - n * colW - (n - 1) * 20) / 2;
        for (let c = 0; c < n; c++) {
          const part = block.slice(c * perCol, (c + 1) * perCol), x = x0 + c * (colW + 20);
          d.rect(x, y, colW, rowH, s.colour);
          d.text('Question', x + 8, y + 5, 10, { bold: true, colour: '#ffffff', max: 60 });
          d.text('Answer', x + colW - 8, y + 5, 10, { bold: true, colour: '#ffffff', align: 'right', max: 50 });
          part.forEach((it, r) => {
            const ty = y + (r + 1) * rowH;
            d.rect(x, ty + rowH - 0.6, colW, 0.6, '#999999');
            d.text(`${it.num}`, x + 8, ty + 5, 10.5, { max: 60 });
            d.text(it.q.ans, x + colW - 22, ty + 5, 10.5, { bold: true, max: 20 });
          });
          d.rect(x, y, 0.6, (part.length + 1) * rowH, '#999999'); d.rect(x + colW - 0.6, y, 0.6, (part.length + 1) * rowH, '#999999');
        }
        y += h + 16; at += block.length;
      }
    }
    return finish(d, s, start);
  }
  return { questionPaper, markScheme };
})();
