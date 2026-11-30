export const LOGO_URL = '/assets/vibehosting-logo.png?v=38b854504093';
export const FAVICON_LINK = '<link rel="icon" type="image/png" href="/favicon.png?v=38b854504093">';
export const BRAND_STYLES = `
      .brand { display: inline-flex; align-items: center; gap: 8px; }
      .brand img { flex: 0 0 auto; width: 48px; height: 48px; object-fit: contain; }
      @media (max-width: 520px) {
        .topline { flex-wrap: wrap; gap: 8px 12px; padding-top: 10px; padding-bottom: 10px; }
        .brand { font-size: 15px; }
        .brand img { width: 36px; height: 36px; }
        .topline nav { margin-left: auto; }
      }`;

// Only fixed internal navigation destinations, never request data.
export function brandLink(home = '/') {
  return `<a class="brand" href="${home}"><img src="${LOGO_URL}" alt="" width="48" height="48">ВайбХостинг</a>`;
}
