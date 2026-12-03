import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  describe,
  it,
  expect,
  afterEach
} from 'vitest';
import { slugifyPresetName } from '../../src/utils/presetSlug.js';
import {
  resolveUniquePresetSlug,
  savePresetBundle,
  exportPresetBundleZip
} from '../../src/electron/presetStorage.js';
import { PresetRegistry } from '../../src/core/PresetRegistry.js';
import en from '../../src/config/lang/en.js';
import vi from '../../src/config/lang/vi.js';
import ja from '../../src/config/lang/ja.js';
import zh from '../../src/config/lang/zh.js';

const tempDirs = [];

function createTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preset-share-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, {
        recursive: true,
        force: true
      });
    }
  }
});

describe('slugifyPresetName', () => {
  it('transliterates Vietnamese diacritics into clean snake_case', () => {
    expect(slugifyPresetName('Pháo Liễu Vàng')).toBe('phao_lieu_vang');
    expect(slugifyPresetName('Đại Pháo Đỏ Rực')).toBe('dai_phao_do_ruc');
  });

  it('normalizes whitespace and punctuation', () => {
    expect(slugifyPresetName('  Gold   Willow!! V2  ')).toBe('gold_willow_v2');
  });

  it('falls back when input is empty or non-alphanumeric', () => {
    expect(slugifyPresetName('')).toBe('custom_shell');
    expect(slugifyPresetName('***')).toBe('custom_shell');
  });
});

describe('presetStorage readable slug & ZIP export', () => {
  it('saves new presets with readable snake_case folder names and increments duplicates', () => {
    const presetsDir = createTempDir();

    const first = savePresetBundle(presetsDir, {
      name: 'Pháo Liễu Vàng',
      category: 'willow'
    });
    expect(first.slug).toBe('phao_lieu_vang');
    expect(
      fs.existsSync(path.join(presetsDir, 'phao_lieu_vang', 'phao_lieu_vang.json'))
    ).toBe(true);

    const second = savePresetBundle(presetsDir, {
      name: 'Pháo Liễu Vàng',
      category: 'willow'
    });
    expect(second.slug).toBe('phao_lieu_vang_2');
    expect(
      fs.existsSync(path.join(presetsDir, 'phao_lieu_vang_2', 'phao_lieu_vang_2.json'))
    ).toBe(true);

    expect(resolveUniquePresetSlug(presetsDir, 'Pháo Liễu Vàng')).toBe('phao_lieu_vang_3');
  });

  it('preserves existing legacy slug when editing an existing bundle', () => {
    const presetsDir = createTempDir();
    const res = savePresetBundle(presetsDir, {
      slug: 'custom_shell_1795623456878',
      name: 'Renamed Shell'
    });
    expect(res.slug).toBe('custom_shell_1795623456878');
    expect(
      fs.existsSync(
        path.join(
          presetsDir,
          'custom_shell_1795623456878',
          'custom_shell_1795623456878.json'
        )
      )
    ).toBe(true);
  });

  it('exports a preset bundle folder into a valid PKZIP archive', () => {
    const presetsDir = createTempDir();
    savePresetBundle(presetsDir, {
      name: 'Hoa Cúc Vàng',
      category: 'crysanthemum',
      summary: 'Golden chrysanthemum shell'
    });
    const bundleDir = path.join(presetsDir, 'hoa_cuc_vang');
    fs.writeFileSync(path.join(bundleDir, 'hoa_cuc_vang.png'), Buffer.from('PNGDATA'));

    const outputZipPath = path.join(presetsDir, 'exports', 'hoa_cuc_vang.zip');
    const result = exportPresetBundleZip(presetsDir, 'hoa_cuc_vang', outputZipPath);

    expect(result.success).toBe(true);
    expect(result.fileCount).toBe(2);
    expect(fs.existsSync(outputZipPath)).toBe(true);

    const zipBuf = fs.readFileSync(outputZipPath);
    // PKZIP Local File Header signature (PK\x03\x04)
    expect(zipBuf.readUInt32LE(0)).toBe(0x04034b50);
    // Archive contains bundle folder entry names
    expect(zipBuf.includes(Buffer.from('hoa_cuc_vang/hoa_cuc_vang.json'))).toBe(true);
    expect(zipBuf.includes(Buffer.from('hoa_cuc_vang/hoa_cuc_vang.png'))).toBe(true);
    // End of Central Directory signature at tail
    expect(zipBuf.readUInt32LE(zipBuf.length - 22)).toBe(0x06054b50);
  });

  it('throws when exporting a non-existent bundle folder', () => {
    const presetsDir = createTempDir();
    expect(() =>
      exportPresetBundleZip(
        presetsDir,
        'missing_preset',
        path.join(presetsDir, 'missing.zip')
      )
    ).toThrow();
  });
});

describe('PresetRegistry.sharePreset & i18n keys', () => {
  it('returns unsupported fallback when electronAPI.sharePreset is absent', async () => {
    const registry = new PresetRegistry();
    const res = await registry.sharePreset('hoa_cuc_vang');
    expect(res.canceled).toBe(true);
    expect(res.unsupported).toBe(true);
  });

  it('provides all share and slug preview keys across en, vi, ja, zh without parentheses', () => {
    const requiredKeys = [
      'share',
      'shareTooltip',
      'sharedSuccess',
      'shareFailed',
      'folderSlugPreview'
    ];
    for (const langPack of [en, vi, ja, zh]) {
      const hub = langPack.editor.presetHub;
      for (const key of requiredKeys) {
        expect(typeof hub[key]).toBe('string');
        expect(hub[key].length).toBeGreaterThan(0);
        expect(hub[key]).not.toMatch(/[()]/);
      }
    }
  });

  it('ensures src/electron modules do not import relative files outside src/electron', () => {
    const electronDir = path.resolve(process.cwd(), 'src', 'electron');
    const files = fs.readdirSync(electronDir).filter((f) => f.endsWith('.js'));
    for (const file of files) {
      const content = fs.readFileSync(path.join(electronDir, file), 'utf8');
      const importMatches = content.matchAll(/from\s+['"](\.[^'"]+)['"]/g);
      for (const match of importMatches) {
        const resolved = path.resolve(electronDir, match[1]);
        expect(resolved.startsWith(electronDir)).toBe(true);
      }
    }
  });
});
