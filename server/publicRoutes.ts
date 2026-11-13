import type { Express } from 'express';

// Old bookmarks may contain a path instead of the application's hash route.
// Use an explicit allowlist: never turn an unknown API/asset URL into a page.
export const PUBLIC_SECTIONS = new Set([
  'home', 'services', 'life', 'family', 'cases', 'plan', 'help', 'product',
  'settings', 'profile', 'dentists', 'billing', 'booking', 'visits', 'clinic',
  'terms', 'privacy', 'copyright', 'owner', 'notifications', 'clinical',
]);
export function registerPublicRoutes(app: Express) {
  app.get(['/demo/:section', '/demo/:section/'], (req, res, next) => {
    const section = req.params.section;
    if (!PUBLIC_SECTIONS.has(section)) return next();
    const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    res.set('Cache-Control', 'no-store').redirect(302, '/demo/' + query + '#' + section);
  });
}
