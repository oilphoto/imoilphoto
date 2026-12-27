// I'M OIL PHOTO - แจ้งเตือนงานพรุ่งนี้ผ่าน LINE เป็นการ์ด (Vercel Cron เรียกทุกวัน)
// Environment Variables ใน Vercel:
//   LINE_CHANNEL_ACCESS_TOKEN, LINE_USER_ID, SUPABASE_URL, SUPABASE_KEY, CRON_SECRET

// v2 - อ่านคิวงานจากระบบใหม่ oil photo (oilphoto-studio)
const WEB_URL = 'https://oilphoto-studio.vercel.app';
const PAY_BASE = 'https://imoilphoto.vercel.app';
const { sign } = require('./_common');
const NEW_SB = 'https://qvaevnrtpivxjwskyxnv.supabase.co';
const NEW_SB_KEY = 'sb_publishable_K4mwewBLl2ZVFMHMt9AB8g_P57dnyvL';
const NOTIFY_TOK = process.env.NOTIFY_TOKEN || '';
const CATN = { grad: 'รับปริญญา', wedding: 'งานแต่ง', ordain: 'งานบวช', other: 'งานอื่นๆ' };
const pkgText = j => [CATN[j.category] || '', j.package || ''].filter(Boolean).join(' • ');
const amountPayUrl = a => `${PAY_BASE}/api/pay?a=${a}&s=${sign('amt:' + a)}`;
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

const NAVY = '#0a192f';
const AMBER = '#f59e0b';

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

// ลิงก์แชทลูกค้า (Facebook / Messenger / LINE) จากช่อง "ลิงก์แชท" ในเว็บ
function chatLink(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  try {
    const u = new URL(s);
    if (!u.hostname.includes('.')) return '';
    u.searchParams.set('openExternalBrowser', '1'); // เปิดนอกแอป LINE (Safari/Chrome ที่ล็อกอิน Facebook ไว้)
    return u.toString().slice(0, 1000);
  } catch (e) {
    return '';
  }
}

function typeColor(pkg) {
  const p = String(pkg || '');
  if (p.includes('ปริญญา')) return '#0284c7';
  if (p.includes('แต่ง')) return '#db2777';
  if (p.includes('บวช')) return '#d97706';
  return '#059669';
}

// ใช้คีย์ฝั่งเซิร์ฟเวอร์ (ตาราง jobs ล็อกไว้ อ่านด้วยคีย์สาธารณะไม่ได้)
async function jobsOn(date) {
  const r = await fetch(`${NEW_SB}/rest/v1/rpc/notify_jobs`, {
    method: 'POST',
    headers: { apikey: NEW_SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tok: NOTIFY_TOK, d: date })
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return (await r.json()) || [];
}

async function pushLine(messages) {
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}` },
    body: JSON.stringify({ to: process.env.LINE_USER_ID, messages })
  });
  if (!r.ok) throw new Error(`LINE ${r.status}: ${await r.text()}`);
}

function infoRow(label, value) {
  return {
    type: 'box', layout: 'horizontal', spacing: 'md',
    contents: [
      { type: 'text', text: label, size: 'sm', color: '#94a3b8', flex: 2 },
      { type: 'text', text: txt(value), size: 'sm', color: '#0f172a', weight: 'bold', flex: 5, wrap: true }
    ]
  };
}

function jobBubble(job, index, total, dateLabel) {
  const pkg = txt(pkgText(job), 'งานถ่ายภาพ');
  const remain = Math.max(0, Number(job.total || 0) - Number(job.paid || 0));
  const phoneDigits = String(job.phone || '').replace(/[^0-9+]/g, '');
  const location = txt(job.location, '');

  const money = remain > 0
    ? {
        type: 'box', layout: 'vertical', backgroundColor: '#fff1f2', cornerRadius: '12px', paddingAll: '12px',
        contents: [
          { type: 'text', text: 'เก็บเงินหน้างาน', size: 'xs', color: '#be123c', weight: 'bold' },
          { type: 'text', text: baht(remain), size: 'xxl', color: '#e11d48', weight: 'bold' },
          { type: 'text', text: `ราคาเต็ม ${baht(job.total)} • มัดจำแล้ว ${baht(job.paid)}`, size: 'xxs', color: '#9f1239', wrap: true }
        ]
      }
    : {
        type: 'box', layout: 'vertical', backgroundColor: '#ecfdf5', cornerRadius: '12px', paddingAll: '12px',
        contents: [
          { type: 'text', text: 'ชำระเงินครบแล้ว ✓', size: 'md', color: '#047857', weight: 'bold' },
          { type: 'text', text: `ราคาเต็ม ${baht(job.total)}`, size: 'xxs', color: '#065f46' }
        ]
      };

  const buttons = [];
  if (phoneDigits.length >= 9) {
    buttons.push({ type: 'button', style: 'primary', color: NAVY, height: 'sm', action: { type: 'uri', label: '📞 โทรหาลูกค้า', uri: `tel:${phoneDigits}` } });
  }
  if (remain > 0) {
    buttons.push({ type: 'button', style: 'primary', color: '#b45309', height: 'sm', action: { type: 'uri', label: '💳 เปิด QR รับเงิน', uri: amountPayUrl(remain) } });
  }
  const chatUrl = chatLink(job.facebook);
  if (chatUrl) {
    buttons.push({ type: 'button', style: 'primary', color: '#06C755', height: 'sm', action: { type: 'uri', label: '💬 ทักแชทลูกค้า', uri: chatUrl } });
  }
  buttons.push({ type: 'button', style: 'link', height: 'sm', color: '#64748b', action: { type: 'uri', label: 'เปิดระบบคิวงาน', uri: WEB_URL + '/?openExternalBrowser=1' } });

  return {
    type: 'bubble', size: 'mega',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: NAVY, paddingAll: '18px',
      contents: [
        {
          type: 'box', layout: 'horizontal',
          contents: [
            { type: 'text', text: 'คิวงานพรุ่งนี้', size: 'xs', color: AMBER, weight: 'bold', flex: 1 }
          ].concat(total > 1 ? [{ type: 'text', text: `${index + 1}/${total}`, size: 'xs', color: '#94a3b8', align: 'end', flex: 0 }] : [])
        },
        { type: 'text', text: dateLabel, size: 'xxs', color: '#cbd5e1', margin: 'xs' },
        { type: 'text', text: txt(job.title, 'ไม่ระบุชื่อ'), size: 'xl', color: '#ffffff', weight: 'bold', wrap: true, margin: 'md' },
        {
          type: 'box', layout: 'horizontal', margin: 'md',
          contents: [
            {
              type: 'box', layout: 'vertical', flex: 0, backgroundColor: typeColor(pkg), cornerRadius: '20px',
              paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px',
              contents: [{ type: 'text', text: pkg, size: 'xxs', color: '#ffffff', weight: 'bold' }]
            }
          ]
        }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '18px',
      contents: [
        infoRow('🕒 เวลา', job.time),
        infoRow('📍 สถานที่', job.location),
        infoRow('📞 เบอร์', job.phone),
        { type: 'separator', margin: 'lg' },
        { ...money, margin: 'lg' }
      ]
    },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', contents: buttons }
  };
}

function dayOffBubble(dayOff, dateLabel) {
  return {
    type: 'bubble', size: 'kilo',
    body: {
      type: 'box', layout: 'vertical', backgroundColor: '#f5f3ff', paddingAll: '20px', spacing: 'sm',
      contents: [
        { type: 'text', text: '🏖️ พรุ่งนี้วันหยุด', size: 'lg', weight: 'bold', color: '#6d28d9' },
        { type: 'text', text: dateLabel, size: 'xs', color: '#7c3aed' },
        { type: 'text', text: txt(dayOff.note, 'ไม่รับงาน'), size: 'sm', color: '#4c1d95', wrap: true, margin: 'md' }
      ]
    }
  };
}

function buildMessages({ jobs, dayOff, tomorrow }) {
  const dateLabel = thaiDateLong(tomorrow);
  const bubbles = [];
  if (dayOff) bubbles.push(dayOffBubble(dayOff, dateLabel));
  jobs.slice(0, 11).forEach((j, i) => bubbles.push(jobBubble(j, i, jobs.length, dateLabel)));

  if (!bubbles.length) {
    return [{ type: 'text', text: `📸 พรุ่งนี้ (${dateLabel}) ไม่มีคิวงาน พักผ่อนให้เต็มที่ครับ` }];
  }

  const altText = jobs.length
    ? `📸 พรุ่งนี้มีงาน ${jobs.length} คิว: ${jobs.map(j => txt(j.title, '')).filter(Boolean).join(', ')}`.slice(0, 390)
    : '🏖️ พรุ่งนี้วันหยุด';

  const contents = bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles };
  return [{ type: 'flex', altText, contents }];
}

// ---------- การ์ดคำขอจองใหม่จากหน้า /book (ฐานข้อมูลส่งมาเองตอนลูกค้ากดจอง) ----------
function requestMessages(r) {
  const pkg = [CATN[r.category] || '', r.package_name || ''].filter(Boolean).join(' • ') || 'งานถ่ายภาพ';
  const slip = !!String(r.slip_path || '').trim();
  const phoneDigits = String(r.phone || '').replace(/[^0-9+]/g, '');
  const buttons = [
    { type: 'button', style: 'primary', color: NAVY, height: 'sm', action: { type: 'uri', label: '📥 เปิดดูคำขอจอง', uri: WEB_URL + '/?openExternalBrowser=1#req' } }
  ];
  if (phoneDigits.length >= 9) buttons.push({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: '📞 โทรหาลูกค้า', uri: `tel:${phoneDigits}` } });
  const contents = {
    type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', backgroundColor: NAVY, paddingAll: '16px', contents: [
      { type: 'text', text: '🔔 มีคำขอจองใหม่', color: AMBER, weight: 'bold', size: 'lg' },
      { type: 'text', text: 'จากหน้าจองออนไลน์', color: '#cbd5e1', size: 'xs', margin: 'sm' }
    ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'sm', contents: [
      { type: 'text', text: txt(r.name), weight: 'bold', size: 'xl', color: '#0f172a', wrap: true },
      infoRow('📅 วันที่', thaiDateLong(r.date) + (r.time ? ` • ${r.time}` : '')),
      infoRow('📸 แพ็กเกจ', pkg),
      infoRow('💰 ราคา', baht(r.price) + (Number(r.deposit) ? ` (มัดจำ ${baht(r.deposit)})` : '')),
      infoRow('📍 สถานที่', txt(r.location)),
      infoRow('📞 เบอร์', txt(r.phone)),
      { type: 'box', layout: 'vertical', margin: 'md', cornerRadius: '10px', paddingAll: '10px',
        backgroundColor: slip ? '#ecfdf5' : '#fff7ed',
        contents: [{ type: 'text', text: slip ? '✅ แนบสลิปมัดจำแล้ว' : '⏳ ยังไม่แนบสลิป', size: 'sm', weight: 'bold', color: slip ? '#047857' : '#b45309' }] }
    ] },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px', contents: buttons }
  };
  return [{ type: 'flex', altText: `🔔 คำขอจองใหม่: ${txt(r.name, '')} ${thaiDateLong(r.date)}`.slice(0, 390), contents }];
}

module.exports = async (req, res) => {
  if (req.method === 'POST' && req.body && req.body.type === 'request') {
    if (!NOTIFY_TOK || req.headers['x-notify-token'] !== NOTIFY_TOK) return res.status(401).json({ ok: false });
    try {
      await pushLine(requestMessages(req.body.r || {}));
      return res.status(200).json({ ok: true, sent: true });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ ok: false, error: String(err.message || err) });
    }
  }
  const secret = process.env.CRON_SECRET;
  const auth = req.headers['authorization'] || '';
  const key = (req.query && req.query.key) || '';
  if (!(NOTIFY_TOK && key === NOTIFY_TOK) && (!secret || (auth !== `Bearer ${secret}` && key !== secret))) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const missing = ['LINE_CHANNEL_ACCESS_TOKEN', 'LINE_USER_ID', 'NOTIFY_TOKEN'].filter(k => !process.env[k]);
  if (missing.length) return res.status(500).json({ ok: false, error: 'ยังไม่ได้ตั้งค่า: ' + missing.join(', ') });

  const forceSend = req.query && (req.query.test === '1' || req.query.test === 'true');

  try {
    const tomorrow = bangkokDate(1);
    const rows = await jobsOn(tomorrow);
    const jobs = rows.filter(j => j.status !== 'DayOff');
    const dayOff = rows.find(j => j.status === 'DayOff');

    if (!jobs.length && !dayOff && !forceSend) {
      return res.status(200).json({ ok: true, sent: false, reason: 'พรุ่งนี้ไม่มีงาน' });
    }

    const messages = buildMessages({ jobs, dayOff, tomorrow });
    await pushLine(messages);
    return res.status(200).json({ ok: true, sent: true, jobs: jobs.length, dayOff: !!dayOff });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};
