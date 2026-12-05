// Client-side admin-auth helpers (browser only).
// The admin panel opens only for stoneexpert052@gmail.com via Google sign-in.
// These helpers never throw: they return null/false when auth is not ready
// or nobody is signed in, so admin save flows fail soft instead of crashing.
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { ADMIN_EMAIL, isAdminEmail } from './admin-email';

export { ADMIN_EMAIL, isAdminEmail };

function getClientAuth() {
  if (typeof window === 'undefined') return null;
  try {
    return getAuth();
  } catch {
    return null;
  }
}

/** Current signed-in user's email, or null. */
export function getCurrentUserEmail(): string | null {
  const auth = getClientAuth();
  return auth?.currentUser?.email ?? null;
}

/** True when the currently signed-in user is the admin. */
export function isCurrentUserAdmin(): boolean {
  return isAdminEmail(getCurrentUserEmail());
}

/** Fresh Firebase ID token for the signed-in admin, or null. Used to
 *  authenticate admin-only API routes (e.g. /api/admin/catalog-sync). */
export async function getAdminIdToken(): Promise<string | null> {
  const auth = getClientAuth();
  const user = auth?.currentUser;
  if (!user || !isAdminEmail(user.email)) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

/** Google sign-in for the admin gate. Popup first (works on desktop);
 *  falls back to redirect (works on mobile where popups are blocked).
 *  Returns the signed-in email, or throws the underlying error. */
export async function signInWithGoogleAdmin(): Promise<string> {
  const auth = getClientAuth();
  if (!auth) throw new Error('Auth system is not ready yet. Please try again.');
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user.email || '';
  } catch (popupError: any) {
    // Popup blocked/closed (common on mobile) — try the redirect flow.
    if (
      popupError?.code === 'auth/popup-blocked' ||
      popupError?.code === 'auth/popup-closed-by-user' ||
      popupError?.code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(auth, provider);
      return '';
    }
    throw popupError;
  }
}
