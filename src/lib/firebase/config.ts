export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

function cleanEnvValue(value: string | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (
    trimmed.startsWith("your_") ||
    trimmed.includes("your_project_id") ||
    trimmed.includes("YOUR_PRIVATE_KEY")
  ) {
    return "";
  }
  return trimmed;
}

export function getFirebaseClientConfig(): FirebaseClientConfig | null {
  const apiKey = cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
  const authDomain = cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN);
  const projectId = cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  const appId = cleanEnvValue(process.env.NEXT_PUBLIC_FIREBASE_APP_ID);

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return { apiKey, authDomain, projectId, appId };
}

export function isFirebaseClientConfigured(): boolean {
  return getFirebaseClientConfig() !== null;
}

export interface FirebaseAdminConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export function getFirebaseAdminConfig(): FirebaseAdminConfig | null {
  const projectId = cleanEnvValue(process.env.FIREBASE_ADMIN_PROJECT_ID);
  const clientEmail = cleanEnvValue(process.env.FIREBASE_ADMIN_CLIENT_EMAIL);
  const rawPrivateKey = cleanEnvValue(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}
