import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Download,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  User as UserIcon,
  X
} from 'lucide-react';
import type { AuthUserSummary } from '../../services/userSync';
import { useI18n } from '../../i18n/I18nContext';

export interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUserSummary | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: number | null;
  syncError: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackupClick: () => void;
}

function formatSyncTimestamp(
  ts: number | null,
  lang: 'en' | 'de',
  tr: (en: string, de: string) => string
): string {
  if (!ts) return tr('Not synced yet', 'Noch nicht synchronisiert');
  try {
    return new Date(ts).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return tr('Just now', 'Gerade eben');
  }
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  user,
  syncStatus,
  lastSyncedAt,
  syncError,
  onSignInGoogle,
  onSignOut,
  onSyncNow,
  onExportBackup,
  onImportBackupClick
}) => {
  const { lang, tr } = useI18n();
  const [busyAction, setBusyAction] = useState<
    'signin' | 'signout' | 'sync' | null
  >(null);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setBusyAction('signin');
    setLocalError(null);
    try {
      await onSignInGoogle();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : tr('Google sign-in failed.', 'Google-Anmeldung konnte nicht durchgeführt werden.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualSync = async () => {
    setBusyAction('sync');
    setLocalError(null);
    try {
      await onSyncNow();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : tr('Sync failed.', 'Synchronisation fehlgeschlagen.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOutClick = async () => {
    setBusyAction('signout');
    setLocalError(null);
    try {
      await onSignOut();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : tr('Sign-out failed.', 'Abmeldung fehlgeschlagen.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const effectiveError = localError || syncError;
  const isSyncing = syncStatus === 'syncing' || busyAction === 'sync';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-cockpit-panel border border-cockpit-border w-full max-w-lg max-h-[92vh] sm:rounded-2xl rounded-t-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-cockpit-border flex items-center justify-between gap-3 bg-cockpit-bg/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-100 truncate">
                {tr('Account & Cloud Sync', 'Account & Cloud-Sync')}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {tr('Personal Hangar, Template & device sync', 'Persönlicher Hangar-, Template- & Geräte-Abgleich')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close', 'Schließen')}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-cockpit-card border border-cockpit-border flex items-center justify-center text-slate-300 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {effectiveError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/15 p-3.5 text-xs sm:text-sm text-red-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{effectiveError}</span>
            </div>
          )}

          {!user ? (
            /* LOGGED OUT VIEW */
            <div className="space-y-4">
              <div className="rounded-xl bg-cockpit-card border border-cockpit-border p-4 space-y-3">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
                  <Smartphone className="w-4 h-4" />
                  <span>{tr('Cross-Device Cloud Sync', 'Geräteübergreifende Cloud-Synchronisation')}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {tr(
                    'Sign in with Google to automatically sync your 35+ miniatures, Custom Mechs, force templates and matches between PC, Pixel 6 and Lenovo tablet via Firebase. Your opponent still needs no account for 1v1 rooms!',
                    'Mit Google anmelden, um deine 35+ Miniaturen, Custom Mechs, Aufstellungs-Templates und Gefechte automatisch zwischen PC, Pixel 6 und Lenovo Tablet über Firebase zu synchronisieren. Dein Kumpel braucht für 1v1-Räume weiterhin keinen Account!'
                  )}
                </p>
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[50px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg transition"
              >
                {busyAction === 'signin' ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>{tr('Signing in…', 'Anmeldung läuft…')}</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-5 h-5" />
                    <span>{tr('Sign in with Google', 'Mit Google anmelden')}</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            /* LOGGED IN VIEW */
            <div className="space-y-4">
              <div className="rounded-xl bg-cockpit-card border border-cockpit-border p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || tr('Profile picture', 'Profilbild')}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full border border-amber-400/50 object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                        <UserIcon className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-sm sm:text-base text-slate-100 truncate">
                        {user.displayName || 'MechCommander'}
                      </div>
                      {user.email && (
                        <div className="text-xs text-slate-400 truncate">
                          {user.email}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sync Status Badge */}
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${
                      isSyncing
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                        : syncStatus === 'synced'
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : syncStatus === 'error'
                        ? 'bg-red-500/15 border-red-400/40 text-red-300'
                        : 'bg-slate-700/60 border-cockpit-border text-slate-300'
                    }`}
                  >
                    {isSyncing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{tr('Syncing…', 'Synchronisiert…')}</span>
                      </>
                    ) : syncStatus === 'synced' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tr('Synced', 'Synchron')}</span>
                      </>
                    ) : syncStatus === 'error' ? (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{tr('Sync Error', 'Sync-Fehler')}</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{tr('Ready', 'Bereit')}</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="pt-2 border-t border-cockpit-border/70 flex items-center justify-between text-xs text-slate-400">
                  <span>{tr('Last cloud sync:', 'Letzter Cloud-Abgleich:')}</span>
                  <span className="font-mono text-slate-300">
                    {formatSyncTimestamp(lastSyncedAt, lang, tr)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busyAction !== null || isSyncing}
                  onClick={handleManualSync}
                  className="min-h-[46px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  <span>{tr('Sync Now', 'Jetzt synchronisieren')}</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleSignOutClick}
                  className="min-h-[46px] px-4 rounded-xl bg-cockpit-card hover:bg-red-500/15 border border-cockpit-border hover:border-red-500/40 text-slate-200 hover:text-red-200 font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  {busyAction === 'signout' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  <span>{tr('Sign Out', 'Abmelden')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Local JSON Backup & Restore Section */}
          <div className="pt-2 border-t border-cockpit-border space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {tr('Local Backup (Offline JSON)', 'Lokale Datensicherung (Offline JSON-Backup)')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onExportBackup}
                className="min-h-[46px] px-3.5 rounded-xl bg-cockpit-card hover:bg-slate-700/70 border border-cockpit-border text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>{tr('Export Backup', 'Backup exportieren')}</span>
              </button>

              <button
                type="button"
                onClick={onImportBackupClick}
                className="min-h-[46px] px-3.5 rounded-xl bg-cockpit-card hover:bg-slate-700/70 border border-cockpit-border text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Upload className="w-4 h-4 text-cyan-400" />
                <span>{tr('Restore Backup', 'Backup wiederherstellen')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
