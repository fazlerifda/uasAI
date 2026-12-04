/* ====== KONFIGURASI ======
   Tempel URL Web App dari Google Apps Script (Deploy > Web app) */
const API_URL = 'https://script.google.com/macros/s/AKfycbz9CY6KKi0WiagcH_LfHf0J1bwyNdbprnrffSq_1RHyk8vuuPEHFCRG0pI_K3niEuve/exec';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { token: localStorage.getItem('token'), nama: localStorage.getItem('nama'), hist: [], active: [], filter: 'all' };
const TITLES = { dashboard: 'Dashboard', masuk: 'Input kontainer masuk', keluar: 'Output kontainer keluar', history: 'History transaksi' };

/* ====== API ====== */
async function api(action, data = {}) {
  $('#loading').hidden = false;
  try {
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, token: S.token, ...data }) });
    const json = await res.json();
    if (json.error === 'AUTH') { logout(); throw new Error('Sesi habis, silakan masuk lagi'); }
    if (json.error) throw new Error(json.error);
    return json;
  } catch (e) {
    toast(e.message === 'Failed to fetch' ? 'Tidak bisa terhubung ke server' : e.message, true);
    throw e;
  } finally { $('#loading').hidden = true; }
}

function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2800);
}

/* ====== LOGIN / LOGOUT ====== */
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('#lUser').value.trim(), password = $('#lPass').value;
  $('#lErr').textContent = '';
  if (!username || !password) { $('#lErr').textContent = 'Username dan password wajib diisi'; return; }
  try {
    const r = await api('login', { username, password });
    S.token = r.token; S.nama = r.nama;
    localStorage.setItem('token', r.token); localStorage.setItem('nama', r.nama);
    showApp();
  } catch (err) { $('#lErr').textContent = err.message; }
});

$('#togglePassword').addEventListener('click', e => {
  const password = $('#lPass');
  const visible = password.type === 'password';
  password.type = visible ? 'text' : 'password';
  $('#passwordHiddenIcon').hidden = visible;
  $('#passwordVisibleIcon').hidden = !visible;
  e.currentTarget.setAttribute('aria-label', visible ? 'Sembunyikan password' : 'Lihat password');
  e.currentTarget.setAttribute('aria-pressed', String(visible));
});

function logout() {
  S.token = null; localStorage.removeItem('token'); localStorage.removeItem('nama');
  $('#appView').hidden = true; $('#loginView').hidden = false; $('#lPass').value = '';
  $('#lPass').type = 'password';
  $('#passwordHiddenIcon').hidden = false; $('#passwordVisibleIcon').hidden = true;
  $('#togglePassword').setAttribute('aria-label', 'Lihat password');
  $('#togglePassword').setAttribute('aria-pressed', 'false');
}
$('#logoutBtn').onclick = () => {
  if (window.confirm('Apakah yakin untuk keluar?')) logout();
};

function showApp() {
  $('#loginView').hidden = true; $('#appView').hidden = false;
  $('#who').textContent = S.nama || '';
  go('dashboard');
}

/* ====== NAVIGASI ====== */
function go(v) {
  $$('.view').forEach(x => x.hidden = x.id !== 'v-' + v);
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = TITLES[v]; window.scrollTo(0, 0);
  if (v === 'dashboard') loadDashboard();
  if (v === 'keluar') loadAktif();
  if (v === 'history') loadHistory();
}
$$('.tabs button').forEach(b => b.onclick = () => go(b.dataset.v));

/* ====== DASHBOARD ====== */
async function loadDashboard() {
  try {
    const r = await api('summary');
    $('#sAktif').textContent = r.aktif; $('#sMasuk').textContent = r.masuk;
    $('#sKeluar').textContent = r.keluar; $('#sHari').textContent = r.hariIni;
    $('#recent').innerHTML = renderItems(r.terbaru);
  } catch (e) {}
}

/* ====== VALIDASI ====== */
const RULES = {
  noKontainer: v => /^[A-Z]{4}\d{7}$/.test(v) || 'Format harus 4 huruf + 7 angka, contoh MSKU1234567',
  plat: v => /^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{0,3}$/.test(v) || 'Format plat tidak valid, contoh DA 1234 AB',
  sopir: v => v.length >= 3 || 'Nama sopir minimal 3 huruf',
  ukuran: v => !!v || 'Pilih ukuran kontainer',
  isi: v => v.length >= 2 || 'Isi barang wajib diisi',
  segel: v => v.length >= 4 || 'No. segel minimal 4 karakter',
  tujuan: v => v.length >= 3 || 'Tujuan wajib diisi'
};
function validate(form, requireFoto = true) {
  let ok = true;
  $$('input:not([type=file]):not([type=hidden]),select', form).forEach(el => {
    let v = el.value.trim();
    if (['noKontainer', 'plat'].includes(el.name)) { v = v.toUpperCase(); el.value = v; }
    const res = RULES[el.name] ? RULES[el.name](v) : true;
    const msg = $('.err', el.parentElement);
    el.classList.toggle('invalid', res !== true);
    if (msg) msg.textContent = res === true ? '' : res;
    if (res !== true) ok = false;
  });
  const f = form.foto.files[0];
  if (requireFoto && !f) { toast('Foto bukti wajib diambil', true); ok = false; }
  return ok;
}

/* ====== FOTO (capture + kompres) ====== */
function compress(file, max = 900) {
  return new Promise((ok, fail) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => fail(new Error('Foto tidak bisa dibaca'));
    img.src = url;
  });
}
$$('input[type=file]').forEach(inp => inp.addEventListener('change', () => {
  const p = $('.preview', inp.parentElement), f = inp.files[0];
  if (f) { p.src = URL.createObjectURL(f); p.hidden = false; } else p.hidden = true;
}));

/* ====== SUBMIT FORM ====== */
async function submitForm(form, action, okMsg, after) {
  if (!validate(form)) return;
  const data = Object.fromEntries(new FormData(form));
  delete data.foto;
  data.foto = await compress(form.foto.files[0]);
  try {
    await api(action, data);
    toast(okMsg); form.reset(); $('.preview', form).hidden = true; after && after();
  } catch (e) {}
}
$('#formMasuk').addEventListener('submit', e => { e.preventDefault(); submitForm(e.target, 'masuk', 'Kontainer masuk tersimpan', () => go('dashboard')); });
$('#formKeluar').addEventListener('submit', e => { e.preventDefault(); submitForm(e.target, 'keluar', 'Kontainer keluar tersimpan', () => go('dashboard')); });

/* ====== OUTPUT: daftar kontainer di depo ====== */
async function loadAktif(showEmptyNotice = true) {
  try {
    const r = await api('aktif');
    S.active = r.data;
    $('#selAktif').innerHTML = '<option value="">Pilih kontainer</option>' +
      r.data.map(k => `<option value="${esc(k.noKontainer)}">${esc(k.noKontainer)} - ${esc(k.isi)}</option>`).join('');
    $('#activeList').innerHTML = renderActive(S.active);
    if (r.data.some(k => !k.id)) {
      toast('Backend Apps Script belum diperbarui. Deploy Code.gs terbaru agar Edit/Hapus berfungsi.', true);
    }
    if (!r.data.length && showEmptyNotice) toast('Tidak ada kontainer di depo', true);
  } catch (e) {}
}

function renderActive(rows) {
  if (!rows.length) return '<p class="empty">Tidak ada kontainer aktif.</p>';
  return rows.map(k => `
    <article class="item active-entry">
      <b>${esc(k.noKontainer)}</b><span class="tag">Aktif</span>
      <span>${esc(k.plat)} - ${esc(k.sopir)}</span><span>${esc(k.ukuran)}</span>
      <small>${esc(k.isi)} - Segel ${esc(k.segel)}</small>
      ${k.foto ? `<a href="${esc(k.foto)}" target="_blank" rel="noopener">Lihat foto</a>` : ''}
      <div class="item-actions">
        <button class="btn secondary" type="button" data-edit-active="${esc(k.id)}">Edit</button>
        <button class="btn danger" type="button" data-archive-active="${esc(k.id)}">Hapus</button>
      </div>
    </article>`).join('');
}

$('#activeList').addEventListener('click', async e => {
  const editButton = e.target.closest('[data-edit-active]');
  const archiveButton = e.target.closest('[data-archive-active]');
  if (!editButton && !archiveButton) return;

  const button = editButton || archiveButton;
  const id = button.dataset.editActive || button.dataset.archiveActive;
  const record = S.active.find(k => String(k.id) === id);
  if (!record || !record.id) {
    toast('Backend Apps Script belum diperbarui. Deploy Code.gs terbaru agar Edit/Hapus berfungsi.', true);
    return;
  }

  if (editButton) {
    const form = $('#editAktifForm');
    form.reset();
    form.elements.namedItem('id').value = record.id;
    ['noKontainer', 'plat', 'sopir', 'ukuran', 'isi', 'segel'].forEach(name => {
      form.elements[name].value = record[name] || '';
    });
    $('.preview', form).hidden = true;
    $('#editFotoCurrent').innerHTML = record.foto
      ? `Foto saat ini: <a href="${esc(record.foto)}" target="_blank" rel="noopener">Lihat foto</a>`
      : 'Belum ada foto.';
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  if (!window.confirm(`Yakin ingin menghapus ${record.noKontainer}? Data akan diarsipkan dan tetap tersimpan di riwayat.`)) return;
  try {
    await api('arsipAktif', { id: record.id });
    $('#editAktifForm').hidden = true;
    toast('Kontainer diarsipkan');
    await loadAktif(false);
    await loadDashboard();
  } catch (e) {}
});

$('#editAktifForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!validate(form, false)) return;
  const data = Object.fromEntries(new FormData(form));
  delete data.foto;
  const photo = form.foto.files[0];
  if (photo) {
    try { data.foto = await compress(photo); }
    catch (err) { toast(err.message, true); return; }
  }
  try {
    await api('editAktif', data);
    form.reset();
    form.hidden = true;
    $('#editFotoCurrent').textContent = '';
    toast('Data kontainer diperbarui');
    await loadAktif(false);
    await loadDashboard();
  } catch (e) {}
});

$('#cancelEditAktif').addEventListener('click', () => {
  const form = $('#editAktifForm');
  form.reset();
  form.hidden = true;
  $('#editFotoCurrent').textContent = '';
});

/* ====== HISTORY ====== */
async function loadHistory() {
  try { S.hist = (await api('history')).data; drawHistory(); } catch (e) {}
}
function drawHistory() {
  const q = $('#q').value.trim().toLowerCase();
  const rows = S.hist.filter(r => (S.filter === 'all' || r.jenis === S.filter) &&
    (!q || [r.noKontainer, r.plat, r.sopir].join(' ').toLowerCase().includes(q)));
  $('#hist').innerHTML = renderItems(rows);
}
$('#q').addEventListener('input', drawHistory);
$$('#seg button').forEach(b => b.onclick = () => {
  S.filter = b.dataset.f; $$('#seg button').forEach(x => x.classList.toggle('on', x === b)); drawHistory();
});

function renderItems(rows) {
  if (!rows || !rows.length) return '<p class="empty">Belum ada data.</p>';
  return rows.map(r => `
    <article class="item ${r.jenis}">
      <b>${esc(r.noKontainer)}</b><span class="tag">${r.jenis}</span>
      <span>${esc(r.plat)} - ${esc(r.sopir)}</span><span></span>
      <small>${esc(r.waktu)} - ${esc(r.detail)} - ${esc(formatPetugas(r.petugas))}</small>
      ${r.foto ? `<a href="${esc(r.foto)}" target="_blank" rel="noopener">Lihat foto</a>` : ''}
    </article>`).join('');
}
function formatPetugas(value) {
  const nama = String(value ?? '').trim().replace(/^(?:petugas\s+)+/i, '');
  return nama ? `Petugas ${nama}` : 'Petugas';
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ====== START ====== */
if (S.token) showApp();
