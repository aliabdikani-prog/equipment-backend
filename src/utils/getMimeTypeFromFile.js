export function getMimeTypeFromFile(file) {
  if (!file?.mimetype) return 'image/jpeg';

  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

  if (allowed.includes(file.mimetype)) {
    return file.mimetype;
  }

  return 'image/jpeg';
}