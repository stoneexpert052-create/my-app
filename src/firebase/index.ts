'use client';

export {
  OperationType,
  type FirestoreErrorInfo,
  handleFirestoreError,
  initializeFirebase,
} from './init';

export { useCollection, useDoc } from '@/firebase/firestore/use-collection';

export { useUser } from '@/firebase/auth/use-user';

export {
  FirebaseProvider,
  FirebaseClientProvider,
  useFirebase,
  useFirebaseApp,
  useFirestore,
  useAuth,
} from '@/firebase/provider';
