export function isNewLoadBroadcastNotification(data: {
  title?: unknown;
  link?: unknown;
  linkRoute?: unknown;
}): boolean {
  const title = String(data.title ?? '').toLocaleLowerCase('tr-TR').trim();
  const link = String(data.linkRoute ?? data.link ?? '').toLowerCase().trim();

  if (
    title.includes('yeni yük') ||
    title.includes('yeni ilan') ||
    title.includes('new load') ||
    title.includes('new shipment') ||
    title.includes('new freight')
  ) {
    return true;
  }

  if (
    link === '/talepler' &&
    (title.includes('yük ilanı') ||
      title.includes('load request') ||
      title.includes('load listing'))
  ) {
    return true;
  }

  return false;
}
