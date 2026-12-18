// ตั้งค่า Rich Menu ของบัญชีลูกค้า (เรียกครั้งเดียว: /api/setup-richmenu?key=CRON_SECRET)
const C = require('./_common');

async function api(path, { method = 'GET', body, headers = {}, base = 'https://api.line.me' } = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.CUSTOMER_LINE_CHANNEL_ACCESS_TOKEN}`, ...headers },
    body
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || (req.query && req.query.key) !== process.env.CRON_SECRET) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  if (!process.env.CUSTOMER_LINE_CHANNEL_ACCESS_TOKEN) return res.status(500).json({ ok: false, error: 'ยังไม่ได้ตั้งค่า CUSTOMER_LINE_CHANNEL_ACCESS_TOKEN' });

  try {
    // ลบเมนูเก่าทิ้งก่อน
    const old = await api('/v2/bot/richmenu/list');
    for (const m of old.richmenus || []) await api(`/v2/bot/richmenu/${m.richMenuId}`, { method: 'DELETE' });

    const W = 2500, H = 843, cell = W / 4;
    const labels = [
      ['คิวของฉัน', 'คิวของฉัน'],
      ['สแกนจ่ายเงิน', 'จ่ายเงิน'],
      ['ส่งสลิป', 'ส่งสลิป'],
      ['ติดต่อแอดมิน', 'ติดต่อแอดมิน']
    ];
    const menu = {
      size: { width: W, height: H },
      selected: true,
      name: "I'M OIL PHOTO ลูกค้า",
      chatBarText: 'เมนู',
      areas: labels.map(([label, text], i) => ({
        bounds: { x: Math.round(i * cell), y: 0, width: Math.round(cell), height: H },
        action: { type: 'message', label, text }
      }))
    };
    const created = await api('/v2/bot/richmenu', { method: 'POST', body: JSON.stringify(menu), headers: { 'Content-Type': 'application/json' } });
    const id = created.richMenuId;

    // ?img=ชื่อไฟล์ (เช่น richmenu-xmas-night.jpg) เปลี่ยนธีมได้ ถ้าไม่ใส่ใช้แบบปกติ
    const imgName = /^richmenu-[a-z0-9-]+\.jpg$/.test(String((req.query && req.query.img) || '')) ? req.query.img : 'richmenu-customer.jpg';
    const img = await fetch(`${C.WEB_URL}/${imgName}?v=${Date.now()}`);
    if (!img.ok) throw new Error('โหลดรูปเมนูไม่ได้ ' + img.status);
    const buf = Buffer.from(await img.arrayBuffer());
    await api(`/v2/bot/richmenu/${id}/content`, { method: 'POST', body: buf, headers: { 'Content-Type': 'image/jpeg' }, base: 'https://api-data.line.me' });

    await api(`/v2/bot/user/all/richmenu/${id}`, { method: 'POST' });
    return res.status(200).json({ ok: true, richMenuId: id, deletedOld: (old.richmenus || []).length });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};
