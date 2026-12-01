import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getFirebaseClientConfig } from "./config";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseClientApp(): FirebaseApp | null {
  if (cachedApp) return cachedApp;
  const config = getFirebaseClientConfig();
  if (!config) return null;

  cachedApp = getApps().length > 0 ? getApp() : initializeApp(config);
  return cachedApp;
}

export function getFirebaseClientAuth(): Auth | null {
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseClientApp();
  if (!app) return null;
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function getFirebaseClientDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  const app = getFirebaseClientApp();
  if (!app) return null;
  cachedDb = getFirestore(app);
  return cachedDb;
}
