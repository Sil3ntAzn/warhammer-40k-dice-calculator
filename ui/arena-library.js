/* Local Arena saves. Metadata is read separately so opening the library stays fast. */
(function () {
  'use strict';

  const NAME = 'w40k-arena-library';
  let dbPromise;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(NAME, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('entries', { keyPath: ['kind', 'id'] });
          request.result.createObjectStore('contents');
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      }).catch((error) => {
        dbPromise = null;
        throw error;
      });
    }
    return dbPromise;
  }

  async function transact(stores, mode, run) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, mode);
      const result = run(transaction);
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onabort = () => reject(transaction.error || new Error('The save was interrupted.'));
    });
  }

  async function list(kind) {
    const keys = IDBKeyRange.bound([kind, ''], [kind, '\uffff']);
    const entries = await transact('entries', 'readonly', (tx) => tx.objectStore('entries').getAll(keys));
    return entries.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  function read(kind, id) {
    return transact('contents', 'readonly', (tx) => tx.objectStore('contents').get([kind, id]));
  }

  function save(kind, name, details, value) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return transact(['entries', 'contents'], 'readwrite', (tx) => {
      tx.objectStore('entries').add({ kind, id, name, ...details, savedAt: new Date().toISOString() });
      tx.objectStore('contents').add(value, [kind, id]);
    });
  }

  function remove(kind, id) {
    return transact(['entries', 'contents'], 'readwrite', (tx) => {
      tx.objectStore('entries').delete([kind, id]);
      tx.objectStore('contents').delete([kind, id]);
    });
  }

  window.W40K_ARENA_LIBRARY = { list, read, save, remove };
}());
