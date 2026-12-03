import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { slugifyPresetName } from '../utils/presetSlug.js';

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
const VIDEO_EXTENSIONS = ['.mp4', '.webm'];

/**
 * Scan a single preset bundle folder to find json, banner, and video files.
 * @param {string} bundleDir
 * @param {string} slug
 * @returns {{ jsonFile: string|null, bannerFile: string|null, videoFile: string|null }}
 */
export function findBundleFiles(bundleDir, slug) {
  if (!fs.existsSync(bundleDir)) {
    return {
      jsonFile: null,
      bannerFile: null,
      videoFile: null
    };
  }

  let entries = [];
  try {
    entries = fs.readdirSync(bundleDir);
  } catch {
    return {
      jsonFile: null,
      bannerFile: null,
      videoFile: null
    };
  }

  let jsonFile = null;
  let bannerFile = null;
  let videoFile = null;

  // 1. First priority: files matching the slug exactly
  for (const file of entries) {
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file, ext);

    if (base === slug) {
      if (ext === '.json' && !jsonFile) {
        jsonFile = file;
      } else if (IMAGE_EXTENSIONS.includes(ext) && !bannerFile) {
        bannerFile = file;
      } else if (VIDEO_EXTENSIONS.includes(ext) && !videoFile) {
        videoFile = file;
      }
    }
  }

  // 2. Second priority: standard names (preset.json, banner.*, preview.*)
  for (const file of entries) {
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file, ext).toLowerCase();

    if (!jsonFile && (base === 'preset' || ext === '.json')) {
      jsonFile = file;
    }
    if (!bannerFile && (base === 'banner' || base === 'thumbnail' || IMAGE_EXTENSIONS.includes(ext))) {
      bannerFile = file;
    }
    if (!videoFile && (base === 'preview' || base === 'video' || VIDEO_EXTENSIONS.includes(ext))) {
      videoFile = file;
    }
  }

  return {
    jsonFile,
    bannerFile,
    videoFile
  };
}

/**
 * Scan all preset bundles in the presets directory.
 * @param {string} presetsDir
 * @returns {Array<object>}
 */
export function scanPresetBundles(presetsDir) {
  if (!presetsDir || !fs.existsSync(presetsDir)) {
    return [];
  }

  let dirEntries = [];
  try {
    dirEntries = fs.readdirSync(
      presetsDir,
      {
        withFileTypes: true
      }
    );
  } catch (err) {
    console.error('Error reading presets directory:', err);
    return [];
  }

  const bundles = [];

  for (const entry of dirEntries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const slug = entry.name;
    // Skip hidden or system folders
    if (slug.startsWith('.')) {
      continue;
    }

    const bundleDir = path.join(presetsDir, slug);
    const {
      jsonFile,
      bannerFile,
      videoFile
    } = findBundleFiles(bundleDir, slug);

    let metadata = {};
    if (jsonFile) {
      try {
        const jsonContent = fs.readFileSync(
          path.join(bundleDir, jsonFile),
          'utf8'
        );
        metadata = JSON.parse(jsonContent);
      } catch (err) {
        console.warn(`Failed to parse preset JSON for bundle "${slug}":`, err);
      }
    }

    const bannerUrl = bannerFile
      ? `app-asset://presets/${encodeURIComponent(slug)}/${encodeURIComponent(bannerFile)}`
      : null;

    const videoUrl = videoFile
      ? `app-asset://presets/${encodeURIComponent(slug)}/${encodeURIComponent(videoFile)}`
      : null;

    bundles.push({
      slug,
      id: metadata.id || slug,
      name: metadata.name || slug.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      category: metadata.category || 'custom',
      tags: Array.isArray(metadata.tags) ? metadata.tags : [],
      summary: metadata.summary || metadata.description || '',
      composition: metadata.composition || null,
      overrideBuiltinId: metadata.overrideBuiltinId || null,
      isBuiltin: Boolean(metadata.isBuiltin),
      hasBanner: Boolean(bannerFile),
      hasVideo: Boolean(videoFile),
      bannerUrl,
      videoUrl,
      bannerFile,
      videoFile,
      updatedAt: metadata.updatedAt || null
    });
  }

  bundles.sort((a, b) => a.name.localeCompare(b.name));
  return bundles;
}

/**
 * Resolve a unique lowercase snake_case folder slug inside presetsDir for a preset name.
 * Appends _2, _3, ... if a folder with the same slug already exists.
 * @param {string} presetsDir
 * @param {string} name
 * @returns {string}
 */
export function resolveUniquePresetSlug(presetsDir, name) {
  const baseSlug = slugifyPresetName(
    name,
    'custom_shell'
  );
  if (!presetsDir || !fs.existsSync(presetsDir)) {
    return baseSlug;
  }

  let candidate = baseSlug;
  let suffix = 2;
  while (fs.existsSync(path.join(presetsDir, candidate))) {
    candidate = `${baseSlug}_${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/**
 * Save or update a preset bundle in the presets directory.
 * @param {string} presetsDir
 * @param {object} payload
 * @returns {{ success: boolean, slug: string }}
 */
export function savePresetBundle(presetsDir, payload) {
  if (!presetsDir) {
    throw new Error('Presets directory is required');
  }

  const explicitSlug = payload.slug || payload.id;
  const slug = explicitSlug
    ? String(explicitSlug)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
    : resolveUniquePresetSlug(
      presetsDir,
      payload.name
    );

  const bundleDir = path.join(presetsDir, slug);
  if (!fs.existsSync(bundleDir)) {
    fs.mkdirSync(
      bundleDir,
      {
        recursive: true
      }
    );
  }

  const jsonFilePath = path.join(bundleDir, `${slug}.json`);
  const metadata = {
    id: slug,
    slug,
    name: payload.name || slug,
    category: payload.category || 'custom',
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    summary: payload.summary || payload.description || '',
    composition: payload.composition || null,
    overrideBuiltinId: payload.overrideBuiltinId || null,
    isBuiltin: Boolean(payload.isBuiltin),
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(
    jsonFilePath,
    JSON.stringify(metadata, null, 2),
    'utf8'
  );

  // If base64 banner is provided (from canvas snapshot or paste)
  if (payload.bannerBase64) {
    let bannerExt = '.png';
    if (payload.bannerBase64.startsWith('data:image/jpeg')) {
      bannerExt = '.jpg';
    } else if (payload.bannerBase64.startsWith('data:image/webp')) {
      bannerExt = '.webp';
    }

    for (const oldExt of IMAGE_EXTENSIONS) {
      if (oldExt !== bannerExt) {
        const oldPath = path.join(bundleDir, `${slug}${oldExt}`);
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    const bannerPath = path.join(bundleDir, `${slug}${bannerExt}`);
    const data = payload.bannerBase64.replace(/^data:[^,]+,/, '');
    fs.writeFileSync(
      bannerPath,
      Buffer.from(data, 'base64')
    );
  }

  // If base64 video is provided
  if (payload.videoBase64) {
    const videoExt = payload.videoBase64.startsWith('data:video/webm')
      ? '.webm'
      : '.mp4';

    for (const oldExt of VIDEO_EXTENSIONS) {
      if (oldExt !== videoExt) {
        const oldPath = path.join(bundleDir, `${slug}${oldExt}`);
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    const videoPath = path.join(bundleDir, `${slug}${videoExt}`);
    const data = payload.videoBase64.replace(/^data:[^,]+,/, '');
    fs.writeFileSync(
      videoPath,
      Buffer.from(data, 'base64')
    );
  }

  return {
    success: true,
    slug
  };
}

/**
 * Delete a preset bundle directory.
 * @param {string} presetsDir
 * @param {string} slug
 * @returns {{ success: boolean }}
 */
export function deletePresetBundle(presetsDir, slug) {
  if (!presetsDir || !slug) {
    return {
      success: false
    };
  }

  // Prevent path traversal
  const safeSlug = path.basename(slug);
  const bundleDir = path.join(presetsDir, safeSlug);

  if (fs.existsSync(bundleDir)) {
    fs.rmSync(
      bundleDir,
      {
        recursive: true,
        force: true
      }
    );
    return {
      success: true
    };
  }

  return {
    success: false
  };
}

/**
 * Recursively seed missing files from source directory to target directory.
 * Does not overwrite existing files in destination.
 * @param {string} sourceDir
 * @param {string} targetDir
 */
export function seedDirectoryRecursively(sourceDir, targetDir) {
  if (!fs.existsSync(sourceDir)) {
    return;
  }
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, {
      recursive: true
    });
  }
  const entries = fs.readdirSync(sourceDir, {
    withFileTypes: true
  });
  for (const entry of entries) {
    const srcChild = path.join(sourceDir, entry.name);
    const dstChild = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      seedDirectoryRecursively(srcChild, dstChild);
    } else if (!fs.existsSync(dstChild)) {
      fs.copyFileSync(srcChild, dstChild);
    }
  }
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date();
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11)
    | ((date.getMinutes() & 0x3f) << 5)
    | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9)
    | (((date.getMonth() + 1) & 0x0f) << 5)
    | (date.getDate() & 0x1f);
  return {
    dosTime,
    dosDate
  };
}

/**
 * Build a standard PKZIP archive buffer from in-memory file entries without external dependencies.
 * @param {Array<{ name: string, data: Buffer, mtime?: Date }>} entries
 * @returns {Buffer}
 */
export function createZipBuffer(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(
      String(entry.name || '').replace(/\\/g, '/'),
      'utf8'
    );
    const rawData = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data || '');
    const crc32 = computeCrc32(rawData);
    const useDeflate = rawData.length > 0;
    const compressedData = useDeflate ? zlib.deflateRawSync(rawData) : rawData;
    const compressionMethod = useDeflate ? 8 : 0;
    const { dosTime, dosDate } = toDosDateTime(entry.mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(compressionMethod, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc32, 14);
    localHeader.writeUInt32LE(compressedData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, compressedData);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(compressionMethod, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc32, 16);
    centralHeader.writeUInt32LE(compressedData.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedData.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([
    ...localChunks,
    centralDirectory,
    eocd
  ]);
}

function collectBundleZipEntries(dirPath, archivePrefix, list = []) {
  const dirEntries = fs.readdirSync(dirPath, {
    withFileTypes: true
  });
  for (const entry of dirEntries) {
    const fullPath = path.join(dirPath, entry.name);
    const entryName = path.posix.join(archivePrefix, entry.name);
    if (entry.isDirectory()) {
      collectBundleZipEntries(fullPath, entryName, list);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      list.push({
        name: entryName,
        data: fs.readFileSync(fullPath),
        mtime: stat.mtime
      });
    }
  }
  return list;
}

/**
 * Package a preset bundle directory into a .zip archive at outputZipPath.
 * @param {string} presetsDir
 * @param {string} slug
 * @param {string} outputZipPath
 * @returns {{ success: boolean, slug: string, filePath: string, fileCount: number, byteLength: number }}
 */
export function exportPresetBundleZip(presetsDir, slug, outputZipPath) {
  if (!presetsDir || !slug || !outputZipPath) {
    throw new Error('Presets directory, slug, and output zip path are required');
  }

  const safeSlug = path.basename(String(slug));
  const bundleDir = path.join(presetsDir, safeSlug);
  if (!fs.existsSync(bundleDir) || !fs.statSync(bundleDir).isDirectory()) {
    throw new Error(`Preset bundle "${safeSlug}" does not exist`);
  }

  const entries = collectBundleZipEntries(bundleDir, safeSlug);
  const zipBuffer = createZipBuffer(entries);
  const outDir = path.dirname(outputZipPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, {
      recursive: true
    });
  }
  fs.writeFileSync(outputZipPath, zipBuffer);

  return {
    success: true,
    slug: safeSlug,
    filePath: outputZipPath,
    fileCount: entries.length,
    byteLength: zipBuffer.length
  };
}

