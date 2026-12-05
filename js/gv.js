// Trang giáo viên
(function () {
  var C = window.CAU_HINH, H = window.CHUNG, $ = function (id) { return document.getElementById(id); };
  var esc = H.esc;
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  var G = { toi: null, de: [], lop: [], phong: [], tab: 'phong', xemPhong: null, henPhong: null };

  // ---------- Tiện ích ----------
  function kq(r) { if (r.error) throw new Error(r.error.message); return r.data; }
  function loi(e) { alert('Lỗi: ' + (e && e.message || e)); }
  function hop(html, rong) {
    $('hop-chung').innerHTML = '<div class="man"><div class="hop' + (rong ? ' rong' : '') + '">' + html + '</div></div>';
    var m = $('hop-chung').firstChild;
    m.addEventListener('mousedown', function (e) { if (e.target === m) dongHop(); });
    return m.firstChild;
  }
  function dongHop() { $('hop-chung').innerHTML = ''; }
  function linkHs(ma) {
    var goc = location.href.split('#')[0].split('?')[0].replace(/giao-vien\.html$/, '');
    return goc + '?ma=' + ma;
  }
  function demLoai(cau) {
    var a = 0, b = 0; (cau || []).forEach(function (c) { if (c.loai === 'ds') b++; else a++; });
    return a + ' trắc nghiệm' + (b ? ' + ' + b + ' Đ-S' : '');
  }

  // ---------- Đăng nhập ----------
  function veTrai(id) { ['man-dn', 'man-cho', 'man-app'].forEach(function (k) { $(k).classList.toggle('an', k !== id); }); }
  function diaChiVe() { return location.href.split('#')[0].split('?')[0]; }
  $('dn-google').onclick = function () { sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: diaChiVe() } }).then(function (r) { if (r.error) baoDn(r.error.message); }); };
  $('dn-github').onclick = function () { sb.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: diaChiVe() } }).then(function (r) { if (r.error) baoDn(r.error.message); }); };
  // Chỉ hiện nút Google / GitHub khi đã bật trong Supabase (chưa bật mà bấm sẽ ra trang lỗi)
  fetch(C.SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: C.SUPABASE_KEY } })
    .then(function (r) { return r.json(); })
    .then(function (s) {
      ['google', 'github'].forEach(function (k) { if (s.external && s.external[k] === false) $('dn-' + k).classList.add('an'); });
      if (s.external && !s.external.google && !s.external.github) document.querySelector('#man-dn .vach').classList.add('an');
    }).catch(function () {});
  function baoDn(m, tot) { $('dn-loi').innerHTML = m ? '<div class="' + (tot ? 'bao' : 'loi') + '">' + esc(m) + '</div>' : ''; }
  $('f-dn').addEventListener('submit', function (e) {
    e.preventDefault(); baoDn('');
    sb.auth.signInWithPassword({ email: $('dn-email').value.trim(), password: $('dn-mk').value }).then(function (r) {
      if (r.error) baoDn(/invalid/i.test(r.error.message) ? 'Sai email hoặc mật khẩu (hoặc chưa đăng kí).' : r.error.message);
    });
  });
  $('dn-dk').onclick = function () {
    var em = $('dn-email').value.trim(), mk = $('dn-mk').value;
    if (!em || mk.length < 6) { baoDn('Nhập email và mật khẩu (ít nhất 6 kí tự) rồi bấm “Đăng kí mới”.'); return; }
    var ten = prompt('Họ tên giáo viên:', '') || '';
    sb.auth.signUp({ email: em, password: mk, options: { data: { full_name: ten.trim() }, emailRedirectTo: diaChiVe() } }).then(function (r) {
      if (r.error) baoDn(r.error.message);
      else if (!r.data.session) baoDn('Đã đăng kí. Mở hộp thư ' + em + ' và bấm liên kết xác nhận, rồi đăng nhập.', true);
    });
  };
  function thoat() { sb.auth.signOut().then(function () { location.reload(); }); }
  $('n-thoat').onclick = thoat; $('cho-thoat').onclick = thoat;

  var daVao;   // undefined: lần đầu chưa đăng nhập (uid = null) vẫn phải hiện màn đăng nhập
  sb.auth.onAuthStateChange(function (ev, ss) {
    var uid = ss && ss.user ? ss.user.id : null;
    if (uid === daVao) return;
    daVao = uid;
    setTimeout(function () { batDau(ss); }, 0);
  });

  function batDau(ss) {
    if (!ss) { veTrai('man-dn'); return; }
    sb.from('giao_vien').select('*').eq('id', ss.user.id).maybeSingle().then(function (r) {
      if (r.error) { veTrai('man-dn'); baoDn('Không đọc được dữ liệu: ' + r.error.message + '. Đã chạy tệp setup.sql trong Supabase chưa?'); return; }
      if (!r.data) { veTrai('man-dn'); baoDn('Chưa có hồ sơ giáo viên. Hãy chạy lại tệp supabase/setup.sql rồi đăng nhập lại.'); return; }
      G.toi = r.data;
      if (!G.toi.duyet) { $('cho-email').textContent = G.toi.email; veTrai('man-cho'); return; }
      $('ten-gv').textContent = (G.toi.ten || G.toi.email) + (G.toi.quan_tri ? ' (quản trị)' : '');
      $('tab-gv').classList.toggle('an', !G.toi.quan_tri);
      veTrai('man-app');
      history.replaceState(null, '', location.pathname);
      taiHet().then(function () { chuyenTab('phong'); });
    });
  }

  function taiHet() {
    return Promise.all([
      sb.from('de').select('id,ten,cau,sua_luc').order('sua_luc', { ascending: false }),
      sb.from('lop').select('id,ten,hoc_sinh(count)').order('ten'),
      sb.from('phong').select('id,ma,ten_de,ten_lop,lop_id,giay,so_cau,mo,tao_luc,cau').order('tao_luc', { ascending: false })
    ]).then(function (r) {
      G.de = kq(r[0]); G.lop = kq(r[1]); G.phong = kq(r[2]);
    }).catch(loi);
  }

  // ---------- Thẻ ----------
  $('the-tab').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) chuyenTab(b.dataset.tab); });
  function chuyenTab(t) {
    G.tab = t;
    Array.prototype.forEach.call($('the-tab').children, function (b) { b.classList.toggle('dang', b.dataset.tab === t); });
    ['phong', 'de', 'lop'].forEach(function (k) { $('tab-' + k).classList.toggle('an', k !== t); });
    $('tab-gv-nd').classList.toggle('an', t !== 'gv');
    if (t !== 'phong') dungTheoDoi();
    if (t === 'phong') { if (G.xemPhong) moPhong(G.xemPhong); else vePhong(); }
    if (t === 'de') veDe();
    if (t === 'lop') veLop();
    if (t === 'gv') veGv();
  }

  // =====================================================================
  //  PHÒNG THI
  // =====================================================================
  function vePhong() {
    G.xemPhong = null; dungTheoDoi();
    var html = '<div class="the"><h3 style="margin-top:0">Tạo phòng thi mới</h3>';
    if (!G.de.length || !G.lop.length) {
      html += '<div class="bao">Cần có ít nhất 1 <b>đề</b> (thẻ “Đề / câu hỏi”) và 1 <b>lớp</b> (thẻ “Lớp học”) trước khi tạo phòng thi.</div>';
    }
    html += '<div class="luoi2">' +
      '<div><label>Đề</label><select id="p-de">' + G.de.map(function (d) { return '<option value="' + d.id + '">' + esc(d.ten) + ' (' + d.cau.length + ' câu)</option>'; }).join('') + '</select></div>' +
      '<div><label>Lớp</label><select id="p-lop">' + G.lop.map(function (l) { return '<option value="' + l.id + '">' + esc(l.ten) + ' (' + soHs(l) + ' HS)</option>'; }).join('') + '</select></div>' +
      '<div><label>Thời gian mỗi câu (giây)</label><input type="number" id="p-giay" value="60" min="10" max="600"></div>' +
      '<div><label>Số câu mỗi em (để trống = cả đề)</label><input type="number" id="p-so" min="1" placeholder="cả đề"></div>' +
      '</div><div style="margin-top:8px">' +
      '<label class="dong"><input type="checkbox" id="p-xc" checked> Xáo thứ tự câu</label>' +
      '<label class="dong"><input type="checkbox" id="p-xp" checked> Xáo thứ tự phương án A–D</label>' +
      '<label class="dong"><input type="checkbox" id="p-hd" checked> Học sinh xem điểm ngay khi làm xong</label>' +
      '</div><div style="margin-top:10px"><button class="chinh" id="p-tao"' + (!G.de.length || !G.lop.length ? ' disabled' : '') + '>Tạo phòng thi</button></div></div>';

    html += '<div class="the"><h3 style="margin-top:0">Các phòng thi</h3>';
    if (!G.phong.length) html += '<p class="mo">Chưa có phòng thi.</p>';
    else html += '<div class="cuon"><table class="bang"><tr><th>Mã</th><th>Đề</th><th>Lớp</th><th>Mỗi câu</th><th>Tạo lúc</th><th>Trạng thái</th><th></th></tr>' +
      G.phong.map(function (p) {
        return '<tr><td><b style="font-size:18px;letter-spacing:2px">' + p.ma + '</b></td><td>' + esc(p.ten_de) + '</td><td>' + esc(p.ten_lop || '') +
          '</td><td>' + p.giay + ' giây</td><td>' + H.gio(p.tao_luc) + '</td><td>' + (p.mo ? '<span class="nhan xanh">Đang mở</span>' : '<span class="nhan">Đóng</span>') +
          '</td><td><button class="nho chinh" data-mo="' + p.id + '">Theo dõi / kết quả</button></td></tr>';
      }).join('') + '</table></div>';
    html += '</div>';
    $('tab-phong').innerHTML = html;
    var nt = $('p-tao'); if (nt) nt.onclick = taoPhong;
    $('tab-phong').querySelectorAll('[data-mo]').forEach(function (b) { b.onclick = function () { moPhong(+b.dataset.mo); }; });
  }
  function soHs(l) { return l.hoc_sinh && l.hoc_sinh[0] ? l.hoc_sinh[0].count : 0; }

  function taoPhong() {
    var de = G.de.filter(function (d) { return d.id === +$('p-de').value; })[0];
    var lop = G.lop.filter(function (l) { return l.id === +$('p-lop').value; })[0];
    var giay = +$('p-giay').value || 60, so = +$('p-so').value || null;
    if (!de || !lop) return;
    if (!de.cau.length) { alert('Đề chưa có câu hỏi.'); return; }
    var thieu = de.cau.filter(function (c) { return c.da == null; }).length;
    if (thieu) { alert('Đề còn ' + thieu + ' câu chưa có đáp án đúng. Hãy sửa đề trước.'); return; }
    if (!soHs(lop)) { alert('Lớp chưa có học sinh.'); return; }
    if (giay < 10 || giay > 600) { alert('Thời gian mỗi câu từ 10 đến 600 giây.'); return; }
    sb.from('phong').insert({ ten_de: de.ten, de_id: de.id, lop_id: lop.id, ten_lop: lop.ten, cau: de.cau, giay: giay,
      so_cau: so && so < de.cau.length ? so : null, xao_cau: $('p-xc').checked, xao_pa: $('p-xp').checked, hien_diem: $('p-hd').checked })
      .select('id,ma,ten_de,ten_lop,lop_id,giay,so_cau,mo,tao_luc,cau').single()
      .then(function (r) { var p = kq(r); G.phong.unshift(p); moPhong(p.id); }).catch(loi);
  }

  // ----- Theo dõi một phòng -----
  function dungTheoDoi() { clearInterval(G.henPhong); G.henPhong = null; }

  function moPhong(id) {
    dungTheoDoi();
    G.xemPhong = id;
    Promise.all([
      sb.from('phong').select('*').eq('id', id).single()
    ]).then(function (r) {
      var p = kq(r[0]);
      return (p.lop_id ? sb.from('hoc_sinh').select('id,stt,ho_ten').eq('lop_id', p.lop_id).order('stt') : Promise.resolve({ data: [] }))
        .then(function (r2) {
          G.p = p; G.hs = kq(r2); G.bai = [];
          veKhungPhong();
          return taiBai();
        });
    }).then(function () {
      G.henPhong = setInterval(function () { if (!document.hidden) taiBai(); }, 3000);
    }).catch(loi);
  }

  function taiBai() {
    if (!G.p) return Promise.resolve();
    var id = G.p.id;
    return sb.from('bai_lam').select('*').eq('phong_id', id).then(function (r) {
      if (!G.p || G.p.id !== id) return;
      G.bai = kq(r); veBangPhong();
    }).catch(function (e) { $('ph-tt').textContent = '⚠ ' + e.message; });
  }

  function tongCau(p) { return p.so_cau ? Math.min(p.so_cau, p.cau.length) : p.cau.length; }

  function veKhungPhong() {
    var p = G.p, link = linkHs(p.ma);
    $('tab-phong').innerHTML =
      '<div class="the"><div class="hang"><button class="nho" id="ph-ve">← Danh sách phòng</button>' +
      '<div class="gian"></div><span class="mo nho-chu" id="ph-tt"></span></div>' +
      '<div class="hang" style="margin-top:10px;align-items:flex-end">' +
      '<div class="gian"><div class="mo nho-chu">Mã phòng</div><div class="ma-lon">' + p.ma + '</div>' +
      '<div><b>' + esc(p.ten_de) + '</b> – Lớp ' + esc(p.ten_lop || '?') + ' · ' + tongCau(p) + ' câu × ' + p.giay + ' giây</div>' +
      '<div class="nho-chu">Học sinh vào: <a href="' + esc(link) + '" target="_blank">' + esc(link) + '</a></div></div>' +
      '<div class="hang">' +
      '<button id="ph-mo"></button><button id="ph-chieu">📽 Chiếu lên bảng</button><button id="ph-tb">📢 Thông báo</button>' +
      '<button id="ph-thu">Thu bài &amp; đóng</button></div></div>' +
      '<div id="ph-tbhien"></div></div>' +
      '<div class="the"><div class="hang"><div class="gian" id="ph-tong"></div>' +
      '<button id="ph-tk">📊 Thống kê từng câu</button><button class="xanh" id="ph-xl">⬇ Tải Excel</button><button class="do nho" id="ph-xoa">Xoá phòng</button></div>' +
      '<div class="cuon" style="margin-top:10px"><table class="bang" id="ph-bang"></table></div></div>';
    $('ph-ve').onclick = function () { taiHet().then(vePhong); };
    $('ph-mo').onclick = function () { capNhatPhong({ mo: !G.p.mo }); };
    $('ph-chieu').onclick = chieu;
    $('ph-tb').onclick = function () {
      var t = prompt('Thông báo hiện trên màn hình học sinh (để trống = xoá thông báo):', G.p.thong_bao || '');
      if (t !== null) capNhatPhong({ thong_bao: t.trim() || null });
    };
    $('ph-thu').onclick = function () {
      if (!confirm('Thu bài: chốt điểm mọi bài đang làm dở và đóng phòng. Tiếp tục?')) return;
      sb.rpc('gv_thu_bai', { p_phong: G.p.id }).then(function (r) { kq(r); G.p.mo = false; veNutPhong(); taiBai(); }).catch(loi);
    };
    $('ph-tk').onclick = thongKe;
    $('ph-xl').onclick = xuatExcel;
    $('ph-xoa').onclick = function () {
      if (!confirm('Xoá phòng ' + G.p.ma + ' và TẤT CẢ bài làm trong phòng? Không khôi phục được.')) return;
      sb.from('phong').delete().eq('id', G.p.id).then(function (r) { kq(r); G.p = null; return taiHet(); }).then(vePhong).catch(loi);
    };
    veNutPhong();
  }

  function veNutPhong() {
    var p = G.p;
    $('ph-mo').textContent = p.mo ? '⏸ Đóng phòng (không cho vào thêm)' : '▶ Mở phòng cho học sinh vào';
    $('ph-mo').className = p.mo ? '' : 'xanh';
    $('ph-tbhien').innerHTML = (p.mo ? '' : '<div class="bao">Phòng đang <b>đóng</b>: học sinh chưa vào được. Bấm “Mở phòng” khi bắt đầu kiểm tra.</div>') +
      (p.thong_bao ? '<div class="thong-bao-gv">📢 ' + H.escBr(p.thong_bao) + '</div>' : '');
  }
  function capNhatPhong(gt) {
    sb.from('phong').update(gt).eq('id', G.p.id).select().single().then(function (r) {
      G.p = kq(r); veNutPhong();
      G.phong.forEach(function (x) { if (x.id === G.p.id) x.mo = G.p.mo; });
    }).catch(loi);
  }

  function chieu() {
    var link = linkHs(G.p.ma);
    var d = document.createElement('div');
    d.className = 'chieu';
    d.innerHTML = '<div class="mo" style="font-size:3vw">Mở trình duyệt, vào địa chỉ</div><div class="dc">' + esc(link.replace(/\?ma=.*$/, '')) + '</div>' +
      '<div class="mo" style="font-size:3vw;margin-top:3vh">rồi nhập mã phòng</div><div class="ma">' + G.p.ma + '</div>' +
      '<div style="font-size:2.4vw;margin-top:2vh">' + esc(G.p.ten_de) + ' – Lớp ' + esc(G.p.ten_lop || '') + '</div>' +
      '<div class="mo" style="margin-top:4vh">Bấm vào màn hình hoặc phím Esc để thoát</div>';
    function tat() { d.remove(); document.removeEventListener('keydown', phim); if (document.fullscreenElement) document.exitFullscreen(); }
    function phim(e) { if (e.key === 'Escape') tat(); }
    d.onclick = tat; document.addEventListener('keydown', phim);
    document.body.appendChild(d);
    if (d.requestFullscreen) d.requestFullscreen().catch(function () {});
  }

  // Ghép danh sách lớp với bài làm
  function dongKetQua() {
    var theoHs = {}, dong = [];
    G.bai.forEach(function (b) { if (b.hoc_sinh_id != null) theoHs[b.hoc_sinh_id] = b; });
    G.hs.forEach(function (h) { dong.push({ stt: h.stt, ho_ten: h.ho_ten, b: theoHs[h.id] || null }); delete theoHs[h.id]; });
    G.bai.forEach(function (b) { if (b.hoc_sinh_id == null || theoHs[b.hoc_sinh_id] === b) dong.push({ stt: b.stt, ho_ten: b.ho_ten + ' (không còn trong DS lớp)', b: b }); });
    return dong;
  }
  function trangThai(b) {
    if (!b) return { t: 'Chưa vào', c: '' };
    if (b.nop_luc) return { t: 'Đã nộp', c: 'xanh' };
    var cach = (Date.now() - new Date(b.nhip).getTime()) / 1000;
    return cach < 30 ? { t: 'Đang làm', c: 'lam' } : { t: 'Mất kết nối', c: 'cam' };
  }

  function veBangPhong() {
    var dong = dongKetQua(), nop = 0, dang = 0, chua = 0, tongD = 0;
    var html = '<tr><th class="so">STT</th><th>Họ và tên</th><th>Trạng thái</th><th>Tiến độ</th><th class="so">Đúng</th><th class="so">Điểm</th><th class="so" title="Số lần rời khỏi trang làm bài">Rời trang</th><th>Thao tác</th></tr>';
    dong.forEach(function (d) {
      var b = d.b, tt = trangThai(b), n = b ? b.thu_tu.length : 0;
      if (!b) chua++; else if (b.nop_luc) { nop++; tongD += +b.diem; } else dang++;
      var td = b ? '<span class="tien-do"><div style="width:' + Math.round(100 * Math.min(b.vi_tri, n) / n) + '%"></div></span>' + Math.min(b.vi_tri + (b.nop_luc ? 0 : 1), n) + '/' + n : '';
      var nut = '';
      if (b) {
        if (!b.nop_luc) nut += '<button class="nho" data-khoa="' + b.id + '" title="Cho phép vào tiếp ở máy khác">Mở khoá</button> ';
        if (b.nop_luc && b.vi_tri < n) nut += '<button class="nho" data-tiep="' + b.id + '" title="Làm tiếp từ câu đang dừng">Làm tiếp</button> ';
        nut += '<button class="nho" data-xem="' + b.id + '">Xem bài</button> <button class="nho do" data-lai="' + b.id + '" title="Xoá bài, cho làm lại từ đầu">Làm lại</button>';
      }
      html += '<tr><td class="so">' + (d.stt == null ? '' : d.stt) + '</td><td>' + esc(d.ho_ten) + '</td><td><span class="nhan ' + tt.c + '">' + tt.t + '</span></td><td>' + td +
        '</td><td class="so">' + (b ? b.so_dung : '') + '</td><td class="so"><b>' + (b && b.nop_luc ? H.so(b.diem) : '') + '</b></td><td class="so">' + (b && b.so_lan_roi ? '<span class="nhan cam">' + b.so_lan_roi + '</span>' : '') +
        '</td><td class="o-thu">' + nut + '</td></tr>';
    });
    $('ph-bang').innerHTML = html;
    $('ph-tong').innerHTML = '<span class="nhan xanh">Đã nộp ' + nop + '</span> <span class="nhan lam">Đang làm ' + dang + '</span> <span class="nhan">Chưa vào ' + chua + '</span>' +
      (nop ? ' &nbsp; Điểm TB: <b>' + H.so(tongD / nop, 2) + '</b>' : '');
    $('ph-tt').textContent = 'Cập nhật ' + new Date().toLocaleTimeString('vi-VN');
    $('ph-bang').querySelectorAll('button').forEach(function (bt) {
      bt.onclick = function () {
        var d = bt.dataset;
        if (d.khoa) sb.from('bai_lam').update({ token: null }).eq('id', +d.khoa).then(function (r) { kq(r); taiBai(); }).catch(loi);
        if (d.tiep) sb.rpc('gv_lam_tiep', { p_bai: +d.tiep }).then(function (r) { kq(r); taiBai(); }).catch(loi);
        if (d.lai && confirm('Xoá bài làm này để học sinh làm lại từ đầu (đề mới)?')) sb.from('bai_lam').delete().eq('id', +d.lai).then(function (r) { kq(r); taiBai(); }).catch(loi);
        if (d.xem) xemBai(+d.xem);
      };
    });
  }

  function tenPa(c, i) { return i == null ? '—' : (c.loai === 'ds' ? c.pa[i] : H.CHU[i]); }

  function xemBai(id) {
    var b = G.bai.filter(function (x) { return x.id === id; })[0]; if (!b) return;
    var html = '<h3>' + esc(b.ho_ten) + ' – ' + b.so_dung + '/' + b.thu_tu.length + ' câu đúng' + (b.nop_luc ? ', điểm ' + H.so(b.diem) : '') + '</h3>' +
      '<p class="mo nho-chu">Thứ tự câu như học sinh đã làm. Phương án ghi theo thứ tự trong đề gốc.</p>' +
      '<div class="cuon" style="max-height:60vh"><table class="bang"><tr><th>#</th><th>Câu hỏi</th><th>Chọn</th><th>Đáp án</th><th></th></tr>' +
      b.thu_tu.map(function (gi, k) {
        var c = G.p.cau[gi], chon = b.tra_loi[k], ok = chon != null && chon === c.da;
        var kq2 = k >= b.vi_tri && !b.nop_luc ? '<span class="nhan">chưa tới</span>' : chon == null ? '<span class="nhan cam">bỏ trống</span>' : ok ? '<span class="nhan xanh">đúng</span>' : '<span class="nhan do">sai</span>';
        return '<tr><td>' + (k + 1) + '</td><td>' + esc(c.hoi.slice(0, 140)) + '</td><td>' + tenPa(c, chon) + '</td><td>' + tenPa(c, c.da) + '</td><td>' + kq2 + '</td></tr>';
      }).join('') + '</table></div><div class="cuoi"><button onclick="document.getElementById(\'hop-chung\').innerHTML=\'\'">Đóng</button></div>';
    hop(html, true);
  }

  function tinhThongKe() {
    var tk = G.p.cau.map(function (c) { return { lam: 0, dung: 0, chon: c.pa.map(function () { return 0; }), trong: 0 }; });
    G.bai.forEach(function (b) {
      b.thu_tu.forEach(function (gi, k) {
        if (k >= b.vi_tri) return;   // chưa tới câu này
        var t = tk[gi], ch = b.tra_loi[k];
        t.lam++;
        if (ch == null) t.trong++; else { t.chon[ch]++; if (ch === G.p.cau[gi].da) t.dung++; }
      });
    });
    return tk;
  }

  function thongKe() {
    var tk = tinhThongKe();
    var html = '<h3>Thống kê từng câu – ' + esc(G.p.ten_de) + ' – Lớp ' + esc(G.p.ten_lop || '') + '</h3>' +
      '<div class="cuon" style="max-height:65vh"><table class="bang"><tr><th>Câu</th><th>Nội dung</th><th>Đ.án</th><th class="so">Số em làm</th><th>Tỉ lệ đúng</th><th>Các em chọn</th></tr>' +
      G.p.cau.map(function (c, i) {
        var t = tk[i], pt = t.lam ? Math.round(100 * t.dung / t.lam) : null;
        return '<tr><td>' + (i + 1) + '</td><td>' + esc(c.hoi.slice(0, 110)) + (c.muc ? ' <span class="nhan">' + esc(c.muc) + '</span>' : '') + '</td><td>' + tenPa(c, c.da) + '</td><td class="so">' + t.lam +
          '</td><td>' + (pt == null ? '' : '<span class="cot-tk" style="width:' + pt * 0.8 + 'px;background:' + (pt < 50 ? 'var(--do)' : 'var(--xanh)') + '"></span> ' + pt + '%') +
          '</td><td class="nho-chu">' + c.pa.map(function (x, k) { return tenPa(c, k) + ': ' + t.chon[k]; }).join(', ') + (t.trong ? ', trống: ' + t.trong : '') + '</td></tr>';
      }).join('') + '</table></div><div class="cuoi"><button onclick="document.getElementById(\'hop-chung\').innerHTML=\'\'">Đóng</button></div>';
    hop(html, true);
  }

  function xuatExcel() {
    var p = G.p, dong = dongKetQua(), tk = tinhThongKe();
    var t1 = [['STT', 'Họ và tên', 'Số câu đúng', 'Số câu', 'Điểm', 'Trạng thái', 'Bắt đầu', 'Nộp lúc', 'Số lần rời trang']];
    dong.forEach(function (d) {
      var b = d.b;
      t1.push([d.stt == null ? '' : d.stt, d.ho_ten, b ? b.so_dung : '', b ? b.thu_tu.length : '', b && b.nop_luc ? Number(b.diem) : '',
        trangThai(b).t, b ? H.gio(b.bat_dau) : '', b && b.nop_luc ? H.gio(b.nop_luc) : '', b ? b.so_lan_roi : '']);
    });
    var t2 = [['Câu', 'Nội dung', 'Loại', 'Mức độ', 'Bài', 'Đáp án', 'Số em làm', 'Số em đúng', 'Tỉ lệ đúng (%)']];
    p.cau.forEach(function (c, i) {
      var t = tk[i];
      t2.push([i + 1, c.hoi, c.loai === 'ds' ? 'Đúng/Sai' : 'Nhiều lựa chọn', c.muc || '', c.bai || '', tenPa(c, c.da), t.lam, t.dung, t.lam ? Math.round(1000 * t.dung / t.lam) / 10 : '']);
    });
    var t3 = [['STT', 'Họ và tên'].concat(p.cau.map(function (c, i) { return 'Câu ' + (i + 1); }))];
    dong.forEach(function (d) {
      var r = [d.stt == null ? '' : d.stt, d.ho_ten], b = d.b, theoCau = {};
      if (b) b.thu_tu.forEach(function (gi, k) {
        if (k >= b.vi_tri) return;
        var ch = b.tra_loi[k];
        theoCau[gi] = ch == null ? '–' : (ch === p.cau[gi].da ? 'Đ' : 'S');
      });
      p.cau.forEach(function (c, i) { r.push(theoCau[i] || ''); });
      t3.push(r);
    });
    var blob = TEP.taoExcel([
      { ten: 'Kết quả', hang: t1, rong: [6, 30, 11, 8, 8, 13, 14, 14, 10] },
      { ten: 'Thống kê câu', hang: t2, rong: [6, 60, 14, 12, 10, 8, 10, 10, 12] },
      { ten: 'Chi tiết Đ-S', hang: t3, rong: [6, 30].concat(p.cau.map(function () { return 7; })) }
    ]);
    TEP.taiVe(blob, ('Ket qua ' + p.ten_de + ' - lop ' + (p.ten_lop || '') + ' - ' + p.ma).replace(/[\\\/:*?"<>|]/g, '-') + '.xlsx');
  }

  // =====================================================================
  //  ĐỀ / CÂU HỎI
  // =====================================================================
  function veDe() {
    var html = '<div class="the"><div class="hang"><h3 class="gian" style="margin:0">Đề / ngân hàng câu hỏi</h3>' +
      '<button class="chinh" id="d-word">📄 Tải đề từ tệp Word</button><button id="d-moi">+ Tạo đề trống</button></div>' +
      '<p class="mo nho-chu">Tệp Word: mỗi câu bắt đầu bằng “Câu 1.”, phương án “A.”, “B.”…; <b>in đậm phương án đúng</b> (hoặc có bảng ĐÁP ÁN “Câu | Đáp án”). ' +
      'Câu Đúng – Sai: bảng có cột “Nhận định | Đúng | Sai”, đánh X vào ô đúng.</p>';
    if (!G.de.length) html += '<p class="mo">Chưa có đề nào.</p>';
    else html += '<div class="cuon"><table class="bang"><tr><th>Tên đề</th><th>Số câu</th><th>Sửa lúc</th><th></th></tr>' +
      G.de.map(function (d) {
        var thieu = d.cau.filter(function (c) { return c.da == null; }).length;
        return '<tr><td><b>' + esc(d.ten) + '</b>' + (thieu ? ' <span class="nhan do">' + thieu + ' câu thiếu đáp án</span>' : '') + '</td><td>' + d.cau.length + ' (' + demLoai(d.cau) + ')</td><td>' + H.gio(d.sua_luc) +
          '</td><td class="o-thu"><button class="nho" data-sua="' + d.id + '">Xem / sửa</button> <button class="nho do" data-xoa="' + d.id + '">Xoá</button></td></tr>';
      }).join('') + '</table></div>';
    html += '</div>';
    $('tab-de').innerHTML = html;
    $('d-word').onclick = function () { $('chon-word').value = ''; $('chon-word').click(); };
    $('d-moi').onclick = function () { suaDe({ ten: '', cau: [cauMoi('nlc')] }, []); };
    $('tab-de').querySelectorAll('[data-sua]').forEach(function (b) {
      b.onclick = function () { var d = G.de.filter(function (x) { return x.id === +b.dataset.sua; })[0]; suaDe(JSON.parse(JSON.stringify(d)), []); };
    });
    $('tab-de').querySelectorAll('[data-xoa]').forEach(function (b) {
      b.onclick = function () {
        var d = G.de.filter(function (x) { return x.id === +b.dataset.xoa; })[0];
        if (!confirm('Xoá đề “' + d.ten + '”? (Các phòng thi đã tạo từ đề này vẫn giữ câu hỏi.)')) return;
        sb.from('de').delete().eq('id', d.id).then(function (r) { kq(r); return taiHet(); }).then(veDe).catch(loi);
      };
    });
  }

  $('chon-word').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.arrayBuffer().then(TEP.docWord).then(function (r) {
      if (!r.cau.length) { alert('Không tìm thấy câu hỏi nào trong tệp. Mỗi câu cần bắt đầu bằng “Câu 1.”, “Câu 2.”…'); return; }
      suaDe({ ten: (r.ten || f.name.replace(/\.docx$/i, '')).slice(0, 120), cau: r.cau }, r.canhBao);
    }).catch(loi);
  });

  function cauMoi(loai) { return loai === 'ds' ? { loai: 'ds', hoi: '', pa: ['Đúng', 'Sai'], da: null } : { loai: 'nlc', hoi: '', pa: ['', '', '', ''], da: null }; }

  // Trình sửa đề (dùng cho đề mới, đề từ Word, đề có sẵn)
  function suaDe(de, canhBao) {
    var khung = hop('<h3>' + (de.id ? 'Sửa đề' : 'Đề mới') + '</h3>' +
      '<label>Tên đề</label><input type="text" id="sd-ten" value="' + esc(de.ten) + '" placeholder="VD: Tin 9 – Bài 4, Bài 7">' +
      (canhBao.length ? '<div class="loi"><b>Cần kiểm tra:</b><br>' + canhBao.map(esc).join('<br>') + '</div>' : '') +
      '<div class="bao nho-chu" id="sd-tom"></div><div id="sd-ds" style="max-height:58vh;overflow:auto;padding-right:4px"></div>' +
      '<div class="cuoi"><button id="sd-nlc">+ Câu nhiều lựa chọn</button><button id="sd-ds2">+ Câu Đúng/Sai</button><div class="gian"></div>' +
      '<button id="sd-huy">Huỷ</button><button class="chinh" id="sd-luu">Lưu đề</button></div>', true);

    function ve() {
      $('sd-tom').innerHTML = 'Tổng: <b>' + de.cau.length + ' câu</b> (' + demLoai(de.cau) + '). Bấm vào ô tròn để chọn đáp án đúng.';
      $('sd-ds').innerHTML = de.cau.map(function (c, k) {
        var thieu = c.da == null;
        var pa = c.loai === 'ds'
          ? '<div class="pa-sua"><label class="dong"><input type="radio" name="da' + k + '" data-k="' + k + '" data-f="da" value="0"' + (c.da === 0 ? ' checked' : '') + '> Đúng</label>' +
            '<label class="dong"><input type="radio" name="da' + k + '" data-k="' + k + '" data-f="da" value="1"' + (c.da === 1 ? ' checked' : '') + '> Sai</label></div>'
          : c.pa.map(function (t, i) {
            return '<div class="pa-sua"><input type="radio" name="da' + k + '" data-k="' + k + '" data-f="da" value="' + i + '"' + (c.da === i ? ' checked' : '') + ' title="Đáp án đúng">' +
              '<span class="chu">' + H.CHU[i] + '</span><input type="text" data-k="' + k + '" data-f="pa" data-i="' + i + '" value="' + esc(t) + '"></div>';
          }).join('') + '<div class="pa-sua"><label class="dong nho-chu"><input type="checkbox" data-k="' + k + '" data-f="co_dinh"' + (c.co_dinh ? ' checked' : '') +
            '> Không xáo phương án câu này (khi có “Cả A và B”…)</label>' + (c.pa.length < 8 ? ' <button class="nho" data-k="' + k + '" data-lam="thempa">+ phương án</button>' : '') + '</div>';
        return '<div class="cau-sua' + (thieu ? ' thieu' : '') + '"><div class="dau-cau"><b>Câu ' + (k + 1) + '</b>' +
          '<select data-k="' + k + '" data-f="loai"><option value="nlc"' + (c.loai !== 'ds' ? ' selected' : '') + '>Nhiều lựa chọn</option><option value="ds"' + (c.loai === 'ds' ? ' selected' : '') + '>Đúng / Sai</option></select>' +
          '<input type="text" data-k="' + k + '" data-f="muc" value="' + esc(c.muc || '') + '" placeholder="Mức độ" style="width:120px">' +
          '<input type="text" data-k="' + k + '" data-f="bai" value="' + esc(c.bai || '') + '" placeholder="Bài" style="width:90px">' +
          (thieu ? '<span class="nhan do">chưa chọn đáp án</span>' : '') + '<div class="gian"></div>' +
          '<button class="nho" data-k="' + k + '" data-lam="len" title="Lên">↑</button><button class="nho" data-k="' + k + '" data-lam="xuong" title="Xuống">↓</button>' +
          '<button class="nho do" data-k="' + k + '" data-lam="xoa">Xoá</button></div>' +
          '<textarea rows="2" data-k="' + k + '" data-f="hoi" placeholder="' + (c.loai === 'ds' ? 'Nhận định / tình huống' : 'Câu hỏi') + '">' + esc(c.hoi) + '</textarea>' + pa + '</div>';
      }).join('');
    }
    ve();

    var ds = $('sd-ds');
    ds.addEventListener('input', function (e) {
      var el = e.target, k = +el.dataset.k, f = el.dataset.f, c = de.cau[k]; if (!c || !f) return;
      if (f === 'hoi' || f === 'muc' || f === 'bai') c[f] = el.value;
      if (f === 'pa') c.pa[+el.dataset.i] = el.value;
    });
    ds.addEventListener('change', function (e) {
      var el = e.target, k = +el.dataset.k, f = el.dataset.f, c = de.cau[k]; if (!c || !f) return;
      if (f === 'da') { c.da = +el.value; el.closest('.cau-sua').classList.remove('thieu'); var n = el.closest('.cau-sua').querySelector('.nhan.do'); if (n) n.remove(); }
      if (f === 'co_dinh') { if (el.checked) c.co_dinh = true; else delete c.co_dinh; }
      if (f === 'loai') {
        var moi = cauMoi(el.value); moi.hoi = c.hoi; if (c.muc) moi.muc = c.muc; if (c.bai) moi.bai = c.bai;
        de.cau[k] = moi; ve();
      }
    });
    ds.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-lam]'); if (!b) return;
      var k = +b.dataset.k, l = b.dataset.lam, a = de.cau;
      if (l === 'xoa' && confirm('Xoá câu ' + (k + 1) + '?')) a.splice(k, 1);
      if (l === 'len' && k > 0) a.splice(k - 1, 0, a.splice(k, 1)[0]);
      if (l === 'xuong' && k < a.length - 1) a.splice(k + 1, 0, a.splice(k, 1)[0]);
      if (l === 'thempa') a[k].pa.push('');
      ve();
    });
    $('sd-nlc').onclick = function () { de.cau.push(cauMoi('nlc')); ve(); ds.scrollTop = ds.scrollHeight; };
    $('sd-ds2').onclick = function () { de.cau.push(cauMoi('ds')); ve(); ds.scrollTop = ds.scrollHeight; };
    $('sd-huy').onclick = function () { if (confirm('Bỏ các thay đổi chưa lưu?')) dongHop(); };
    $('sd-luu').onclick = function () {
      var ten = $('sd-ten').value.trim();
      if (!ten) { alert('Nhập tên đề.'); $('sd-ten').focus(); return; }
      // Chuẩn hoá: bỏ phương án trống ở cuối
      var loiDs = [];
      var cau = de.cau.map(function (c, k) {
        var q = JSON.parse(JSON.stringify(c));
        q.hoi = (q.hoi || '').trim();
        if (q.loai === 'nlc') {
          while (q.pa.length && !String(q.pa[q.pa.length - 1]).trim()) q.pa.pop();
          q.pa = q.pa.map(function (t) { return String(t).trim(); });
          if (q.pa.length < 2 || q.pa.some(function (t) { return !t; })) loiDs.push('Câu ' + (k + 1) + ': cần ít nhất 2 phương án, không để trống ở giữa.');
        }
        if (!q.hoi) loiDs.push('Câu ' + (k + 1) + ': chưa có nội dung.');
        if (q.da == null || q.da >= q.pa.length) loiDs.push('Câu ' + (k + 1) + ': chưa chọn đáp án đúng.');
        if (!q.muc) delete q.muc; if (!q.bai) delete q.bai;
        return q;
      });
      if (!cau.length) loiDs.push('Đề chưa có câu nào.');
      if (loiDs.length) {
        if (loiDs.length && !confirm('Còn lỗi:\n' + loiDs.slice(0, 12).join('\n') + (loiDs.length > 12 ? '\n…' : '') + '\n\nVẫn lưu (chưa tạo phòng thi được tới khi sửa xong)?')) return;
      }
      var gt = { ten: ten, cau: cau, sua_luc: new Date().toISOString() };
      (de.id ? sb.from('de').update(gt).eq('id', de.id) : sb.from('de').insert(gt)).then(function (r) {
        kq(r); dongHop(); return taiHet();
      }).then(veDe).catch(loi);
    };
  }

  // =====================================================================
  //  LỚP HỌC
  // =====================================================================
  function veLop() {
    var html = '<div class="the"><div class="hang"><h3 class="gian" style="margin:0">Lớp học</h3><button class="chinh" id="l-moi">+ Thêm lớp</button></div>' +
      '<p class="mo nho-chu">Mẹo: tạo thêm lớp “Thử” có vài tên giả để tự làm thử trước khi kiểm tra thật.</p>';
    if (!G.lop.length) html += '<p class="mo">Chưa có lớp nào.</p>';
    else html += '<table class="bang"><tr><th>Lớp</th><th class="so">Số học sinh</th><th></th></tr>' + G.lop.map(function (l) {
      return '<tr><td><b>' + esc(l.ten) + '</b></td><td class="so">' + soHs(l) + '</td><td class="o-thu"><button class="nho" data-sua="' + l.id + '">Sửa danh sách</button> <button class="nho do" data-xoa="' + l.id + '">Xoá</button></td></tr>';
    }).join('') + '</table>';
    $('tab-lop').innerHTML = html + '</div>';
    $('l-moi').onclick = function () { suaLop(null); };
    $('tab-lop').querySelectorAll('[data-sua]').forEach(function (b) { b.onclick = function () { suaLop(+b.dataset.sua); }; });
    $('tab-lop').querySelectorAll('[data-xoa]').forEach(function (b) {
      b.onclick = function () {
        var l = G.lop.filter(function (x) { return x.id === +b.dataset.xoa; })[0];
        if (!confirm('Xoá lớp ' + l.ten + ' và danh sách học sinh? Kết quả các phòng thi cũ vẫn giữ tên học sinh.')) return;
        sb.from('lop').delete().eq('id', l.id).then(function (r) { kq(r); return taiHet(); }).then(veLop).catch(loi);
      };
    });
  }

  function docDanhSach(t) {
    var ds = [], tu = 1;
    t.split(/\r?\n/).forEach(function (dong) {
      var o = dong.split('\t').map(function (x) { return x.trim(); }).filter(function (x, i, a) { return x || i < a.length - 1; });
      o = o.filter(Boolean);
      if (!o.length) return;
      if (/^(stt|tt|số tt)$/i.test(o[0]) || /họ.*tên/i.test(o.join(' ')) && !/\d/.test(o.join(''))) return;   // dòng tiêu đề
      var stt = null;
      if (/^\d+$/.test(o[0])) { stt = +o[0]; o.shift(); }
      else { var m = /^(\d+)[.)\s]+(.+)$/.exec(o[0]); if (m) { stt = +m[1]; o[0] = m[2]; } }
      // bỏ cột mã học sinh / ngày sinh nếu có
      o = o.filter(function (x) { return !/^\d[\d\/\-.]*$/.test(x); });
      var ten = o.join(' ').replace(/\s+/g, ' ').trim();
      if (!ten) return;
      if (stt == null) stt = tu;
      tu = stt + 1;
      ds.push({ stt: stt, ho_ten: ten });
    });
    return ds;
  }

  function suaLop(id) {
    var l = id ? G.lop.filter(function (x) { return x.id === id; })[0] : null;
    (l ? sb.from('hoc_sinh').select('id,stt,ho_ten').eq('lop_id', id).order('stt') : Promise.resolve({ data: [] })).then(function (r) {
      var cu = kq(r);
      hop('<h3>' + (l ? 'Sửa lớp ' + esc(l.ten) : 'Thêm lớp') + '</h3><label>Tên lớp</label><input type="text" id="sl-ten" value="' + esc(l ? l.ten : '') + '" placeholder="VD: 9/1">' +
        '<label>Danh sách học sinh</label><div class="mo nho-chu">Chép 2 cột <b>STT</b> và <b>Họ và tên</b> từ Excel rồi dán vào đây (hoặc mỗi dòng một tên).</div>' +
        '<textarea id="sl-ds" rows="14" placeholder="1\tNguyễn Văn An&#10;2\tTrần Thị Bình">' + esc(cu.map(function (h) { return h.stt + '\t' + h.ho_ten; }).join('\n')) + '</textarea>' +
        '<div class="mo nho-chu" id="sl-dem"></div>' +
        '<div class="cuoi"><button onclick="document.getElementById(\'hop-chung\').innerHTML=\'\'">Huỷ</button><button class="chinh" id="sl-luu">Lưu</button></div>');
      function dem() { var d = docDanhSach($('sl-ds').value); $('sl-dem').textContent = 'Nhận được ' + d.length + ' học sinh' + (d.length ? ' (từ ' + d[0].ho_ten + ' đến ' + d[d.length - 1].ho_ten + ')' : '') + '.'; }
      $('sl-ds').addEventListener('input', dem); dem();
      $('sl-luu').onclick = function () {
        var ten = $('sl-ten').value.trim(), ds = docDanhSach($('sl-ds').value);
        if (!ten) { alert('Nhập tên lớp.'); return; }
        var trung = {}; ds.forEach(function (h) { trung[h.stt] = (trung[h.stt] || 0) + 1; });
        var t2 = Object.keys(trung).filter(function (k) { return trung[k] > 1; });
        if (t2.length) { alert('Trùng STT: ' + t2.join(', ')); return; }
        var lopId;
        (l ? sb.from('lop').update({ ten: ten }).eq('id', l.id).select().single() : sb.from('lop').insert({ ten: ten }).select().single())
          .then(function (r2) {
            lopId = kq(r2).id;
            var theoStt = {}; cu.forEach(function (h) { theoStt[h.stt] = h; });
            var them = [], sua = [], giu = {};
            ds.forEach(function (h) {
              var c = theoStt[h.stt];
              if (!c) them.push({ lop_id: lopId, stt: h.stt, ho_ten: h.ho_ten });
              else { giu[c.id] = 1; if (c.ho_ten !== h.ho_ten) sua.push({ id: c.id, ho_ten: h.ho_ten }); }
            });
            var xoa = cu.filter(function (h) { return !giu[h.id]; }).map(function (h) { return h.id; });
            var vl = [];
            if (them.length) vl.push(sb.from('hoc_sinh').insert(them));
            sua.forEach(function (s) { vl.push(sb.from('hoc_sinh').update({ ho_ten: s.ho_ten }).eq('id', s.id)); });
            if (xoa.length) vl.push(sb.from('hoc_sinh').delete().in('id', xoa));
            return Promise.all(vl);
          }).then(function (rs) { rs.forEach(kq); dongHop(); return taiHet(); }).then(veLop).catch(loi);
      };
    }).catch(loi);
  }

  // =====================================================================
  //  GIÁO VIÊN (quản trị)
  // =====================================================================
  function veGv() {
    sb.from('giao_vien').select('*').order('tao_luc').then(function (r) {
      var ds = kq(r);
      $('tab-gv-nd').innerHTML = '<div class="the"><h3 style="margin-top:0">Giáo viên</h3><p class="mo nho-chu">Người đăng nhập mới phải được duyệt mới dùng được. Mỗi giáo viên chỉ thấy đề, lớp, phòng thi của mình.</p>' +
        '<table class="bang"><tr><th>Họ tên</th><th>Email</th><th>Đăng kí</th><th>Trạng thái</th><th></th></tr>' + ds.map(function (g) {
          var toi = g.id === G.toi.id;
          return '<tr><td>' + esc(g.ten || '') + '</td><td>' + esc(g.email || '') + '</td><td>' + H.gio(g.tao_luc) + '</td><td>' +
            (g.duyet ? '<span class="nhan xanh">Đã duyệt</span>' : '<span class="nhan cam">Chờ duyệt</span>') + (g.quan_tri ? ' <span class="nhan lam">Quản trị</span>' : '') +
            '</td><td class="o-thu">' + (toi ? '<span class="mo">(bạn)</span>' :
              (g.duyet ? '<button class="nho" data-id="' + g.id + '" data-l="bo">Bỏ duyệt</button> ' : '<button class="nho xanh" data-id="' + g.id + '" data-l="duyet">Duyệt</button> ') +
              (g.quan_tri ? '<button class="nho" data-id="' + g.id + '" data-l="boqt">Bỏ quản trị</button> ' : (g.duyet ? '<button class="nho" data-id="' + g.id + '" data-l="qt">Cho làm quản trị</button> ' : '')) +
              '<button class="nho do" data-id="' + g.id + '" data-l="xoa">Xoá</button>') + '</td></tr>';
        }).join('') + '</table></div>';
      $('tab-gv-nd').querySelectorAll('button[data-l]').forEach(function (b) {
        b.onclick = function () {
          var id = b.dataset.id, l = b.dataset.l, q;
          if (l === 'duyet') q = sb.from('giao_vien').update({ duyet: true }).eq('id', id);
          if (l === 'bo') q = sb.from('giao_vien').update({ duyet: false, quan_tri: false }).eq('id', id);
          if (l === 'qt') q = sb.from('giao_vien').update({ quan_tri: true }).eq('id', id);
          if (l === 'boqt') q = sb.from('giao_vien').update({ quan_tri: false }).eq('id', id);
          if (l === 'xoa') { if (!confirm('Xoá giáo viên này cùng toàn bộ đề, lớp, phòng thi của họ?')) return; q = sb.from('giao_vien').delete().eq('id', id); }
          q.then(function (r2) { kq(r2); veGv(); }).catch(loi);
        };
      });
    }).catch(loi);
  }
})();
