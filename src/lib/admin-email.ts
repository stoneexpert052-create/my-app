// Single source of truth for the admin identity.
// The Stone Expert admin panel opens ONLY for this Google account:
// stoneexpert052@gmail.com — the Gmail the app is built on.
// Importable from both client and server code (plain constant, no SDK imports).
export const ADMIN_EMAIL = 'stoneexpert052@gmail.com';

export function isAdminEmail(email?: string | null): boolean {
  return !!email && email.trim().toLowerCase() === ADMIN_EMAIL;
}
