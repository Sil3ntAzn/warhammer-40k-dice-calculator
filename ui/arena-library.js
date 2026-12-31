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
      const abort = (error) => {
        failure = error;
        transaction.abort();
      };
      try {
        result = run(transaction, abort);
      } catch (error) {
        abort(error);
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
      return { result: id };
    });
  }

  function updateReplay(id, change) {
    return transact('contents', 'readwrite', (tx, abort) => {
      const contents = tx.objectStore('contents');
      const key = ['replay', id];
      const request = contents.get(key);
      let result;
      request.onsuccess = () => {
        if (typeof request.result !== 'string') return;
        try {
          result = change(request.result);
          contents.put(result, key);
        } catch (error) {
          abort(error);
        }
      };
      return { get result() { return result; } };
    });
  }

  function remove(kind, id) {
    return transact(['entries', 'contents'], 'readwrite', (tx) => {
      tx.objectStore('entries').delete([kind, id]);
      tx.objectStore('contents').delete([kind, id]);
    });
  }

  function snapshot() {
    return transact(['entries', 'contents'], 'readonly', (tx) => {
      const metadata = tx.objectStore('entries').getAll();
      const contents = tx.objectStore('contents');
      const keys = contents.getAllKeys();
      const values = contents.getAll();
      return {
        get result() {
          const byKey = new Map(keys.result.map((key, index) => [JSON.stringify(key), values.result[index]]));
          const records = metadata.result.flatMap((entry) => {
            const value = byKey.get(JSON.stringify([entry.kind, entry.id]));
            return value === undefined ? [] : [{ ...entry, value }];
          });
          return { records, missing: metadata.result.length - records.length };
        }
      };
    });
  }

  async function merge(records) {
    let added = 0;
    let repaired = 0;
    const counts = { replay: 0, build: 0 };
    await transact(['entries', 'contents'], 'readwrite', (tx) => {
      const entries = tx.objectStore('entries');
      const contents = tx.objectStore('contents');
      const entryKeys = entries.getAllKeys();
      const contentKeys = contents.getAllKeys();
      contentKeys.onsuccess = () => {
        const existingEntries = new Set(entryKeys.result.map((key) => JSON.stringify(key)));
        const existingContents = new Set(contentKeys.result.map((key) => JSON.stringify(key)));
        for (const { value, ...entry } of records) {
          const key = [entry.kind, entry.id];
          const encoded = JSON.stringify(key);
          const hasEntry = existingEntries.has(encoded);
          const hasContent = existingContents.has(encoded);
          if (hasEntry && hasContent) continue;
          if (!hasEntry) {
            entries.add(entry);
            existingEntries.add(encoded);
          }
          if (!hasContent) {
            contents.add(value, key);
            existingContents.add(encoded);
          }
          if (hasEntry || hasContent) repaired++;
          else {
            added++;
            counts[entry.kind]++;
          }
        }
      };
    });
    return { added, repaired, skipped: records.length - added - repaired, counts };
  }

  window.W40K_ARENA_LIBRARY = { list, read, save, updateReplay, remove, snapshot, merge };
}());
