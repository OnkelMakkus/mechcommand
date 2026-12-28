import LZString from 'lz-string';
import QRCode from 'qrcode';
import {
  deleteApp,
  getApps,
  initializeApp,
  type FirebaseApp
} from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore
} from 'firebase/firestore';
import type { CombatMechState } from '../types/combat';
import type {
  FirebaseConfigSettings,
  LiveRoomState,
  SharePayloadV1
} from '../types/session';

const FIREBASE_LOCALSTORAGE_KEY = 'mekcommand.firebaseConfig';
const FIREBASE_APP_NAME = 'mekcommand-live';

let cachedApp: FirebaseApp | null = null;
let cachedConfigSignature = '';

// --- Instant Link & QR Sharing (Zero Backend Needed) ---

export function encodeSharePayload(payload: SharePayloadV1): string {
  const json = JSON.stringify(payload);
  return LZString.compressToEncodedURIComponent(json);
}

export function decodeSharePayload(encoded: string): SharePayloadV1 | null {
  try {
    const trimmed = encoded.trim().replace(/^#?share=/i, '');
    if (!trimmed) return null;
    const json = LZString.decompressFromEncodedURIComponent(trimmed);
    if (!json) return null;
    const parsed = JSON.parse(json) as SharePayloadV1;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.units)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildShareUrl(payload: SharePayloadV1): string {
  const compressed = encodeSharePayload(payload);
  if (typeof window === 'undefined' || !window.location) {
    return `#share=${compressed}`;
  }
  const baseUrl = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return `${baseUrl}#share=${compressed}`;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 280,
    color: {
      dark: '#f8fafc',
      light: '#0b1120'
    }
  });
}

// --- Firebase Firestore Live-Room Sync (Android <-> iPad) ---

function readEnvFirebaseConfig(): FirebaseConfigSettings | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> })
    .env;
  if (!env) return null;
  const apiKey = env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = env.VITE_FIREBASE_APP_ID?.trim();

  if (!apiKey || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId
  };
}

function readLocalFirebaseConfig(): FirebaseConfigSettings | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(FIREBASE_LOCALSTORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FirebaseConfigSettings;
    if (parsed && parsed.apiKey && parsed.projectId && parsed.appId) {
      return parsed;
    }
  } catch {
    // Ignore malformed JSON
  }
  return null;
}

export function resolveFirebaseConfig(
  cfg?: FirebaseConfigSettings | null
): FirebaseConfigSettings | null {
  if (cfg && cfg.apiKey?.trim() && cfg.projectId?.trim() && cfg.appId?.trim()) {
    return {
      apiKey: cfg.apiKey.trim(),
      authDomain:
        cfg.authDomain?.trim() || `${cfg.projectId.trim()}.firebaseapp.com`,
      projectId: cfg.projectId.trim(),
      storageBucket: cfg.storageBucket?.trim() || undefined,
      messagingSenderId: cfg.messagingSenderId?.trim() || undefined,
      appId: cfg.appId.trim()
    };
  }
  return readLocalFirebaseConfig() ?? readEnvFirebaseConfig();
}

export function isFirebaseConfigured(
  cfg?: FirebaseConfigSettings | null
): boolean {
  const resolved = resolveFirebaseConfig(cfg);
  return Boolean(
    resolved &&
      resolved.apiKey &&
      resolved.projectId &&
      resolved.appId
  );
}

async function ensureFirestore(
  cfg?: FirebaseConfigSettings | null
): Promise<Firestore> {
  const resolved = resolveFirebaseConfig(cfg);
  if (!resolved) {
    throw new Error(
      'Firebase ist noch nicht eingerichtet. Bitte öffne „Firebase einrichten“ und hinterlege deine kostenlose Firebase Web-Konfiguration (oder nutze den Sofort-Share per QR/Link).'
    );
  }

  const signature = `${resolved.projectId}:${resolved.appId}:${resolved.apiKey}`;
  if (!cachedApp || cachedConfigSignature !== signature) {
    const existing = getApps().find((a) => a.name === FIREBASE_APP_NAME);
    if (existing) {
      try {
        await deleteApp(existing);
      } catch {
        // Ignore cleanup failure
      }
    }
    cachedApp = initializeApp(resolved, FIREBASE_APP_NAME);
    cachedConfigSignature = signature;
  }

  // Optional anonymous auth: don't fail if Anonymous Auth provider isn't enabled in Firebase console
  try {
    const auth = getAuth(cachedApp);
    if (!auth.currentUser) {
      await signInAnonymously(auth);
    }
  } catch {
    // Firestore rules may allow direct room code access without anonymous auth
  }

  return getFirestore(cachedApp);
}

function sanitizeForFirestore<T>(obj: T): T {
  // Firestore rejects `undefined` properties inside nested objects
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (/^BT-\d{4}$/.test(cleaned)) return cleaned;
  const digits = cleaned.replace(/^BT-?/, '');
  if (/^\d{4}$/.test(digits)) {
    return `BT-${digits}`;
  }
  return cleaned;
}

function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `BT-${num}`;
}

export async function createLiveRoom(
  mechs: CombatMechState[],
  opts?: {
    teamAName?: string;
    teamBName?: string;
    hideOpponentInternals?: boolean;
  },
  cfg?: FirebaseConfigSettings
): Promise<string> {
  const firestore = await ensureFirestore(cfg);
  const roomCode = generateRoomCode();
  const now = Date.now();

  const roomState: LiveRoomState = sanitizeForFirestore({
    roomCode,
    createdAt: now,
    updatedAt: now,
    teamAName: opts?.teamAName?.trim() || 'Team Alpha',
    teamBName: opts?.teamBName?.trim() || 'Team Bravo',
    hideOpponentInternals: Boolean(opts?.hideOpponentInternals),
    mechs
  });

  try {
    const roomRef = doc(firestore, 'rooms', roomCode);
    await setDoc(roomRef, roomState);
    return roomCode;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Live-Raum konnte nicht erstellt werden (${msg}). Prüfe deine Firestore-Regeln oder Firebase-Konfiguration.`
    );
  }
}

export function joinLiveRoom(
  roomCode: string,
  onUpdate: (room: LiveRoomState) => void,
  onError?: (err: string) => void,
  cfg?: FirebaseConfigSettings
): () => void {
  const normalizedCode = normalizeRoomCode(roomCode);
  if (!normalizedCode || normalizedCode.length < 4) {
    onError?.('Bitte gib einen gültigen 6-stelligen Raumcode ein (z. B. BT-4829).');
    return () => {};
  }

  let unsubscribed = false;
  let firestoreUnsub: (() => void) | null = null;

  ensureFirestore(cfg)
    .then((firestore) => {
      if (unsubscribed) return;
      const roomRef = doc(firestore, 'rooms', normalizedCode);
      firestoreUnsub = onSnapshot(
        roomRef,
        (snapshot) => {
          if (!snapshot.exists()) {
            onError?.(
              `Raum „${normalizedCode}“ wurde nicht gefunden. Prüfe den Code auf dem Host-Gerät.`
            );
            return;
          }
          const data = snapshot.data() as LiveRoomState;
          if (data && Array.isArray(data.mechs)) {
            onUpdate(data);
          }
        },
        (err) => {
          onError?.(
            `Synchronisationsfehler für Raum „${normalizedCode}“: ${err.message}`
          );
        }
      );
    })
    .catch((err) => {
      if (!unsubscribed) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Verbindung zu Firebase fehlgeschlagen.';
        onError?.(msg);
      }
    });

  return () => {
    unsubscribed = true;
    if (firestoreUnsub) {
      firestoreUnsub();
      firestoreUnsub = null;
    }
  };
}

export async function pushRoomUpdate(
  roomCode: string,
  mechs: CombatMechState[],
  meta?: Partial<LiveRoomState>,
  cfg?: FirebaseConfigSettings
): Promise<void> {
  const normalizedCode = normalizeRoomCode(roomCode);
  if (!normalizedCode) {
    throw new Error('Ungültiger Raumcode für Live-Update.');
  }

  const firestore = await ensureFirestore(cfg);
  const roomRef = doc(firestore, 'rooms', normalizedCode);

  const payload = sanitizeForFirestore({
    ...meta,
    roomCode: normalizedCode,
    mechs,
    updatedAt: Date.now()
  });

  try {
    await setDoc(roomRef, payload, { merge: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Raum-Update fehlgeschlagen: ${msg}`);
  }
}
