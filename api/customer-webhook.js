// I'M OIL PHOTO - บอทของบัญชี LINE ลูกค้า
// ลูกค้า: ผูกใบจอง → เช็คคิว → สแกนจ่าย → ส่งสลิป
// Environment: CUSTOMER_LINE_CHANNEL_SECRET, CUSTOMER_LINE_CHANNEL_ACCESS_TOKEN (+ ตัวแปรเดิม)
const crypto = require('crypto');
const C = require('./_common');

const MENU_QUICK = {
  items: [
    { type: 'action', action: { type: 'message', label: '📅 คิวของฉัน', text: 'คิวของฉัน' } },
    { type: 'action', action: { type: 'message', label: '💳 สแกนจ่ายเงิน', text: 'จ่ายเงิน' } },
    { type: 'action', action: { type: 'message', label: '🧾 ส่งสลิป', text: 'ส่งสลิป' } },
    { type: 'action', action: { type: 'message', label: '💬 ติดต่อแอดมิน', text: 'ติดต่อแอดมิน' } }
  ]
};

function textMsg(text, withMenu = true) {
  const m = { type: 'text', text };
  if (withMenu) m.quickReply = MENU_QUICK;
  return m;
}

const HOW_TO_LINK =
  'ผูกการจองของคุณกับ LINE นี้ก่อนนะครับ 🙏\n\n' +
  '📷 ง่ายสุด: ส่ง "รูปใบจอง" ที่ได้รับจากร้านมาในแชทนี้ได้เลย\n\n' +
  'หรือพิมพ์ "เลขที่ใบจอง" ตามด้วย "เบอร์โทรที่ใช้จอง" เช่น\n' +
  'INV-2026-0212 0891234567';

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function validSignature(raw, signature) {
  // ตัดอักขระแปลกที่อาจติดมาตอนคัดลอก (Channel secret จริงเป็นเลขฐาน 16 ยาว 32 ตัว)
  const secret = String(process.env.CUSTOMER_LINE_CHANNEL_SECRET || '').replace(/[^0-9a-fA-F]/g, '');
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- การ์ดข้อมูลการจองของลูกค้า ----------
function statusLabel(job) {
  if (job.status === 'Closed') return { t: 'เสร็จสิ้น ขอบคุณที่ใช้บริการ', c: '#64748b' };
  if (job.status === 'Pending_Delivery') return { t: 'ถ่ายเสร็จแล้ว • กำลังเตรียมส่งรูป', c: '#0284c7' };
  return { t: 'ยืนยันคิวแล้ว • รอวันถ่าย', c: '#059669' };
}

function row(label, value) {
  return {
    type: 'box', layout: 'horizontal', spacing: 'md',
    contents: [
      { type: 'text', text: label, size: 'sm', color: '#94a3b8', flex: 2 },
      { type: 'text', text: C.txt(value), size: 'sm', color: '#0f172a', weight: 'bold', flex: 5, wrap: true }
    ]
  };
}

function bookingBubble(job) {
  const remain = C.remainOf(job);
  const st = statusLabel(job);
  const drive = String(job.staff || '').trim();
  const buttons = [];
  const dep = C.depositOf(job);
  if (dep > 0) {
    buttons.push({ type: 'button', style: 'primary', color: C.NAVY, height: 'sm', action: { type: 'uri', label: `💳 จ่ายมัดจำ ${C.baht(dep)}`.slice(0, 20), uri: C.payUrl(job.id, 'd') } });
    buttons.push({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: `จ่ายเต็ม ${C.baht(remain)}`.slice(0, 20), uri: C.payUrl(job.id) } });
  } else if (remain > 0) {
    buttons.push({ type: 'button', style: 'primary', color: C.NAVY, height: 'sm', action: { type: 'uri', label: `💳 สแกนจ่าย ${C.baht(remain)}`.slice(0, 20), uri: C.payUrl(job.id) } });
  }
  if (/^https?:\/\//i.test(drive)) {
    buttons.push({ type: 'button', style: 'primary', color: '#d97706', height: 'sm', action: { type: 'uri', label: '📸 ดูรูปของคุณ', uri: drive } });
  }

  const bubble = {
    type: 'bubble', size: 'mega',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: C.NAVY, paddingAll: '18px',
      contents: [
        { type: 'text', text: "I'M OIL PHOTO • ข้อมูลการจอง", size: 'xs', color: C.AMBER, weight: 'bold' },
        { type: 'text', text: C.txt(job.title, 'ลูกค้า'), size: 'xl', color: '#ffffff', weight: 'bold', wrap: true, margin: 'md' },
        { type: 'text', text: C.bookingNo(job), size: 'xxs', color: '#cbd5e1', margin: 'sm' }
      ]
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', paddingAll: '18px',
      contents: [
        { type: 'text', text: st.t, size: 'sm', color: st.c, weight: 'bold', wrap: true },
        { type: 'separator' },
        row('📅 วันที่', C.thaiDateLong(job.date)),
        row('🕒 เวลา', job.time),
        row('📍 สถานที่', job.location),
        row('📸 แพ็กเกจ', job.status_notes),
        { type: 'separator', margin: 'lg' },
        {
          type: 'box', layout: 'vertical', spacing: 'xs', margin: 'lg',
          contents: [
            { type: 'box', layout: 'horizontal', contents: [
              { type: 'text', text: 'ราคาแพ็กเกจ', size: 'sm', color: '#64748b' },
              { type: 'text', text: C.baht(job.total), size: 'sm', color: '#0f172a', align: 'end' } ] },
            { type: 'box', layout: 'horizontal', contents: [
              { type: 'text', text: 'ชำระแล้ว', size: 'sm', color: '#059669' },
              { type: 'text', text: C.baht(job.paid), size: 'sm', color: '#059669', align: 'end' } ] },
            { type: 'box', layout: 'horizontal', margin: 'sm', contents: [
              { type: 'text', text: 'คงเหลือ', size: 'md', color: remain > 0 ? '#e11d48' : '#059669', weight: 'bold' },
              { type: 'text', text: remain > 0 ? C.baht(remain) : 'ครบแล้ว ✓', size: 'md', color: remain > 0 ? '#e11d48' : '#059669', weight: 'bold', align: 'end' } ] }
          ]
        }
      ]
    }
  };
  if (buttons.length) bubble.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', contents: buttons };
  return bubble;
}

function bookingsMessage(jobs, intro) {
  const bubbles = jobs.slice(0, 10).map(bookingBubble);
  const msg = {
    type: 'flex',
    altText: intro || `ข้อมูลการจองของคุณ ${jobs.length} รายการ`,
    contents: bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles },
    quickReply: MENU_QUICK
  };
  return msg;
}

function depositMessage(job, dep) {
  const remain = C.remainOf(job);
  return {
    type: 'flex', altText: `มัดจำ ${C.baht(dep)} • จ่ายเต็ม ${C.baht(remain)}`, quickReply: MENU_QUICK,
    contents: {
      type: 'bubble', size: 'kilo',
      body: {
        type: 'box', layout: 'vertical', paddingAll: '20px', spacing: 'sm',
        contents: [
          { type: 'text', text: 'ยอดมัดจำล็อกคิว (QR ด้านบน)', size: 'xs', color: '#64748b' },
          { type: 'text', text: C.baht(dep), size: '3xl', weight: 'bold', color: C.NAVY },
          { type: 'text', text: `${C.txt(job.title)} • ${C.thaiDateLong(job.date)}`, size: 'xs', color: '#64748b', wrap: true },
          { type: 'text', text: `ราคาเต็ม ${C.baht(remain)} • ส่วนที่เหลือชำระหน้างาน`, size: 'xs', color: '#64748b', wrap: true },
          { type: 'text', text: 'กดค้างที่รูป QR เพื่อบันทึก แล้วสแกนในแอปธนาคาร โอนแล้วส่งรูปสลิปมาในแชทนี้ได้เลยครับ', size: 'xs', color: '#059669', wrap: true, margin: 'md' }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical', paddingAll: '14px', spacing: 'sm',
        contents: [
          { type: 'button', style: 'primary', color: C.NAVY, action: { type: 'uri', label: `💳 QR มัดจำ ${C.baht(dep)}`.slice(0, 20), uri: C.payUrl(job.id, 'd') } },
          { type: 'button', style: 'secondary', action: { type: 'uri', label: `จ่ายเต็ม ${C.baht(remain)}`.slice(0, 20), uri: C.payUrl(job.id) } }
        ]
      }
    }
  };
}

function payMessage(job) {
  const remain = C.remainOf(job);
  return {
    type: 'flex', altText: `ยอดชำระ ${C.baht(remain)}`, quickReply: MENU_QUICK,
    contents: {
      type: 'bubble', size: 'kilo',
      body: {
        type: 'box', layout: 'vertical', paddingAll: '20px', spacing: 'sm',
        contents: [
          { type: 'text', text: 'ยอดที่ต้องชำระ', size: 'xs', color: '#64748b' },
          { type: 'text', text: C.baht(remain), size: '3xl', weight: 'bold', color: C.NAVY },
          { type: 'text', text: `${C.txt(job.title)} • ${C.thaiDateLong(job.date)}`, size: 'xs', color: '#64748b', wrap: true },
          { type: 'text', text: 'กดค้างที่รูป QR ด้านบนเพื่อบันทึก แล้วสแกนในแอปธนาคาร โอนแล้วส่งรูปสลิปมาในแชทนี้ได้เลยครับ', size: 'xs', color: '#059669', wrap: true, margin: 'md' }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical', paddingAll: '14px',
        contents: [{ type: 'button', style: 'primary', color: C.NAVY, action: { type: 'uri', label: '💳 เปิด QR สแกนจ่าย', uri: C.payUrl(job.id) } }]
      }
    }
  };
}

// ---------- ข้อมูลลูกค้า ----------
async function jobsOfUser(userId) {
  const rows = await C.sb(`jobs?select=*&line_user_id=eq.${encodeURIComponent(userId)}&order=date.desc&limit=20`);
  const today = C.bangkokDate(0);
  const list = rows.filter(j => j.status !== 'DayOff');
  // งานที่ยังไม่ถึง/ยังไม่ปิด ขึ้นก่อน
  const upcoming = list.filter(j => j.date >= today || j.status !== 'Closed').sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const past = list.filter(j => !upcoming.includes(j));
  return upcoming.concat(past);
}

const digits = s => String(s || '').replace(/[^0-9]/g, '');

async function tryLink(userId, text) {
  const m = text.match(/(?:INV|REC)\s*-?\s*(\d{4})\s*-?\s*(\d{1,6})/i);
  if (!m) return null;
  const id = parseInt(m[2], 10);
  const rest = text.replace(m[0], ' ');
  const phoneMatch = digits(rest).match(/0\d{8,9}/);
  if (!phoneMatch) {
    return [textMsg('ได้รับเลขที่ใบจองแล้วครับ 🙏 ขอเบอร์โทรที่ใช้จองด้วยนะครับ พิมพ์มาพร้อมกัน เช่น\nINV-2026-0212 0891234567')];
  }
  const rows = await C.sb(`jobs?select=*&id=eq.${id}`);
  const job = rows && rows[0];
  const ok = job && job.status !== 'DayOff' && String(job.date || '').startsWith(m[1]) && digits(job.phone).slice(-9) === phoneMatch[0].slice(-9);
  if (!ok) {
    return [textMsg('ขออภัยครับ ไม่พบการจองที่ตรงกับเลขที่ใบจองและเบอร์โทรนี้ 🙏\nลองตรวจสอบอีกครั้ง หรือกด "ติดต่อแอดมิน" ได้เลยครับ')];
  }
  return finishLink(userId, job);
}

async function finishLink(userId, job) {
  if (job.line_user_id === userId) {
    return [textMsg('การจองนี้ผูกกับ LINE ของคุณไว้แล้วครับ ✅', false), bookingsMessage([job], 'ข้อมูลการจองของคุณ')];
  }
  await C.sb(`jobs?id=eq.${job.id}`, { method: 'PATCH', body: { line_user_id: userId } });
  job.line_user_id = userId;
  const profile = await C.customerProfile(userId);
  C.pushAdmin([{ type: 'text', text: `🔗 ลูกค้าผูก LINE แล้ว\n${job.title} (${C.bookingNo(job)})\nชื่อ LINE: ${profile.displayName || '-'}` }]).catch(() => {});
  return [textMsg(`ผูกการจองเรียบร้อยแล้วครับ ✅\nต่อไปกด "คิวของฉัน" ที่เมนูด้านล่างเพื่อดูข้อมูลได้ตลอดเลยครับ`, false), bookingsMessage([job], 'ข้อมูลการจองของคุณ')];
}

// ผูกคิวด้วยรหัสจาก QR ในใบจอง (K-XXXXXXXX)
async function linkByCode(userId, code) {
  const rows = await C.sb(`jobs?select=*&link_code=eq.${encodeURIComponent(code)}`);
  const job = rows && rows[0];
  if (!job || job.status === 'DayOff') {
    return [textMsg('ขออภัยครับ QR ในใบจองนี้ใช้ไม่ได้แล้ว 🙏\nพิมพ์เลขที่ใบจองตามด้วยเบอร์โทรแทนได้เลยครับ เช่น\nINV-2026-0212 0891234567')];
  }
  return finishLink(userId, job);
}

async function handleText(ev, userId) {
  const text = String(ev.message.text || '').trim();

  const code = C.findLinkCode(text);
  if (code) return linkByCode(userId, code);

  const linked = await tryLink(userId, text);
  if (linked) return linked;

  if (/คิวของฉัน|เช็คคิว|เช็กคิว|การจอง/.test(text)) {
    const jobs = await jobsOfUser(userId);
    if (!jobs.length) return [textMsg(HOW_TO_LINK)];
    return [bookingsMessage(jobs)];
  }

  if (/จ่ายเงิน|สแกน|โอนเงิน|ชำระ|qr/i.test(text)) {
    const jobs = await jobsOfUser(userId);
    if (!jobs.length) {
      const url = C.qrImageUrl(null);
      return [
        { type: 'image', originalContentUrl: url, previewImageUrl: url },
        textMsg(`QR พร้อมเพย์ I'M OIL PHOTO 💳\nกดค้างที่รูปเพื่อบันทึก แล้วสแกนในแอปธนาคาร (กรอกยอดเอง)\n\n${C.BANK_NAME}\n${C.BANK_ACC}\n${C.ACC_NAME}\n\n💡 ส่งรูปใบจองหรือพิมพ์เลขที่ใบจอง + เบอร์โทร มาในแชทนี้ ครั้งต่อไปจะได้ QR ที่ใส่ยอดให้อัตโนมัติครับ`)
      ];
    }
    const unpaid = jobs.filter(j => C.remainOf(j) > 0);
    if (!unpaid.length) return [textMsg('ตอนนี้ไม่มียอดค้างชำระครับ ✅ ขอบคุณมากครับ')];
    const msgs = [];
    unpaid.slice(0, 2).forEach(j => {
      const dep = C.depositOf(j);
      const url = dep ? C.qrImageUrl(j.id, dep, 'd') : C.qrImageUrl(j.id, C.remainOf(j));
      msgs.push({ type: 'image', originalContentUrl: url, previewImageUrl: url });
      msgs.push(dep ? depositMessage(j, dep) : payMessage(j));
    });
    return msgs;
  }

  if (/ส่งสลิป|สลิป/.test(text)) {
    const jobs = await jobsOfUser(userId);
    if (!jobs.length) return [textMsg(HOW_TO_LINK)];
    return [textMsg('ส่ง "รูปสลิป" มาในแชทนี้ได้เลยครับ 🧾\nแอดมินจะตรวจสอบและยืนยันยอดให้โดยเร็วที่สุด')];
  }

  if (/ติดต่อแอดมิน|แอดมิน|admin/i.test(text)) {
    const profile = await C.customerProfile(userId);
    const jobs = await jobsOfUser(userId).catch(() => []);
    C.pushAdmin([{ type: 'text', text: `💬 ลูกค้าต้องการติดต่อแอดมิน\nชื่อ LINE: ${profile.displayName || '-'}${jobs[0] ? `\nงาน: ${jobs[0].title} (${C.thaiDateLong(jobs[0].date)})` : ''}\nตอบได้ที่แอป LINE OA หรือ chat.line.biz` }]).catch(() => {});
    return [textMsg('รับทราบครับ 🙏 พิมพ์ข้อความทิ้งไว้ได้เลย แอดมินจะรีบตอบกลับโดยเร็วที่สุดครับ', false)];
  }

  if (/^(สวัสดี|hello|hi|เมนู|menu)/i.test(text)) {
    return [textMsg("สวัสดีครับ I'M OIL PHOTO ยินดีให้บริการ 📸\nเลือกเมนูด้านล่างได้เลยครับ")];
  }

  return null; // ข้อความอื่นๆ ปล่อยให้แอดมินตอบเองในแชท
}

async function handleImage(ev, userId) {
  const { type, buf } = await C.customerContent(ev.message.id);

  // รูปใบจองที่มี QR ผูกคิว → ผูกคิวให้อัตโนมัติ
  let qrText = null;
  try { qrText = C.decodeQr(buf); } catch (e) { console.error('qr decode', e); }
  const code = C.findLinkCode(qrText);
  if (code) return linkByCode(userId, code);

  const jobs = await jobsOfUser(userId);
  if (!jobs.length) return [textMsg('ได้รับรูปแล้วครับ 🙏 แต่ยังไม่ได้ผูกการจองกับ LINE นี้\n\nส่ง "รูปใบจอง" ที่ได้รับ หรือพิมพ์เลขที่ใบจองตามด้วยเบอร์โทร เช่น\nINV-2026-0212 0891234567')];
  const job = jobs.find(j => C.remainOf(j) > 0) || jobs[0];

  if (buf.length > 4 * 1024 * 1024) return [textMsg('รูปมีขนาดใหญ่เกินไปครับ ลองส่งใหม่อีกครั้งนะครับ')];

  const [slip] = await C.sb('slips', {
    method: 'POST',
    body: { job_id: job.id, line_user_id: userId, image_b64: buf.toString('base64'), image_type: type, status: 'pending' }
  });

  const profile = await C.customerProfile(userId);
  const imgUrl = `${C.WEB_URL}/api/slip-image?id=${slip.id}&s=${C.sign('img:' + slip.id)}`;
  const actionUrl = `${C.WEB_URL}/api/slip-action?id=${slip.id}&s=${C.sign('act:' + slip.id)}`;
  await C.pushAdmin([{
    type: 'flex', altText: `🧾 ${job.title} ส่งสลิป (คงเหลือ ${C.baht(C.remainOf(job))})`,
    contents: {
      type: 'bubble', size: 'mega',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#065f46', paddingAll: '16px',
        contents: [
          { type: 'text', text: '🧾 ลูกค้าส่งสลิปมาแล้ว', size: 'sm', color: '#a7f3d0', weight: 'bold' },
          { type: 'text', text: C.txt(job.title), size: 'xl', color: '#ffffff', weight: 'bold', wrap: true, margin: 'sm' },
          { type: 'text', text: `${C.bookingNo(job)} • LINE: ${profile.displayName || '-'}`, size: 'xxs', color: '#d1fae5', wrap: true }
        ]
      },
      hero: { type: 'image', url: imgUrl, size: 'full', aspectMode: 'fit', aspectRatio: '3:4', backgroundColor: '#f1f5f9', action: { type: 'uri', uri: imgUrl } },
      body: {
        type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px',
        contents: [
          { type: 'text', text: `วันงาน ${C.thaiDateLong(job.date)}`, size: 'xs', color: '#64748b', wrap: true },
          { type: 'text', text: `ชำระแล้ว ${C.baht(job.paid)} • คงเหลือ ${C.baht(C.remainOf(job))}`, size: 'sm', color: '#0f172a', weight: 'bold', wrap: true }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical', paddingAll: '14px',
        contents: [{ type: 'button', style: 'primary', color: '#059669', action: { type: 'uri', label: '✅ ตรวจสอบ / ยืนยันรับเงิน', uri: actionUrl } }]
      }
    }
  }]);

  return [textMsg(`ได้รับสลิปแล้วครับ 🙏\nแอดมินกำลังตรวจสอบยอด แล้วจะแจ้งกลับในแชทนี้นะครับ`)];
}

async function handleEvent(ev) {
  const userId = ev.source && ev.source.userId;
  if (!userId || ev.source.type !== 'user') return;

  let messages = null;
  if (ev.type === 'follow') {
    const jobs = await jobsOfUser(userId).catch(() => []);
    messages = jobs.length
      ? [textMsg("ยินดีต้อนรับกลับครับ 📸 I'M OIL PHOTO\nกดเมนูด้านล่างเพื่อดูคิว สแกนจ่าย หรือส่งสลิปได้เลยครับ"), bookingsMessage(jobs)]
      : [textMsg("ขอบคุณที่เพิ่มเพื่อน I'M OIL PHOTO ครับ 📸\n\n" + HOW_TO_LINK)];
  } else if (ev.type === 'message' && ev.message.type === 'text') {
    messages = await handleText(ev, userId);
  } else if (ev.type === 'message' && ev.message.type === 'image') {
    messages = await handleImage(ev, userId);
  }

  if (messages && messages.length && ev.replyToken) await C.replyCustomer(ev.replyToken, messages.slice(0, 5));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(200).send('ok');
  let raw = await readRawBody(req);
  if (!raw.length && req.body) raw = Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  if (!validSignature(raw, req.headers['x-line-signature'])) {
    const sec = String(process.env.CUSTOMER_LINE_CHANNEL_SECRET || '').replace(/[^0-9a-fA-F]/g, '');
    console.error('bad signature', { rawLen: raw.length, secretLen: sec.length, hasSig: !!req.headers['x-line-signature'] });
    const fp = crypto.createHash('sha256').update(sec).digest('hex').slice(0, 8);
    return res.status(401).json({ error: 'bad signature', rawLen: raw.length, secretLen: sec.length, secretHex: /^[0-9a-f]+$/i.test(sec), fp });
  }

  let body;
  try { body = JSON.parse(raw.toString('utf8')); } catch (e) { return res.status(400).send('bad json'); }

  for (const ev of body.events || []) {
    try {
      await handleEvent(ev);
    } catch (err) {
      console.error('event error', err);
      if (ev.replyToken) {
        C.replyCustomer(ev.replyToken, [textMsg('ขออภัยครับ ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง หรือกด "ติดต่อแอดมิน" ได้เลยครับ')]).catch(() => {});
      }
    }
  }
  return res.status(200).send('ok');
};

// บอก Vercel ไม่ให้แปลง body เอง (ต้องใช้ข้อมูลดิบตรวจลายเซ็นของ LINE)
module.exports.config = { api: { bodyParser: false } };
