-- =====================================================================
--  WEB KIỂM TRA TRỰC TUYẾN – CÀI ĐẶT CƠ SỞ DỮ LIỆU SUPABASE
--  Cách dùng: Supabase → SQL Editor → New query → dán toàn bộ tệp này → Run.
--  Chạy lại nhiều lần cũng được (không mất dữ liệu).
--  Người đăng nhập ĐẦU TIÊN tự trở thành quản trị (được duyệt sẵn);
--  giáo viên đăng nhập sau phải được quản trị duyệt.
-- =====================================================================

-- ---------- BẢNG ----------
create table if not exists public.giao_vien (
  id        uuid primary key references auth.users(id) on delete cascade,
  email     text,
  ten       text,
  duyet     boolean not null default false,
  quan_tri  boolean not null default false,
  tao_luc   timestamptz not null default now()
);

create table if not exists public.lop (
  id       bigint generated always as identity primary key,
  gv_id    uuid not null default auth.uid() references public.giao_vien(id) on delete cascade,
  ten      text not null,
  tao_luc  timestamptz not null default now()
);

create table if not exists public.hoc_sinh (
  id      bigint generated always as identity primary key,
  lop_id  bigint not null references public.lop(id) on delete cascade,
  stt     int not null,
  ho_ten  text not null
);
create index if not exists hoc_sinh_lop_idx on public.hoc_sinh(lop_id);

-- cau: mảng câu hỏi [{loai:'nlc'|'ds', hoi, pa:[...], da:<chỉ số đáp án đúng>, muc, bai, co_dinh}]
create table if not exists public.de (
  id       bigint generated always as identity primary key,
  gv_id    uuid not null default auth.uid() references public.giao_vien(id) on delete cascade,
  ten      text not null,
  cau      jsonb not null default '[]'::jsonb,
  tao_luc  timestamptz not null default now(),
  sua_luc  timestamptz not null default now()
);

create or replace function public.tao_ma() returns text
language plpgsql volatile security definer set search_path = public as $$
declare m text;
begin
  loop
    m := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.phong where ma = m);
  end loop;
  return m;
end $$;

-- Phòng thi = một lần kiểm tra cho một lớp. Câu hỏi được chép (cau) lúc tạo phòng.
create table if not exists public.phong (
  id         bigint generated always as identity primary key,
  gv_id      uuid not null default auth.uid() references public.giao_vien(id) on delete cascade,
  ma         text not null unique default public.tao_ma(),
  ten_de     text not null,
  de_id      bigint references public.de(id) on delete set null,
  lop_id     bigint references public.lop(id) on delete set null,
  ten_lop    text,
  cau        jsonb not null,
  so_cau     int,                         -- null/0 = làm hết câu trong đề
  giay       int not null default 60 check (giay between 10 and 600),
  xao_cau    boolean not null default true,
  xao_pa     boolean not null default true,
  hien_diem  boolean not null default true,
  mo         boolean not null default false,
  thong_bao  text,
  tao_luc    timestamptz not null default now()
);

create table if not exists public.bai_lam (
  id           bigint generated always as identity primary key,
  phong_id     bigint not null references public.phong(id) on delete cascade,
  hoc_sinh_id  bigint references public.hoc_sinh(id) on delete set null,
  stt          int,
  ho_ten       text,
  thu_tu       int[] not null,              -- vị trí -> chỉ số câu trong phong.cau
  hoan_vi      jsonb not null,              -- vị trí -> hoán vị phương án
  tra_loi      jsonb not null default '{}'::jsonb,  -- "vị trí" -> chỉ số phương án gốc đã chọn
  vi_tri       int not null default 0,      -- câu đang làm (0 = câu đầu)
  han_cau      timestamptz,
  so_dung      int not null default 0,
  diem         numeric(5,2),
  bat_dau      timestamptz not null default now(),
  nop_luc      timestamptz,
  token        uuid,
  nhip         timestamptz not null default now(),
  so_lan_roi   int not null default 0,
  unique (phong_id, hoc_sinh_id)
);
create index if not exists bai_lam_phong_idx on public.bai_lam(phong_id);

-- Điểm tự tính khi nộp (thang 10)
create or replace function public._tinh_diem() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.nop_luc is null then
    new.diem := null;
  else
    new.diem := round(10.0 * new.so_dung / greatest(coalesce(array_length(new.thu_tu, 1), 1), 1), 2);
  end if;
  return new;
end $$;
drop trigger if exists bai_lam_tinh_diem on public.bai_lam;
create trigger bai_lam_tinh_diem before insert or update on public.bai_lam
  for each row execute function public._tinh_diem();

-- ---------- GIÁO VIÊN ----------
create or replace function public._tao_giao_vien() returns trigger
language plpgsql security definer set search_path = public as $$
declare dau boolean;
begin
  select not exists (select 1 from public.giao_vien) into dau;
  insert into public.giao_vien (id, email, ten, duyet, quan_tri)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name',
                   split_part(new.email, '@', 1)),
          dau, dau)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists tao_giao_vien on auth.users;
create trigger tao_giao_vien after insert on auth.users
  for each row execute function public._tao_giao_vien();

-- Người đã đăng kí trước khi chạy tệp này
insert into public.giao_vien (id, email, ten)
select u.id, u.email, coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1))
from auth.users u
where not exists (select 1 from public.giao_vien g where g.id = u.id)
order by u.created_at;
update public.giao_vien set duyet = true, quan_tri = true
where id = (select id from public.giao_vien order by tao_luc, id limit 1)
  and not exists (select 1 from public.giao_vien where quan_tri);

create or replace function public.la_gv() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.giao_vien where id = auth.uid() and duyet);
$$;
create or replace function public.la_qt() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.giao_vien where id = auth.uid() and duyet and quan_tri);
$$;

-- ---------- QUYỀN (RLS) ----------
alter table public.giao_vien enable row level security;
alter table public.lop       enable row level security;
alter table public.hoc_sinh  enable row level security;
alter table public.de        enable row level security;
alter table public.phong     enable row level security;
alter table public.bai_lam   enable row level security;

drop policy if exists gv_xem on public.giao_vien;
create policy gv_xem on public.giao_vien for select to authenticated
  using (id = auth.uid() or public.la_qt());
drop policy if exists gv_qt_sua on public.giao_vien;
create policy gv_qt_sua on public.giao_vien for update to authenticated
  using (public.la_qt()) with check (public.la_qt());
drop policy if exists gv_qt_xoa on public.giao_vien;
create policy gv_qt_xoa on public.giao_vien for delete to authenticated
  using (public.la_qt() and id <> auth.uid());

drop policy if exists lop_chu on public.lop;
create policy lop_chu on public.lop for all to authenticated
  using (gv_id = auth.uid() and public.la_gv()) with check (gv_id = auth.uid() and public.la_gv());

drop policy if exists hs_chu on public.hoc_sinh;
create policy hs_chu on public.hoc_sinh for all to authenticated
  using (public.la_gv() and exists (select 1 from public.lop l where l.id = lop_id and l.gv_id = auth.uid()))
  with check (public.la_gv() and exists (select 1 from public.lop l where l.id = lop_id and l.gv_id = auth.uid()));

drop policy if exists de_chu on public.de;
create policy de_chu on public.de for all to authenticated
  using (gv_id = auth.uid() and public.la_gv()) with check (gv_id = auth.uid() and public.la_gv());

drop policy if exists phong_chu on public.phong;
create policy phong_chu on public.phong for all to authenticated
  using (gv_id = auth.uid() and public.la_gv()) with check (gv_id = auth.uid() and public.la_gv());

drop policy if exists bai_chu_xem on public.bai_lam;
create policy bai_chu_xem on public.bai_lam for select to authenticated
  using (public.la_gv() and exists (select 1 from public.phong p where p.id = phong_id and p.gv_id = auth.uid()));
drop policy if exists bai_chu_sua on public.bai_lam;
create policy bai_chu_sua on public.bai_lam for update to authenticated
  using (public.la_gv() and exists (select 1 from public.phong p where p.id = phong_id and p.gv_id = auth.uid()));
drop policy if exists bai_chu_xoa on public.bai_lam;
create policy bai_chu_xoa on public.bai_lam for delete to authenticated
  using (public.la_gv() and exists (select 1 from public.phong p where p.id = phong_id and p.gv_id = auth.uid()));

revoke all on public.giao_vien, public.lop, public.hoc_sinh, public.de, public.phong, public.bai_lam from anon;
grant select, insert, update, delete on public.giao_vien, public.lop, public.hoc_sinh, public.de, public.phong, public.bai_lam to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------- HÀM CHO HỌC SINH (không cần đăng nhập) ----------
-- Lùi các câu đã quá giờ (2 giây dung sai)
create or replace function public._tien(b public.bai_lam, p public.phong) returns public.bai_lam
language plpgsql set search_path = public as $$
declare n int := array_length(b.thu_tu, 1);
begin
  while b.nop_luc is null and now() > b.han_cau + interval '2 seconds' loop
    b.vi_tri := b.vi_tri + 1;
    if b.vi_tri >= n then
      b.nop_luc := now();
    else
      b.han_cau := b.han_cau + make_interval(secs => p.giay);   -- đồng hồ vẫn chạy khi mất kết nối
    end if;
  end loop;
  return b;
end $$;

create or replace function public._trang_thai(b public.bai_lam, p public.phong, cua_minh boolean default true) returns jsonb
language plpgsql set search_path = public as $$
declare n int := array_length(b.thu_tu, 1); q jsonb; hv jsonb; pa jsonb;
begin
  if b.nop_luc is not null then
    return jsonb_build_object('xong', true, 'tong', n,
      'so_dung', case when p.hien_diem and cua_minh then b.so_dung end,
      'diem',    case when p.hien_diem and cua_minh then b.diem end);
  end if;
  q  := p.cau -> b.thu_tu[b.vi_tri + 1];
  hv := b.hoan_vi -> b.vi_tri;
  select jsonb_agg(q->'pa'->(x::int) order by o) into pa
  from jsonb_array_elements_text(hv) with ordinality t(x, o);
  return jsonb_build_object('xong', false, 'vi_tri', b.vi_tri, 'tong', n, 'giay', p.giay,
    'con_lai', greatest(0, floor(extract(epoch from (b.han_cau - now())) * 1000)),
    'thong_bao', p.thong_bao,
    'cau', jsonb_build_object('loai', q->>'loai', 'hoi', q->>'hoi', 'pa', pa));
end $$;

create or replace function public._luu(b public.bai_lam) returns void
language sql set search_path = public as $$
  update public.bai_lam set vi_tri = b.vi_tri, han_cau = b.han_cau, tra_loi = b.tra_loi,
    so_dung = b.so_dung, nop_luc = b.nop_luc, token = b.token, nhip = b.nhip, so_lan_roi = b.so_lan_roi
  where id = b.id;
$$;

-- Trang vào phòng: tên đề, lớp, danh sách học sinh + trạng thái
create or replace function public.hs_phong(p_ma text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.phong;
begin
  select * into p from public.phong where ma = trim(p_ma);
  if not found then raise exception 'Không có phòng thi mã %.', trim(p_ma); end if;
  return jsonb_build_object('ten_de', p.ten_de, 'ten_lop', p.ten_lop, 'mo', p.mo, 'giay', p.giay,
    'so_cau', coalesce(nullif(p.so_cau, 0), jsonb_array_length(p.cau)),
    'hoc_sinh', case when not p.mo then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'stt', h.stt, 'ho_ten', h.ho_ten,
               'tt', case when b.id is null then 'chua' when b.nop_luc is not null then 'xong' else 'dang' end)
             order by h.stt, h.id)
      from public.hoc_sinh h
      left join public.bai_lam b on b.phong_id = p.id and b.hoc_sinh_id = h.id
      where h.lop_id = p.lop_id), '[]'::jsonb) end);
end $$;

-- Bắt đầu / vào lại bài
create or replace function public.hs_vao(p_ma text, p_hs bigint, p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.phong; h public.hoc_sinh; b public.bai_lam;
        tong int; n int; ds int[]; hv jsonb;
begin
  select * into p from public.phong where ma = trim(p_ma);
  if not found then raise exception 'Không có phòng thi mã %.', trim(p_ma); end if;
  select * into h from public.hoc_sinh where id = p_hs and lop_id = p.lop_id;
  if not found then raise exception 'Không tìm thấy học sinh trong lớp này.'; end if;

  select * into b from public.bai_lam where phong_id = p.id and hoc_sinh_id = p_hs for update;
  if not found then
    if not p.mo then raise exception 'Phòng thi chưa mở hoặc đã đóng.'; end if;
    tong := jsonb_array_length(p.cau);
    if tong = 0 then raise exception 'Đề chưa có câu hỏi.'; end if;
    n := least(tong, coalesce(nullif(p.so_cau, 0), tong));
    select array_agg(i order by (p.cau->i->>'loai') = 'ds', case when p.xao_cau then random() else i end)
      into ds
      from (select i from generate_series(0, tong - 1) i order by case when n < tong then random() else i end limit n) s;
    select jsonb_agg((
             select jsonb_agg(j order by case when p.xao_pa and (p.cau->i->>'loai') = 'nlc'
                                                and not coalesce((p.cau->i->>'co_dinh')::boolean, false)
                                              then random() else j end)
             from generate_series(0, jsonb_array_length(p.cau->i->'pa') - 1) j) order by o)
      into hv
      from unnest(ds) with ordinality u(i, o);
    insert into public.bai_lam (phong_id, hoc_sinh_id, stt, ho_ten, thu_tu, hoan_vi, han_cau, token)
    values (p.id, h.id, h.stt, h.ho_ten, ds, hv, now() + make_interval(secs => p.giay), p_token)
    returning * into b;
    return public._trang_thai(b, p);
  end if;

  if b.nop_luc is not null then
    return public._trang_thai(b, p, b.token is not distinct from p_token);
  end if;
  if b.token is not null and b.token <> p_token and b.nhip > now() - interval '45 seconds' then
    raise exception 'Bạn này đang làm bài ở máy khác. Nhờ giáo viên bấm "Mở khoá".';
  end if;
  b.token := p_token;
  b.nhip  := now();
  b := public._tien(b, p);
  perform public._luu(b);
  return public._trang_thai(b, p);
end $$;

-- Trả lời câu ở vị trí p_vi_tri (p_chon = phương án theo thứ tự hiển thị, null = bỏ qua).
-- p_vi_tri = null: chỉ báo "còn kết nối" và lấy trạng thái.
create or replace function public.hs_tra_loi(p_ma text, p_hs bigint, p_token uuid,
    p_vi_tri int default null, p_chon int default null, p_roi int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.phong; b public.bai_lam; q jsonb; goc int; n int;
begin
  select * into p from public.phong where ma = trim(p_ma);
  if not found then raise exception 'Không có phòng thi mã %.', trim(p_ma); end if;
  select * into b from public.bai_lam where phong_id = p.id and hoc_sinh_id = p_hs for update;
  if not found then raise exception 'Bài làm không còn (giáo viên đã cho làm lại). Hãy vào lại.'; end if;
  if b.token is distinct from p_token then
    if b.nop_luc is not null then return public._trang_thai(b, p, false); end if;
    raise exception 'Bài đang được mở ở máy khác.';
  end if;
  n := array_length(b.thu_tu, 1);
  b.nhip := now();
  b.so_lan_roi := greatest(b.so_lan_roi, coalesce(p_roi, 0));
  b := public._tien(b, p);
  if b.nop_luc is null and p_vi_tri is not null and p_vi_tri = b.vi_tri then
    if p_chon is not null then
      q := p.cau -> b.thu_tu[b.vi_tri + 1];
      if p_chon < 0 or p_chon >= jsonb_array_length(b.hoan_vi -> b.vi_tri) then
        raise exception 'Phương án không hợp lệ.';
      end if;
      goc := (b.hoan_vi -> b.vi_tri ->> p_chon)::int;
      b.tra_loi := b.tra_loi || jsonb_build_object(b.vi_tri::text, goc);
      if goc = (q->>'da')::int then b.so_dung := b.so_dung + 1; end if;
    end if;
    b.vi_tri := b.vi_tri + 1;
    if b.vi_tri >= n then
      b.nop_luc := now();
    else
      b.han_cau := now() + make_interval(secs => p.giay);
    end if;
  end if;
  perform public._luu(b);
  select * into b from public.bai_lam where id = b.id;   -- lấy điểm vừa tính
  return public._trang_thai(b, p);
end $$;

-- ---------- HÀM CHO GIÁO VIÊN ----------
-- Thu bài: chốt mọi bài chưa nộp của phòng, đóng phòng
create or replace function public.gv_thu_bai(p_phong bigint) returns int
language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if not exists (select 1 from public.phong where id = p_phong and gv_id = auth.uid()) or not public.la_gv() then
    raise exception 'Không có quyền.';
  end if;
  update public.phong set mo = false where id = p_phong;
  update public.bai_lam set nop_luc = now() where phong_id = p_phong and nop_luc is null;
  get diagnostics k = row_count;
  return k;
end $$;

-- Cho làm tiếp (bài đã nộp/hết giờ): làm tiếp từ câu đang dừng, câu này được tính lại giờ
create or replace function public.gv_lam_tiep(p_bai bigint) returns void
language plpgsql security definer set search_path = public as $$
declare b public.bai_lam; p public.phong;
begin
  select * into b from public.bai_lam where id = p_bai;
  select * into p from public.phong where id = b.phong_id and gv_id = auth.uid();
  if not found or not public.la_gv() then raise exception 'Không có quyền.'; end if;
  if b.vi_tri >= array_length(b.thu_tu, 1) then raise exception 'Học sinh đã làm hết các câu.'; end if;
  update public.bai_lam set nop_luc = null, token = null,
         han_cau = now() + make_interval(secs => p.giay) where id = p_bai;
end $$;

-- ---------- CẤP QUYỀN GỌI HÀM ----------
revoke execute on function public._tien(public.bai_lam, public.phong), public._trang_thai(public.bai_lam, public.phong, boolean),
  public._luu(public.bai_lam), public._tao_giao_vien(), public._tinh_diem(), public.tao_ma()
  from public, anon, authenticated;
grant execute on function public.tao_ma() to authenticated;
grant execute on function public.hs_phong(text), public.hs_vao(text, bigint, uuid),
  public.hs_tra_loi(text, bigint, uuid, int, int, int) to anon, authenticated;
revoke execute on function public.gv_thu_bai(bigint), public.gv_lam_tiep(bigint) from public, anon;
grant execute on function public.gv_thu_bai(bigint), public.gv_lam_tiep(bigint), public.la_gv(), public.la_qt() to authenticated;
