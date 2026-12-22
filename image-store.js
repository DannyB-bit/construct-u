/* Construct U — IndexedDB Media Store for Persistent 27L Vision Images (v1.0.0) */
(function (global) {
  'use strict';

  const DB_NAME = 'construct_u_media_v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'images';
  const CHAT_INDEX = 'by_chat';

  const memoryStore = new Map();
  let dbPromise = null;
  let activeBackend = global.indexedDB ? 'indexeddb' : 'memory';

  function uid(prefix) {
    return `${prefix || 'img'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function estimateBytes(dataUrl) {
    const s = String(dataUrl || '');
    const comma = s.indexOf(',');
    const b64Len = comma >= 0 ? s.length - comma - 1 : s.length;
    return Math.max(0, Math.floor((b64Len * 3) / 4));
  }

  function toMeta(rec) {
    return {
      id: rec.id,
      chatId: rec.chatId || '',
      name: rec.name || 'image.png',
      mimeType: rec.mimeType || 'image/png',
      size: Number(rec.size) || 0,
      createdAt: rec.createdAt || new Date().toISOString(),
    };
  }

  function openDb() {
    if (!global.indexedDB) {
      activeBackend = 'memory';
      return Promise.resolve(null);
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex(CHAT_INDEX, 'chatId', { unique: false });
          }
        };
        req.onsuccess = (e) => {
          activeBackend = 'indexeddb';
          resolve(e.target.result);
        };
        req.onerror = () => {
          activeBackend = 'memory';
          resolve(null);
        };
        req.onblocked = () => {
          activeBackend = 'memory';
          resolve(null);
        };
      } catch (_err) {
        activeBackend = 'memory';
        resolve(null);
      }
    });
    return dbPromise;
  }

  function txPromise(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  }

  function reqPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
    });
  }

  async function saveImage(input) {
    const src = input || {};
    const dataUrl = String(src.dataUrl || '');
    if (!dataUrl) throw new Error('Image dataUrl is required');
    const record = {
      id: src.id || uid('img'),
      chatId: String(src.chatId || ''),
      name: String(src.name || 'image.png'),
      mimeType: String(src.mimeType || 'image/png'),
      dataUrl,
      size: Number(src.size) > 0 ? Number(src.size) : estimateBytes(dataUrl),
      createdAt: new Date().toISOString(),
    };

    const db = await openDb();
    if (!db) {
      memoryStore.set(record.id, record);
      return toMeta(record);
    }
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      await txPromise(tx);
    } catch (_err) {
      memoryStore.set(record.id, record);
    }
    return toMeta(record);
  }

  async function getImage(id) {
    const key = String(id || '');
    if (!key) return null;
    const db = await openDb();
    if (!db) return memoryStore.get(key) || null;
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const res = await reqPromise(tx.objectStore(STORE_NAME).get(key));
      return res || memoryStore.get(key) || null;
    } catch (_err) {
      return memoryStore.get(key) || null;
    }
  }

  async function getImages(ids) {
    const list = Array.isArray(ids) ? ids : [];
    const results = [];
    for (const rawId of list) {
      const rec = await getImage(rawId);
      if (rec && rec.dataUrl) results.push(rec);
    }
    return results;
  }

  async function deleteImage(id) {
    const key = String(id || '');
    if (!key) return;
    memoryStore.delete(key);
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      await txPromise(tx);
    } catch (_err) {}
  }

  async function deleteChatImages(chatId) {
    const target = String(chatId || '');
    if (!target) return;
    for (const [k, v] of memoryStore.entries()) {
      if (v && v.chatId === target) memoryStore.delete(k);
    }
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index(CHAT_INDEX);
      if (typeof idx.getAllKeys === 'function' && global.IDBKeyRange) {
        const keys = await reqPromise(idx.getAllKeys(global.IDBKeyRange.only(target)));
        for (const k of keys) store.delete(k);
      } else if (global.IDBKeyRange) {
        await new Promise((resolve, reject) => {
          const curReq = idx.openCursor(global.IDBKeyRange.only(target));
          curReq.onsuccess = (ev) => {
            const cursor = ev.target.result;
            if (!cursor) { resolve(); return; }
            cursor.delete();
            cursor.continue();
          };
          curReq.onerror = () => reject(curReq.error);
        });
      }
      await txPromise(tx);
    } catch (_err) {}
  }

  async function clearAll() {
    memoryStore.clear();
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      await txPromise(tx);
    } catch (_err) {}
  }

  async function stats() {
    const db = await openDb();
    if (!db) {
      let totalBytes = 0;
      for (const rec of memoryStore.values()) totalBytes += Number(rec.size) || 0;
      return { count: memoryStore.size, totalBytes, backend: 'memory' };
    }
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const all = await reqPromise(tx.objectStore(STORE_NAME).getAll());
      let totalBytes = 0;
      for (const rec of all || []) totalBytes += Number(rec.size) || 0;
      return { count: (all || []).length + memoryStore.size, totalBytes, backend: activeBackend };
    } catch (_err) {
      let totalBytes = 0;
      for (const rec of memoryStore.values()) totalBytes += Number(rec.size) || 0;
      return { count: memoryStore.size, totalBytes, backend: 'memory' };
    }
  }

  global.ConstructUImageStore = {
    VERSION: '1.0.0',
    uid,
    saveImage,
    getImage,
    getImages,
    deleteImage,
    deleteChatImages,
    clearAll,
    stats,
  };
})(window);
