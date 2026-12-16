import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

// Allow `typeof require === 'function'` checks in src/ (e.g. locale.ts, avatarService.ts)
if (typeof globalThis.require !== 'function') {
  globalThis.require = createRequire(import.meta.url);
}

// Controllable global test hooks
if (!globalThis.__MOCK_STORAGE__) {
  globalThis.__MOCK_STORAGE__ = new Map();
}
if (!globalThis.__MOCK_SECURE_STORE__) {
  globalThis.__MOCK_SECURE_STORE__ = new Map();
}
if (!globalThis.__MOCK_LOCALES__) {
  globalThis.__MOCK_LOCALES__ = [{ languageCode: 'en', languageTag: 'en-US' }];
}
if (!globalThis.__MOCK_PLATFORM_OS__) {
  globalThis.__MOCK_PLATFORM_OS__ = 'android';
}

const STUB_MODULES = {
  'react-native': `
    const noop = () => {};
    export const Platform = {
      get OS() { return globalThis.__MOCK_PLATFORM_OS__ ?? 'android'; },
      select(map) {
        const os = this.OS;
        return map && (os in map ? map[os] : map.default);
      },
    };
    export const StyleSheet = {
      create: (styles) => styles,
      flatten: (s) => (Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s || {}),
      hairlineWidth: 1,
      absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFillObject: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
    };
    export const View = 'View';
    export const Text = 'Text';
    export const Image = 'Image';
    export const Pressable = 'Pressable';
    export const TouchableOpacity = 'TouchableOpacity';
    export const ScrollView = 'ScrollView';
    export const TextInput = 'TextInput';
    export const Modal = 'Modal';
    export const ActivityIndicator = 'ActivityIndicator';
    export const Alert = { alert: noop };
    export const Linking = { openURL: async () => true, canOpenURL: async () => true };
    export const Dimensions = {
      get: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
      addEventListener: () => ({ remove: noop }),
    };
    export function useColorScheme() { return 'light'; }
    export default { Platform, StyleSheet, View, Text, Image, Pressable, Alert, Dimensions, useColorScheme };
  `,

  '@react-native-async-storage/async-storage': `
    function getStore() {
      if (!(globalThis.__MOCK_STORAGE__ instanceof Map)) {
        globalThis.__MOCK_STORAGE__ = new Map();
      }
      return globalThis.__MOCK_STORAGE__;
    }
    const AsyncStorage = {
      async getItem(key) {
        const store = getStore();
        return store.has(key) ? store.get(key) : null;
      },
      async setItem(key, value) {
        getStore().set(key, String(value));
      },
      async removeItem(key) {
        getStore().delete(key);
      },
      async clear() {
        getStore().clear();
      },
      async getAllKeys() {
        return Array.from(getStore().keys());
      },
      async multiGet(keys) {
        const store = getStore();
        return keys.map((k) => [k, store.has(k) ? store.get(k) : null]);
      },
      async multiSet(entries) {
        const store = getStore();
        for (const [k, v] of entries) store.set(k, String(v));
      },
      async multiRemove(keys) {
        const store = getStore();
        for (const k of keys) store.delete(k);
      },
    };
    export const getItem = AsyncStorage.getItem;
    export const setItem = AsyncStorage.setItem;
    export const removeItem = AsyncStorage.removeItem;
    export const clear = AsyncStorage.clear;
    export const getAllKeys = AsyncStorage.getAllKeys;
    export const multiGet = AsyncStorage.multiGet;
    export const multiSet = AsyncStorage.multiSet;
    export const multiRemove = AsyncStorage.multiRemove;
    export default AsyncStorage;
  `,

  'expo-localization': `
    export function getLocales() {
      return Array.isArray(globalThis.__MOCK_LOCALES__) ? globalThis.__MOCK_LOCALES__ : [];
    }
    export function getCalendars() {
      return [];
    }
    export default { getLocales, getCalendars };
  `,

  'expo-image-picker': `
    export const MediaTypeOptions = { Images: 'Images', Videos: 'Videos', All: 'All' };
    export async function requestMediaLibraryPermissionsAsync() {
      const mock = globalThis.__MOCK_IMAGE_PICKER__;
      if (mock?.requestMediaLibraryPermissionsAsync) {
        return mock.requestMediaLibraryPermissionsAsync();
      }
      return { granted: true, status: 'granted' };
    }
    export async function launchImageLibraryAsync(opts) {
      const mock = globalThis.__MOCK_IMAGE_PICKER__;
      if (mock?.launchImageLibraryAsync) {
        return mock.launchImageLibraryAsync(opts);
      }
      return { canceled: true, assets: [] };
    }
    export default { MediaTypeOptions, requestMediaLibraryPermissionsAsync, launchImageLibraryAsync };
  `,

  'expo-image-manipulator': `
    export const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' };
    export const ImageManipulator = {
      manipulate(uri) {
        const mock = globalThis.__MOCK_IMAGE_MANIPULATOR__;
        if (mock?.manipulate) return mock.manipulate(uri);
        return {
          crop() { return this; },
          resize() { return this; },
          async renderAsync() {
            return {
              async saveAsync() {
                return { uri, width: 512, height: 512, base64: '' };
              },
              release() {},
            };
          },
          release() {},
        };
      },
    };
    export default { SaveFormat, ImageManipulator };
  `,

  'expo-secure-store': `
    function getSecureStore() {
      if (!(globalThis.__MOCK_SECURE_STORE__ instanceof Map)) {
        globalThis.__MOCK_SECURE_STORE__ = new Map();
      }
      return globalThis.__MOCK_SECURE_STORE__;
    }
    export async function getItemAsync(key) {
      const store = getSecureStore();
      return store.has(key) ? store.get(key) : null;
    }
    export async function setItemAsync(key, value) {
      getSecureStore().set(key, String(value));
    }
    export async function deleteItemAsync(key) {
      getSecureStore().delete(key);
    }
    export default { getItemAsync, setItemAsync, deleteItemAsync };
  `,

  'expo-constants': `
    export const ExecutionEnvironment = {
      Bare: 'bare',
      Standalone: 'standalone',
      StoreClient: 'storeClient',
    };
    const Constants = {
      expoConfig: { name: 'LINER', slug: 'liner', scheme: 'liner' },
      manifest: null,
      executionEnvironment: ExecutionEnvironment.Bare,
    };
    export default Constants;
  `,

  'expo-linking': `
    export function createURL(path = '') { return 'liner://' + path; }
    export function parse(url) { return { path: url, queryParams: {} }; }
    export async function openURL() { return true; }
    export default { createURL, parse, openURL };
  `,

  'expo-web-browser': `
    export function maybeCompleteAuthSession() { return { type: 'dismiss' }; }
    export async function openAuthSessionAsync() { return { type: 'dismiss' }; }
    export default { maybeCompleteAuthSession, openAuthSessionAsync };
  `,

  'expo-auth-session': `
    export const ResponseType = { Code: 'code', Token: 'token' };
    export function makeRedirectUri() { return 'liner://spotify-callback'; }
    export function useAuthRequest() { return [null, null, async () => ({ type: 'dismiss' })]; }
    export async function refreshAsync(cfg, disc) {
      const mock = globalThis.__MOCK_AUTH_SESSION__;
      if (mock?.refreshAsync) return mock.refreshAsync(cfg, disc);
      return { accessToken: 'mock-access', refreshToken: 'mock-refresh', expiresIn: 3600 };
    }
    export async function exchangeCodeAsync(cfg, disc) {
      const mock = globalThis.__MOCK_AUTH_SESSION__;
      if (mock?.exchangeCodeAsync) return mock.exchangeCodeAsync(cfg, disc);
      return { accessToken: 'mock-access', refreshToken: 'mock-refresh', expiresIn: 3600 };
    }
    export default { ResponseType, makeRedirectUri, useAuthRequest, refreshAsync, exchangeCodeAsync };
  `,

  'expo-crypto': `
    export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
    export const CryptoEncoding = { BASE64: 'base64', HEX: 'hex' };
    export async function digestStringAsync(_alg, str) { return str; }
    export function getRandomBytes(n) { return new Uint8Array(n); }
    export default { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes };
  `,

  'expo-audio': `
    export function createAudioPlayer() {
      return { play() {}, pause() {}, seekTo() {}, remove() {}, addListener() { return { remove() {} }; } };
    }
    export async function setAudioModeAsync() {}
    export default { createAudioPlayer, setAudioModeAsync };
  `,

  'expo-haptics': `
    export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium', Heavy: 'heavy' };
    export const NotificationFeedbackType = { Success: 'success', Warning: 'warning', Error: 'error' };
    export async function impactAsync() {}
    export async function notificationAsync() {}
    export async function selectionAsync() {}
    export default { ImpactFeedbackStyle, NotificationFeedbackType, impactAsync, notificationAsync, selectionAsync };
  `,

  'expo-sharing': `
    export async function isAvailableAsync() { return false; }
    export async function shareAsync() {}
    export default { isAvailableAsync, shareAsync };
  `,

  'expo-router': `
    export const router = { push() {}, replace() {}, back() {} };
    export function useRouter() { return router; }
    export function useLocalSearchParams() { return {}; }
    export function usePathname() { return '/'; }
    export const Link = 'Link';
    export default { router, useRouter, useLocalSearchParams, usePathname, Link };
  `,

  'react-native-svg': `
    export const Svg = 'Svg';
    export const Circle = 'Circle';
    export const Defs = 'Defs';
    export const Ellipse = 'Ellipse';
    export const G = 'G';
    export const Line = 'Line';
    export const LinearGradient = 'LinearGradient';
    export const RadialGradient = 'RadialGradient';
    export const Path = 'Path';
    export const Polygon = 'Polygon';
    export const Rect = 'Rect';
    export const Stop = 'Stop';
    export const Mask = 'Mask';
    export const ClipPath = 'ClipPath';
    export const Text = 'SvgText';
    export const TSpan = 'TSpan';
    export const Use = 'Use';
    export default Svg;
  `,

  'react-native-view-shot': `
    export async function captureRef() { return 'file:///mock-recap.png'; }
    export default { captureRef };
  `,

  'react-native-reanimated': `
    export const Animated = { View: 'AnimatedView', Text: 'AnimatedText' };
    export function useSharedValue(v) { return { value: v }; }
    export function useAnimatedStyle(fn) { return fn(); }
    export function withTiming(v) { return v; }
    export function withSpring(v) { return v; }
    export default Animated;
  `,

  'react-native-gesture-handler': `
    export const GestureHandlerRootView = 'GestureHandlerRootView';
    export default { GestureHandlerRootView };
  `,

  'react-native-safe-area-context': `
    export const SafeAreaProvider = 'SafeAreaProvider';
    export const SafeAreaView = 'SafeAreaView';
    export function useSafeAreaInsets() { return { top: 0, right: 0, bottom: 0, left: 0 }; }
    export default { SafeAreaProvider, SafeAreaView, useSafeAreaInsets };
  `,

  '@supabase/supabase-js': `
    function makeQueryBuilder() {
      const result = { data: null, error: null, count: 0 };
      const chain = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'then') {
              return (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected);
            }
            return () => chain;
          },
        }
      );
      return chain;
    }

    const defaultClient = {
      auth: {
        async getSession() { return { data: { session: null }, error: null }; },
        async getUser() { return { data: { user: null }, error: null }; },
        async signOut() { return { error: null }; },
        onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      },
      from() { return makeQueryBuilder(); },
      rpc() { return Promise.resolve({ data: null, error: null }); },
      storage: {
        from() {
          return {
            async upload() { return { data: null, error: null }; },
            async remove() { return { data: null, error: null }; },
            getPublicUrl(p) { return { data: { publicUrl: 'https://mock.supabase.co/storage/v1/object/public/avatars/' + p } }; },
          };
        },
      },
    };

    export function createClient() {
      return new Proxy(defaultClient, {
        get(target, prop) {
          const active = globalThis.__MOCK_SUPABASE_CLIENT__ || target;
          return active[prop];
        },
      });
    }
    export default { createClient };
  `,
};

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.mjs', '.js', '/index.ts', '/index.tsx', '/index.js'];

function resolveFilePath(candidate) {
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  for (const ext of EXTENSIONS) {
    const withExt = candidate + ext;
    if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) {
      return withExt;
    }
  }
  return null;
}

function getParentQuery(parentURL) {
  if (!parentURL) return '';
  try {
    const u = new URL(parentURL);
    return u.searchParams.has('storeCase') ? `?storeCase=${encodeURIComponent(u.searchParams.get('storeCase'))}` : '';
  } catch {
    return '';
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // 1. Stub native / Expo / RN modules
    if (Object.prototype.hasOwnProperty.call(STUB_MODULES, specifier)) {
      return {
        url: `liner-stub:${specifier}`,
        shortCircuit: true,
      };
    }

    const parentQuery = getParentQuery(context.parentURL);

    // 2. Resolve @/* alias to ./src/*
    if (specifier.startsWith('@/')) {
      const [rawSubpath, specQuery] = specifier.slice(2).split('?');
      const target = resolveFilePath(path.join(SRC_DIR, rawSubpath));
      if (target) {
        const url = pathToFileURL(target).href + (specQuery ? `?${specQuery}` : parentQuery);
        return { url, shortCircuit: true };
      }
    }

    // 3. Resolve relative imports inside src/ and tests/
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const [rawRel, specQuery] = specifier.split('?');
      const parentPath = fileURLToPath(context.parentURL);
      const target = resolveFilePath(path.resolve(path.dirname(parentPath), rawRel));
      if (target) {
        const isInsideSrc = target.startsWith(SRC_DIR);
        const query = specQuery ? `?${specQuery}` : isInsideSrc ? parentQuery : '';
        return {
          url: pathToFileURL(target).href + query,
          shortCircuit: true,
        };
      }
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (url.startsWith('liner-stub:')) {
      const modName = url.slice('liner-stub:'.length);
      return {
        format: 'module',
        source: STUB_MODULES[modName],
        shortCircuit: true,
      };
    }

    if (url.startsWith('file:')) {
      const cleanPath = fileURLToPath(url.split('?')[0]);
      if (cleanPath.endsWith('.tsx')) {
        const raw = fs.readFileSync(cleanPath, 'utf8');
        const transpiled = ts.transpileModule(raw, {
          fileName: cleanPath,
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.React,
            esModuleInterop: true,
          },
        });
        return {
          format: 'module',
          source: transpiled.outputText,
          shortCircuit: true,
        };
      }
    }

    return nextLoad(url, context);
  },
});
