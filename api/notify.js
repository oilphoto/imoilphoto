// I'M OIL PHOTO - แจ้งเตือนงานผ่าน LINE (Vercel Cron เรียกทุกวัน)
// ต้องตั้งค่า Environment Variables ใน Vercel:
//   LINE_CHANNEL_ACCESS_TOKEN, LINE_USER_ID, SUPABASE_URL, SUPABASE_KEY, CRON_SECRET

const DELIVERY_DAYS = 2; // ส่งรูปภายในกี่วันหลังวันงาน

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// วันที่ตามเวลาไทย (UTC+7) ในรูปแบบ YYYY-MM-DD, offsetDays = เลื่อนกี่วัน
function bangkokDate(offsetDays = 0) {
  const d = new Date(Date.now() + 7 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function thaiShort(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-');
  if (!d) return dateStr || '-';
  return `${parseInt(d)} ${TH_MONTHS[parseInt(m) - 1]} ${String(parseInt(y) + 543).slice(-2)}`;
}

function baht(n) {
  return '฿' + Number(n || 0).toLocaleString('en-US');
}

async function supabase(query) {
  const base = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const r = await fetch(`${base}/rest/v1/jobs?${query}`, {
    headers: { apikey: process.env.SUPABASE_KEY }
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

async function pushLine(text) {
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`
    },
    body: JSON.stringify({ to: process.env.LINE_USER_ID, messages: [{ type: 'text', text: text.slice(0, 4900) }] })
  });
  if (!r.ok) throw new Error(`LINE ${r.status}: ${await r.text()}`);
}

function buildMessage({ tomorrowJobs, tomorrowOff, overdue, dueSoon, tomorrow }) {
  const lines = [];

  if (tomorrowOff) {
    lines.push(`🏖️ พรุ่งนี้ (${thaiShort(tomorrow)}) ตั้งเป็นวันไม่รับงาน: ${tomorrowOff.status_notes || 'พักผ่อน'}`);
  }

  if (tomorrowJobs.length) {
    lines.push(`📸 พรุ่งนี้ (${thaiShort(tomorrow)}) มีงาน ${tomorrowJobs.length} คิว`);
    tomorrowJobs.forEach((j, i) => {
      const remain = Math.max(0, Number(j.total || 0) - Number(j.paid || 0));
      lines.push('');
      lines.push(`${i + 1}. ${j.title || '-'}${j.status_notes ? ` (${j.status_notes})` : ''}`);
      lines.push(`🕒 ${j.time || '-'}`);
      lines.push(`📍 ${j.location || '-'}`);
      if (j.phone) lines.push(`📞 ${j.phone}`);
      lines.push(remain > 0 ? `💰 เก็บหน้างาน ${baht(remain)}` : '💰 จ่ายครบแล้ว');
    });
  } else if (!tomorrowOff) {
    lines.push(`📸 พรุ่งนี้ (${thaiShort(tomorrow)}) ไม่มีงาน`);
  }

  if (dueSoon.length) {
    lines.push('');
    lines.push('⏰ ใกล้ครบกำหนดส่งรูป');
    dueSoon.forEach(j => lines.push(`• ${j.title} (งาน ${thaiShort(j.date)}) ส่งภายใน ${thaiShort(j.deadline)}`));
  }

  if (overdue.length) {
    lines.push('');
    lines.push(`⚠️ เลยกำหนดส่งรูป ${overdue.length} งาน`);
    overdue.slice(0, 10).forEach(j => lines.push(`• ${j.title} (งาน ${thaiShort(j.date)}) เลยมา ${j.lateDays} วัน`));
    if (overdue.length > 10) lines.push(`…และอีก ${overdue.length - 10} งาน`);
  }

  return lines.join('\n');
}

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers['authorization'] || '';
  const key = (req.query && req.query.key) || '';
  if (!secret || (auth !== `Bearer ${secret}` && key !== secret)) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const missing = ['LINE_CHANNEL_ACCESS_TOKEN', 'LINE_USER_ID', 'SUPABASE_URL', 'SUPABASE_KEY'].filter(k => !process.env[k]);
  if (missing.length) return res.status(500).json({ ok: false, error: 'ยังไม่ได้ตั้งค่า: ' + missing.join(', ') });

  const forceSend = req.query && (req.query.test === '1' || req.query.test === 'true');

  try {
    const today = bangkokDate(0);
    const tomorrow = bangkokDate(1);
    const lookback = bangkokDate(-60); // ดูงานย้อนหลัง 60 วันสำหรับเช็คการส่งรูป

    const [tomorrowAll, recent] = await Promise.all([
      supabase(`select=*&date=eq.${tomorrow}&order=time.asc`),
      supabase(`select=*&date=gte.${lookback}&date=lt.${today}&status=in.(Active,Pending_Delivery)&order=date.asc`)
    ]);

    const tomorrowJobs = tomorrowAll.filter(j => j.status !== 'DayOff');
    const tomorrowOff = tomorrowAll.find(j => j.status === 'DayOff');

    const overdue = [];
    const dueSoon = [];
    const todayMs = Date.parse(today + 'T00:00:00Z');
    recent
      .filter(j => !String(j.staff || '').trim().startsWith('http')) // ยังไม่มีลิงก์ส่งรูป
      .forEach(j => {
        const jobMs = Date.parse(j.date + 'T00:00:00Z');
        const deadlineMs = jobMs + DELIVERY_DAYS * 86400000;
        const deadline = new Date(deadlineMs).toISOString().slice(0, 10);
        const lateDays = Math.round((todayMs - deadlineMs) / 86400000);
        if (lateDays > 0) overdue.push({ ...j, deadline, lateDays });
        else dueSoon.push({ ...j, deadline });
      });

    const hasNews = tomorrowJobs.length || tomorrowOff || overdue.length || dueSoon.length;
    if (!hasNews && !forceSend) {
      return res.status(200).json({ ok: true, sent: false, reason: 'ไม่มีงานพรุ่งนี้และไม่มีงานค้างส่ง' });
    }

    const text = buildMessage({ tomorrowJobs, tomorrowOff, overdue, dueSoon, tomorrow });
    await pushLine(text);
    return res.status(200).json({ ok: true, sent: true, preview: text });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};
