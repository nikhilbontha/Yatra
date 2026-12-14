'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  clearScrollPosition,
  useContainerScrollRestoration,
} from '@/lib/scroll-restoration';
import { Trip } from '@/types/trip';
import { computeRealStorageBreakdown, formatStorageBytes } from '@/lib/sync-storage-metrics';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Cloud,
  Database,
  Download,
  Edit2,
  Globe,
  HardDrive,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Mail,
  MonitorSmartphone,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { pushLocalProfileToServer } from '@/lib/local-sync';
import {
  getActiveQuestionnaireSync,
  getCurrentSessionUser,
  signOutUser,
} from '@/lib/auth';
import { scopeStorageKey } from '@/lib/user-isolation';
import { getDriveConnectionStatus, DriveConnectionStatus } from '@/lib/gdrive-vault';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getNotificationDeliveryCapabilities,
  loadNotificationPreferences,
  NotificationPreferences,
  requestBrowserNotificationPermission,
  saveNotificationPreferences,
} from '@/lib/notifications';
import { subscribeSyncProgress, SyncProgressEvent } from '@/lib/sync';
import {
  AccountSecuritySubScreen,
  BackupsSubScreen,
  ExportDataSubScreen,
  HelpAndAboutSubScreen,
  PersonalInfoSubScreen,
  PrivacyConsentSubScreen,
  TravelPreferencesSubScreen,
} from './ProfileSubScreens';
import {
  AppSettingsSubScreen,
  ConnectedDevicesSubScreen,
  SupportWorkflowSection,
} from './ProfileExtendedSubScreens';
import {
  LANGUAGE_OPTIONS,
  SupportedLanguage,
  getSavedLanguage,
  setSavedLanguage,
} from '@/lib/i18n';
import { useTranslation } from '@/lib/use-translation';
import { TravelQuestionnaireView } from '@/components/views/TravelQuestionnaireView';
import { DriveStorageDashboard } from '@/components/views/DriveStorageDashboard';
import { TRAVEL_QUESTIONNAIRE_SECTIONS } from '@/data/travel-questionnaire';

export type ProfileSubScreenId =
  | 'home'
  | 'personal'
  | 'preferences'
  | 'account'
  | 'privacy'
  | 'devices'
  | 'cloud'
  | 'backups'
  | 'export'
  | 'sync'
  | 'settings'
  | 'notifications'
  | 'help'
  | 'about';

type ActiveSubScreen = ProfileSubScreenId;

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: ProfileSubScreenId;
  trip?: Trip;
  cloudUser?: any;
  isCloudConnected?: boolean;
  syncStatus?: 'signed_out' | 'syncing' | 'synced' | 'offline' | 'failed';
  lastSyncedAt?: string | null;
  onSync?: () => void;
  onExportBackup?: () => void;
  onRestoreBackup?: (file: File) => void;
  onSelectTrip?: (tripId: string) => void;
  onSignOut?: () => void | Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  initialSection,
  trip,
  cloudUser,
  isCloudConnected = false,
  syncStatus,
  lastSyncedAt,
  onSync,
  onExportBackup,
  onRestoreBackup,
  onSelectTrip,
  onSignOut,
}) => {
  const v2Session = getCurrentSessionUser();
  const activeUserId = v2Session?.userId || cloudUser?.id;
  const { t } = useTranslation(activeUserId);

  const [activeScreen, setActiveScreen] = useState<ActiveSubScreen>(initialSection || 'home');
  const [userName, setUserName] = useState<string>(
    v2Session?.name || cloudUser?.user_metadata?.full_name || 'NIKDHARA Pilgrim'
  );
  const [userBio, setUserBio] = useState<string>('Pilgrim • Traveller • Creator');
  const [userEmail, setUserEmail] = useState<string>(
    v2Session?.email || cloudUser?.email || 'Not signed in'
  );
  const [userAvatar, setUserAvatar] = useState<string>('/images/flow/user-avatar-hq.jpg');

  const [offlineAccess, setOfflineAccess] = useState<boolean>(true);
  const [autoSync, setAutoSync] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('yatra_auto_sync');
      return saved !== null ? saved === 'true' : true;
    }
    return true;
  });
  const [autoSyncWifi, setAutoSyncWifi] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('yatra_wifi_only_sync');
      return saved !== null ? saved === 'true' : true;
    }
    return true;
  });
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFS);
  const [notifCaps, setNotifCaps] = useState(() => getNotificationDeliveryCapabilities());
  const [driveStatus, setDriveStatus] = useState<DriveConnectionStatus | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState<boolean>(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSyncingStorage, setIsSyncingStorage] = useState<boolean>(false);
  const [liveSyncProgress, setLiveSyncProgress] = useState<SyncProgressEvent>({ phase: 'idle', detail: 'Idle' });
  const [showQuestionnaireModal, setShowQuestionnaireModal] = useState<boolean>(false);

  useEffect(() => {
    return subscribeSyncProgress((evt) => setLiveSyncProgress(evt));
  }, []);

  const [storageInfo, setStorageInfo] = useState<{
    usedFormatted: string;
    quotaFormatted: string;
    percentage: number;
  }>({
    usedFormatted: 'Calculating...',
    quotaFormatted: '5 GB',
    percentage: 1,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useContainerScrollRestoration(scrollContainerRef, `profile:${activeScreen}`, {
    enabled: isOpen,
    clearPrefixOnClose: 'profile:',
  });

  const openSubScreen = (sub: ActiveSubScreen) => {
    if (sub !== 'home') {
      clearScrollPosition(`profile:${sub}`);
    }
    setActiveScreen(sub);
  };

  useEffect(() => {
    const loadProfileFromStorage = () => {
      if (typeof window !== 'undefined') {
        const storedName = localStorage.getItem('yatra_user_name');
        const storedBio = localStorage.getItem('yatra_user_bio');
        const storedEmail = localStorage.getItem('yatra_user_email');
        const storedAvatar = localStorage.getItem('yatra_user_avatar');
        const storedOffline = localStorage.getItem('yatra_offline_access');
        const currentSess = getCurrentSessionUser();
        setUserName(
          storedName ||
            currentSess?.name ||
            cloudUser?.user_metadata?.full_name ||
            'NIKDHARA Pilgrim'
        );
        if (storedBio) setUserBio(storedBio);
        setUserEmail(storedEmail || currentSess?.email || cloudUser?.email || 'Not signed in');
        setUserAvatar(storedAvatar || '/images/flow/user-avatar-hq.jpg');
        if (storedOffline !== null) setOfflineAccess(storedOffline === 'true');
        setLanguage(getSavedLanguage(activeUserId));
        setNotifPrefs(loadNotificationPreferences(activeUserId));
        setNotifCaps(getNotificationDeliveryCapabilities());
      }
    };
    loadProfileFromStorage();
    window.addEventListener('yatra_profile_updated', loadProfileFromStorage);
    window.addEventListener('yatra_avatar_updated', loadProfileFromStorage);
    return () => {
      window.removeEventListener('yatra_profile_updated', loadProfileFromStorage);
      window.removeEventListener('yatra_avatar_updated', loadProfileFromStorage);
    };
  }, [cloudUser, activeUserId]);

  const calculateRealStorage = async () => {
    try {
      const breakdown = await computeRealStorageBreakdown();
      const usedBytes = breakdown.totalLocalBytes;
      const quotaBytes = breakdown.deviceQuotaBytes;
      const percent =
        quotaBytes && quotaBytes > 0
          ? Math.min(100, Math.max(1, Math.round((usedBytes / quotaBytes) * 100)))
          : 0;
      setStorageInfo({
        usedFormatted: formatStorageBytes(usedBytes),
        quotaFormatted: quotaBytes ? formatStorageBytes(quotaBytes) : '',
        percentage: percent,
      });
    } catch {
      setStorageInfo({
        usedFormatted: '0 B',
        quotaFormatted: '',
        percentage: 0,
      });
    }
  };

  const handleClose = () => {
    setActiveScreen('home');
    setShowSignOutConfirm(false);
    setShowQuestionnaireModal(false);
    onClose();
  };

  useEffect(() => {
    if (isOpen) {
      setActiveScreen(initialSection || 'home');
      calculateRealStorage();
      getDriveConnectionStatus().then(setDriveStatus).catch(() => {});
    } else {
      setActiveScreen('home');
      setShowSignOutConfirm(false);
      setShowQuestionnaireModal(false);
    }
  }, [isOpen, initialSection]);

  if (!isOpen) return null;

  const questionnaire = getActiveQuestionnaireSync(activeUserId);
  const completedStepsCount = questionnaire?.completedSteps?.length || 0;
  const totalQuestionnaireSteps = TRAVEL_QUESTIONNAIRE_SECTIONS.length;
  const isQuestionnaireDone = completedStepsCount >= totalQuestionnaireSteps;

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 2800);
  };

  const handleRemoveAvatar = () => {
    const defaultAvatar = '/images/flow/user-avatar-hq.jpg';
    setUserAvatar(defaultAvatar);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('yatra_user_avatar');
      window.dispatchEvent(new Event('yatra_avatar_updated'));
    }
    pushLocalProfileToServer({ userAvatar: '' }).catch(() => {});
    showToast('Profile photo reset to default');
  };

  const isEmailVerified = Boolean(cloudUser?.email_confirmed_at || cloudUser?.confirmed_at);
  const hasCustomAvatar = userAvatar !== '/images/flow/user-avatar-hq.jpg';

  const handleToggleOffline = () => {
    const nextVal = !offlineAccess;
    setOfflineAccess(nextVal);
    if (typeof window !== 'undefined') {
      localStorage.setItem('yatra_offline_access', String(nextVal));
    }
    pushLocalProfileToServer({ offlineAccess: nextVal }).catch(() => {});
    showToast(nextVal ? 'Offline caching enabled' : 'Offline caching paused');
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image size should be under 5MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        setUserAvatar(dataUrl);
        if (typeof window !== 'undefined') {
          localStorage.setItem('yatra_user_avatar', dataUrl);
          window.dispatchEvent(new Event('yatra_avatar_updated'));
        }
        pushLocalProfileToServer({ userAvatar: dataUrl }).catch(() => {});
        showToast('Profile photo updated!');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualSyncAndRefresh = async () => {
    setIsSyncingStorage(true);
    if (typeof window !== 'undefined') {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      localStorage.setItem('yatra_last_cloud_sync_formatted', `Today, ${timeStr}`);
    }
    if (onSync) onSync();
    await calculateRealStorage();
    setIsSyncingStorage(false);
    showToast('Storage & sync refreshed!');
  };

  const formattedSyncTime = () => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('yatra_last_cloud_sync_formatted');
      if (saved) return saved;
    }
    if (!lastSyncedAt) return 'Ready to sync';
    try {
      const d = new Date(lastSyncedAt);
      return `Today, ${d.toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })}`;
    } catch {
      return 'Recently synced';
    }
  };

  const currentLangObj =
    LANGUAGE_OPTIONS.find((l) => l.code === language) || LANGUAGE_OPTIONS[0];

  const rowCls =
    'w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#FAF6ED]/80 transition-colors cursor-pointer text-left';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/55 backdrop-blur-xs">
      <input
        type="file"
        ref={fileInputRef}
        accept=".json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && onRestoreBackup) {
            onRestoreBackup(file);
            showToast('Backup restored successfully!');
          }
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        type="file"
        ref={avatarInputRef}
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />

      <div className="relative w-full max-w-[430px] max-h-[92vh] bg-[#FAF5EA] rounded-[28px] shadow-2xl border border-[#d4a359]/60 overflow-hidden flex flex-col">
        {/* Toast Banner */}
        {statusMessage && (
          <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[80] bg-[#0B3528] text-white text-xs font-bold px-4 py-2 rounded-full shadow-xl border border-[#d4a359]/50">
            {statusMessage}
          </div>
        )}

        {/* Top Scenic Himalayan Header */}
        <div className="relative h-28 sm:h-32 shrink-0 overflow-hidden bg-[#0B3528]">
          <img
            src="/images/flow/my-trips-hero-hq.jpg"
            alt="NIKDHARA Mountain Sunrise"
            className="w-full h-full object-cover object-center opacity-80"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,53,40,0.2) 0%, rgba(250,245,234,0.3) 65%, rgba(250,245,234,0.98) 100%)',
            }}
          />

          {/* Top-left Back / Close Button */}
          <button
            type="button"
            onClick={() => (activeScreen === 'home' ? handleClose() : setActiveScreen('home'))}
            aria-label={activeScreen === 'home' ? 'Close Profile' : 'Back to Profile Home'}
            className="absolute top-3 left-3 z-20 w-8 h-8 rounded-full bg-[#0B3528]/85 hover:bg-[#0B3528] text-white flex items-center justify-center shadow-md cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          {/* Top-right Close Button */}
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-white/85 hover:bg-white text-[#0B3528] flex items-center justify-center shadow-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Overlapping Avatar + Username + Verified */}
        <div className="relative z-20 -mt-12 flex flex-col items-center px-4 pb-2 shrink-0">
          <div className="relative">
            <div className="w-20 h-20 rounded-full overflow-hidden border-[3px] border-white shadow-lg bg-[#0B3528]">
              <img src={userAvatar} alt={userName} className="w-full h-full object-cover" />
            </div>
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              title="Change Profile Photo"
              aria-label="Change Profile Photo"
              className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#167946] hover:bg-[#0B3528] text-white border-2 border-white flex items-center justify-center shadow-md cursor-pointer"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 mt-1.5">
            <h2 className="text-lg font-black text-[#0B3528] font-serif leading-tight">
              {userName}
            </h2>
            {isEmailVerified && (
              <span
                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#167946] text-white"
                title="Verified Account"
                aria-label="Verified Account"
              >
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            )}
          </div>
          <p className="text-[11px] font-semibold text-[#556960]">{userBio}</p>
        </div>

        {/* Scrollable Content */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-3">
          {activeScreen === 'home' ? (
            <>
              {/* Active Trip Summary Pill */}
              <button
                type="button"
                onClick={() => {
                  if (trip?.id && onSelectTrip) {
                    onSelectTrip(trip.id);
                    onClose();
                  }
                }}
                className="w-full rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-2xs hover:border-[#d4a359] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/images/flow/clean_stat_icon_temple.png"
                    alt=""
                    className="w-8 h-8 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#0B3528] font-serif truncate">
                      {trip?.id ? trip.title : 'No Active Trip Yet'}
                    </p>
                    <p className="text-[10.5px] font-medium text-[#556960]">
                      {trip?.id && trip.startDate && trip.endDate
                        ? `${trip.startDate} – ${trip.endDate}`
                        : 'Create your first trip in My Trips'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
              </button>

              {/* SECTION 1: MY TRAVEL PROFILE */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-1">
                  <span className="w-1 h-3.5 rounded-full bg-[#0B3528]" />
                  <h3 className="text-[10.5px] font-black tracking-wider text-[#0F5B44] uppercase">
                    {t('myTravelProfile')}
                  </h3>
                </div>
                <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] divide-y divide-[#e2d5bd]/60 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => openSubScreen('personal')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <User className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('personalInfo')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuestionnaireModal(true)}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <ClipboardList className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('questionnaire')}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E2F5EA] text-[#167946]">
                        {isQuestionnaireDone
                          ? '✓ Completed'
                          : `${completedStepsCount}/${totalQuestionnaireSteps} Steps`}
                      </span>
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('preferences')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <SlidersHorizontal className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('travelPreferences')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                </div>
              </div>

              {/* SECTION 2: ACCOUNT & SECURITY */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-1">
                  <span className="w-1 h-3.5 rounded-full bg-[#0B3528]" />
                  <h3 className="text-[10.5px] font-black tracking-wider text-[#0F5B44] uppercase">
                    {t('accountSecurity')}
                  </h3>
                </div>
                <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] divide-y divide-[#e2d5bd]/60 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => openSubScreen('account')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <ShieldCheck className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('accountLogin')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('privacy')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Lock className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('privacySecurity')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('devices')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <MonitorSmartphone className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('connectedDevices')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                </div>
              </div>

              {/* SECTION 3: CLOUD & DATA MANAGEMENT */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-1">
                  <span className="w-1 h-3.5 rounded-full bg-[#0B3528]" />
                  <h3 className="text-[10.5px] font-black tracking-wider text-[#0F5B44] uppercase">
                    {t('cloudDataManagement')}
                  </h3>
                </div>
                <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] divide-y divide-[#e2d5bd]/60 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => openSubScreen('cloud')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Cloud className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('driveVault')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('backups')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Database className="w-4 h-4 text-[#0F5B44]" />
                      <span>Backups &amp; Restore</span>
                      <span className="sr-only">Restore Data</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('export')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Download className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('exportData')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('sync')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <RefreshCw className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('syncSettings')}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E2F5EA] text-[#167946]">
                        {autoSyncWifi ? 'Auto Sync (Wi-Fi Only)' : 'Manual / Any Network'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    </span>
                  </button>
                  <div className={rowCls} onClick={handleToggleOffline}>
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <WifiOff className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('offlineAccess')}</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={offlineAccess}
                      aria-label="Toggle Offline Access"
                      className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                        offlineAccess ? 'bg-[#0B3528]' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                          offlineAccess ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* SECTION 4: APP PREFERENCES */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-1">
                  <span className="w-1 h-3.5 rounded-full bg-[#0B3528]" />
                  <h3 className="text-[10.5px] font-black tracking-wider text-[#0F5B44] uppercase">
                    {t('appPreferences')}
                  </h3>
                </div>
                <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] divide-y divide-[#e2d5bd]/60 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => openSubScreen('settings')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Settings className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('settings')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSubScreen('notifications')}
                    className={rowCls}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Bell className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('notificationPrefs')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  </button>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                      <Globe className="w-4 h-4 text-[#0F5B44]" />
                      <span>{t('languageRegion')}</span>
                    </span>
                    <div className="relative flex items-center">
                      <select
                        id="profile-language-select"
                        name="profileLanguage"
                        value={language}
                        onChange={(e) => {
                          const next = e.target.value as SupportedLanguage;
                          setLanguage(next);
                          setSavedLanguage(next, activeUserId);
                          showToast(
                            `Language set to ${
                              LANGUAGE_OPTIONS.find((l) => l.code === next)?.englishName || next
                            }`
                          );
                        }}
                        aria-label="Language and Region"
                        className="appearance-none bg-transparent pr-5 text-[11px] font-bold text-[#4b6057] focus:outline-none cursor-pointer"
                      >
                        {LANGUAGE_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.englishName} ({opt.nativeName})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-gray-400 pointer-events-none -ml-4" />
                    </div>
                  </div>
                </div>
              </div>

              {/* STORAGE & SYNC STATUS CARD */}
              <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-3.5 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-black text-[#0B3528]">
                    <HardDrive className="w-4 h-4 text-[#0F5B44]" />
                    <span>{t('storageSyncStatus')}</span>
                  </span>
                  {(() => {
                    const effectiveSyncing =
                      isSyncingStorage ||
                      syncStatus === 'syncing' ||
                      liveSyncProgress.phase === 'checking_auth' ||
                      liveSyncProgress.phase === 'uploading' ||
                      liveSyncProgress.phase === 'downloading' ||
                      liveSyncProgress.phase === 'reconciling' ||
                      liveSyncProgress.phase === 'verifying';
                    if (effectiveSyncing) {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                          <span>Syncing</span>
                        </span>
                      );
                    }
                    if (syncStatus === 'failed') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                          <span>Sync Failed</span>
                        </span>
                      );
                    }
                    if (syncStatus === 'offline') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                          <span>Offline</span>
                        </span>
                      );
                    }
                    if (!isCloudConnected || syncStatus === 'signed_out') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                          <span>Local Only</span>
                        </span>
                      );
                    }
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E2F5EA] text-[#167946]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#167946]" />
                        <span>Synced</span>
                      </span>
                    );
                  })()}
                </div>
                <div className="w-full h-2 rounded-full bg-[#EFE7D6] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#167946] transition-all duration-500"
                    style={{ width: `${storageInfo.quotaFormatted ? Math.max(2, Math.min(100, storageInfo.percentage)) : 0}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] font-bold text-[#4b6057]">
                  <span>
                    {storageInfo.quotaFormatted
                      ? `${storageInfo.usedFormatted} of ${storageInfo.quotaFormatted} used (${storageInfo.percentage}%)`
                      : `${storageInfo.usedFormatted} local`}
                  </span>
                  <span className="text-gray-400 font-medium">Local IndexedDB</span>
                </div>
                {driveStatus?.connected && driveStatus.quota && (
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-[#0F5B44] bg-[#E8F5EF] px-2.5 py-1.5 rounded-xl">
                    <span>
                      Google Drive ({driveStatus.email}):{' '}
                      {formatStorageBytes(driveStatus.quota.usage)} /{' '}
                      {formatStorageBytes(driveStatus.quota.limit)}
                    </span>
                    <span className="text-[9.5px] uppercase">API Verified</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleManualSyncAndRefresh}
                  className={`w-full pt-1.5 border-t border-[#e2d5bd]/60 flex items-center justify-between text-[11px] font-bold cursor-pointer ${
                    syncStatus === 'failed'
                      ? 'text-rose-700'
                      : syncStatus === 'offline'
                        ? 'text-amber-800'
                        : 'text-[#167946]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {isSyncingStorage || syncStatus === 'syncing'
                        ? liveSyncProgress.detail || 'Syncing with cloud...'
                        : syncStatus === 'failed'
                          ? 'Sync failed — Tap to inspect & retry'
                          : !isCloudConnected || syncStatus === 'signed_out'
                            ? 'Sign in to sync • View Sync Info'
                            : `Last Synced: ${formattedSyncTime()} • View Sync Info`}
                    </span>
                  </span>
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${isSyncingStorage || syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              {/* HELP & SUPPORT + ABOUT NIKDHARA */}
              <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] divide-y divide-[#e2d5bd]/60 overflow-hidden shadow-2xs">
                <button type="button" onClick={() => openSubScreen('help')} className={rowCls}>
                  <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                    <HelpCircle className="w-4 h-4 text-[#0F5B44]" />
                    <span>{t('helpSupport')}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                </button>
                <button type="button" onClick={() => openSubScreen('about')} className={rowCls}>
                  <span className="flex items-center gap-2.5 text-xs font-bold text-[#0B3528]">
                    <Info className="w-4 h-4 text-[#0F5B44]" />
                    <span>{t('aboutNikdhara')}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* SIGN OUT */}
              <button
                type="button"
                onClick={() => setShowSignOutConfirm(true)}
                className="w-full py-2.5 px-4 rounded-2xl border border-rose-200 bg-rose-50/80 hover:bg-rose-100/80 text-rose-600 text-xs sm:text-[13px] font-black flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4 stroke-[2.2]" />
                <span>{t('signOut')}</span>
              </button>
            </>
          ) : activeScreen === 'personal' ? (
            <PersonalInfoSubScreen
              userId={activeUserId}
              initialName={userName}
              initialBio={userBio}
              hasCustomAvatar={hasCustomAvatar}
              onCancel={() => setActiveScreen('home')}
              onChangeAvatar={() => avatarInputRef.current?.click()}
              onRemoveAvatar={handleRemoveAvatar}
              onSaved={(nextName, nextBio) => {
                setUserName(nextName);
                setUserBio(nextBio);
                setActiveScreen('home');
              }}
              showToast={showToast}
            />
          ) : activeScreen === 'preferences' ? (
            <TravelPreferencesSubScreen
              userId={activeUserId}
              onOpenQuestionnaire={() => setShowQuestionnaireModal(true)}
              showToast={showToast}
            />
          ) : activeScreen === 'account' ? (
            <AccountSecuritySubScreen
              userId={activeUserId}
              userEmail={userEmail}
              cloudUser={cloudUser}
              onEmailUpdated={(nextEmail) => {
                setUserEmail(nextEmail);
                if (typeof window !== 'undefined') {
                  localStorage.setItem('yatra_user_email', nextEmail);
                }
              }}
              onSignOutCurrent={() => setShowSignOutConfirm(true)}
              showToast={showToast}
            />
          ) : activeScreen === 'privacy' ? (
            <PrivacyConsentSubScreen userId={activeUserId} showToast={showToast} />
          ) : activeScreen === 'devices' ? (
            <ConnectedDevicesSubScreen
              userId={activeUserId}
              cloudUser={cloudUser}
              onManageAccount={() => openSubScreen('account')}
              onRevokedCurrentSession={async () => {
                if (onSignOut) await onSignOut();
                else await signOutUser().catch(() => {});
                onClose();
              }}
              showToast={showToast}
            />
          ) : activeScreen === 'cloud' ? (
            <div className="space-y-3">
              {trip ? (
                <DriveStorageDashboard trip={trip} notes={[]} />
              ) : (
                <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] text-xs text-[#556960]">
                  Select or create a trip to inspect Drive Vault &amp; Cloud Storage.
                </div>
              )}
            </div>
          ) : activeScreen === 'backups' ? (
            <BackupsSubScreen
              userId={activeUserId}
              trip={trip}
              onExportBackup={onExportBackup}
              onTriggerRestoreFile={() => fileInputRef.current?.click()}
              showToast={showToast}
            />
          ) : activeScreen === 'export' ? (
            <ExportDataSubScreen
              trip={trip}
              userName={userName}
              userEmail={userEmail}
              userBio={userBio}
              onExportJson={onExportBackup}
              showToast={showToast}
            />
          ) : activeScreen === 'sync' ? (
            <div className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs">
              <h3 className="text-sm font-black text-[#0B3528] font-serif">Sync Settings</h3>
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0B3528]">Automatic Cloud Sync</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoSync}
                  aria-label="Automatic Cloud Sync"
                  onClick={() => {
                    const next = !autoSync;
                    setAutoSync(next);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem('yatra_auto_sync', String(next));
                    }
                    showToast(next ? 'Auto sync enabled' : 'Auto sync paused');
                  }}
                  className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                    autoSync ? 'bg-[#167946]' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                      autoSync ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0B3528]">Auto Sync on Wi-Fi Only</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoSyncWifi}
                  aria-label="Auto Sync on Wi-Fi Only"
                  onClick={() => {
                    const next = !autoSyncWifi;
                    setAutoSyncWifi(next);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem('yatra_wifi_only_sync', String(next));
                    }
                    showToast(next ? 'Wi-Fi only sync active' : 'Sync enabled on any network');
                  }}
                  className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                    autoSyncWifi ? 'bg-[#167946]' : 'bg-gray-300'
                  }`}
                >
                  <span
                    className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                      autoSyncWifi ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <button
                type="button"
                onClick={handleManualSyncAndRefresh}
                className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
              >
                Sync Now
              </button>
            </div>
          ) : activeScreen === 'settings' ? (
            <AppSettingsSubScreen
              userId={activeUserId}
              onLanguageChanged={(next) => setLanguage(next)}
              onOfflineChanged={(next) => setOfflineAccess(next)}
              showToast={showToast}
            />
          ) : activeScreen === 'notifications' ? (
            <div className="space-y-3 text-xs">
              <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5">
                <h3 className="text-sm font-black text-[#0B3528] font-serif">Notification Categories</h3>
                {(
                  [
                    { key: 'tripReminders', label: 'Trip Departure Reminders' },
                    { key: 'itineraryReminders', label: 'Itinerary & Day Activity Reminders' },
                    { key: 'transportReminders', label: 'Train & Transport Reminders' },
                    { key: 'bookingAlerts', label: 'Booking & Accommodation Updates' },
                    { key: 'syncAlerts', label: 'Cloud Sync & Backup Alerts' },
                    { key: 'groupAlerts', label: 'Group Invitations & Activity' },
                    { key: 'memoriesAlerts', label: 'Memories Sharing & Comments' },
                    { key: 'securityAlerts', label: 'Security & Account Alerts' },
                  ] as const
                ).map((item) => {
                  const val = notifPrefs[item.key];
                  return (
                    <div key={item.key} className="flex items-center justify-between py-1">
                      <span className="font-bold text-[#0B3528]">{item.label}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={val}
                        aria-label={item.label}
                        onClick={() => {
                          const next = { ...notifPrefs, [item.key]: !val };
                          setNotifPrefs(next);
                          void saveNotificationPreferences(next, activeUserId);
                          showToast('Notification preference updated');
                        }}
                        className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                          val ? 'bg-[#167946]' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                            val ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-black text-[#0B3528] font-serif">Quiet Hours</h4>
                    <p className="text-[11px] text-[#556960]">Pause non-critical alerts during rest hours</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifPrefs.quietHoursEnabled}
                    aria-label="Enable Quiet Hours"
                    onClick={() => {
                      const next = { ...notifPrefs, quietHoursEnabled: !notifPrefs.quietHoursEnabled };
                      setNotifPrefs(next);
                      void saveNotificationPreferences(next, activeUserId);
                      showToast('Quiet hours updated');
                    }}
                    className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                      notifPrefs.quietHoursEnabled ? 'bg-[#167946]' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                        notifPrefs.quietHoursEnabled ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
                {notifPrefs.quietHoursEnabled && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="block">
                      <span className="text-[10px] font-bold text-[#556960]">From</span>
                      <input
                        type="time"
                        value={notifPrefs.quietStart}
                        onChange={(e) => {
                          const next = { ...notifPrefs, quietStart: e.target.value };
                          setNotifPrefs(next);
                          void saveNotificationPreferences(next, activeUserId);
                        }}
                        className="mt-0.5 w-full rounded-xl border border-[#e2d5bd] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B3528]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold text-[#556960]">To</span>
                      <input
                        type="time"
                        value={notifPrefs.quietEnd}
                        onChange={(e) => {
                          const next = { ...notifPrefs, quietEnd: e.target.value };
                          setNotifPrefs(next);
                          void saveNotificationPreferences(next, activeUserId);
                        }}
                        className="mt-0.5 w-full rounded-xl border border-[#e2d5bd] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B3528]"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5">
                <h4 className="text-sm font-black text-[#0B3528] font-serif">Delivery Channels</h4>
                <div className="flex items-center justify-between py-1">
                  <span className="font-bold text-[#0B3528]">In-App Notification Center</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#167946] font-bold text-[10px] border border-emerald-200">
                    Active
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 gap-2">
                  <div>
                    <p className="font-bold text-[#0B3528]">Browser / Local Alerts</p>
                    <p className="text-[10px] text-[#556960] capitalize">
                      Permission: {notifCaps.browserLocalPermission}
                    </p>
                  </div>
                  {notifCaps.browserLocalPermission === 'granted' ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notifPrefs.localEnabled}
                      aria-label="Enable Browser Alerts"
                      onClick={() => {
                        const next = { ...notifPrefs, localEnabled: !notifPrefs.localEnabled };
                        setNotifPrefs(next);
                        void saveNotificationPreferences(next, activeUserId);
                      }}
                      className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
                        notifPrefs.localEnabled ? 'bg-[#167946]' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                          notifPrefs.localEnabled ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  ) : notifCaps.browserLocalPermission === 'default' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const perm = await requestBrowserNotificationPermission();
                        setNotifCaps(getNotificationDeliveryCapabilities());
                        if (perm === 'granted') {
                          const next = { ...notifPrefs, localEnabled: true };
                          setNotifPrefs(next);
                          void saveNotificationPreferences(next, activeUserId);
                          showToast('Browser notifications enabled');
                        }
                      }}
                      className="px-2.5 py-1 rounded-xl bg-[#0B3528] text-white text-[10px] font-bold cursor-pointer"
                    >
                      Allow Alerts
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-bold text-[10px]">
                      {notifCaps.browserLocalPermission}
                    </span>
                  )}
                </div>
                <div className="pt-1 border-t border-[#efe5d1] flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0B3528]">Remote Push Notifications</p>
                    <p className="text-[10px] text-[#556960]">{notifCaps.remotePushStatusReason}</p>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px]">
                    Not configured
                  </span>
                </div>
              </div>
            </div>
          ) : activeScreen === 'help' ? (
            <SupportWorkflowSection
              userId={activeUserId}
              userEmail={userEmail}
              showToast={showToast}
            />
          ) : (
            <HelpAndAboutSubScreen mode="about" showToast={showToast} />
          )}
        </div>
      </div>

      {/* Explicit Sign Out Confirmation Modal */}
      {showSignOutConfirm && (
        <div className="fixed inset-0 z-[75] bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#FFFBF2] border border-[#d4a359]/70 p-5 space-y-3 shadow-2xl">
            <h3 className="text-base font-black text-[#0B3528] font-serif">
              Sign Out of NIKDHARA?
            </h3>
            <p className="text-xs text-[#4b6057] leading-relaxed">
              Your cloud trips, memories, and backups stay safely preserved in your account. Local session state will be cleared on this device.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSignOutConfirm(false)}
                className="px-4 py-2 rounded-xl bg-[#F4ECDC] text-[#0B3528] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowSignOutConfirm(false);
                  if (onSignOut) {
                    await onSignOut();
                  } else {
                    await signOutUser();
                  }
                  showToast('Signed out safely');
                  setTimeout(onClose, 300);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {showQuestionnaireModal && (
        <div className="fixed inset-0 z-[70] bg-black/75 overflow-y-auto">
          <TravelQuestionnaireView
            userId={activeUserId}
            userName={userName}
            onComplete={() => {
              setShowQuestionnaireModal(false);
              showToast('Travel Profile Questionnaire saved!');
            }}
            onSkip={() => setShowQuestionnaireModal(false)}
          />
        </div>
      )}
    </div>
  );
};
