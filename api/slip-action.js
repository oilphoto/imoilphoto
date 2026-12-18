// หน้าตรวจสลิปสำหรับแอดมิน: ใส่ยอดที่ได้รับ → ยืนยัน (บวกยอดชำระในระบบ + แจ้งลูกค้า) หรือ ปฏิเสธ
const C = require('./_common');

function page(inner) {
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>ตรวจสอบสลิป</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;font-family:'Anuphan',sans-serif;background:#f1f5f9;color:#0f172a;padding:16px}
.card{max-width:440px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,.12)}
.top{background:#0a192f;color:#fff;padding:16px 20px}.brand{color:#f59e0b;font-size:12px;font-weight:700}
.name{font-size:20px;font-weight:700;margin-top:2px}.sub{font-size:12px;color:#cbd5e1}
.slip{background:#e2e8f0;text-align:center}.slip img{max-width:100%;max-height:70vh;display:block;margin:0 auto}
.body{padding:18px 20px}.row{display:flex;justify-content:space-between;font-size:14px;padding:4px 0}
.row b{font-weight:700}.red{color:#e11d48}.green{color:#059669}
label{display:block;font-size:13px;color:#64748b;margin-top:14px}
input{width:100%;font:inherit;font-size:22px;font-weight:700;padding:10px 12px;border:2px solid #cbd5e1;border-radius:12px;margin-top:4px}
.btns{display:flex;gap:10px;margin-top:16px}
button{flex:1;border:0;font:inherit;font-weight:700;font-size:16px;padding:14px;border-radius:12px;color:#fff;cursor:pointer}
.ok{background:#059669}.no{background:#e11d48;flex:0 0 32%}
.msg{text-align:center;padding:30px 20px}.big{font-size:22px;font-weight:700}
</style></head><body><div class="card">${inner}</div></body></html>`;
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const id = parseInt((req.query && req.query.id) || '', 10);
  const s = (req.query && req.query.s) || '';
  if (!id || !C.checkSig('act:' + id, s)) return res.status(403).send(page('<div class="msg">ลิงก์ไม่ถูกต้อง</div>'));

  try {
    const slips = await C.sb(`slips?select=id,job_id,line_user_id,status,amount,created_at&id=eq.${id}`);
    const slip = slips && slips[0];
    if (!slip) return res.status(404).send(page('<div class="msg">ไม่พบสลิป</div>'));
    const jobs = await C.sb(`jobs?select=*&id=eq.${slip.job_id}`);
    const job = jobs && jobs[0];
    if (!job) return res.status(404).send(page('<div class="msg">ไม่พบงานของสลิปนี้</div>'));

    const imgUrl = `/api/slip-image?id=${id}&s=${C.sign('img:' + id)}`;
    const top = `<div class="top"><div class="brand">I'M OIL PHOTO • ตรวจสอบสลิป</div><div class="name">${C.escapeHtml(job.title)}</div><div class="sub">${C.escapeHtml(C.bookingNo(job))} • ${C.escapeHtml(C.thaiDateLong(job.date))}</div></div>`;

    if (req.method === 'POST') {
      if (slip.status !== 'pending') {
        return res.status(200).send(page(`${top}<div class="msg"><div class="big">สลิปนี้ดำเนินการไปแล้ว</div><p>สถานะ: ${slip.status === 'approved' ? 'ยืนยันแล้ว' : 'ปฏิเสธแล้ว'}</p></div>`));
      }
      const b = req.body || {};
      if (b.action === 'reject') {
        await C.sb(`slips?id=eq.${id}`, { method: 'PATCH', body: { status: 'rejected' } });
        await C.pushCustomer(slip.line_user_id, [{ type: 'text', text: 'ขออภัยครับ 🙏 สลิปล่าสุดยังตรวจสอบยอดไม่ได้\nรบกวนส่งสลิปใหม่อีกครั้ง หรือกด "ติดต่อแอดมิน" ได้เลยครับ' }]).catch(e => console.error(e));
        return res.status(200).send(page(`${top}<div class="msg"><div class="big red">ปฏิเสธสลิปแล้ว</div><p>แจ้งลูกค้าให้ส่งใหม่เรียบร้อย</p></div>`));
      }
      const amount = Math.round(Number(String(b.amount || '').replace(/[^0-9.]/g, '')) * 100) / 100;
      if (!(amount > 0)) return res.status(400).send(page(`${top}<div class="msg"><div class="big red">ยอดเงินไม่ถูกต้อง</div><p><a href="">กลับไปแก้ไข</a></p></div>`));

      const newPaid = Number(job.paid || 0) + amount;
      await C.sb(`jobs?id=eq.${job.id}`, { method: 'PATCH', body: { paid: newPaid } });
      await C.sb(`slips?id=eq.${id}`, { method: 'PATCH', body: { status: 'approved', amount } });
      const remain = Math.max(0, Number(job.total || 0) - newPaid);
      await C.pushCustomer(slip.line_user_id, [{
        type: 'text',
        text: `✅ ได้รับยอดโอน ${C.baht(amount)} เรียบร้อยแล้วครับ\n` + (remain > 0 ? `ยอดคงเหลือ ${C.baht(remain)}` : 'ชำระครบแล้ว ขอบคุณมากครับ 🙏') + `\n\n${job.title} • ${C.thaiDateLong(job.date)}`
      }]).catch(e => console.error(e));
      return res.status(200).send(page(`${top}<div class="msg"><div class="big green">ยืนยันรับเงิน ${C.escapeHtml(C.baht(amount))} แล้ว ✓</div><p>ชำระแล้วรวม ${C.escapeHtml(C.baht(newPaid))} • คงเหลือ ${C.escapeHtml(C.baht(remain))}</p><p>ส่งข้อความแจ้งลูกค้าแล้ว</p></div>`));
    }

    const remain = C.remainOf(job);
    if (slip.status !== 'pending') {
      return res.status(200).send(page(`${top}<div class="slip"><img src="${imgUrl}" alt="สลิป"></div><div class="msg"><div class="big">${slip.status === 'approved' ? `ยืนยันแล้ว ${C.escapeHtml(C.baht(slip.amount))}` : 'ปฏิเสธแล้ว'}</div></div>`));
    }
    return res.status(200).send(page(`${top}
<div class="slip"><img src="${imgUrl}" alt="สลิป"></div>
<div class="body">
<div class="row"><span>ราคาเต็ม</span><b>${C.escapeHtml(C.baht(job.total))}</b></div>
<div class="row"><span>ชำระแล้ว</span><b class="green">${C.escapeHtml(C.baht(job.paid))}</b></div>
<div class="row"><span>คงเหลือ</span><b class="red">${C.escapeHtml(C.baht(remain))}</b></div>
<form method="post">
<label>ยอดเงินในสลิป (บาท)</label>
<input name="amount" inputmode="decimal" value="${C.depositOf(job) || remain || ''}" required>${C.depositOf(job) ? `<div style="font-size:12px;color:#64748b;margin-top:4px">ใส่ยอดมัดจำ ${C.escapeHtml(C.baht(C.depositOf(job)))} ไว้ให้ ถ้าลูกค้าโอนเต็มให้แก้เป็น ${C.escapeHtml(C.baht(remain))}</div>` : ''}
<div class="btns">
<button class="no" type="submit" name="action" value="reject" formnovalidate onclick="return confirm('ปฏิเสธสลิปนี้?')">ปฏิเสธ</button>
<button class="ok" type="submit" name="action" value="approve">ยืนยันรับเงิน</button>
</div></form></div>`));
  } catch (err) {
    console.error(err);
    return res.status(500).send(page('<div class="msg">ระบบขัดข้อง ลองใหม่อีกครั้ง</div>'));
  }
};
