import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { detectDeviceLocale, normalizeAppLocale } from '@/i18n/locale';
import { translate } from '@/i18n/useTranslation';
import { resolvePreviewForItem } from '@/services/music/openCatalogSearch';
import { useLinerStore } from '@/store/useLinerStore';
import type { CatalogItem, CoverSeed } from '@/types/liner';

export interface ActivePreviewTrack {
  key: string; // CatalogItem.id or track preview key
  itemId: string;
  title: string;
  artist: string;
  coverSeed: CoverSeed;
  coverUrl?: string;
  previewUrl: string;
}

export interface AudioPlaybackProgressValue {
  progress: number; // 0..1
  positionMillis: number;
  durationMillis: number;
}

interface AudioPreviewContextValue {
  activeTrack: ActivePreviewTrack | null;
  loadingKey: string | null;
  isPlaying: boolean;
  /** @deprecated Subscribe to useAudioPlaybackProgress() for live progress ticks without feed re-renders. */
  progress: number;
  notice: string | null;
  toggleItemPreview: (item: CatalogItem) => Promise<void>;
  toggleCustomPreview: (track: ActivePreviewTrack) => void;
  togglePlayPause: () => void;
  stopPreview: () => void;
}

const AudioPlaybackProgressContext = createContext<AudioPlaybackProgressValue>({
  progress: 0,
  positionMillis: 0,
  durationMillis: 0,
});

const AudioPreviewContext = createContext<AudioPreviewContextValue>({
  activeTrack: null,
  loadingKey: null,
  isPlaying: false,
  progress: 0,
  notice: null,
  toggleItemPreview: async () => {},
  toggleCustomPreview: () => {},
  togglePlayPause: () => {},
  stopPreview: () => {},
});

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getActiveLocale() {
  return normalizeAppLocale(useLinerStore.getState().settings.language) ?? detectDeviceLocale();
}

/**
 * Global singleton audio snippet player:
 * - Native (Android / iOS): powered by `expo-audio`
 * - Web / iOS Safari PWA: uses a single persistent HTMLAudioElement unlocked
 *   synchronously inside the user's tap gesture so async iTunes preview lookups
 *   never get blocked by WebKit's autoplay policy.
 */
export function AudioPreviewProvider({ children }: { children: React.ReactNode }) {
  const isWeb = Platform.OS === 'web';
  const player = useAudioPlayer(null);
  const nativeStatus = useAudioPlayerStatus(player);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const [webPlaying, setWebPlaying] = useState(false);
  const [webCurrentTime, setWebCurrentTime] = useState(0);
  const [webDuration, setWebDuration] = useState(0);

  const [activeTrack, setActiveTrack] = useState<ActivePreviewTrack | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playRequestSeqRef = useRef(0);

  const ensureWebAudio = useCallback((): HTMLAudioElement | null => {
    if (!isWeb || typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!webAudioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      el.addEventListener('play', () => setWebPlaying(true));
      el.addEventListener('pause', () => setWebPlaying(false));
      el.addEventListener('ended', () => {
        setWebPlaying(false);
        setWebCurrentTime(0);
      });
      el.addEventListener('timeupdate', () => {
        setWebCurrentTime(Number.isFinite(el.currentTime) ? el.currentTime : 0);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setWebDuration(el.duration);
        }
      });
      el.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setWebDuration(el.duration);
        }
      });
      webAudioRef.current = el;
    }
    return webAudioRef.current;
  }, [isWeb]);

  /**
   * Synchronously primes the persistent HTMLAudioElement inside the user gesture
   * so iOS Safari allows swapping `src` and calling `.play()` after an async lookup.
   */
  const primeWebAudioForAsyncPlay = useCallback(() => {
    const el = ensureWebAudio();
    if (!el) return;
    try {
      el.muted = true;
      el.src = SILENT_WAV_DATA_URI;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        void p.catch(() => {});
      }
    } catch {
      // Ignore prime errors
    }
  }, [ensureWebAudio]);

  const currentTime = isWeb ? webCurrentTime : nativeStatus.currentTime || 0;
  const duration = isWeb ? webDuration : nativeStatus.duration || 0;
  const playingRaw = isWeb ? webPlaying : nativeStatus.playing;

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const positionMillis = Math.max(0, Math.round(currentTime * 1000));
  const durationMillis = Math.max(0, Math.round(duration * 1000));

  const statusRef = useRef({ playing: playingRaw, currentTime, duration, didJustFinish: nativeStatus.didJustFinish });
  const progressRef = useRef(progress);
  const activeTrackRef = useRef(activeTrack);
  const loadingKeyRef = useRef(loadingKey);

  useEffect(() => {
    statusRef.current = {
      playing: playingRaw,
      currentTime,
      duration,
      didJustFinish: isWeb ? false : nativeStatus.didJustFinish,
    };
    progressRef.current = progress;
  }, [playingRaw, currentTime, duration, nativeStatus.didJustFinish, isWeb, progress]);

  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

  useEffect(() => {
    loadingKeyRef.current = loadingKey;
  }, [loadingKey]);

  useEffect(() => {
    if (!isWeb) {
      void setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      }).catch(() => {});
    }

    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (webAudioRef.current) {
        try {
          webAudioRef.current.pause();
          webAudioRef.current.src = '';
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, [isWeb]);

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2600);
  }, []);

  const stopPreview = useCallback(() => {
    playRequestSeqRef.current += 1;
    if (isWeb) {
      const el = webAudioRef.current;
      if (el) {
        try {
          el.pause();
          el.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      setWebPlaying(false);
      setWebCurrentTime(0);
    } else {
      try {
        player.pause();
      } catch {
        // Ignore already-stopped player
      }
    }
    setActiveTrack(null);
    setLoadingKey(null);
  }, [isWeb, player]);

  const resumeOrReplayCurrent = useCallback(() => {
    if (isWeb) {
      const el = ensureWebAudio();
      if (!el) return;
      if (el.ended || (el.duration > 0 && el.currentTime >= el.duration - 0.25)) {
        el.currentTime = 0;
      }
      el.muted = false;
      void el.play().catch(() => {
        flashNotice(translate(getActiveLocale(), 'audio.unavailable'));
      });
      return;
    }

    const cur = statusRef.current;
    if (cur.didJustFinish || (cur.duration > 0 && cur.currentTime >= cur.duration - 0.25)) {
      void player.seekTo(0);
    }
    player.play();
  }, [isWeb, ensureWebAudio, flashNotice, player]);

  const togglePlayPause = useCallback(() => {
    if (!activeTrackRef.current) return;
    if (statusRef.current.playing) {
      if (isWeb) {
        webAudioRef.current?.pause();
      } else {
        player.pause();
      }
    } else {
      resumeOrReplayCurrent();
    }
  }, [isWeb, player, resumeOrReplayCurrent]);

  const startTrack = useCallback(
    (track: ActivePreviewTrack) => {
      setActiveTrack(track);
      setNotice(null);

      if (isWeb) {
        const el = ensureWebAudio();
        if (!el) return;
        try {
          el.pause();
          el.muted = false;
          el.src = track.previewUrl;
          el.currentTime = 0;
          el.load();
          const p = el.play();
          if (p && typeof p.then === 'function') {
            void p.catch(() => {
              flashNotice(translate(getActiveLocale(), 'audio.unavailable'));
              setWebPlaying(false);
            });
          }
        } catch {
          flashNotice(translate(getActiveLocale(), 'audio.unavailable'));
          setActiveTrack(null);
        }
        return;
      }

      try {
        player.replace({ uri: track.previewUrl });
        player.play();
      } catch {
        flashNotice(translate(getActiveLocale(), 'audio.unavailable'));
        setActiveTrack(null);
      }
    },
    [isWeb, ensureWebAudio, player, flashNotice]
  );

  const toggleCustomPreview = useCallback(
    (track: ActivePreviewTrack) => {
      if (activeTrackRef.current?.key === track.key) {
        if (statusRef.current.playing) {
          if (isWeb) {
            webAudioRef.current?.pause();
          } else {
            player.pause();
          }
        } else {
          resumeOrReplayCurrent();
        }
        return;
      }
      startTrack(track);
    },
    [isWeb, player, resumeOrReplayCurrent, startTrack]
  );

  const toggleItemPreview = useCallback(
    async (item: CatalogItem) => {
      if (activeTrackRef.current?.key === item.id) {
        if (statusRef.current.playing) {
          if (isWeb) {
            webAudioRef.current?.pause();
          } else {
            player.pause();
          }
        } else {
          resumeOrReplayCurrent();
        }
        return;
      }

      if (loadingKeyRef.current === item.id) return;

      const reqSeq = ++playRequestSeqRef.current;

      // Fast path: if previewUrl is already known, play synchronously inside the tap gesture!
      if (item.previewUrl) {
        startTrack({
          key: item.id,
          itemId: item.id,
          title: item.title,
          artist: item.artist,
          coverSeed: item.coverSeed,
          coverUrl: item.coverUrl,
          previewUrl: item.previewUrl,
        });
        return;
      }

      // On Web / iOS Safari, prime the persistent HTMLAudioElement synchronously before awaiting network lookup
      if (isWeb) {
        primeWebAudioForAsyncPlay();
      }

      setLoadingKey(item.id);
      setNotice(null);
      try {
        const resolved = await resolvePreviewForItem(item);
        if (reqSeq !== playRequestSeqRef.current) return;

        if (!resolved.previewUrl) {
          if (isWeb && webAudioRef.current) {
            webAudioRef.current.pause();
          }
          flashNotice(translate(getActiveLocale(), 'audio.noSnippet', { title: item.title }));
          setLoadingKey(null);
          return;
        }

        // Cache previewUrl back into the catalog item so next tap is instant
        upsertCatalogItems([{ ...item, previewUrl: resolved.previewUrl }]);

        startTrack({
          key: item.id,
          itemId: item.id,
          title: resolved.trackTitle || item.title,
          artist: item.artist,
          coverSeed: item.coverSeed,
          coverUrl: item.coverUrl,
          previewUrl: resolved.previewUrl,
        });
      } catch {
        if (reqSeq === playRequestSeqRef.current) {
          flashNotice(translate(getActiveLocale(), 'audio.loadError'));
        }
      } finally {
        if (reqSeq === playRequestSeqRef.current) {
          setLoadingKey(null);
        }
      }
    },
    [
      isWeb,
      player,
      resumeOrReplayCurrent,
      primeWebAudioForAsyncPlay,
      flashNotice,
      upsertCatalogItems,
      startTrack,
    ]
  );

  const isPlaying = Boolean(activeTrack && playingRaw);

  const progressValue = useMemo<AudioPlaybackProgressValue>(
    () => ({
      progress,
      positionMillis,
      durationMillis,
    }),
    [progress, positionMillis, durationMillis]
  );

  const value = useMemo<AudioPreviewContextValue>(
    () => ({
      activeTrack,
      loadingKey,
      isPlaying,
      get progress() {
        return progressRef.current;
      },
      notice,
      toggleItemPreview,
      toggleCustomPreview,
      togglePlayPause,
      stopPreview,
    }),
    [
      activeTrack,
      loadingKey,
      isPlaying,
      notice,
      toggleItemPreview,
      toggleCustomPreview,
      togglePlayPause,
      stopPreview,
    ]
  );

  return (
    <AudioPreviewContext.Provider value={value}>
      <AudioPlaybackProgressContext.Provider value={progressValue}>
        {children}
      </AudioPlaybackProgressContext.Provider>
    </AudioPreviewContext.Provider>
  );
}

export function useAudioPreview(): AudioPreviewContextValue {
  return useContext(AudioPreviewContext);
}

export function useAudioPlaybackProgress(): AudioPlaybackProgressValue {
  return useContext(AudioPlaybackProgressContext);
}
