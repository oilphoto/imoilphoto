// แสดงรูปสลิปที่ลูกค้าส่งมา (ลิงก์มีลายเซ็น)
const C = require('./_common');

module.exports = async (req, res) => {
  const id = parseInt((req.query && req.query.id) || '', 10);
  if (!id || !C.checkSig('img:' + id, req.query.s)) return res.status(403).send('forbidden');
  try {
    const rows = await C.sb(`slips?select=image_b64,image_type&id=eq.${id}`);
    if (!rows || !rows[0]) return res.status(404).send('not found');
    res.setHeader('Content-Type', rows[0].image_type || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.status(200).send(Buffer.from(rows[0].image_b64, 'base64'));
  } catch (err) {
    console.error(err);
    return res.status(500).send('error');
  }
};
