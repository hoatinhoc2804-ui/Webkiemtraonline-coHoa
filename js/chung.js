// Hàm dùng chung cho trang học sinh và giáo viên
(function () {
  var C = window.CAU_HINH;

  function rpc(ten, thamSo) {
    return fetch(C.SUPABASE_URL + '/rest/v1/rpc/' + ten, {
      method: 'POST',
      headers: { apikey: C.SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(thamSo || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { /* bỏ qua */ }
        if (!r.ok) {
          var e2 = new Error((j && (j.message || j.error_description || j.msg)) || ('Lỗi máy chủ ' + r.status));
          e2.maChu = true;   // lỗi do máy chủ trả về (không phải mất mạng)
          throw e2;
        }
        return j;
      });
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Giữ xuống dòng khi hiển thị
  function escBr(s) { return esc(s).replace(/\n/g, '<br>'); }

  function boDau(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function so(x, k) {   // 8.75 -> "8,75"
    if (x == null || x === '') return '';
    var n = Number(x);
    var t = (k == null ? (Math.round(n * 100) / 100) : n.toFixed(k)).toString();
    return t.replace('.', ',');
  }

  function gio(t) {
    if (!t) return '';
    var d = new Date(t);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
  }

  var CHU = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  window.CHUNG = { rpc: rpc, esc: esc, escBr: escBr, boDau: boDau, uuid: uuid, so: so, gio: gio, CHU: CHU };
})();
