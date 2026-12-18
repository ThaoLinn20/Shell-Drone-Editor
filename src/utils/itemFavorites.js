import { editorConfig } from '../config/editor.js';

const STORAGE_KEY = editorConfig?.favorites?.storageKey || 'fdshow_item_pins_v1';

function readAllPins() {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return {};
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllPins(pinsByNamespace) {
  if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pinsByNamespace));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function normalizeKey(key) {
  return String(key ?? '').trim();
}

/**
 * Returns the ordered array of pinned item keys for a namespace.
 * @param {string} namespace
 * @returns {string[]}
 */
export function getStarredKeys(namespace) {
  if (!namespace) return [];
  const all = readAllPins();
  const list = all[namespace];
  return Array.isArray(list) ? list.filter((k) => typeof k === 'string' && k.length > 0) : [];
}

/**
 * Returns a Set of pinned item keys for a namespace.
 * @param {string} namespace
 * @returns {Set<string>}
 */
export function getStarredSet(namespace) {
  return new Set(getStarredKeys(namespace));
}

/**
 * Returns whether an item key is currently starred in the namespace.
 * @param {string} namespace
 * @param {string} key
 * @returns {boolean}
 */
export function isItemStarred(namespace, key) {
  const norm = normalizeKey(key);
  if (!namespace || !norm) return false;
  return getStarredSet(namespace).has(norm);
}

/**
 * Toggles star state for an item key and returns the new boolean state.
 * @param {string} namespace
 * @param {string} key
 * @returns {boolean}
 */
export function toggleItemStar(namespace, key) {
  const norm = normalizeKey(key);
  if (!namespace || !norm) return false;

  const all = readAllPins();
  const current = Array.isArray(all[namespace]) ? [...all[namespace]] : [];
  const idx = current.indexOf(norm);

  let nextStarred;
  if (idx >= 0) {
    current.splice(idx, 1);
    nextStarred = false;
  } else {
    current.push(norm);
    nextStarred = true;
  }

  all[namespace] = current;
  writeAllPins(all);
  return nextStarred;
}

/**
 * Clears all starred items in a single namespace.
 * @param {string} namespace
 */
export function clearStarredItems(namespace) {
  if (!namespace) return;
  const all = readAllPins();
  if (Object.prototype.hasOwnProperty.call(all, namespace)) {
    delete all[namespace];
    writeAllPins(all);
  }
}

/**
 * Sorts items placing pinnedFirstKeys first, followed by starred items,
 * then remaining items preserving their original relative order.
 * @param {Array} items
 * @param {string} namespace
 * @param {Object} [options]
 * @param {Function} [options.getKey]
 * @param {string[]} [options.pinnedFirstKeys]
 * @param {Set<string>} [options.starredSet]
 * @returns {Array}
 */
export function sortWithStarredFirst(items, namespace, options = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const getKey = typeof options.getKey === 'function'
    ? options.getKey
    : (item) => (typeof item === 'string' ? item : (item?.value ?? item?.key ?? ''));
  const pinnedFirstSet = new Set(Array.isArray(options.pinnedFirstKeys) ? options.pinnedFirstKeys : []);
  const starredSet = options.starredSet instanceof Set
    ? options.starredSet
    : getStarredSet(namespace);

  const pinnedFirst = [];
  const starred = [];
  const rest = [];

  for (const item of items) {
    const key = normalizeKey(getKey(item));
    if (pinnedFirstSet.has(key)) {
      pinnedFirst.push(item);
    } else if (key && starredSet.has(key)) {
      starred.push(item);
    } else {
      rest.push(item);
    }
  }

  return [...pinnedFirst, ...starred, ...rest];
}
