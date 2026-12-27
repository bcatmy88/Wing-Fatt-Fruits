const HOSTED_API_ORIGIN = 'https://wingfatt.ai.studio';

/**
 * Resolves the backend API base URL.
 * - On hosted web / AI Studio preview / dev port 3000: uses same-origin ('').
 * - Inside a packaged APK (Capacitor/Ionic/WebView/file:// or non-3000 localhost):
 *   automatically points to https://wingfatt.ai.studio.
 * - Can also be explicitly overridden at build time via VITE_API_BASE_URL.
 */
export function getApiBaseUrl(): string {
  const configured = (
    import.meta.env['VITE_API_BASE_URL'] as string | undefined
  )?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  if (
    protocol === 'file:' ||
    protocol === 'capacitor:' ||
    protocol === 'ionic:' ||
    hostname === 'appassets.androidplatform.net'
  ) {
    return HOSTED_API_ORIGIN;
  }
  if (
    (hostname === 'localhost' || hostname === '127.0.0.1') &&
    port !== '3000'
  ) {
    return HOSTED_API_ORIGIN;
  }
  return '';
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}
