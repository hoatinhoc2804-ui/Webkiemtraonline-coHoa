// Trang học sinh: nhập mã phòng → chọn tên → làm từng câu có đếm giờ → kết quả
(function () {
  var H = window.CHUNG, $ = function (id) { return document.getElementById(id); };
  var LS = window.localStorage;
  var S = { ma: '', phong: null, hs: null, ten: '', token: '', st: null, chon: null,
            han: 0, dangGui: false, viTriHienThi: -1, hen: null, nhip: null };

  function hien(id) {
    ['b-ma', 'b-ten', 'b-bai', 'b-xong'].forEach(function (k) { $(k).classList.toggle('an', k !== id); });
  }
  function baoLoi(o, msg) { $(o).innerHTML = msg ? '<div class="loi">' + H.esc(msg) + '</div>' : ''; }
  function khoaRoi() { return 'kt_roi_' + S.ma + '_' + S.hs; }

  // ---------- 1. Mã phòng ----------
  $('f-ma').addEventListener('submit', function (e) {
    e.preventDefault();
    var ma = $('o-ma').value.replace(/\D/g, '');
    if (ma.length !== 6) { baoLoi('loi-ma', 'Mã phòng gồm 6 chữ số.'); return; }
    moPhong(ma);
  });
  $('o-ma').addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); });
  $('n-doi-ma').onclick = function () { history.replaceState(null, '', location.pathname); hien('b-ma'); $('o-ma').focus(); };

  function moPhong(ma) {
    baoLoi('loi-ma', '');
    return H.rpc('hs_phong', { p_ma: ma }).then(function (p) {
      S.ma = ma; S.phong = p;
      history.replaceState(null, '', location.pathname + '?ma=' + ma);
      $('t-de').textContent = p.ten_de + ' – Lớp ' + (p.ten_lop || '');
      $('t-tt').textContent = p.so_cau + ' câu, mỗi câu ' + p.giay + ' giây. Mỗi em chỉ được làm 1 lần.';
      $('dong-phu').textContent = 'Phòng ' + ma;
      if (!p.mo) baoLoi('loi-ten', 'Phòng thi chưa mở hoặc đã đóng. Chờ giáo viên mở rồi bấm “Tải lại”.');
      else baoLoi('loi-ten', '');
      veDanhSach();
      hien('b-ten');
      if (!p.mo) $('loi-ten').insertAdjacentHTML('beforeend', '<button class="nho" id="n-tai-lai">Tải lại</button>');
      var nt = $('n-tai-lai'); if (nt) nt.onclick = function () { moPhong(ma); };
      $('o-tim').value = ''; $('o-tim').focus();
    }).catch(function (e) { hien('b-ma'); baoLoi('loi-ma', e.message); });
  }

  function veDanhSach() {
    var tim = H.boDau($('o-tim').value.trim());
    var html = (S.phong.hoc_sinh || []).filter(function (h) {
      return !tim || H.boDau(h.ho_ten).indexOf(tim) >= 0 || String(h.stt) === tim;
    }).map(function (h) {
      var nhan = h.tt === 'xong' ? '<span class="nhan xanh">Đã làm</span>' : h.tt === 'dang' ? '<span class="nhan lam">Đang làm</span>' : '';
      return '<button data-id="' + h.id + '" class="' + (h.tt === 'xong' ? 'xong' : '') + '"><span class="stt">' + h.stt +
        '</span><span class="ten">' + H.esc(h.ho_ten) + '</span>' + nhan + '</button>';
    }).join('');
    $('ds-ten').innerHTML = html || '<div class="mo">Không có tên phù hợp.</div>';
  }
  $('o-tim').addEventListener('input', veDanhSach);
  $('ds-ten').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var h = S.phong.hoc_sinh.filter(function (x) { return String(x.id) === b.dataset.id; })[0];
    if (!h) return;
    S.hs = h.id; S.ten = h.ho_ten;
    if (h.tt === 'xong' || h.tt === 'dang') { vao(); return; }
    $('xn-ten').textContent = 'Em là ' + h.ho_ten + ' (STT ' + h.stt + ')?';
    $('xn-nd').innerHTML = '<ul><li>Bài có <b>' + S.phong.so_cau + ' câu</b>, mỗi câu <b>' + S.phong.giay +
      ' giây</b>.</li><li>Làm lần lượt từng câu, <b>không quay lại</b> câu trước.</li><li>Hết giờ máy tự chuyển câu.</li>' +
      '<li>Mỗi em chỉ được làm <b>1 lần</b>. Không tắt trình duyệt hay chuyển sang trang khác.</li></ul>';
    $('hop-xn').classList.remove('an');
  });
  $('xn-huy').onclick = function () { $('hop-xn').classList.add('an'); };
  $('xn-ok').onclick = function () { $('hop-xn').classList.add('an'); vao(); };

  // ---------- 2. Vào bài ----------
  function vao() {
    var k = 'kt_tk_' + S.ma + '_' + S.hs;
    S.token = LS.getItem(k) || H.uuid();
    LS.setItem(k, S.token);
    return H.rpc('hs_vao', { p_ma: S.ma, p_hs: S.hs, p_token: S.token }).then(function (st) {
      LS.setItem('kt_dang', JSON.stringify({ ma: S.ma, hs: S.hs, ten: S.ten }));
      $('t-ten').textContent = S.ten;
      S.viTriHienThi = -1;
      nhan(st);
      if (!S.nhip) S.nhip = setInterval(nhipTim, 5000);
    }).catch(function (e) {
      hien('b-ten'); baoLoi('loi-ten', e.message);
    });
  }

  function nhan(st) {
    S.st = st;
    if (st.xong) { ketThuc(st); return; }
    hien('b-bai');
    $('tb-gv').innerHTML = st.thong_bao ? '<div class="thong-bao-gv">📢 ' + H.escBr(st.thong_bao) + '</div>' : '';
    S.han = performance.now() + st.con_lai;
    if (st.vi_tri !== S.viTriHienThi) {
      S.viTriHienThi = st.vi_tri; S.chon = null;
      veCau(st);
    }
    if (!S.hen) S.hen = setInterval(demGio, 200);
    demGio();
  }

  function veCau(st) {
    var c = st.cau, ds = c.loai === 'ds';
    $('t-so-cau').textContent = 'Câu ' + (st.vi_tri + 1) + '/' + st.tong;
    $('cau-hoi').innerHTML = '<span class="loai">' + (ds ? 'Nhận định sau Đúng hay Sai?' : 'Chọn một đáp án đúng') + '</span>' + H.escBr(c.hoi);
    $('pa').className = 'pa' + (ds ? ' ds' : '');
    $('pa').innerHTML = c.pa.map(function (t, i) {
      return '<button data-i="' + i + '">' + (ds ? '' : '<span class="chu">' + H.CHU[i] + '.</span>') + '<span>' + H.escBr(t) + '</span></button>';
    }).join('');
    $('n-tiep').textContent = st.vi_tri + 1 >= st.tong ? 'Nộp bài ✓' : 'Câu tiếp →';
    $('n-tiep').disabled = false;
    window.scrollTo(0, 0);
  }

  function chon(i) {
    if (S.dangGui) return;
    S.chon = i;
    Array.prototype.forEach.call($('pa').children, function (b, k) { b.classList.toggle('chon', k === i); });
  }
  $('pa').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (b) chon(+b.dataset.i);
  });
  document.addEventListener('keydown', function (e) {
    if ($('b-bai').classList.contains('an') || !S.st || S.st.xong) return;
    var k = e.key.toUpperCase(), n = S.st.cau.pa.length;
    var i = '1234'.indexOf(k); if (i < 0) i = 'ABCD'.indexOf(k);
    if (S.st.cau.loai === 'ds') { if (k === 'Đ' || k === 'D' && n === 2) i = 0; if (k === 'S') i = 1; }
    if (i >= 0 && i < n) { chon(i); e.preventDefault(); }
    if (e.key === 'Enter') { $('n-tiep').click(); e.preventDefault(); }
  });

  $('n-tiep').onclick = function () {
    if (S.dangGui) return;
    if (S.chon == null && !confirm('Em chưa chọn đáp án. Bỏ qua câu này?')) return;
    gui(S.chon);
  };

  function demGio() {
    if (!S.st || S.st.xong) return;
    var con = Math.max(0, S.han - performance.now());
    var giay = Math.ceil(con / 1000);
    $('dem').textContent = Math.floor(giay / 60) + ':' + ('0' + giay % 60).slice(-2);
    var gap = con < 10000;
    $('dem').classList.toggle('gap', gap);
    $('thanh').classList.toggle('gap', gap);
    $('thanh-day').style.width = (100 * con / (S.st.giay * 1000)) + '%';
    if (con <= 0 && !S.dangGui) gui(S.chon);   // hết giờ: gửi đáp án đang chọn (hoặc bỏ trống)
  }

  function gui(chonI, lanThu) {
    S.dangGui = true;
    $('n-tiep').disabled = true;
    var viTri = S.st.vi_tri;
    H.rpc('hs_tra_loi', { p_ma: S.ma, p_hs: S.hs, p_token: S.token, p_vi_tri: viTri,
                          p_chon: chonI, p_roi: +(LS.getItem(khoaRoi()) || 0) })
      .then(function (st) {
        S.dangGui = false; $('tt-mang').classList.remove('loi');
        nhan(st);
      })
      .catch(function (e) {
        if (e.maChu) { S.dangGui = false; loiNang(e.message); return; }
        // Mất mạng: thử lại (máy chủ bỏ qua nếu đã nhận)
        $('tt-mang').textContent = '⚠ Mất kết nối, đang thử gửi lại… Không tắt trang.';
        setTimeout(function () { gui(chonI, (lanThu || 0) + 1); }, 1500);
      });
  }

  function nhipTim() {
    if (!S.st || S.st.xong || S.dangGui) return;
    H.rpc('hs_tra_loi', { p_ma: S.ma, p_hs: S.hs, p_token: S.token, p_roi: +(LS.getItem(khoaRoi()) || 0) })
      .then(function (st) { if (!S.dangGui) nhan(st); })
      .catch(function (e) { if (e.maChu) loiNang(e.message); });
  }

  function loiNang(msg) {
    dung();
    LS.removeItem('kt_dang');
    alert(msg);
    moPhong(S.ma);
  }
  function dung() {
    clearInterval(S.hen); S.hen = null; clearInterval(S.nhip); S.nhip = null; S.st = null;
  }

  function ketThuc(st) {
    dung();
    LS.removeItem('kt_dang');
    var html = '<div style="font-size:48px">🎉</div><h2>' + H.esc(S.ten) + ' đã hoàn thành bài kiểm tra</h2>';
    if (st.diem != null) {
      html += '<div class="diem">' + H.so(st.diem) + '</div><div>Đúng <b>' + st.so_dung + '/' + st.tong + '</b> câu</div>';
    } else {
      html += '<p class="mo">Bài đã được ghi nhận. Giáo viên sẽ báo điểm sau.</p>';
    }
    html += '<p class="mo nho-chu" style="margin-top:24px">Em có thể đóng trang này.</p>';
    $('kq').innerHTML = html;
    hien('b-xong');
  }

  // Đếm số lần rời trang trong khi làm bài
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && S.st && !S.st.xong) LS.setItem(khoaRoi(), +(LS.getItem(khoaRoi()) || 0) + 1);
    if (!document.hidden && S.st && !S.st.xong) nhipTim();
  });
  window.addEventListener('beforeunload', function (e) {
    if (S.st && !S.st.xong) { e.preventDefault(); e.returnValue = ''; }
  });

  // ---------- Khởi động ----------
  var q = new URLSearchParams(location.search), maUrl = (q.get('ma') || location.hash.slice(1)).replace(/\D/g, '');
  var dang = null;
  try { dang = JSON.parse(LS.getItem('kt_dang') || 'null'); } catch (e) { /* bỏ qua */ }
  if (dang && (!maUrl || maUrl === dang.ma)) {
    S.ma = dang.ma; S.hs = dang.hs; S.ten = dang.ten;
    H.rpc('hs_phong', { p_ma: S.ma }).then(function (p) { S.phong = p; }).catch(function () {});
    vao().then(function () { if ($('b-bai').classList.contains('an') && $('b-xong').classList.contains('an')) moPhong(S.ma); });
  } else if (maUrl.length === 6) {
    $('o-ma').value = maUrl; moPhong(maUrl);
  } else {
    $('o-ma').focus();
  }
})();
