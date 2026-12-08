import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { FIRESTORE_DATABASE_ID } from './config';

let cachedDb: Firestore | null = null;

/**
 * Returns the singleton Firestore Admin instance bound to ApnaChit's named database.
 */
export function getDb(): Firestore {
  if (cachedDb) {
    return cachedDb;
  }
  const app = getApps().length > 0 ? getApp() : initializeApp();
  cachedDb =
    FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
      ? getFirestore(app, FIRESTORE_DATABASE_ID)
      : getFirestore(app);
  return cachedDb;
}
