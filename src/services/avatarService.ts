import type * as ImageManipulatorType from 'expo-image-manipulator';
import type * as ImagePickerType from 'expo-image-picker';
import { translate } from '@/i18n/locale';
import type { AppLocale, TranslationKey } from '@/i18n/types';
import { getSupabaseClient } from '@/services/supabase';
import type { AuthMode } from '@/types/liner';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB (matches Supabase avatars bucket limit)
export const AVATAR_TARGET_SIZE = 512;
export const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = (() => {
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function buildAvatarStoragePath(userId: string): string {
  const cleanId = userId.trim();
  if (
    !cleanId ||
    cleanId === '.' ||
    cleanId === '..' ||
    /[/\\\0]/.test(cleanId) ||
    cleanId.includes('..')
  ) {
    throw new Error('Invalid userId for avatar storage path.');
  }
  return `${cleanId}/avatar.jpg`;
}

export function inferAvatarMimeType(
  mimeType?: string | null,
  uri?: string | null
): string | null {
  if (mimeType) {
    const normalized = mimeType.split(';')[0].trim().toLowerCase();
    if (normalized) return normalized;
  }

  if (uri) {
    const dataMatch = uri.match(/^data:([^;,]+)[;,]/i);
    if (dataMatch?.[1]) {
      return dataMatch[1].trim().toLowerCase();
    }
    const cleanPath = uri.split('?')[0].split('#')[0].toLowerCase();
    if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'image/jpeg';
    if (cleanPath.endsWith('.png')) return 'image/png';
    if (cleanPath.endsWith('.webp')) return 'image/webp';
  }

  return null;
}

export function validateAvatarCandidate(
  mimeType?: string | null,
  fileSize?: number | null,
  uri?: string | null
): { ok: true; mimeType: string } | { ok: false; errorKey: TranslationKey } {
  const resolvedMime = inferAvatarMimeType(mimeType, uri);
  if (!resolvedMime || !ALLOWED_AVATAR_MIME_TYPES.has(resolvedMime)) {
    return { ok: false, errorKey: 'avatar.errInvalidMime' };
  }

  if (typeof fileSize === 'number') {
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_AVATAR_BYTES) {
      return { ok: false, errorKey: 'avatar.errTooLarge' };
    }
  }

  return { ok: true, mimeType: resolvedMime };
}

/**
 * Pure TypeScript Base64 -> Uint8Array decoder (works identically in Hermes, Web, and Node).
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  const stripped = base64.trim().replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!stripped) return new Uint8Array(0);

  if (stripped.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
    throw new Error('Invalid base64 payload.');
  }

  const len = stripped.length;
  let padding = 0;
  if (stripped.endsWith('==')) padding = 2;
  else if (stripped.endsWith('=')) padding = 1;

  const byteLen = Math.floor((len * 3) / 4) - padding;
  const out = new Uint8Array(Math.max(0, byteLen));

  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = BASE64_LOOKUP[stripped.charCodeAt(i)];
    const c2 = BASE64_LOOKUP[stripped.charCodeAt(i + 1)];
    const c3 = i + 2 < len && stripped[i + 2] !== '=' ? BASE64_LOOKUP[stripped.charCodeAt(i + 2)] : 0;
    const c4 = i + 3 < len && stripped[i + 3] !== '=' ? BASE64_LOOKUP[stripped.charCodeAt(i + 3)] : 0;

    if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) {
      throw new Error('Invalid base64 character in avatar payload.');
    }

    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < out.length) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < out.length) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < out.length) out[outIdx++] = triple & 0xff;
  }

  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const hasB2 = i + 1 < bytes.length;
    const hasB3 = i + 2 < bytes.length;
    const b2 = hasB2 ? bytes[i + 1] : 0;
    const b3 = hasB3 ? bytes[i + 2] : 0;
    const triple = (b1 << 16) | (b2 << 8) | b3;

    out += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    out += hasB2 ? BASE64_ALPHABET[(triple >> 6) & 0x3f] : '=';
    out += hasB3 ? BASE64_ALPHABET[triple & 0x3f] : '=';
  }
  return out;
}

export interface AvatarMutationResult {
  ok: boolean;
  canceled?: boolean;
  avatarUrl?: string | null;
  error?: string;
}

export async function pickAndUploadAvatar(options: {
  authMode: AuthMode;
  userId: string | null;
  locale: AppLocale;
}): Promise<AvatarMutationResult> {
  const { authMode, userId, locale } = options;

  // Dynamic require keeps pure helpers testable in Node while bundling identically in Metro
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ImagePicker = require('expo-image-picker') as typeof ImagePickerType;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ImageManipulatorMod = require('expo-image-manipulator') as typeof ImageManipulatorType;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Platform } = require('react-native') as typeof import('react-native');

  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return { ok: false, error: translate(locale, 'avatar.errPermission') };
    }
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { ok: true, canceled: true };
  }

  const asset = picked.assets[0];
  const preCheck = validateAvatarCandidate(asset.mimeType, undefined, asset.uri);
  if (!preCheck.ok) {
    return { ok: false, error: translate(locale, preCheck.errorKey) };
  }

  let base64Payload = '';
  let bytes: Uint8Array;
  let processedUri = asset.uri;

  const context = ImageManipulatorMod.ImageManipulator.manipulate(asset.uri);
  let renderedImage: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
  try {
    if (
      typeof asset.width === 'number' &&
      typeof asset.height === 'number' &&
      asset.width > 0 &&
      asset.height > 0 &&
      asset.width !== asset.height
    ) {
      const side = Math.min(asset.width, asset.height);
      const originX = Math.floor((asset.width - side) / 2);
      const originY = Math.floor((asset.height - side) / 2);
      context.crop({ originX, originY, width: side, height: side });
    }

    context.resize({ width: AVATAR_TARGET_SIZE, height: AVATAR_TARGET_SIZE });
    renderedImage = await context.renderAsync();
    const saved = await renderedImage.saveAsync({
      format: ImageManipulatorMod.SaveFormat.JPEG,
      compress: 0.82,
      base64: true,
    });
    processedUri = saved.uri || asset.uri;

    if (saved.base64) {
      base64Payload = saved.base64;
      bytes = base64ToUint8Array(saved.base64);
    } else {
      const res = await fetch(processedUri);
      const buf = await res.arrayBuffer();
      bytes = new Uint8Array(buf);
      base64Payload = uint8ArrayToBase64(bytes);
    }
  } catch {
    return { ok: false, error: translate(locale, 'avatar.errProcess') };
  } finally {
    try {
      renderedImage?.release();
    } catch {
      // Ignore release errors
    }
    try {
      context.release();
    } catch {
      // Ignore release errors
    }
  }

  const finalCheck = validateAvatarCandidate('image/jpeg', bytes.byteLength, processedUri);
  if (!finalCheck.ok) {
    return { ok: false, error: translate(locale, finalCheck.errorKey) };
  }

  const supabase = getSupabaseClient();
  if (authMode !== 'authenticated' || !userId || !supabase) {
    return {
      ok: true,
      avatarUrl: `data:image/jpeg;base64,${base64Payload}`,
    };
  }

  try {
    const path = buildAvatarStoragePath(userId);
    const { error: uploadErr } = await supabase.storage.from('avatars').upload(path, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '3600',
    });

    if (uploadErr) {
      return { ok: false, error: translate(locale, 'avatar.errUpload') };
    }

    const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
    const versionedUrl = `${pub.publicUrl}?v=${Date.now()}`;

    const { error: profileErr } = await supabase
      .from('profiles')
      .update({
        avatar_url: versionedUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (profileErr) {
      return { ok: false, error: translate(locale, 'avatar.errUpload') };
    }

    return { ok: true, avatarUrl: versionedUrl };
  } catch {
    return { ok: false, error: translate(locale, 'avatar.errUpload') };
  }
}

export async function removeAvatar(options: {
  authMode: AuthMode;
  userId: string | null;
  locale: AppLocale;
}): Promise<AvatarMutationResult> {
  const { authMode, userId, locale } = options;
  const supabase = getSupabaseClient();

  if (authMode !== 'authenticated' || !userId || !supabase) {
    return { ok: true, avatarUrl: null };
  }

  try {
    const path = buildAvatarStoragePath(userId);
    await supabase.storage.from('avatars').remove([path]);

    const { error } = await supabase
      .from('profiles')
      .update({
        avatar_url: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      return { ok: false, error: translate(locale, 'avatar.errRemove') };
    }

    return { ok: true, avatarUrl: null };
  } catch {
    return { ok: false, error: translate(locale, 'avatar.errRemove') };
  }
}
