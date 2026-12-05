// Đọc tệp Word (.docx) thành câu hỏi, và ghi tệp Excel (.xlsx). Không cần thư viện ngoài.
(function () {
  // ===================== ZIP =====================
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function docZip(buf) {
    var b = new Uint8Array(buf), e = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) {
      if (u32(b, i) === 0x06054b50) { e = i; break; }
    }
    if (e < 0) throw new Error('Tệp không phải .docx (có thể là .doc cũ). Hãy mở bằng Word và “Lưu thành” .docx.');
    var n = u16(b, e + 10), p = u32(b, e + 16), ds = {};
    for (var k = 0; k < n; k++) {
      var ten = new TextDecoder().decode(b.subarray(p + 46, p + 46 + u16(b, p + 28)));
      ds[ten] = { pp: u16(b, p + 10), nen: u32(b, p + 20), dau: u32(b, p + 42) };
      p += 46 + u16(b, p + 28) + u16(b, p + 30) + u16(b, p + 32);
    }
    return {
      co: function (t) { return !!ds[t]; },
      doc: function (t) {
        var f = ds[t]; if (!f) return Promise.reject(new Error('Thiếu ' + t));
        var o = f.dau + 30 + u16(b, f.dau + 26) + u16(b, f.dau + 28);
        var du = b.slice(o, o + f.nen);
        if (f.pp === 0) return Promise.resolve(new TextDecoder().decode(du));
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Trình duyệt quá cũ, hãy dùng Chrome/Edge mới.'));
        var s = new Blob([du]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(s).text();
      }
    };
  }

  // ===================== WORD → CÂU HỎI =====================
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  function con(el, ten) { return Array.prototype.filter.call(el.childNodes, function (x) { return x.localName === ten; }); }
  function tat(v) { return v === '0' || v === 'false' || v === 'none'; }

  // Định dạng "đánh dấu" một run: in đậm / tô màu nền / gạch chân / chữ đỏ
  function danhDau(r) {
    var pr = con(r, 'rPr')[0]; if (!pr) return false;
    for (var i = 0; i < pr.childNodes.length; i++) {
      var x = pr.childNodes[i], v = x.getAttributeNS ? x.getAttributeNS(W, 'val') : null;
      if (x.localName === 'b' && !tat(v)) return true;
      if (x.localName === 'highlight' && v && !tat(v)) return true;
      if (x.localName === 'u' && v && !tat(v)) return true;
      if (x.localName === 'color' && v && /^(FF0000|C00000|E00000|FF3300)$/i.test(v)) return true;
    }
    return false;
  }

  // Một đoạn văn → [{c: kí tự, d: có đánh dấu}], có hình hay không
  function kiTuDoan(p) {
    var out = [], hinh = false;
    (function di(n) {
      Array.prototype.forEach.call(n.childNodes, function (x) {
        if (x.nodeType !== 1) return;
        var t = x.localName;
        if (t === 'r') {
          var d = danhDau(x);
          Array.prototype.forEach.call(x.childNodes, function (y) {
            if (y.localName === 't') { for (var i = 0; i < y.textContent.length; i++) out.push({ c: y.textContent[i], d: d }); }
            else if (y.localName === 'tab') out.push({ c: '\t', d: d });
            else if (y.localName === 'br' || y.localName === 'cr') out.push({ c: '\n', d: d });
            else if (y.localName === 'drawing' || y.localName === 'pict' || y.localName === 'object') hinh = true;
          });
        } else if (t === 'hyperlink' || t === 'ins' || t === 'smartTag' || t === 'sdt' || t === 'sdtContent' || t === 'fldSimple') di(x);
        else if (t === 'oMath' || t === 'oMathPara') { out.push({ c: x.textContent, d: false }); }
      });
    })(p);
    return { kt: out, hinh: hinh };
  }
  function chuoi(kt) { return kt.map(function (x) { return x.c; }).join(''); }
  function tyLeDau(kt) {
    var co = 0, tong = 0;
    kt.forEach(function (x) { if (/\S/.test(x.c)) { tong++; if (x.d) co++; } });
    return tong ? co / tong : 0;
  }
  function gon(s) { return s.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').trim(); }

  var RE_CAU = /^\s*C[âa]u\s*(\d+)\s*[.:)\-–]?\s*/i;
  var RE_PA = /(^|[\s\t])([A-H])\s*[.)]\s/g;

  // Tách đoạn có phương án (A. … B. … có thể nằm cùng dòng)
  function tachPhuongAn(kt, batDau) {
    var s = chuoi(kt), m, vt = [], cho = 65 + (batDau || 0);
    RE_PA.lastIndex = 0;
    while ((m = RE_PA.exec(s))) {
      if (m[2].charCodeAt(0) === cho + vt.length) vt.push({ chu: m[2], bd: m.index + m[1].length, nd: m.index + m[0].length });
    }
    if (!vt.length || vt[0].bd > 0 && s.slice(0, vt[0].bd).trim()) return null;
    return vt.map(function (v, i) {
      var het = i + 1 < vt.length ? vt[i + 1].bd : s.length;
      var phan = kt.slice(v.nd, het);
      var dauNhan = kt.slice(v.bd, v.nd);
      return { text: gon(chuoi(phan)), dau: tyLeDau(phan) >= 0.6 || (tyLeDau(phan) > 0 && tyLeDau(dauNhan) === 1 && tyLeDau(phan) >= 0.5) };
    });
  }

  function chuTrongO(tc) { return gon(Array.prototype.map.call(tc.getElementsByTagNameNS(W, 'p'), function (p) { return chuoi(kiTuDoan(p).kt); }).join('\n')); }
  function laDauX(s) { return /^\s*(x|✓|✔|☑|v|đ|đúng)\s*$/i.test(s); }

  function docWord(buf) {
    var z = docZip(buf);
    if (!z.co('word/document.xml')) return Promise.reject(new Error('Không đọc được nội dung tệp Word.'));
    return z.doc('word/document.xml').then(function (xml) {
      var dom = new DOMParser().parseFromString(xml, 'application/xml');
      var body = dom.getElementsByTagNameNS(W, 'body')[0];
      var cau = [], hien = null, canhBao = [], bangDA = null, tieuDe = '', phanDS = false;

      function ketCau() {
        if (!hien) return;
        hien.hoi = gon(hien.hoi);
        cau.push(hien); hien = null;
      }

      Array.prototype.forEach.call(body.childNodes, function (el) {
        if (el.localName === 'p') {
          var d = kiTuDoan(el), s = gon(chuoi(d.kt));
          if (!s) return;
          var m = RE_CAU.exec(s);
          if (m) {
            ketCau();
            var m2 = RE_CAU.exec(chuoi(d.kt));
            var ktSau = d.kt.slice(m2 ? m2[0].length : 0);
            hien = { so: +m[1], loai: 'nlc', hoi: gon(chuoi(ktSau)), pa: [], dau: [], hinh: d.hinh };
            return;
          }
          if (/^PH[ẦA]N\s+[IVX\d]+/i.test(s) && /Đ[ÚU]NG\s*[–\-—]?\s*SAI/i.test(s)) phanDS = true;
          if (!hien) { if (!tieuDe && !/^PH[ẦA]N|^ĐÁP ÁN/i.test(s)) tieuDe = s; return; }
          var pa = tachPhuongAn(d.kt, hien.pa.length);
          if (pa) {
            pa.forEach(function (x) { hien.pa.push(x.text); hien.dau.push(x.dau); });
          } else if (!hien.pa.length) {
            hien.hoi += '\n' + s; if (d.hinh) hien.hinh = true;
          } else {
            ketCau();
          }
        } else if (el.localName === 'tbl') {
          ketCau();
          var hang = Array.prototype.filter.call(el.childNodes, function (x) { return x.localName === 'tr'; })
            .map(function (tr) { return Array.prototype.filter.call(tr.childNodes, function (x) { return x.localName === 'tc'; }).map(chuTrongO); });
          if (!hang.length) return;
          var dau = hang[0].map(function (x) { return x.toLowerCase(); });
          var cDung = dau.findIndex(function (x) { return /^đúng$|^đ$/.test(x); });
          var cSai = dau.findIndex(function (x) { return /^sai$|^s$/.test(x); });
          var cCau = dau.findIndex(function (x) { return /^câu/.test(x); });
          var cDA = dau.findIndex(function (x) { return /đáp án/.test(x); });
          var cMuc = dau.findIndex(function (x) { return /mức/.test(x); });
          var cBai = dau.findIndex(function (x) { return /^bài/.test(x); });
          if (cDung >= 0 && cSai >= 0) {
            // Bảng Đúng – Sai: mỗi hàng một nhận định
            hang.slice(1).forEach(function (h) {
              var cND = -1, dai = -1;
              h.forEach(function (x, i) { if (i !== cDung && i !== cSai && i !== cCau && x.length > dai) { dai = x.length; cND = i; } });
              if (cND < 0 || !h[cND]) return;
              var so = cCau >= 0 ? parseInt(h[cCau], 10) : NaN;
              var da = laDauX(h[cDung] || '') ? 0 : laDauX(h[cSai] || '') ? 1 : null;
              cau.push({ so: isNaN(so) ? null : so, loai: 'ds', hoi: h[cND], pa: ['Đúng', 'Sai'], da: da });
            });
          } else if (cCau >= 0 && cDA >= 0) {
            bangDA = bangDA || {};
            hang.slice(1).forEach(function (h) {
              var so = parseInt(h[cCau], 10); if (isNaN(so)) return;
              bangDA[so] = { da: (h[cDA] || '').trim(), muc: cMuc >= 0 ? h[cMuc] : '', bai: cBai >= 0 ? h[cBai] : '' };
            });
          } else if (hang.length >= 2 && hang[0].length >= 2) {
            // Bảng đáp án dạng ngang: hàng 1 "Câu | 1 | 2 …", hàng 2 "Đáp án | A | C …"
            var h1 = hang[0], h2 = hang[1];
            if (/^câu/i.test(h1[0]) && /đáp án/i.test(h2[0])) {
              bangDA = bangDA || {};
              for (var i = 1; i < h1.length; i++) { var so2 = parseInt(h1[i], 10); if (!isNaN(so2)) bangDA[so2] = { da: (h2[i] || '').trim() }; }
            }
          }
        }
      });
      ketCau();

      // Chuẩn hoá từng câu
      var kq = [];
      cau.forEach(function (c, k) {
        var nhan = 'Câu ' + (c.so || k + 1);
        if (c.loai === 'nlc' && c.pa.length === 2 && /^đúng$/i.test(c.pa[0]) && /^sai$/i.test(c.pa[1])) c.loai = 'ds';
        if (c.loai === 'nlc' && c.pa.length < 2) {
          if (phanDS || /\(\s*(Đ|S|Đúng|Sai)\s*\)\s*$/i.test(c.hoi)) {
            var mm = /\(\s*(Đ|S|Đúng|Sai)\s*\)\s*$/i.exec(c.hoi);
            c.loai = 'ds'; c.pa = ['Đúng', 'Sai'];
            c.da = mm ? (/^đ/i.test(mm[1]) ? 0 : 1) : null;
            if (mm) c.hoi = c.hoi.slice(0, mm.index).trim();
          } else { canhBao.push(nhan + ': không tìm thấy phương án A, B, C, D – đã bỏ qua.'); return; }
        }
        if (c.loai === 'nlc') {
          var soDau = c.dau.filter(Boolean).length;
          c.da = soDau === 1 ? c.dau.indexOf(true) : null;
        }
        var b = bangDA && c.so != null ? bangDA[c.so] : null;
        if (b) {
          var x = b.da.toUpperCase();
          if (c.loai === 'ds') { if (/^Đ/.test(x)) c.da = 0; else if (/^S/.test(x)) c.da = 1; }
          else if (/^[A-H]$/.test(x)) c.da = x.charCodeAt(0) - 65;
          if (b.muc) c.muc = b.muc;
          if (b.bai) c.bai = b.bai;
        }
        if (c.da == null || c.da >= c.pa.length) canhBao.push(nhan + ': chưa xác định được đáp án đúng – hãy chọn trong bảng sửa.');
        if (c.hinh) canhBao.push(nhan + ': có hình ảnh trong Word – web chưa hiển thị hình, hãy kiểm tra lại câu này.');
        var q = { loai: c.loai, hoi: c.hoi, pa: c.pa, da: c.da == null ? null : c.da };
        if (c.muc) q.muc = c.muc;
        if (c.bai) q.bai = c.bai;
        if (c.loai === 'nlc' && c.pa.some(function (t) { return /(^|\s)([Cc]ả|[Tt]ất cả)\s.*(^|[\s,(])[A-D](?=$|[\s,.)])|(phương án|đáp án|ý) (trên|đã nêu)|^([Cc]ả|[Tt]ất cả) (hai|ba|bốn)\b|(^|\s)[A-D],? (và|hoặc) [A-D](?=$|[\s,.)])/.test(t); })) q.co_dinh = true;
        kq.push(q);
      });
      return { ten: tieuDe, cau: kq, canhBao: canhBao };
    });
  }

  // ===================== EXCEL (.xlsx) =====================
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function taoZip(tep) {   // tep: [{ten, du: Uint8Array}] – không nén
    var enc = new TextEncoder(), phan = [], tt = [], vt = 0;
    function so(n, k) { var a = []; for (var i = 0; i < k; i++) { a.push(n & 255); n = n >>> 8; } return a; }
    tep.forEach(function (f) {
      var ten = enc.encode(f.ten), c = crc32(f.du);
      var dau = [].concat([0x50, 0x4b, 3, 4], so(20, 2), so(0x800, 2), so(0, 2), so(0, 2), so(0x21, 2), so(c, 4), so(f.du.length, 4), so(f.du.length, 4), so(ten.length, 2), so(0, 2));
      phan.push(new Uint8Array(dau), ten, f.du);
      tt.push({ ten: ten, c: c, n: f.du.length, vt: vt });
      vt += dau.length + ten.length + f.du.length;
    });
    var bdTT = vt, dai = 0;
    tt.forEach(function (f) {
      var d = [].concat([0x50, 0x4b, 1, 2], so(20, 2), so(20, 2), so(0x800, 2), so(0, 2), so(0, 2), so(0x21, 2), so(f.c, 4), so(f.n, 4), so(f.n, 4), so(f.ten.length, 2), so(0, 2), so(0, 2), so(0, 2), so(0, 2), so(0, 4), so(f.vt, 4));
      phan.push(new Uint8Array(d), f.ten); dai += d.length + f.ten.length;
    });
    phan.push(new Uint8Array([].concat([0x50, 0x4b, 5, 6], so(0, 2), so(0, 2), so(tt.length, 2), so(tt.length, 2), so(dai, 4), so(bdTT, 4), so(0, 2))));
    return new Blob(phan, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function x(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''); }
  function tenCot(i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  // trang: [{ten, hang: [[...]], rong: [số], dauDong: số hàng tiêu đề in đậm}]
  function taoExcel(trang) {
    var enc = new TextEncoder(), tep = [];
    tep.push({ ten: '[Content_Types].xml', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      trang.map(function (t, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' });
    tep.push({ ten: '_rels/.rels', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    tep.push({ ten: 'xl/workbook.xml', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      trang.map(function (t, i) { return '<sheet name="' + x(t.ten.replace(/[\\\/\?\*\[\]:]/g, '-').slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' });
    tep.push({ ten: 'xl/_rels/workbook.xml.rels', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      trang.map(function (t, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (trang.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    tep.push({ ten: 'xl/styles.xml', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Times New Roman"/></font><font><b/><sz val="12"/><name val="Times New Roman"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf><xf borderId="1" applyBorder="1"><alignment vertical="center"/></xf></cellXfs></styleSheet>' });
    trang.forEach(function (t, i) {
      var dd = t.dauDong == null ? 1 : t.dauDong;
      var cot = t.rong ? '<cols>' + t.rong.map(function (w, k) { return '<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
      var hang = t.hang.map(function (h, r) {
        return '<row r="' + (r + 1) + '">' + h.map(function (v, c) {
          var ref = tenCot(c) + (r + 1), s = r < dd ? 1 : 2;
          if (v == null || v === '') return '<c r="' + ref + '" s="' + s + '"/>';
          if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>';
          return '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
        }).join('') + '</row>';
      }).join('');
      tep.push({ ten: 'xl/worksheets/sheet' + (i + 1) + '.xml', du: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        (dd ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + dd + '" topLeftCell="A' + (dd + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '') +
        cot + '<sheetData>' + hang + '</sheetData></worksheet>' });
    });
    return taoZip(tep.map(function (f) { return { ten: f.ten, du: enc.encode(f.du) }; }));
  }

  function taiVe(blob, ten) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = ten;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  window.TEP = { docWord: docWord, taoExcel: taoExcel, taiVe: taiVe };
})();
