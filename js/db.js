// Speicherschicht. Aktuell: IndexedDB im Browser (lokal auf dem Gerät).
// Für eine spätere Server-/Cloud-Variante (z. B. SharePoint, Supabase, eigener Server)
// muss nur ein Adapter mit denselben Methoden geschrieben werden.

export const STORES = ['items', 'categories', 'employees', 'locations', 'loans', 'inspections', 'attachments', 'events', 'meta'];

const DB_NAME = 'werkzeugverwaltung';
const DB_VERSION = 1;

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class LocalAdapter {
  async open() {
    if (this.db) return this.db;
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) {
          const os = db.createObjectStore(s, { keyPath: 'id' });
          if (s === 'loans' || s === 'inspections' || s === 'attachments' || s === 'events') {
            os.createIndex('itemId', 'itemId', { unique: false });
          }
        }
      }
    };
    this.db = await req(r);
    // Speicher möglichst dauerhaft machen (Browser löscht sonst evtl. bei Platzmangel)
    try { await navigator.storage?.persist?.(); } catch { /* egal */ }
    return this.db;
  }

  async tx(store, mode = 'readonly') {
    const db = await this.open();
    return db.transaction(store, mode).objectStore(store);
  }

  async getAll(store) {
    return req((await this.tx(store)).getAll());
  }

  async get(store, id) {
    return req((await this.tx(store)).get(id));
  }

  async put(store, obj) {
    await req((await this.tx(store, 'readwrite')).put(obj));
    return obj;
  }

  async putMany(store, list) {
    const db = await this.open();
    await new Promise((resolve, reject) => {
      const t = db.transaction(store, 'readwrite');
      const os = t.objectStore(store);
      for (const o of list) os.put(o);
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
  }

  async delete(store, id) {
    await req((await this.tx(store, 'readwrite')).delete(id));
  }

  async clear(store) {
    await req((await this.tx(store, 'readwrite')).clear());
  }

  async getByIndex(store, index, value) {
    const os = await this.tx(store);
    return req(os.index(index).getAll(value));
  }
}
