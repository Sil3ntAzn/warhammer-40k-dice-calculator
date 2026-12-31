/* Local Arena saves. Metadata is read separately so opening the library stays fast. */
(function () {
  'use strict';

  const NAME = 'w40k-arena-library';
  let dbPromise;

  function resetConnection(db) {
    db.close();
    dbPromise = null;
  }

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(NAME, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('entries', { keyPath: ['kind', 'id'] });
          request.result.createObjectStore('contents');
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => resetConnection(db);
          db.onclose = () => { dbPromise = null; };
          resolve(db);
        };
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
      let result;
      let failure;
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onabort = () => reject(failure || transaction.error || new Error('The save was interrupted.'));
      try {
        result = run(transaction);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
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
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(36)).join('-');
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
