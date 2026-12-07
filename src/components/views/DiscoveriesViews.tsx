'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Compass,
  Download,
  HardDrive,
  Search,
  Trash2,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Trip } from '@/types/trip';
import { type AtlasDestination } from '@/lib/atlas-data';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { db } from '@/lib/db';
import { scopeStorageKey } from '@/lib/user-isolation';

export { SavedBookmarksView } from './SavedBookmarksView';
export type { SavedBookmarksViewProps } from './SavedBookmarksView';
export { OfflineDownloadsView } from './OfflineDownloadsView';
export type { OfflinePlacePackage } from './OfflineDownloadsView';
