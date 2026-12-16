/// <reference types="node" />
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  AVATAR_BORDERS,
  getAvatarInnerDiameter,
  normalizeAvatarBorderId,
} from '@/components/media/AvatarBorders';
import { en } from '@/i18n/en';
import { ptBR } from '@/i18n/ptBR';
import {
  ALLOWED_AVATAR_MIME_TYPES,
  base64ToUint8Array,
  buildAvatarStoragePath,
  inferAvatarMimeType,
  MAX_AVATAR_BYTES,
  validateAvatarCandidate,
} from '@/services/avatarService';

test('validateAvatarCandidate accepts JPEG, PNG, and WebP within 2MB and rejects invalid MIME or sizes', () => {
  const validCases = [
    { mime: 'image/jpeg', size: 1024, uri: 'file:///avatar.jpg', expectedMime: 'image/jpeg' },
    { mime: 'image/jpg', size: 500_000, uri: 'file:///avatar.jpg', expectedMime: 'image/jpg' },
    { mime: 'image/png', size: MAX_AVATAR_BYTES, uri: 'file:///avatar.png', expectedMime: 'image/png' },
    { mime: 'image/webp', size: 1, uri: 'file:///avatar.webp', expectedMime: 'image/webp' },
    { mime: 'IMAGE/JPEG; charset=utf-8', size: 120, uri: null, expectedMime: 'image/jpeg' },
    { mime: null, size: 2048, uri: 'file:///photo.jpeg?v=1', expectedMime: 'image/jpeg' },
    { mime: undefined, size: 2048, uri: 'data:image/webp;base64,AAAA', expectedMime: 'image/webp' },
  ];

  for (const c of validCases) {
    const res = validateAvatarCandidate(c.mime, c.size, c.uri);
    assert.equal(res.ok, true, `Expected valid for ${c.mime} / ${c.uri}`);
    if (res.ok) {
      assert.equal(res.mimeType, c.expectedMime);
    }
  }

  const invalidMimeCases = [
    { mime: 'image/gif', size: 1024, uri: 'file:///anim.gif' },
    { mime: 'image/svg+xml', size: 1024, uri: 'file:///vector.svg' },
    { mime: 'application/pdf', size: 1024, uri: 'file:///doc.pdf' },
    { mime: null, size: 1024, uri: 'file:///unknown.bmp' },
    { mime: null, size: 1024, uri: null },
  ];

  for (const c of invalidMimeCases) {
    const res = validateAvatarCandidate(c.mime, c.size, c.uri);
    assert.deepEqual(res, { ok: false, errorKey: 'avatar.errInvalidMime' });
  }

  // Size edge cases: >2MB and 0-byte / negative rejection
  assert.deepEqual(
    validateAvatarCandidate('image/jpeg', MAX_AVATAR_BYTES + 1, 'file:///big.jpg'),
    { ok: false, errorKey: 'avatar.errTooLarge' }
  );
  assert.deepEqual(validateAvatarCandidate('image/png', 0, 'file:///empty.png'), {
    ok: false,
    errorKey: 'avatar.errTooLarge',
  });
  assert.deepEqual(validateAvatarCandidate('image/webp', -10, 'file:///neg.webp'), {
    ok: false,
    errorKey: 'avatar.errTooLarge',
  });

  assert.equal(ALLOWED_AVATAR_MIME_TYPES.has('image/gif'), false);
  assert.equal(inferAvatarMimeType(null, 'file:///pic.PNG#frag'), 'image/png');
});

test('base64ToUint8Array round-trips arbitrary binary payloads and handles data URLs/whitespace', () => {
  const sample = new Uint8Array([0, 1, 2, 127, 128, 200, 254, 255, 42, 99, 17]);
  const b64 = Buffer.from(sample).toString('base64');

  assert.deepEqual(base64ToUint8Array(b64), sample);
  assert.deepEqual(base64ToUint8Array(`data:image/jpeg;base64,${b64.slice(0, 6)}\n ${b64.slice(6)}`), sample);

  // Test 1-byte and 2-byte padding variants
  for (const rawBytes of [new Uint8Array([65]), new Uint8Array([65, 66]), new Uint8Array([65, 66, 67])]) {
    const encoded = Buffer.from(rawBytes).toString('base64');
    assert.deepEqual(base64ToUint8Array(encoded), rawBytes);
  }

  assert.deepEqual(base64ToUint8Array(''), new Uint8Array(0));
  assert.throws(() => base64ToUint8Array('!!!!'), /Invalid base64/);
});

test('buildAvatarStoragePath enforces ${userId}/avatar.jpg scoping and rejects traversal', () => {
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(buildAvatarStoragePath(` ${userId} `), `${userId}/avatar.jpg`);

  assert.throws(() => buildAvatarStoragePath(''), /Invalid userId/);
  assert.throws(() => buildAvatarStoragePath('   '), /Invalid userId/);
  assert.throws(() => buildAvatarStoragePath('../other'), /Invalid userId/);
  assert.throws(() => buildAvatarStoragePath('a/b'), /Invalid userId/);
});

test('AVATAR_BORDERS defines 14 immediately selectable pure-SVG borders (including Pride) with zero unlock gates', () => {
  assert.equal(AVATAR_BORDERS.length, 14);
  assert.deepEqual(
    AVATAR_BORDERS.map((b) => b.id),
    [
      'none',
      'chrome-holo',
      'vinyl-groove',
      'jewel-tab',
      'vfd-eq',
      'cassette-spool',
      'laser-orb',
      'promo-seal',
      'pride-rainbow',
      'pride-trans',
      'pride-bi',
      'pride-lesbian',
      'pride-nonbinary',
      'pride-pan',
    ]
  );

  for (const border of AVATAR_BORDERS) {
    assert.equal(border.previewColors.length, 3);
    assert.ok(en[border.labelKey]?.trim().length > 0, `Missing en label for ${border.id}`);
    assert.ok(ptBR[border.labelKey]?.trim().length > 0, `Missing pt-BR label for ${border.id}`);

    const keys = Object.keys(border);
    assert.deepEqual(keys.sort(), ['id', 'labelKey', 'previewColors'], `Unexpected gate/field on ${border.id}`);
  }

  assert.equal(normalizeAvatarBorderId('vinyl-groove'), 'vinyl-groove');
  assert.equal(normalizeAvatarBorderId('unknown-border'), 'none');
  assert.equal(normalizeAvatarBorderId(null), 'none');
  assert.equal(normalizeAvatarBorderId(undefined), 'none');

  assert.equal(getAvatarInnerDiameter(64, 'none'), 64);
  assert.ok(getAvatarInnerDiameter(64, 'chrome-holo') < 64);
  assert.equal(getAvatarInnerDiameter(16, 'chrome-holo'), 16);
});

test('AvatarBorders.tsx and HoloAvatarDisc.tsx contain pure SVG only with zero raster image assets', () => {
  const root = process.cwd();
  const files = [
    path.join(root, 'src', 'components', 'media', 'AvatarBorders.tsx'),
    path.join(root, 'src', 'components', 'media', 'HoloAvatarDisc.tsx'),
  ];

  const forbiddenAssetPatterns = [
    /require\s*\([^)]*\.(png|jpe?g|webp|gif|bmp|avif)/i,
    /from\s+['"][^'"]*\.(png|jpe?g|webp|gif|bmp|avif)['"]/i,
    /\.(png|jpe?g|webp|gif)\b/i,
  ];

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.ok(content.includes("from 'react-native-svg'"), `${path.basename(filePath)} must import react-native-svg`);
    for (const pattern of forbiddenAssetPatterns) {
      assert.equal(
        pattern.test(content),
        false,
        `Forbidden raster/image asset pattern ${pattern} found in ${path.basename(filePath)}`
      );
    }
  }
});
