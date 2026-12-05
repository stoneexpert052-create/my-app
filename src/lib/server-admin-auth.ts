// Server-only admin verification for API routes.
// Verifies a Firebase ID token (Authorization: Bearer <token>) with the
// Admin SDK and only accepts the admin account stoneexpert052@gmail.com.
// Never import this file from client code — it pulls in firebase-admin.
import { getApps, initializeApp, cert, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { ADMIN_EMAIL } from './admin-email';
import { firebaseConfig } from '@/firebase/config';

const APP_NAME = 'stone-expert-admin';

function getAdminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    const sa = JSON.parse(raw);
    return initializeApp(
      {
        credential: cert({
          projectId: sa.project_id,
          clientEmail: sa.client_email,
          privateKey: sa.private_key,
        }),
      },
      APP_NAME
    );
  }
  // No service account: verifyIdToken only needs Google's public keys and
  // the project id, so this works on Firebase App Hosting (ADC) as well.
  return initializeApp({ projectId: firebaseConfig.projectId }, APP_NAME);
}

/** Returns the admin email when the request carries a valid admin ID token,
 *  otherwise null. Callers must treat null as 401. */
export async function verifyAdminRequest(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(match[1]);
    if (decoded.email && decoded.email.toLowerCase() === ADMIN_EMAIL) {
      return decoded.email;
    }
    return null;
  } catch {
    return null;
  }
}
