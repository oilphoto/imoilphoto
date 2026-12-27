// สำรองข้อมูลอัตโนมัติทุกวันอาทิตย์ (cron 0 14 * * 0 = 21:00 เวลาไทย)
// สร้างไฟล์ Excel → เก็บใน Supabase Storage (bucket "backups" แบบส่วนตัว) → ส่งลิงก์โหลด (หมดอายุ 7 วัน) เข้า LINE แอดมิน
// เก็บไฟล์ย้อนหลัง 8 ไฟล์ล่าสุด ที่เก่ากว่านั้นลบทิ้ง
// เรียกเองได้: /api/backup?key=CRON_SECRET   (เพิ่ม &nopush=1 เพื่อไม่ส่ง LINE)
const XLSX = require('xlsx');
const C = require('./_common');

// v2 - สำรองข้อมูลจากระบบใหม่ oil photo (oilphoto-studio) ไฟล์ยังเก็บใน Storage เดิม
const NEW_SB = 'https://qvaevnrtpivxjwskyxnv.supabase.co';
const NEW_SB_KEY = 'sb_publishable_K4mwewBLl2ZVFMHMt9AB8g_P57dnyvL';
const CATN = { grad: 'รับปริญญา', wedding: 'งานแต่ง', ordain: 'งานบวช', other: 'งานอื่นๆ' };
const pkgText = j => [CATN[j.category] || '', j.package || j.package_name || ''].filter(Boolean).join(' • ');
async function newDump() {
  const r = await fetch(`${NEW_SB}/rest/v1/rpc/backup_dump`, {
    method: 'POST', headers: { apikey: NEW_SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tok: process.env.NOTIFY_TOKEN || '' })
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const d = await r.json();
  if (!d || !Array.isArray(d.jobs)) throw new Error('อ่านข้อมูลระบบใหม่ไม่ได้ (ตรวจ NOTIFY_TOKEN)');
  return d;
}

const BUCKET = 'backups';
const KEEP = 8;
const LINK_DAYS = 7;

function storageHeaders(extra) {
  const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY;
  const h = { apikey: key };
  if (/^eyJ/.test(String(key))) h.Authorization = `Bearer ${key}`;
  return Object.assign(h, extra || {});
}
function storageUrl(path) {
  return `${String(process.env.SUPABASE_URL || '').replace(/\/$/, '')}/storage/v1/${path}`;
}
async function storageCall(path, opts) {
  const r = await fetch(storageUrl(path), opts);
  const text = await r.text();
  if (!r.ok) throw new Error(`Storage ${r.status} ${path}: ${text}`);
  try { return JSON.parse(text); } catch (e) { return text; }
}

const STATUS = { Active: 'รอวันงาน', Pending_Delivery: 'รอส่งรูป', Closed: 'ปิดงานแล้ว', DayOff: 'ไม่รับงาน' };

function buildWorkbook(jobs, notes, slips) {
  const wb = XLSX.utils.book_new();
  const work = jobs.filter(j => j.status !== 'DayOff');
  const offs = jobs.filter(j => j.status === 'DayOff');

  const jobRows = work.map(j => ({
    'เลขที่': C.bookingNo(j),
    'วันที่งาน': j.date || '',
    'เวลา': j.time || '',
    'ชื่อลูกค้า': j.title || '',
    'เบอร์โทร': j.phone ? String(j.phone) : '',
    'แพ็กเกจ': pkgText(j),
    'สถานที่': j.location || '',
    'ราคารวม': Number(j.total) || 0,
    'ชำระแล้ว': Number(j.paid) || 0,
    'คงเหลือ': Math.max(0, (Number(j.total) || 0) - (Number(j.paid) || 0)),
    'สถานะ': STATUS[j.status] || j.status || '',
    'ลิงก์แชท': j.facebook || '',
    'ลิงก์ส่งรูป': j.delivery_link || '',
    'โน้ต': j.note || '',
    'ผูก LINE แล้ว': j.line_user_id ? 'ใช่' : '',
    'วันที่สร้าง': j.created_at ? String(j.created_at).slice(0, 10) : '',
    'id': j.id
  }));
  const ws1 = XLSX.utils.json_to_sheet(jobRows.length ? jobRows : [{ 'เลขที่': 'ไม่มีข้อมูล' }]);
  ws1['!cols'] = [12, 12, 12, 22, 13, 24, 26, 10, 10, 10, 12, 30, 30, 24, 10, 12, 6].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws1, 'คิวงานทั้งหมด');

  const ws2 = XLSX.utils.json_to_sheet(offs.length ? offs.map(o => ({ 'วันที่': o.date, 'เหตุผล': o.note || '', 'id': o.id })) : [{ 'วันที่': 'ไม่มีข้อมูล' }]);
  ws2['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 6 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'วันไม่รับงาน');

  const ws3 = XLSX.utils.json_to_sheet(notes.length ? notes.map(n => ({ 'วันที่': n.date, 'โน้ต': n.text, 'id': n.id })) : [{ 'วันที่': 'ไม่มีข้อมูล' }]);
  ws3['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 6 }];
  XLSX.utils.book_append_sheet(wb, ws3, 'โน้ตปฏิทิน');

  const RS = { new: 'รอตอบ', accepted: 'รับคิวแล้ว', rejected: 'ปฏิเสธ' };
  const ws4 = XLSX.utils.json_to_sheet(slips.length ? slips.map(r => ({
    'วันที่ขอ': r.created_at ? String(r.created_at).slice(0, 16).replace('T', ' ') : '',
    'ชื่อ': r.name || '', 'เบอร์โทร': r.phone ? String(r.phone) : '',
    'วันงาน': r.date || '', 'เวลา': r.time || '', 'แพ็กเกจ': pkgText(r),
    'ราคา': Number(r.price) || 0, 'มัดจำ': Number(r.deposit) || 0,
    'แนบสลิป': r.slip_path ? 'ใช่' : '', 'สถานะ': RS[r.status] || r.status || '', 'id': r.id
  })) : [{ 'วันที่ขอ': 'ไม่มีข้อมูล' }]);
  ws4['!cols'] = [17, 20, 13, 12, 10, 24, 10, 10, 8, 12, 6].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws4, 'คำขอจองออนไลน์');

  return { buf: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), workCount: work.length, offCount: offs.length };
}

async function ensureBucket() {
  try {
    await storageCall(`bucket/${BUCKET}`, { headers: storageHeaders() });
  } catch (e) {
    await storageCall('bucket', { method: 'POST', headers: storageHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) });
  }
}

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers['authorization'] || '';
  const key = (req.query && req.query.key) || '';
  const nt = process.env.NOTIFY_TOKEN;
  if (!(nt && key === nt) && (!secret || (auth !== `Bearer ${secret}` && key !== secret))) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try {
    const d = await newDump();
    const jobs = d.jobs, notes = d.notes || [], slips = d.requests || [];
    const { buf, workCount, offCount } = buildWorkbook(jobs || [], notes || [], slips || []);

    await ensureBucket();
    const day = C.bangkokDate(0);
    const name = `imoilphoto-backup-${day}.xlsx`;
    await storageCall(`object/${BUCKET}/${name}`, {
      method: 'POST',
      headers: storageHeaders({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x-upsert': 'true' }),
      body: buf
    });

    // ลบไฟล์เก่า เก็บไว้ KEEP ไฟล์ล่าสุด
    const list = await storageCall(`object/list/${BUCKET}`, {
      method: 'POST', headers: storageHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefix: '', limit: 1000, sortBy: { column: 'name', order: 'desc' } })
    });
    const files = (list || []).map(f => f.name).filter(n => /^imoilphoto-backup-\d{4}-\d{2}-\d{2}\.xlsx$/.test(n)).sort().reverse();
    const old = files.slice(KEEP);
    if (old.length) {
      await storageCall(`object/${BUCKET}`, { method: 'DELETE', headers: storageHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: old }) });
    }

    const signed = await storageCall(`object/sign/${BUCKET}/${name}`, {
      method: 'POST', headers: storageHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: LINK_DAYS * 86400 })
    });
    const link = storageUrl(String(signed.signedURL || signed.signedUrl || '').replace(/^\//, '')) + '&download=' + encodeURIComponent(name);

    const kb = Math.max(1, Math.round(buf.length / 1024));
    if (!(req.query && req.query.nopush)) {
      await C.pushAdmin([{
        type: 'flex', altText: `💾 สำรองข้อมูลประจำสัปดาห์ (${workCount} งาน)`,
        contents: {
          type: 'bubble', size: 'kilo',
          header: { type: 'box', layout: 'vertical', backgroundColor: C.NAVY, paddingAll: '16px', contents: [
            { type: 'text', text: '💾 สำรองข้อมูลประจำสัปดาห์', color: C.AMBER, weight: 'bold', size: 'md' },
            { type: 'text', text: C.thaiDateLong(day), color: '#cbd5e1', size: 'xs', margin: 'sm' }
          ] },
          body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'sm', contents: [
            { type: 'box', layout: 'horizontal', contents: [{ type: 'text', text: 'คิวงานทั้งหมด', size: 'sm', color: '#64748b' }, { type: 'text', text: `${workCount} งาน`, size: 'sm', weight: 'bold', align: 'end' }] },
            { type: 'box', layout: 'horizontal', contents: [{ type: 'text', text: 'วันไม่รับงาน', size: 'sm', color: '#64748b' }, { type: 'text', text: `${offCount} วัน`, size: 'sm', weight: 'bold', align: 'end' }] },
            { type: 'box', layout: 'horizontal', contents: [{ type: 'text', text: 'โน้ต / สลิป', size: 'sm', color: '#64748b' }, { type: 'text', text: `${(notes || []).length} / ${(slips || []).length}`, size: 'sm', weight: 'bold', align: 'end' }] },
            { type: 'text', text: `ไฟล์ Excel ${kb} KB • ลิงก์ใช้ได้ ${LINK_DAYS} วัน • เก็บย้อนหลัง ${KEEP} สัปดาห์`, size: 'xxs', color: '#94a3b8', wrap: true, margin: 'md' }
          ] },
          footer: { type: 'box', layout: 'vertical', paddingAll: '12px', contents: [
            { type: 'button', style: 'primary', color: C.NAVY, action: { type: 'uri', label: '⬇️ โหลดไฟล์สำรอง', uri: link } }
          ] }
        }
      }]);
    }
    return res.status(200).json({ ok: true, file: name, kb, jobs: workCount, dayOff: offCount, notes: (notes || []).length, slips: (slips || []).length, kept: Math.min(files.length, KEEP), deleted: old.length });
  } catch (err) {
    console.error(err);
    try { await C.pushAdmin([{ type: 'text', text: '⚠️ สำรองข้อมูลประจำสัปดาห์ไม่สำเร็จ\n' + String(err.message || err).slice(0, 300) }]); } catch (e) {}
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};

