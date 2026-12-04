/**
 * BACKEND GOOGLE APPS SCRIPT - Depo Kontainer
 * Cara pakai:
 * 1. Buat Google Spreadsheet baru > Extensions > Apps Script > tempel kode ini.
 * 2. Jalankan fungsi setup() sekali (izinkan akses). Sheet & akun admin dibuat otomatis.
 * 3. Deploy > New deployment > Web app > Execute as: Me, Access: Anyone.
 * 4. Salin URL Web App ke API_URL di app.js.
 */
const SS = SpreadsheetApp.getActiveSpreadsheet();
const TZ = 'Asia/Makassar';
const H = {
  Users: ['Username', 'Password', 'Nama'],
  Data_Masuk: ['ID', 'Waktu', 'NoKontainer', 'Plat', 'Sopir', 'Ukuran', 'Isi', 'Segel', 'Foto', 'Petugas', 'Status'],
  Data_Keluar: ['ID', 'Waktu', 'NoKontainer', 'Plat', 'Sopir', 'Tujuan', 'Segel', 'Foto', 'Petugas'],
  Summary: ['Keterangan', 'Jumlah']
};

function setup() {
  Object.keys(H).forEach(n => {
    const s = SS.getSheetByName(n) || SS.insertSheet(n);
    s.getRange(1, 1, 1, H[n].length).setValues([H[n]]).setFontWeight('bold');
    s.setFrozenRows(1);
  });
  ['Data_Masuk', 'Data_Keluar'].forEach(n => SS.getSheetByName(n).getRange('B2:B').setNumberFormat('dd/MM/yyyy HH:mm'));
  const u = SS.getSheetByName('Users');
  if (u.getLastRow() < 2) u.appendRow(['admin', 'admin123', 'Petugas Gate']);
  const m = "Data_Masuk!", k = "Data_Keluar!";
  SS.getSheetByName('Summary').getRange('A2:B5').setValues([
    ['Total masuk', '=COUNTA(' + m + 'A2:A)'],
    ['Total keluar', '=COUNTA(' + k + 'A2:A)'],
    ['Di depo', '=COUNTIF(' + m + 'K2:K,"Di depo")'],
    ['Masuk hari ini', '=COUNTIFS(' + m + 'B2:B,">="&TODAY(),' + m + 'B2:B,"<"&TODAY()+1)']
  ]);
}

function doGet() { return out({ ok: true, info: 'API Depo Kontainer aktif' }); }

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === 'login') return out(login(d));
    const user = CacheService.getScriptCache().get('t_' + d.token);
    if (!d.token || !user) return out({ error: 'AUTH' });
    const fn = { summary, aktif, masuk, keluar, history, editAktif, arsipAktif }[d.action];
    if (!fn) return out({ error: 'Aksi tidak dikenal' });
    return out(fn(d, user));
  } catch (err) { return out({ error: err.message }); }
}

const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const rows = n => { const v = SS.getSheetByName(n).getDataRange().getValues(); v.shift(); return v; };
const tstr = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'dd/MM/yyyy HH:mm') : String(v);
const now = () => Utilities.formatDate(new Date(), 'Asia/Makassar', 'dd/MM/yyyy HH:mm');

function login(d) {
  const u = rows('Users').find(r => String(r[0]) === d.username && String(r[1]) === d.password);
  if (!u) return { error: 'Username atau password salah' };
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('t_' + token, u[2], 21600); // 6 jam
  return { token, nama: u[2] };
}

function saveFoto(dataUrl, nama) {
  if (!dataUrl) return '';
  const it = DriveApp.getFoldersByName('Foto_Kontainer');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('Foto_Kontainer');
  const blob = Utilities.newBlob(Utilities.base64Decode(dataUrl.split(',')[1]), 'image/jpeg', nama + '.jpg');
  const f = folder.createFile(blob);
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getUrl();
}

function masuk(d, user) {
  const no = String(d.noKontainer).toUpperCase();
  if (!/^[A-Z]{4}\d{7}$/.test(no)) throw new Error('Format no. kontainer salah');
  ['plat', 'sopir', 'ukuran', 'isi', 'segel'].forEach(f => { if (!d[f]) throw new Error('Data ' + f + ' kosong'); });
  if (rows('Data_Masuk').some(r => r[2] === no && r[10] === 'Di depo')) throw new Error('Kontainer ' + no + ' masih tercatat di depo');
  const foto = saveFoto(d.foto, 'masuk_' + no + '_' + Date.now());
  SS.getSheetByName('Data_Masuk').appendRow([Utilities.getUuid().slice(0, 8), new Date(), no, d.plat, d.sopir, d.ukuran, d.isi, d.segel, foto, user, 'Di depo']);
  return { ok: true };
}

function keluar(d, user) {
  const no = String(d.noKontainer).toUpperCase();
  const sh = SS.getSheetByName('Data_Masuk');
  const data = sh.getDataRange().getValues();
  let idx = -1;
  for (let i = data.length - 1; i >= 1; i--) if (data[i][2] === no && data[i][10] === 'Di depo') { idx = i + 1; break; }
  if (idx < 0) throw new Error('Kontainer tidak ada di depo');
  ['plat', 'sopir', 'tujuan', 'segel'].forEach(f => { if (!d[f]) throw new Error('Data ' + f + ' kosong'); });
  const foto = saveFoto(d.foto, 'keluar_' + no + '_' + Date.now());
  SS.getSheetByName('Data_Keluar').appendRow([Utilities.getUuid().slice(0, 8), new Date(), no, d.plat, d.sopir, d.tujuan, d.segel, foto, user]);
  sh.getRange(idx, 11).setValue('Keluar'); // update status
  return { ok: true };
}

function all() {
  const m = rows('Data_Masuk').filter(r => r[0]).map(r => ({ jenis: 'Masuk', waktu: tstr(r[1]), noKontainer: r[2], plat: r[3], sopir: r[4], detail: r[5] + ', ' + r[6] + (r[10] === 'Diarsipkan' ? ' - Diarsipkan' : ''), foto: r[8], petugas: r[9] }));
  const k = rows('Data_Keluar').filter(r => r[0]).map(r => ({ jenis: 'Keluar', waktu: tstr(r[1]), noKontainer: r[2], plat: r[3], sopir: r[4], detail: 'Tujuan ' + r[5], foto: r[7], petugas: r[8] }));
  const t = s => { const p = String(s).match(/(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/); return p ? new Date(p[3], p[2] - 1, p[1], p[4], p[5]).getTime() : 0; };
  return m.concat(k).sort((a, b) => t(b.waktu) - t(a.waktu));
}

function history() { return { data: all() }; }

function summary() {
  const m = rows('Data_Masuk').filter(r => r[0]), k = rows('Data_Keluar').filter(r => r[0]);
  const hari = Utilities.formatDate(new Date(), 'Asia/Makassar', 'dd/MM/yyyy');
  return {
    masuk: m.length, keluar: k.length,
    aktif: m.filter(r => r[10] === 'Di depo').length,
    hariIni: m.filter(r => tstr(r[1]).indexOf(hari) === 0).length,
    terbaru: all().slice(0, 5)
  };
}

function aktif() {
  return { data: rows('Data_Masuk').filter(r => r[10] === 'Di depo').map(r => ({
    id: r[0], noKontainer: r[2], plat: r[3], sopir: r[4], ukuran: r[5],
    isi: r[6], segel: r[7], foto: r[8]
  })) };
}

function findActiveRow(id) {
  const key = String(id || '').trim();
  if (!key) throw new Error('ID kontainer tidak valid');
  const sh = SS.getSheetByName('Data_Masuk');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === key && data[i][10] === 'Di depo') {
      return { sheet: sh, rowIndex: i + 1, values: data[i] };
    }
  }
  throw new Error('Kontainer aktif tidak ditemukan atau sudah tidak aktif');
}

function editAktif(d) {
  const active = findActiveRow(d.id);
  const no = String(d.noKontainer || '').trim().toUpperCase();
  const plat = String(d.plat || '').trim().toUpperCase();
  const sopir = String(d.sopir || '').trim();
  const ukuran = String(d.ukuran || '').trim();
  const isi = String(d.isi || '').trim();
  const segel = String(d.segel || '').trim();
  if (!/^[A-Z]{4}\d{7}$/.test(no)) throw new Error('Format no. kontainer salah');
  if (!/^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{0,3}$/.test(plat)) throw new Error('Format plat tidak valid');
  if (sopir.length < 3) throw new Error('Nama sopir minimal 3 huruf');
  if (['20 ft', '40 ft', '40 ft HC'].indexOf(ukuran) < 0) throw new Error('Ukuran kontainer tidak valid');
  if (isi.length < 2) throw new Error('Isi barang wajib diisi');
  if (segel.length < 4) throw new Error('No. segel minimal 4 karakter');
  if (rows('Data_Masuk').some(r => String(r[0]) !== String(d.id) && String(r[2]).toUpperCase() === no && r[10] === 'Di depo')) {
    throw new Error('Kontainer ' + no + ' sudah tercatat aktif di depo');
  }
  const foto = d.foto ? saveFoto(d.foto, 'edit_' + no + '_' + Date.now()) : active.values[8];
  active.sheet.getRange(active.rowIndex, 3, 1, 7).setValues([[no, plat, sopir, ukuran, isi, segel, foto]]);
  return { ok: true };
}

function arsipAktif(d) {
  const active = findActiveRow(d.id);
  active.sheet.getRange(active.rowIndex, 11).setValue('Diarsipkan');
  return { ok: true };
}

/**
 * Jalankan SEKALI untuk memperbaiki data lama yang tanggalnya tertukar
 * (tanggal 04/12 terbaca sebagai 12 April). Jalankan sebelum input data baru.
 */
function fixOldDates() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('datesFixed')) { Logger.log('Sudah pernah dijalankan'); return; }
  ['Data_Masuk', 'Data_Keluar'].forEach(n => {
    const sh = SS.getSheetByName(n), last = sh.getLastRow();
    if (last < 2) return;
    const rg = sh.getRange(2, 2, last - 1, 1), vals = rg.getValues();
    const fixed = vals.map(([v]) => {
      if (!(v instanceof Date)) return [v];
      const mm = Utilities.formatDate(v, TZ, 'MM'), dd = Utilities.formatDate(v, TZ, 'dd');
      const yy = Utilities.formatDate(v, TZ, 'yyyy'), hm = Utilities.formatDate(v, TZ, 'HH:mm');
      return [Utilities.parseDate(mm + '/' + dd + '/' + yy + ' ' + hm, TZ, 'dd/MM/yyyy HH:mm')];
    });
    rg.setValues(fixed).setNumberFormat('dd/MM/yyyy HH:mm');
  });
  props.setProperty('datesFixed', '1');
}
