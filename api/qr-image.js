// รูป QR พร้อมเพย์ (PNG) สำหรับส่งเป็นรูปในแชท LINE
// /api/qr-image            → QR ไม่ระบุยอด
// /api/qr-image?j=&a=&s=   → QR ล็อกยอดคงเหลือของงาน (ลิงก์มีลายเซ็น)
const QRCode = require('qrcode');
const C = require('./_common');

module.exports = async (req, res) => {
  try {
    const q = req.query || {};
    let amount = 0;
    if (q.j) {
      const j = parseInt(q.j, 10);
      const dep = q.m === 'd';
      if (!j || !C.checkSig('qr:' + j + (dep ? ':d' : ''), q.s)) return res.status(403).send('forbidden');
      const rows = await C.sb(`jobs?select=id,total,paid,status_notes&id=eq.${j}`);
      if (!rows || !rows[0]) return res.status(404).send('not found');
      amount = (dep && C.depositOf(rows[0])) || C.remainOf(rows[0]);
    }
    const payload = C.promptPayPayload(C.PROMPTPAY_ID, amount);
    const png = await QRCode.toBuffer(payload, { errorCorrectionLevel: 'M', margin: 3, width: 720, color: { dark: '#0a192f', light: '#ffffff' } });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).send(png);
  } catch (err) {
    console.error(err);
    return res.status(500).send('error');
  }
};
