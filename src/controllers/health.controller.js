export function getHealth(_req, res) {
  return res.json({
    ok: true,
    service: 'equipment-backend',
  });
}