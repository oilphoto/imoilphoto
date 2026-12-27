// หน้า QR พร้อมเพย์ล็อกยอดคงเหลือของงาน (ลิงก์มีลายเซ็น เปิดได้เฉพาะงานนั้น)
const C = require('./_common');

function page(title, inner) {
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${C.escapeHtml(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;font-family:'Anuphan',sans-serif;background:#0a192f;color:#0f172a;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px}
.card{width:100%;max-width:400px;background:#fff;border-radius:24px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.35)}
.top{background:#0a192f;color:#fff;padding:18px 22px;border-bottom:4px solid #f59e0b}
.brand{color:#f59e0b;font-weight:700;font-size:13px;letter-spacing:.04em}
.name{font-size:20px;font-weight:700;margin-top:4px}
.sub{font-size:12px;color:#cbd5e1;margin-top:2px}
.body{padding:22px;text-align:center}
.lbl{font-size:13px;color:#64748b}
.amt{font-size:44px;font-weight:700;color:#0a192f;line-height:1.1;margin:2px 0 14px}
.qr{display:inline-block;padding:12px;border:2px solid #e2e8f0;border-radius:18px;background:#fff}
.qr img{display:block;width:240px;height:240px;image-rendering:pixelated}
.pp{display:inline-block;background:#0a192f;color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:6px;margin-bottom:10px;letter-spacing:.06em}
.bank{margin-top:16px;background:#f8fafc;border-radius:14px;padding:12px;font-size:13px;color:#334155;line-height:1.6}
.acc{font-size:20px;font-weight:700;color:#047857;letter-spacing:.03em}
.note{margin-top:14px;font-size:13px;color:#059669;font-weight:600}
.ok{font-size:22px;font-weight:700;color:#059669;margin:20px 0}
button{margin-top:10px;border:0;background:#e2e8f0;color:#0f172a;font:inherit;font-size:13px;padding:8px 14px;border-radius:10px}
</style></head><body><div class="card">${inner}</div></body></html>`;
}

function payBody(top, amount, deposit, remain) {
  const payload = C.promptPayPayload(C.PROMPTPAY_ID, amount);
  return `${top}<div class="body">
<div class="lbl">${deposit ? 'ยอดมัดจำล็อกคิว' : 'ยอดที่ต้องชำระ'}</div>
<div class="amt">${C.escapeHtml(C.baht(amount))}</div>${deposit ? `<div class="lbl" style="margin:-8px 0 14px">ราคาเต็ม ${C.escapeHtml(C.baht(remain))} • ส่วนที่เหลือชำระหน้างาน</div>` : ''}
<div class="pp">THAI QR PAYMENT</div><br>
<div class="qr"><img id="qr" alt="QR พร้อมเพย์"></div>
<div class="bank">${C.escapeHtml(C.BANK_NAME)}<br><span class="acc" id="acc">${C.escapeHtml(C.BANK_ACC)}</span><br>${C.escapeHtml(C.ACC_NAME)}<br><button type="button" id="copy">คัดลอกเลขบัญชี</button></div>
<div class="note">โอนแล้วส่งรูปสลิปในแชท LINE ได้เลยครับ 🙏</div>
</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>
<script>{
var q=qrcode(0,'M');q.addData(${JSON.stringify(payload)});q.make();
document.getElementById('qr').src=q.createDataURL(8,2);
document.getElementById('copy').onclick=function(){var t='${C.BANK_ACC.replace(/-/g, '')}';
if(navigator.clipboard){navigator.clipboard.writeText(t).then(function(){document.getElementById('copy').textContent='คัดลอกแล้ว ✓'})}};
}</script>`;
}

module.exports = async (req, res) => {
  const j = parseInt((req.query && req.query.j) || '', 10);
  const s = (req.query && req.query.s) || '';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  // ลิงก์จากการ์ดแจ้งเตือนระบบใหม่: ล็อกยอดเงินอย่างเดียว (?a=ยอด&s=ลายเซ็น)
  const a = parseInt((req.query && req.query.a) || '', 10);
  if (a > 0) {
    if (!C.checkSig('amt:' + a, s)) return res.status(403).send(page('ลิงก์ไม่ถูกต้อง', '<div class="body"><p>ลิงก์ไม่ถูกต้องหรือหมดอายุ</p></div>'));
    return res.status(200).send(page('ชำระเงิน', payBody(`<div class="top"><div class="brand">I'M OIL PHOTO</div></div>`, a, 0, a)));
  }
  const dep = req.query && req.query.m === 'd';
  if (!j || !C.checkSig('pay:' + j + (dep ? ':d' : ''), s)) return res.status(403).send(page('ลิงก์ไม่ถูกต้อง', '<div class="body"><p>ลิงก์ไม่ถูกต้องหรือหมดอายุ</p></div>'));

  try {
    const rows = await C.sb(`jobs?select=id,title,date,time,total,paid,status,status_notes&id=eq.${j}`);
    const job = rows && rows[0];
    if (!job) return res.status(404).send(page('ไม่พบข้อมูล', '<div class="body"><p>ไม่พบข้อมูลการจอง</p></div>'));

    const remain = C.remainOf(job);
    const top = `<div class="top"><div class="brand">I'M OIL PHOTO</div><div class="name">${C.escapeHtml(job.title)}</div><div class="sub">${C.escapeHtml(C.bookingNo(job))} • ${C.escapeHtml(C.thaiDateLong(job.date))}</div></div>`;

    if (remain <= 0) {
      return res.status(200).send(page('ชำระครบแล้ว', `${top}<div class="body"><div class="ok">ชำระเงินครบแล้ว ✓</div><p class="lbl">ขอบคุณที่ใช้บริการ I'M OIL PHOTO ครับ</p></div>`));
    }

    const deposit = dep ? C.depositOf(job) : 0;
    const amount = deposit || remain;
    const inner = payBody(top, amount, deposit, remain);
    return res.status(200).send(page(`ชำระเงิน ${C.baht(amount)}`, inner));
  } catch (err) {
    console.error(err);
    return res.status(500).send(page('ขัดข้อง', '<div class="body"><p>ระบบขัดข้อง ลองใหม่อีกครั้ง</p></div>'));
  }
};
