// v12 - new supabase secret key (2026-12-18)
// โค้ดที่ใช้ร่วมกันของระบบ LINE (ทั้งบัญชีแจ้งเตือนและบัญชีลูกค้า)
const crypto = require('crypto');

const WEB_URL = 'https://imoilphoto.vercel.app';
const PROMPTPAY_ID = '004666005272822';
const BANK_ACC = '143-8-67251-2';
const BANK_NAME = 'ธนาคารกสิกรไทย (MAKE by KBank)';
const ACC_NAME = "นาย สุพจน์ สำอางค์ญาติ (I'M OIL PHOTO)";
const NAVY = '#0a192f';
const AMBER = '#f59e0b';

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

function bangkokDate(offsetDays = 0) {
  const d = new Date(Date.now() + 7 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function thaiDateLong(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-');
  if (!d) return dateStr || '-';
  const dow = new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay();
  return `วัน${TH_DAYS[dow]}ที่ ${parseInt(d)} ${TH_MONTHS[parseInt(m) - 1]} ${String(parseInt(y) + 543).slice(-2)}`;
}

function baht(n) {
  return '฿' + Number(n || 0).toLocaleString('en-US');
}

function txt(v, fallback = '-') {
  const s = String(v == null ? '' : v).trim();
  return s || fallback;
}

function remainOf(job) {
  return Math.max(0, Number(job.total || 0) - Number(job.paid || 0));
}

// เลขที่ใบจองแบบเดียวกับที่ออกในเว็บ: INV-ปีของวันงาน-รหัสงาน 4 หลัก
function bookingNo(job) {
  const y = String(job.date || '').slice(0, 4) || new Date().getFullYear();
  return `INV-${y}-${String(job.id).padStart(4, '0')}`;
}

// ---------- ลายเซ็นลิงก์ (กันคนเปลี่ยนเลขในลิงก์เพื่อดูของคนอื่น) ----------
function sign(value) {
  return crypto.createHmac('sha256', process.env.CRON_SECRET || 'x').update(String(value)).digest('hex').slice(0, 20);
}
function checkSig(value, s) {
  const a = Buffer.from(sign(value));
  const b = Buffer.from(String(s || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// mode 'd' = จ่ายมัดจำ
function payUrl(jobId, mode) {
  if (mode === 'd') return `${WEB_URL}/api/pay?j=${jobId}&m=d&s=${sign('pay:' + jobId + ':d')}`;
  return `${WEB_URL}/api/pay?j=${jobId}&s=${sign('pay:' + jobId)}`;
}

// ยอดมัดจำตามแพ็กเกจ (เฉพาะงานที่ยังไม่ได้จ่ายเลย): รับปริญญา 500, งานแต่ง 1,000, งานบวช 1,000
function depositOf(job) {
  if (Number(job.paid || 0) > 0) return 0;
  const n = String(job.status_notes || '');
  const d = /รับปริญญา|ปริญญา/.test(n) ? 500 : /แต่ง/.test(n) ? 1000 : /บวช/.test(n) ? 1000 : 0;
  const total = Number(job.total || 0);
  return d > 0 && d < total ? d : 0;
}

// ---------- Supabase ----------
function sbKey() {
  return process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY;
}
async function sbOnce(key, path, method, body) {
  const base = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const headers = { apikey: key };
  if (/^eyJ/.test(String(key))) headers.Authorization = `Bearer ${key}`;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers.Prefer = 'return=representation';
  }
  const r = await fetch(`${base}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, ok: r.ok, text: await r.text() };
}
async function sb(path, { method = 'GET', body } = {}) {
  const keys = [process.env.SUPABASE_SERVICE_KEY, process.env.SUPABASE_KEY].filter(Boolean);
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const key of keys) {
      last = await sbOnce(key, path, method, body);
      if (last.ok) return last.text ? JSON.parse(last.text) : null;
      // 401 = คีย์ใช้ไม่ได้ชั่วคราว ลองคีย์สำรอง / 5xx = Supabase ขัดข้อง ลองใหม่
      if (last.status !== 401 && last.status < 500) break;
    }
    if (last.status !== 401 && last.status < 500) break;
    await new Promise(r => setTimeout(r, 600));
  }
  throw new Error(`Supabase ${last.status}: ${last.text}`);
}

// ---------- LINE ----------
async function lineCall(token, url, payload) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw new Error(`LINE ${r.status}: ${await r.text()}`);
}
const adminToken = () => process.env.LINE_CHANNEL_ACCESS_TOKEN;
const customerToken = () => process.env.CUSTOMER_LINE_CHANNEL_ACCESS_TOKEN;

function pushAdmin(messages) {
  return lineCall(adminToken(), 'https://api.line.me/v2/bot/message/push', { to: process.env.LINE_USER_ID, messages });
}
function pushCustomer(to, messages) {
  return lineCall(customerToken(), 'https://api.line.me/v2/bot/message/push', { to, messages });
}
function replyCustomer(replyToken, messages) {
  return lineCall(customerToken(), 'https://api.line.me/v2/bot/message/reply', { replyToken, messages });
}
async function customerContent(messageId) {
  const r = await fetch(`https://api-data.line.me/v2/bot/message/${messageId}/content`, {
    headers: { Authorization: `Bearer ${customerToken()}` }
  });
  if (!r.ok) throw new Error(`LINE content ${r.status}`);
  return { type: r.headers.get('content-type') || 'image/jpeg', buf: Buffer.from(await r.arrayBuffer()) };
}
async function customerProfile(userId) {
  try {
    const r = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, { headers: { Authorization: `Bearer ${customerToken()}` } });
    return r.ok ? r.json() : {};
  } catch (e) {
    return {};
  }
}

// ---------- พร้อมเพย์ (แบบเดียวกับในเว็บ) ----------
function promptPayPayload(target, amount) {
  const clean = String(target).replace(/[^0-9]/g, '');
  let tag;
  if (clean.length === 15) tag = '0315' + clean;
  else if (clean.length === 13) tag = '0213' + clean;
  else tag = '0113' + ('0066' + clean.replace(/^0/, ''));
  const merchant = '0016A000000677010111' + tag;
  let p = '000201' + (amount > 0 ? '010212' : '010211') + '29' + String(merchant.length).padStart(2, '0') + merchant + '5802TH5303764';
  if (amount > 0) {
    const a = Number(amount).toFixed(2);
    p += '54' + String(a.length).padStart(2, '0') + a;
  }
  p += '6304';
  let crc = 0xffff;
  for (let i = 0; i < p.length; i++) {
    crc ^= p.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return p + crc.toString(16).toUpperCase().padStart(4, '0');
}

// ---------- QR ผูกคิว ----------
const LINE_OA_ID = '@534yklyf';
const LINK_RE = /K-([A-HJ-NP-Z2-9]{8})/;
function findLinkCode(str) {
  let s = String(str || '');
  try { s += ' ' + decodeURIComponent(s); } catch (e) {}
  const m = s.match(LINK_RE);
  return m ? m[1] : null;
}

// อ่าน QR จากรูป (JPEG/PNG) คืนข้อความใน QR หรือ null
function decodeQr(buf) {
  const jsQR = require('jsqr');
  let img = null;
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) {
      const { PNG } = require('pngjs');
      const p = PNG.sync.read(buf);
      img = { data: p.data, width: p.width, height: p.height };
    } else {
      const jpeg = require('jpeg-js');
      img = jpeg.decode(buf, { useTArray: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 600 });
    }
  } catch (e) { return null; }
  const tryRead = (data, w, h) => {
    const r = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, w * h * 4), w, h, { inversionAttempts: 'dontInvert' });
    return r ? r.data : null;
  };
  let out = tryRead(img.data, img.width, img.height);
  if (out) return out;
  // ลองย่อครึ่งหนึ่ง (รูปใหญ่มากบางทีอ่านไม่ติด)
  const w = img.width >> 1, h = img.height >> 1;
  if (w < 200 || h < 200) return null;
  const small = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = ((y * 2) * img.width + x * 2) * 4, di = (y * w + x) * 4;
    small[di] = img.data[si]; small[di + 1] = img.data[si + 1]; small[di + 2] = img.data[si + 2]; small[di + 3] = 255;
  }
  const r = jsQR(small, w, h, { inversionAttempts: 'dontInvert' });
  return r ? r.data : null;
}

// ลิงก์รูป QR พร้อมเพย์ (ให้ LINE แสดงเป็นรูปในแชท)
function qrImageUrl(jobId, amount, mode) {
  if (!jobId) return `${WEB_URL}/api/qr-image`;
  if (mode === 'd') return `${WEB_URL}/api/qr-image?j=${jobId}&m=d&a=${Math.round(amount || 0)}&s=${sign('qr:' + jobId + ':d')}`;
  return `${WEB_URL}/api/qr-image?j=${jobId}&a=${Math.round(amount || 0)}&s=${sign('qr:' + jobId)}`;
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = {
  WEB_URL, PROMPTPAY_ID, BANK_ACC, BANK_NAME, ACC_NAME, NAVY, AMBER,
  bangkokDate, thaiDateLong, baht, txt, remainOf, depositOf, bookingNo,
  sign, checkSig, payUrl, sb, sbKey,
  pushAdmin, pushCustomer, replyCustomer, customerContent, customerProfile,
  promptPayPayload, escapeHtml,
  LINE_OA_ID, findLinkCode, decodeQr, qrImageUrl
};
