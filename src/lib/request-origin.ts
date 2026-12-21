export function devTunnelHost() {
  const host = process.env.DEV_TUNNEL_HOST;
  if (process.env.NODE_ENV !== 'development' || !host) return undefined;
  // Hostname only: no scheme, port, path or wildcard can broaden the allowlist.
  if (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return undefined;
  return host.toLowerCase();
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (origin === `${new URL(request.url).protocol}//${request.headers.get('host')}`) return true;
  const host = devTunnelHost();
  return Boolean(host && origin === `https://${host}`);
}
