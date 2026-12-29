import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Link2,
  LogIn,
  LogOut,
  QrCode,
  Radio,
  Save,
  Settings,
  Smartphone,
  Wifi,
  X
} from 'lucide-react';
import type { CombatMechState } from '../../types/combat';
import type {
  FirebaseConfigSettings,
  SharePayloadV1
} from '../../types/session';
import {
  buildShareUrl,
  generateQrDataUrl,
  isFirebaseConfigured,
  normalizeRoomCode,
  resolveFirebaseConfig
} from '../../services/share';
import { getFirebaseConfig, saveFirebaseConfig } from '../../services/db';
import { useI18n } from '../../i18n/I18nContext';

export interface ShareRoomModalProps {
  isOpen?: boolean;
  onClose: () => void;
  mechs: CombatMechState[];
  activeRoomCode?: string | null;
  localTeam?: 'A' | 'B' | 'BOTH';
  hideOpponentInternals?: boolean;
  teamAName?: string;
  teamBName?: string;
  onHostRoom?: (opts: {
    teamAName: string;
    teamBName: string;
    localTeam: 'A' | 'B' | 'BOTH';
    hideOpponentInternals: boolean;
    firebaseConfig?: FirebaseConfigSettings;
  }) => Promise<string | void>;
  onJoinRoom?: (
    roomCode: string,
    localTeam: 'A' | 'B' | 'BOTH',
    firebaseConfig?: FirebaseConfigSettings
  ) => Promise<void> | void;
  onLeaveRoom?: () => void;
  onChangeLocalTeam?: (team: 'A' | 'B' | 'BOTH') => void;
  onToggleHideOpponentInternals?: (hide: boolean) => void;
}

/**
 * Extracts Firebase config keys even if the user pastes a raw JS snippet
 * like `const firebaseConfig = { apiKey: "...", projectId: "..." };`
 */
function parsePastedFirebaseSnippet(raw: string): Partial<FirebaseConfigSettings> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = JSON.parse(trimmed) as Partial<FirebaseConfigSettings>;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Fallback regex parser for JS object literal snippet from Firebase Console
  }

  const pick = (key: string): string | undefined => {
    const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
    const match = trimmed.match(re);
    return match?.[1]?.trim();
  };

  const apiKey = pick('apiKey');
  const projectId = pick('projectId');
  const appId = pick('appId');
  if (!apiKey && !projectId && !appId) return null;

  return {
    apiKey,
    authDomain: pick('authDomain'),
    projectId,
    storageBucket: pick('storageBucket'),
    messagingSenderId: pick('messagingSenderId'),
    appId
  };
}

export const ShareRoomModal: React.FC<ShareRoomModalProps> = ({
  isOpen = true,
  onClose,
  mechs,
  activeRoomCode = null,
  localTeam = 'A',
  hideOpponentInternals = true,
  teamAName: initialTeamAName = 'Team Alpha',
  teamBName: initialTeamBName = 'Team Bravo',
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onChangeLocalTeam,
  onToggleHideOpponentInternals
}) => {
  const { tr } = useI18n();
  const [activeTab, setActiveTab] = useState<'instant' | 'live'>(
    activeRoomCode ? 'live' : 'instant'
  );

  // Instant Share state
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Live Room state
  const [teamAName, setTeamAName] = useState(initialTeamAName);
  const [teamBName, setTeamBName] = useState(initialTeamBName);
  const [selectedTeam, setSelectedTeam] = useState<'A' | 'B' | 'BOTH'>(
    localTeam
  );
  const [hideInternals, setHideInternals] = useState<boolean>(
    hideOpponentInternals
  );
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [hostedCode, setHostedCode] = useState<string | null>(activeRoomCode);
  const [roomQrDataUrl, setRoomQrDataUrl] = useState<string>('');
  const [liveStatusMsg, setLiveStatusMsg] = useState<{
    type: 'ok' | 'err' | 'info';
    en: string;
    de: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Firebase Config Form state
  const [fbSettingsOpen, setFbSettingsOpen] = useState(false);
  const [fbConfig, setFbConfig] = useState<FirebaseConfigSettings>({
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  });
  const [snippetInput, setSnippetInput] = useState('');
  const [fbConfigured, setFbConfigured] = useState<boolean>(() =>
    isFirebaseConfigured()
  );

  useEffect(() => {
    setHostedCode(activeRoomCode ?? null);
  }, [activeRoomCode]);

  useEffect(() => {
    if (!isOpen) return;
    getFirebaseConfig().then((saved) => {
      const resolved = saved ?? resolveFirebaseConfig();
      if (resolved) {
        setFbConfig({
          apiKey: resolved.apiKey || '',
          authDomain: resolved.authDomain || '',
          projectId: resolved.projectId || '',
          storageBucket: resolved.storageBucket || '',
          messagingSenderId: resolved.messagingSenderId || '',
          appId: resolved.appId || ''
        });
        setFbConfigured(true);
      } else {
        setFbConfigured(isFirebaseConfigured());
      }
    });
  }, [isOpen]);

  // Build SharePayloadV1 from current CombatMechState[]
  const shareUrl = useMemo(() => {
    if (!mechs || mechs.length === 0) return '';
    const payload: SharePayloadV1 = {
      v: 1,
      teamAName: teamAName.trim() || 'Team Alpha',
      teamBName: teamBName.trim() || 'Team Bravo',
      units: mechs.map((cm) => ({
        team: cm.team,
        mechId: cm.mech.id,
        gunnery: cm.pilot.gunnery,
        piloting: cm.pilot.piloting,
        pilotName: cm.pilot.name,
        customMech: cm.mech.isCustom ? cm.mech : undefined
      }))
    };
    return buildShareUrl(payload);
  }, [mechs, teamAName, teamBName]);

  useEffect(() => {
    if (!isOpen || !shareUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    generateQrDataUrl(shareUrl)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  // Generate QR code for active Live Room code
  useEffect(() => {
    if (!isOpen || !hostedCode) {
      setRoomQrDataUrl('');
      return;
    }
    const roomUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}#room=${hostedCode}`
        : hostedCode;
    let cancelled = false;
    generateQrDataUrl(roomUrl)
      .then((url) => {
        if (!cancelled) setRoomQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setRoomQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [hostedCode, isOpen]);

  if (!isOpen) return null;

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback prompt if clipboard permission blocked
      window.prompt(tr('Copy link:', 'Link kopieren:'), shareUrl);
    }
  };

  const handleParseSnippet = (text: string) => {
    setSnippetInput(text);
    const extracted = parsePastedFirebaseSnippet(text);
    if (extracted) {
      setFbConfig((prev) => ({
        apiKey: extracted.apiKey || prev.apiKey,
        authDomain:
          extracted.authDomain ||
          (extracted.projectId
            ? `${extracted.projectId}.firebaseapp.com`
            : prev.authDomain),
        projectId: extracted.projectId || prev.projectId,
        storageBucket: extracted.storageBucket || prev.storageBucket,
        messagingSenderId:
          extracted.messagingSenderId || prev.messagingSenderId,
        appId: extracted.appId || prev.appId
      }));
    }
  };

  const handleSaveFirebaseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbConfig.apiKey.trim() || !fbConfig.projectId.trim() || !fbConfig.appId.trim()) {
      setLiveStatusMsg({
        type: 'err',
        en: 'Please fill in at least apiKey, projectId, and appId.',
        de: 'Bitte mindestens apiKey, projectId und appId ausfüllen.'
      });
      return;
    }

    const normalized: FirebaseConfigSettings = {
      apiKey: fbConfig.apiKey.trim(),
      authDomain:
        fbConfig.authDomain.trim() ||
        `${fbConfig.projectId.trim()}.firebaseapp.com`,
      projectId: fbConfig.projectId.trim(),
      storageBucket: fbConfig.storageBucket?.trim() || undefined,
      messagingSenderId: fbConfig.messagingSenderId?.trim() || undefined,
      appId: fbConfig.appId.trim()
    };

    await saveFirebaseConfig(normalized);
    setFbConfig(normalized);
    setFbConfigured(true);
    setFbSettingsOpen(false);
    setLiveStatusMsg({
      type: 'ok',
      en: 'Firebase configuration saved locally! You can now host a Live Combat Room.',
      de: 'Firebase-Konfiguration lokal gespeichert! Du kannst jetzt einen Live-Gefechtsraum starten.'
    });
  };

  const handleClearFirebaseSettings = async () => {
    await saveFirebaseConfig(null);
    setFbConfig({
      apiKey: '',
      authDomain: '',
      projectId: '',
      storageBucket: '',
      messagingSenderId: '',
      appId: ''
    });
    setSnippetInput('');
    setFbConfigured(isFirebaseConfigured(null));
    setLiveStatusMsg({
      type: 'info',
      en: 'Local Firebase configuration removed.',
      de: 'Lokale Firebase-Konfiguration entfernt.'
    });
  };

  const handleStartHostRoom = async () => {
    if (!fbConfigured) {
      setFbSettingsOpen(true);
      setLiveStatusMsg({
        type: 'info',
        en: 'Please enter your free Firebase Web configuration below first (or use Tab 1: Instant QR / Link Share without a backend).',
        de: 'Bitte hinterlege zuerst unten deine kostenlose Firebase Web-Konfiguration (oder nutze Tab 1: Sofort-Share per QR-Code ohne Backend).'
      });
      return;
    }

    if (mechs.length === 0) {
      setLiveStatusMsg({
        type: 'err',
        en: 'Add at least one BattleMech to combat before hosting a room.',
        de: 'Füge zuerst mindestens einen BattleMech zum Gefecht hinzu, bevor du einen Raum hostest.'
      });
      return;
    }

    setIsBusy(true);
    setLiveStatusMsg(null);
    try {
      const activeCfg = isFirebaseConfigured(fbConfig) ? fbConfig : undefined;
      const result = await onHostRoom?.({
        teamAName: teamAName.trim() || 'Team Alpha',
        teamBName: teamBName.trim() || 'Team Bravo',
        localTeam: selectedTeam,
        hideOpponentInternals: hideInternals,
        firebaseConfig: activeCfg
      });
      if (typeof result === 'string' && result) {
        setHostedCode(result);
        setLiveStatusMsg({
          type: 'ok',
          en: `Live Room ${result} active! Your opponent can now join on their iPad / Android.`,
          de: `Live-Raum ${result} aktiv! Dein Mitspieler kann auf seinem iPad / Android beitreten.`
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : null;
      setLiveStatusMsg({
        type: 'err',
        en: msg || 'Failed to start room.',
        de: msg || 'Raum konnte nicht gestartet werden.'
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleJoinExistingRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(joinCodeInput);
    if (!code || code.length < 4) {
      setLiveStatusMsg({
        type: 'err',
        en: 'Please enter a valid 6-character room code (e.g. BT-4829).',
        de: 'Bitte gib einen gültigen 6-stelligen Raumcode ein (z. B. BT-4829).'
      });
      return;
    }

    if (!fbConfigured) {
      setFbSettingsOpen(true);
      setLiveStatusMsg({
        type: 'info',
        en: 'Joining requires the same Firebase project configuration as the host device.',
        de: 'Zum Beitreten wird dieselbe Firebase-Projektkonfiguration wie auf dem Host-Gerät benötigt.'
      });
      return;
    }

    setIsBusy(true);
    setLiveStatusMsg(null);
    try {
      const activeCfg = isFirebaseConfigured(fbConfig) ? fbConfig : undefined;
      await onJoinRoom?.(code, selectedTeam, activeCfg);
      setHostedCode(code);
      setLiveStatusMsg({
        type: 'ok',
        en: `Connected to Live Room ${code}!`,
        de: `Mit Live-Raum ${code} verbunden!`
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : null;
      setLiveStatusMsg({
        type: 'err',
        en: msg || 'Failed to join room.',
        de: msg || 'Beitritt zum Raum fehlgeschlagen.'
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-cockpit-panel border border-cockpit-border w-full max-w-2xl max-h-[92vh] sm:rounded-2xl rounded-t-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-cockpit-border flex items-center justify-between gap-3 bg-cockpit-bg/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                {tr(
                  'Share Match (Android <-> iPad)',
                  'Android ↔ iPad Gefecht Teilen'
                )}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  'Transfer Lances & Stars via QR code or synchronize combat in real time',
                  'Lanzen per QR-Code übergeben oder in Echtzeit synchronisieren'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close', 'Schließen')}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-cockpit-card border border-cockpit-border flex items-center justify-center text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two Main Tabs */}
        <div className="grid grid-cols-2 border-b border-cockpit-border bg-cockpit-bg/40 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('instant')}
            className={`min-h-[46px] px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'instant'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-cockpit-card'
            }`}
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>{tr('Instant QR / Link Share', 'Sofort-Share (QR & Link)')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('live')}
            className={`min-h-[46px] px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'live'
                ? 'bg-cyan-400 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-cockpit-card'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span>{tr('Live Combat Room (Firebase)', 'Live-Gefechtsraum')}</span>
            {hostedCode && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            )}
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {activeTab === 'instant' ? (
            /* TAB 1: INSTANT QR & LINK SHARE */
            <div className="space-y-4">
              <div className="rounded-xl bg-cockpit-card/70 border border-cockpit-border p-3.5 text-xs sm:text-sm text-slate-300">
                <strong className="text-amber-400">
                  {tr(
                    'Works instantly with zero server & no sign-in:',
                    'Funktioniert sofort ohne Server & ohne Anmeldung:'
                  )}
                </strong>{' '}
                {tr(
                  'Your opponent simply scans the QR code with their iPad or phone camera to receive both forces including pilot skills and custom mechs!',
                  'Dein Kumpel scannt einfach den QR-Code mit seiner iPad- oder Smartphone-Kamera und erhält sofort beide Lanzen inklusive Pilotenwerten und Custom-Mechs!'
                )}
              </div>

              {mechs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-cockpit-border p-8 text-center text-slate-400 text-sm">
                  {tr(
                    'No BattleMechs are currently loaded into combat. Load a matchup first or select mechs from the Mech Browser.',
                    'Aktuell befinden sich noch keine BattleMechs im Gefecht. Lade zuerst ein Matchup oder wähle Mechs im Browser aus.'
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div className="bg-cockpit-bg border-2 border-amber-500/40 rounded-2xl p-4 shadow-xl">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={tr('Match Share QR Code', 'Gefechts-QR-Code')}
                        className="w-60 h-60 sm:w-64 sm:h-64 rounded-lg"
                      />
                    ) : (
                      <div className="w-60 h-60 flex items-center justify-center text-slate-500 text-sm">
                        {tr('Generating QR code...', 'Generiere QR-Code...')}
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-slate-400 text-center">
                    {tr('Contains', 'Enthält')}{' '}
                    <span className="text-amber-300 font-bold">
                      {mechs.filter((m) => m.team === 'A').length}× Team A
                    </span>{' '}
                    &{' '}
                    <span className="text-cyan-300 font-bold">
                      {mechs.filter((m) => m.team === 'B').length}× Team B
                    </span>{' '}
                    {tr('compressed in link', 'komprimiert im Link')}
                  </div>

                  <div className="w-full flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-h-[46px] px-3.5 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs text-slate-300 font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleCopyShareLink}
                      className="min-h-[46px] px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center justify-center gap-2 shrink-0 transition-colors"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>{tr('Link Copied!', 'Link kopiert!')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>{tr('Copy Link', 'Link kopieren')}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {typeof navigator !== 'undefined' &&
                    typeof navigator.share === 'function' && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator
                            .share({
                              title: tr(
                                'MekCommand 1v1 Match',
                                'MekCommand 1v1 Gefecht'
                              ),
                              text: `${teamAName} vs. ${teamBName}`,
                              url: shareUrl
                            })
                            .catch(() => {});
                        }}
                        className="w-full min-h-[46px] rounded-lg bg-cockpit-card hover:bg-slate-700/60 border border-cockpit-border text-slate-200 font-semibold flex items-center justify-center gap-2 text-sm"
                      >
                        <Link2 className="w-4 h-4 text-cyan-400" />
                        <span>
                          {tr(
                            'Send via System Share (AirDrop / WhatsApp / Signal)',
                            'Über System-Menü senden (AirDrop / WhatsApp / Signal)'
                          )}
                        </span>
                      </button>
                    )}
                </div>
              )}
            </div>
          ) : (
            /* TAB 2: FIREBASE LIVE ROOM */
            <div className="space-y-4">
              {/* Status Banner */}
              {liveStatusMsg && (
                <div
                  className={`rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5 ${
                    liveStatusMsg.type === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                      : liveStatusMsg.type === 'err'
                      ? 'bg-red-500/15 border-red-500/40 text-red-200'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{tr(liveStatusMsg.en, liveStatusMsg.de)}</span>
                </div>
              )}

              {/* Local Team Selector & Fog-of-War Toggle */}
              <div className="bg-cockpit-card border border-cockpit-border rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                    {tr(
                      'Which team do you control on this device?',
                      'Welches Team steuerst du auf diesem Gerät?'
                    )}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['A', tr('Team Alpha (A)', 'Team Alpha (A)')],
                        ['B', tr('Team Bravo (B)', 'Team Bravo (B)')],
                        ['BOTH', tr('Both (Game Master)', 'Beide (Spielleiter)')]
                      ] as const
                    ).map(([tVal, tLabel]) => (
                      <button
                        key={tVal}
                        type="button"
                        onClick={() => {
                          setSelectedTeam(tVal);
                          onChangeLocalTeam?.(tVal);
                        }}
                        className={`min-h-[44px] px-2 rounded-lg text-xs font-bold border transition-colors ${
                          selectedTeam === tVal
                            ? tVal === 'A'
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : tVal === 'B'
                              ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                              : 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-cockpit-bg text-slate-300 border-cockpit-border'
                        }`}
                      >
                        {tLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = !hideInternals;
                    setHideInternals(next);
                    onToggleHideOpponentInternals?.(next);
                  }}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center justify-between transition-colors ${
                    hideInternals
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                      : 'bg-cockpit-bg border-cockpit-border text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {hideInternals ? (
                      <EyeOff className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <Eye className="w-4 h-4 text-slate-400" />
                    )}
                    <span>
                      {tr(
                        'Hide Opponent Internals (unrevealed crits & ammo)',
                        'Gegner-Interna verbergen (unentdeckte Crits & Munition)'
                      )}
                    </span>
                  </span>
                  <span className="text-xs font-bold uppercase">
                    {hideInternals ? tr('Active', 'Aktiv') : tr('Visible', 'Offen')}
                  </span>
                </button>
              </div>

              {/* Active Room Display OR Host/Join Controls */}
              {hostedCode ? (
                <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 flex flex-col items-center gap-3 text-center">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold uppercase tracking-wider">
                    <Wifi className="w-4 h-4 animate-pulse" />
                    <span>
                      {tr('Live Synchronization Active', 'Live-Synchronisation aktiv')}
                    </span>
                  </div>

                  <div className="text-3xl font-black tracking-widest text-slate-100 bg-cockpit-bg border border-emerald-400/50 px-6 py-2.5 rounded-xl font-mono">
                    {hostedCode}
                  </div>

                  {roomQrDataUrl && (
                    <img
                      src={roomQrDataUrl}
                      alt={tr(`Room ${hostedCode}`, `Raum ${hostedCode}`)}
                      className="w-44 h-44 rounded-xl border border-cockpit-border"
                    />
                  )}

                  <p className="text-xs text-slate-300 max-w-sm">
                    {tr(
                      'Enter this 6-character code on the second device (iPad / Android) under "Join Room". Every hit is synced live!',
                      'Gib diesen 6-stelligen Code auf dem zweiten Gerät (iPad / Android) unter „Raum beitreten“ ein. Jeder Treffer wird sofort live übertragen!'
                    )}
                  </p>

                  {onLeaveRoom && (
                    <button
                      type="button"
                      onClick={() => {
                        onLeaveRoom();
                        setHostedCode(null);
                      }}
                      className="min-h-[44px] px-4 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{tr('Leave Live Room', 'Live-Raum trennen')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Host New Room */}
                  <div className="bg-cockpit-card border border-cockpit-border rounded-xl p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-bold text-amber-400 uppercase tracking-wider">
                        {tr('Host Room', 'Neuen Raum hosten')}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {tr(
                          `Starts a real-time room with the current ${mechs.length} combat mechs.`,
                          `Startet einen Echtzeit-Raum mit den aktuellen ${mechs.length} Gefechts-Mechs.`
                        )}
                      </p>
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={teamAName}
                          onChange={(e) => setTeamAName(e.target.value)}
                          placeholder={tr('Team A Name', 'Name Team A')}
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs text-slate-100"
                        />
                        <input
                          type="text"
                          value={teamBName}
                          onChange={(e) => setTeamBName(e.target.value)}
                          placeholder={tr('Team B Name', 'Name Team B')}
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs text-slate-100"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleStartHostRoom}
                      className="w-full min-h-[46px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <Radio className="w-4 h-4" />
                      <span>{tr('Host Room', 'Live-Raum erstellen')}</span>
                    </button>
                  </div>

                  {/* Join Existing Room */}
                  <form
                    onSubmit={handleJoinExistingRoom}
                    className="bg-cockpit-card border border-cockpit-border rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-bold text-cyan-400 uppercase tracking-wider">
                        {tr('Join Room', 'Bestehendem Raum beitreten')}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {tr('Enter the 6-character code from the host device (e.g.', 'Gib den 6-stelligen Code vom Host-Gerät ein (z. B.')}{' '}
                        <code className="text-cyan-300">BT-4829</code>).
                      </p>
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) =>
                          setJoinCodeInput(e.target.value.toUpperCase())
                        }
                        placeholder="BT-4829"
                        maxLength={10}
                        className="w-full min-h-[48px] px-3 rounded-lg bg-cockpit-bg border border-cyan-500/40 text-center font-mono text-lg font-bold tracking-widest text-cyan-300 placeholder-slate-600 focus:outline-none focus:border-cyan-400"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isBusy || !joinCodeInput.trim()}
                      className="w-full min-h-[46px] rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>{tr('Join Room', 'Raum beitreten')}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Collapsible "Firebase Setup" Form */}
              <div className="border border-cockpit-border rounded-xl overflow-hidden bg-cockpit-bg/60">
                <button
                  type="button"
                  onClick={() => setFbSettingsOpen((v) => !v)}
                  className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between text-left hover:bg-cockpit-card/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-amber-400" />
                    <span className="text-sm font-bold text-slate-200">
                      {tr(
                        'Configure Firebase (free real-time sync backend)',
                        'Firebase einrichten (kostenloses Echtzeit-Sync Backend)'
                      )}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                        fbConfigured
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {fbConfigured
                        ? tr('Configured', 'Konfiguriert')
                        : tr('Optional', 'Optional')}
                    </span>
                  </div>
                  {fbSettingsOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {fbSettingsOpen && (
                  <form
                    onSubmit={handleSaveFirebaseSettings}
                    className="p-4 border-t border-cockpit-border space-y-3"
                  >
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {tr(
                        'Create a free Firebase project with ',
                        'Erstelle kostenlos ein Firebase-Projekt mit '
                      )}
                      <strong className="text-slate-200">
                        Cloud Firestore
                      </strong>
                      {tr(
                        ' and paste your Web Config JSON (or the ',
                        ' und füge hier dein Web-Config-JSON (oder das '
                      )}
                      <code>firebaseConfig</code>
                      {tr(
                        ' snippet from the Firebase Console) here. Credentials are stored locally on this device only.',
                        '-Snippet aus der Firebase Konsole) ein. Die Daten werden ausschließlich lokal auf diesem Gerät gespeichert.'
                      )}
                    </p>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-amber-400 mb-1">
                        {tr(
                          'Quick Paste (JSON or JS Snippet from Firebase)',
                          'Schnell-Einfügen (JSON oder JS-Snippet aus Firebase)'
                        )}
                      </label>
                      <textarea
                        rows={3}
                        value={snippetInput}
                        onChange={(e) => handleParseSnippet(e.target.value)}
                        placeholder='{"apiKey": "AIza...", "authDomain": "...", "projectId": "...", "appId": "..."}'
                        className="w-full p-2.5 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          apiKey *
                        </label>
                        <input
                          type="text"
                          required
                          value={fbConfig.apiKey}
                          onChange={(e) =>
                            setFbConfig({ ...fbConfig, apiKey: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          projectId *
                        </label>
                        <input
                          type="text"
                          required
                          value={fbConfig.projectId}
                          onChange={(e) =>
                            setFbConfig({
                              ...fbConfig,
                              projectId: e.target.value
                            })
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          authDomain
                        </label>
                        <input
                          type="text"
                          value={fbConfig.authDomain}
                          onChange={(e) =>
                            setFbConfig({
                              ...fbConfig,
                              authDomain: e.target.value
                            })
                          }
                          placeholder={tr(
                            'project.firebaseapp.com',
                            'projekt.firebaseapp.com'
                          )}
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          appId *
                        </label>
                        <input
                          type="text"
                          required
                          value={fbConfig.appId}
                          onChange={(e) =>
                            setFbConfig({ ...fbConfig, appId: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleClearFirebaseSettings}
                        className="min-h-[44px] px-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold"
                      >
                        {tr('Reset', 'Zurücksetzen')}
                      </button>

                      <button
                        type="submit"
                        className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2"
                      >
                        <Save className="w-4 h-4" />
                        <span>{tr('Save Locally', 'Lokal speichern')}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ShareRoomModal;
