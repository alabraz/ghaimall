export interface ParsedServiceAccount {
  projectId?: string;
  clientEmail: string;
  privateKey: string;
}

export function parseFirebaseServiceAccountEnv(
  env: Record<string, string | undefined>,
): ParsedServiceAccount | null {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as {
        project_id?: string;
        projectId?: string;
        client_email?: string;
        clientEmail?: string;
        private_key?: string;
        privateKey?: string;
      };
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKeyRaw = parsed.private_key || parsed.privateKey;
      if (clientEmail && privateKeyRaw) {
        return {
          projectId: parsed.project_id || parsed.projectId,
          clientEmail,
          privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      // Ignore malformed JSON and fall through to split env vars
    }
  }

  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKeyRaw = env.FIREBASE_PRIVATE_KEY?.trim();
  if (clientEmail && privateKeyRaw) {
    return {
      projectId: env.FIREBASE_PROJECT_ID?.trim() || env.VITE_FIREBASE_PROJECT_ID?.trim(),
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export function resolveFirebaseAdminProjectId(
  env: Record<string, string | undefined>,
  configProjectId: string,
  serviceAccountProjectId?: string,
): string {
  return (
    env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    configProjectId?.trim() ||
    serviceAccountProjectId?.trim() ||
    env.FIREBASE_PROJECT_ID?.trim() ||
    ''
  );
}
