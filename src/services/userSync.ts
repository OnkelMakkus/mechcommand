import {
  deleteApp,
  getApps,
  initializeApp,
  type FirebaseApp
} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  setDoc,
  type Firestore
} from 'firebase/firestore';
import type { CombatMechState } from '../types/combat';
import type { PhysicalMiniature } from '../types/hangar';
import type { MechRecord } from '../types/mech';
import type { FirebaseConfigSettings } from '../types/session';
import type { ForceTemplate } from '../types/templates';
import { DEFAULT_HANGAR_MINIATURES } from '../data/defaultHangar';
import { db } from './db';
import { resolveFirebaseConfig } from './share';

const USER_SYNC_APP_NAME = 'mekcommand-user-sync';

export interface AuthUserSummary {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
}

export type UserCloudSection =
  | 'hangar'
  | 'customMechs'
  | 'templates'
  | 'combatSession';

interface CloudSectionDoc<T> {
  items: T;
  updatedAt: number;
}

let cachedUserApp: FirebaseApp | null = null;
let cachedUserConfigSig = '';

function toAuthUserSummary(user: User | null): AuthUserSummary | null {
  if (!user || user.isAnonymous) {
    return null;
  }
  return {
    uid: user.uid,
    displayName: user.displayName ?? null,
    email: user.email ?? null,
    photoURL: user.photoURL ?? null,
    isAnonymous: Boolean(user.isAnonymous)
  };
}

function sanitizeForFirestore<T>(obj: T): T {
  // Firestore rejects undefined properties inside nested objects
  return JSON.parse(JSON.stringify(obj)) as T;
}

async function ensureUserSyncFirebase(cfg?: FirebaseConfigSettings): Promise<{
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
}> {
  const resolved = resolveFirebaseConfig(cfg);
  if (!resolved) {
    throw new Error(
      'Firebase ist noch nicht konfiguriert. Bitte öffne zuerst „Teilen → Firebase einrichten“ und hinterlege deine kostenlose Firebase Web-Konfiguration.'
    );
  }

  const signature = `${resolved.projectId}:${resolved.appId}:${resolved.apiKey}`;
  if (!cachedUserApp || cachedUserConfigSig !== signature) {
    const existing = getApps().find((a) => a.name === USER_SYNC_APP_NAME);
    if (existing) {
      try {
        await deleteApp(existing);
      } catch {
        // Ignore cleanup failure
      }
    }
    cachedUserApp = initializeApp(resolved, USER_SYNC_APP_NAME);
    cachedUserConfigSig = signature;
  }

  return {
    app: cachedUserApp,
    auth: getAuth(cachedUserApp),
    firestore: getFirestore(cachedUserApp)
  };
}

function isStandaloneMobilePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIOSOrIPadOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const standaloneDisplay =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  return (isIOSOrIPadOS || isAndroid) && (standaloneDisplay || iosStandalone);
}

function isIOSSafariStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIOSOrIPadOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standaloneDisplay =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  return isIOSOrIPadOS && (standaloneDisplay || iosStandalone);
}

function shouldFallbackToRedirect(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/cancelled-popup-request'
  );
}

export function subscribeAuthUser(
  onChange: (user: AuthUserSummary | null) => void,
  cfg?: FirebaseConfigSettings
): () => void {
  const resolved = resolveFirebaseConfig(cfg);
  if (!resolved) {
    onChange(null);
    return () => {};
  }

  let unsubscribed = false;
  let authUnsub: (() => void) | null = null;

  ensureUserSyncFirebase(resolved)
    .then(async ({ auth }) => {
      if (unsubscribed) return;

      // Process pending redirect login on iOS/iPadOS Safari & standalone Home-Screen PWA first
      try {
        const res = await getRedirectResult(auth);
        if (!unsubscribed && res?.user) {
          onChange(toAuthUserSummary(res.user));
        }
      } catch {
        // Ignore redirect errors if none pending or cancelled
      }

      if (unsubscribed) return;

      authUnsub = onAuthStateChanged(
        auth,
        (firebaseUser) => {
          if (!unsubscribed) {
            onChange(toAuthUserSummary(firebaseUser));
          }
        },
        () => {
          if (!unsubscribed) {
            onChange(null);
          }
        }
      );
    })
    .catch(() => {
      if (!unsubscribed) {
        onChange(null);
      }
    });

  return () => {
    unsubscribed = true;
    if (authUnsub) {
      authUnsub();
      authUnsub = null;
    }
  };
}

export async function signInWithGoogleAccount(
  cfg?: FirebaseConfigSettings
): Promise<AuthUserSummary> {
  const { auth } = await ensureUserSyncFirebase(cfg);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  // On iOS/iPadOS standalone Home-Screen PWA, window.open breaks out to Safari with isolated storage,
  // so use signInWithRedirect directly when running as an iOS/iPadOS Home-Screen PWA.
  if (isIOSSafariStandalone()) {
    await signInWithRedirect(auth, provider);
    return new Promise<AuthUserSummary>(() => {
      // Browser navigates away to Google OAuth and resolves via getRedirectResult on reload
    });
  }

  try {
    const credential = await signInWithPopup(auth, provider);
    const summary = toAuthUserSummary(credential.user);
    if (!summary) {
      throw new Error('Google-Anmeldung hat kein gültiges Benutzerkonto geliefert.');
    }
    return summary;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (shouldFallbackToRedirect(err) || (code === 'auth/popup-closed-by-user' && isStandaloneMobilePwa())) {
      await signInWithRedirect(auth, provider);
      return new Promise<AuthUserSummary>(() => {
        // Browser redirects to Google OAuth
      });
    }

    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google-Anmeldung wurde abgebrochen.');
    }

    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Diese Domain ist in deiner Firebase Authentication noch nicht unter „Authorized domains“ freigegeben.'
      );
    }

    if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
      throw new Error(
        'Google Sign-In ist in deiner Firebase Console noch nicht aktiviert (Authentication → Sign-in method → Google aktivieren).'
      );
    }

    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Google-Anmeldung fehlgeschlagen: ${msg}`);
  }
}

export async function signOutAccount(
  cfg?: FirebaseConfigSettings
): Promise<void> {
  const resolved = resolveFirebaseConfig(cfg);
  if (!resolved) return;
  const { auth } = await ensureUserSyncFirebase(resolved);
  await signOut(auth);
}

export async function pushUserCloudSection(
  uid: string,
  section: UserCloudSection,
  items: unknown,
  cfg?: FirebaseConfigSettings
): Promise<void> {
  if (!uid) {
    throw new Error('Kein angemeldeter Benutzer für Cloud-Sync vorhanden.');
  }
  const { firestore } = await ensureUserSyncFirebase(cfg);
  const ref = doc(firestore, 'users', uid, 'data', section);
  const payload = sanitizeForFirestore({
    items,
    updatedAt: Date.now()
  });

  try {
    await setDoc(ref, payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cloud-Sync (${section}) konnte nicht gespeichert werden (${msg}). Prüfe deine Firestore-Regeln für /users/{uid}/data/{section}.`
    );
  }
}

async function fetchSectionDoc<T>(
  firestore: Firestore,
  uid: string,
  section: UserCloudSection
): Promise<CloudSectionDoc<T> | null> {
  const ref = doc(firestore, 'users', uid, 'data', section);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return null;
  }
  const raw = snap.data() as Partial<CloudSectionDoc<T>> | undefined;
  if (!raw || raw.items === undefined) {
    return null;
  }
  return {
    items: raw.items as T,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
  };
}

function isUntouchedDefaultHangar(items: PhysicalMiniature[]): boolean {
  if (items.length === 0) return true;
  if (items.length !== DEFAULT_HANGAR_MINIATURES.length) return false;
  const defaultById = new Map(
    DEFAULT_HANGAR_MINIATURES.map((m) => [m.id, m])
  );
  for (const item of items) {
    const def = defaultById.get(item.id);
    if (!def) return false;
    if (
      item.chassis !== def.chassis ||
      item.quantity !== def.quantity ||
      item.exactModel !== def.exactModel ||
      item.allowAnyVariant !== def.allowAnyVariant ||
      (item.notes ?? '') !== (def.notes ?? '')
    ) {
      return false;
    }
  }
  return true;
}

function mergeHangarItems(
  localItems: PhysicalMiniature[],
  cloudDoc: CloudSectionDoc<PhysicalMiniature[]> | null
): { merged: PhysicalMiniature[]; changedFromLocal: boolean } {
  const cloudItems = Array.isArray(cloudDoc?.items) ? cloudDoc!.items : [];

  // Never wipe the user's 35 minis if cloud is empty
  if (cloudItems.length === 0) {
    const fallback =
      localItems.length > 0 ? [...localItems] : [...DEFAULT_HANGAR_MINIATURES];
    fallback.sort((a, b) => a.chassis.localeCompare(b.chassis));
    return {
      merged: fallback,
      changedFromLocal: localItems.length === 0 && fallback.length > 0
    };
  }

  const localIsDefaultOnly = isUntouchedDefaultHangar(localItems);
  const byId = new Map<string, PhysicalMiniature>();

  for (const item of localItems) {
    if (item && item.id) {
      byId.set(item.id, { ...item });
    }
  }

  for (const cItem of cloudItems) {
    if (!cItem || !cItem.id) continue;
    const existing = byId.get(cItem.id);
    if (!existing) {
      byId.set(cItem.id, { ...cItem });
    } else if (localIsDefaultOnly) {
      // Cloud may carry edited notes/models/higher quantities on a fresh device
      byId.set(cItem.id, {
        ...existing,
        ...cItem,
        quantity: Math.max(existing.quantity || 1, cItem.quantity || 1)
      });
    } else {
      // Union: keep newer/richer details and higher quantity so minis are never lost
      const preferCloud = (cItem.quantity || 1) >= (existing.quantity || 1);
      byId.set(
        cItem.id,
        preferCloud
          ? {
              ...existing,
              ...cItem,
              quantity: Math.max(existing.quantity || 1, cItem.quantity || 1)
            }
          : {
              ...cItem,
              ...existing,
              quantity: Math.max(existing.quantity || 1, cItem.quantity || 1)
            }
      );
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) =>
    a.chassis.localeCompare(b.chassis)
  );
  const localSorted = [...localItems].sort((a, b) =>
    a.chassis.localeCompare(b.chassis)
  );
  const changedFromLocal =
    JSON.stringify(merged) !== JSON.stringify(localSorted);

  return { merged, changedFromLocal };
}

function mergeCustomMechs(
  localItems: MechRecord[],
  cloudDoc: CloudSectionDoc<MechRecord[]> | null
): { merged: MechRecord[]; changedFromLocal: boolean } {
  const cloudItems = Array.isArray(cloudDoc?.items) ? cloudDoc!.items : [];
  if (cloudItems.length === 0) {
    const sorted = [...localItems].sort((a, b) =>
      a.fullName.localeCompare(b.fullName)
    );
    return { merged: sorted, changedFromLocal: false };
  }

  const byId = new Map<string, MechRecord & { updatedAt?: number }>();
  for (const item of localItems) {
    if (item && item.id) {
      byId.set(item.id, { ...item, isCustom: true });
    }
  }

  const cloudDocUpdatedAt = cloudDoc?.updatedAt ?? 0;
  for (const cItem of cloudItems) {
    if (!cItem || !cItem.id) continue;
    const existing = byId.get(cItem.id);
    if (!existing) {
      byId.set(cItem.id, { ...cItem, isCustom: true });
    } else {
      const localTs =
        typeof (existing as { updatedAt?: number }).updatedAt === 'number'
          ? (existing as { updatedAt?: number }).updatedAt!
          : 0;
      const cloudTs =
        typeof (cItem as { updatedAt?: number }).updatedAt === 'number'
          ? (cItem as { updatedAt?: number }).updatedAt!
          : cloudDocUpdatedAt;
      if (cloudTs >= localTs) {
        byId.set(cItem.id, { ...cItem, isCustom: true });
      }
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName)
  );
  const localSorted = [...localItems].sort((a, b) =>
    a.fullName.localeCompare(b.fullName)
  );
  const changedFromLocal =
    JSON.stringify(merged) !== JSON.stringify(localSorted);

  return { merged, changedFromLocal };
}

function mergeTemplates(
  localItems: ForceTemplate[],
  cloudDoc: CloudSectionDoc<ForceTemplate[]> | null
): { merged: ForceTemplate[]; changedFromLocal: boolean } {
  const cloudItems = Array.isArray(cloudDoc?.items) ? cloudDoc!.items : [];
  if (cloudItems.length === 0) {
    const sorted = [...localItems].sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    );
    return { merged: sorted, changedFromLocal: false };
  }

  const byId = new Map<string, ForceTemplate>();
  for (const tpl of localItems) {
    if (tpl && tpl.id) {
      byId.set(tpl.id, { ...tpl });
    }
  }

  for (const cTpl of cloudItems) {
    if (!cTpl || !cTpl.id) continue;
    const existing = byId.get(cTpl.id);
    if (!existing || (cTpl.updatedAt || 0) > (existing.updatedAt || 0)) {
      byId.set(cTpl.id, { ...cTpl });
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const localSorted = [...localItems].sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const changedFromLocal =
    JSON.stringify(merged) !== JSON.stringify(localSorted);

  return { merged, changedFromLocal };
}

function mergeCombatSession(
  localMechs: CombatMechState[],
  localUpdatedAt: number,
  cloudDoc: CloudSectionDoc<CombatMechState[]> | null
): { merged: CombatMechState[]; changedFromLocal: boolean } {
  const cloudMechs = Array.isArray(cloudDoc?.items) ? cloudDoc!.items : [];
  if (cloudMechs.length === 0) {
    return { merged: localMechs, changedFromLocal: false };
  }
  if (localMechs.length === 0 && cloudMechs.length > 0) {
    return { merged: cloudMechs, changedFromLocal: true };
  }

  const cloudUpdatedAt = cloudDoc?.updatedAt ?? 0;
  if (localUpdatedAt > 0 && cloudUpdatedAt > 0) {
    if (cloudUpdatedAt > localUpdatedAt) {
      const changed = JSON.stringify(cloudMechs) !== JSON.stringify(localMechs);
      return { merged: cloudMechs, changedFromLocal: changed };
    }
    return { merged: localMechs, changedFromLocal: false };
  }

  const localMaxTurn = localMechs.reduce(
    (max, m) => Math.max(max, m.turn || 1),
    1
  );
  const cloudMaxTurn = cloudMechs.reduce(
    (max, m) => Math.max(max, m.turn || 1),
    1
  );

  if (cloudMaxTurn > localMaxTurn) {
    return { merged: cloudMechs, changedFromLocal: true };
  }

  return { merged: localMechs, changedFromLocal: false };
}

export async function syncUserCloudData(
  uid: string,
  local: {
    hangar: PhysicalMiniature[];
    customMechs: MechRecord[];
    templates: ForceTemplate[];
    combatMechs: CombatMechState[];
  },
  cfg?: FirebaseConfigSettings
): Promise<{
  hangar: PhysicalMiniature[];
  customMechs: MechRecord[];
  templates: ForceTemplate[];
  combatMechs: CombatMechState[];
  updatedAt: number;
  mergedFromCloud: boolean;
}> {
  if (!uid) {
    throw new Error('Kein angemeldeter Benutzer für Cloud-Synchronisation.');
  }

  const { firestore } = await ensureUserSyncFirebase(cfg);

  let hangarDoc: CloudSectionDoc<PhysicalMiniature[]> | null = null;
  let customDoc: CloudSectionDoc<MechRecord[]> | null = null;
  let templatesDoc: CloudSectionDoc<ForceTemplate[]> | null = null;
  let combatDoc: CloudSectionDoc<CombatMechState[]> | null = null;

  try {
    [hangarDoc, customDoc, templatesDoc, combatDoc] = await Promise.all([
      fetchSectionDoc<PhysicalMiniature[]>(firestore, uid, 'hangar'),
      fetchSectionDoc<MechRecord[]>(firestore, uid, 'customMechs'),
      fetchSectionDoc<ForceTemplate[]>(firestore, uid, 'templates'),
      fetchSectionDoc<CombatMechState[]>(firestore, uid, 'combatSession')
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cloud-Daten konnten nicht geladen werden (${msg}). Prüfe deine Firestore-Sicherheitsregeln für /users/{uid}/data/{section}.`
    );
  }

  let localCombatUpdatedAt = 0;
  try {
    const localRow = await db.combatSession.get('current');
    if (localRow && typeof localRow.updatedAt === 'number') {
      localCombatUpdatedAt = localRow.updatedAt;
    }
  } catch {
    // Ignore IndexedDB unavailable in non-browser test env
  }

  const hangarRes = mergeHangarItems(local.hangar, hangarDoc);
  const customRes = mergeCustomMechs(local.customMechs, customDoc);
  const templatesRes = mergeTemplates(local.templates, templatesDoc);
  const combatRes = mergeCombatSession(
    local.combatMechs,
    localCombatUpdatedAt,
    combatDoc
  );

  const now = Date.now();
  const mergedFromCloud =
    hangarRes.changedFromLocal ||
    customRes.changedFromLocal ||
    templatesRes.changedFromLocal ||
    combatRes.changedFromLocal;

  // Push merged state back to Firestore so all devices (PC, Pixel 6, Lenovo Tablet) converge
  try {
    await Promise.all([
      setDoc(
        doc(firestore, 'users', uid, 'data', 'hangar'),
        sanitizeForFirestore({ items: hangarRes.merged, updatedAt: now })
      ),
      setDoc(
        doc(firestore, 'users', uid, 'data', 'customMechs'),
        sanitizeForFirestore({ items: customRes.merged, updatedAt: now })
      ),
      setDoc(
        doc(firestore, 'users', uid, 'data', 'templates'),
        sanitizeForFirestore({ items: templatesRes.merged, updatedAt: now })
      ),
      setDoc(
        doc(firestore, 'users', uid, 'data', 'combatSession'),
        sanitizeForFirestore({ items: combatRes.merged, updatedAt: now })
      )
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Zusammengeführte Cloud-Daten konnten nicht gespeichert werden (${msg}).`
    );
  }

  return {
    hangar: hangarRes.merged,
    customMechs: customRes.merged,
    templates: templatesRes.merged,
    combatMechs: combatRes.merged,
    updatedAt: now,
    mergedFromCloud
  };
}
