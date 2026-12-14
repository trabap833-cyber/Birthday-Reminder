import type {
  BirthdayProfile,
  StoredPhotoRecord,
  StoredRingtoneRecord,
} from '../types/birthday';

const DB_NAME = 'birthday_reminder_offline_db';
const DB_VERSION = 1;

const STORE_PHOTOS = 'photos';
const STORE_RINGTONES = 'ringtones';
const STORE_BIRTHDAYS = 'birthdays';
const STORE_FIRED = 'fired_notifications';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: 'birthdayId' });
      }
      if (!db.objectStoreNames.contains(STORE_RINGTONES)) {
        const ringStore = db.createObjectStore(STORE_RINGTONES, { keyPath: 'ringtoneId' });
        ringStore.createIndex('birthdayId', 'birthdayId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BIRTHDAYS)) {
        const bStore = db.createObjectStore(STORE_BIRTHDAYS, { keyPath: 'id' });
        bStore.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_FIRED)) {
        db.createObjectStore(STORE_FIRED, { keyPath: 'dedupKey' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// --- Profile Photos (Per-Person) ---

export async function savePersonPhoto(record: StoredPhotoRecord): Promise<void> {
  await runTx(STORE_PHOTOS, 'readwrite', (store) => store.put(record));
}

export async function getPersonPhoto(birthdayId: string): Promise<StoredPhotoRecord | undefined> {
  return runTx(STORE_PHOTOS, 'readonly', (store) => store.get(birthdayId));
}

export async function deletePersonPhoto(birthdayId: string): Promise<void> {
  await runTx(STORE_PHOTOS, 'readwrite', (store) => store.delete(birthdayId));
}

export async function getAllPhotosForOwner(ownerId: string): Promise<StoredPhotoRecord[]> {
  const all = await runTx<StoredPhotoRecord[]>(STORE_PHOTOS, 'readonly', (store) => store.getAll());
  return all.filter((item) => item.ownerId === ownerId);
}

// --- Individual Custom Ringtones (Strictly Isolated per Person) ---

export async function savePersonRingtone(record: StoredRingtoneRecord): Promise<void> {
  // Remove any stale ringtones previously tied to this same birthdayId so mapping stays 1:1
  const existingForPerson = await getRingtonesForBirthday(record.birthdayId);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_RINGTONES, 'readwrite');
    const store = tx.objectStore(STORE_RINGTONES);
    for (const old of existingForPerson) {
      if (old.ringtoneId !== record.ringtoneId) {
        store.delete(old.ringtoneId);
      }
    }
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getRingtonesForBirthday(birthdayId: string): Promise<StoredRingtoneRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RINGTONES, 'readonly');
    const store = tx.objectStore(STORE_RINGTONES);
    const index = store.index('birthdayId');
    const req = index.getAll(birthdayId);
    req.onsuccess = () => resolve(req.result as StoredRingtoneRecord[]);
    req.onerror = () => reject(req.error);
  });
}

export async function getRingtoneById(
  ringtoneId: string,
  expectedBirthdayId?: string
): Promise<StoredRingtoneRecord | undefined> {
  if (!ringtoneId) return undefined;
  const record = await runTx<StoredRingtoneRecord | undefined>(STORE_RINGTONES, 'readonly', (store) =>
    store.get(ringtoneId)
  );
  if (!record) return undefined;
  if (expectedBirthdayId && record.birthdayId !== expectedBirthdayId) {
    // Strict isolation guard: never return another person's ringtone
    console.warn(
      `Ringtone isolation guard blocked mismatched ringtone ${ringtoneId} for birthday ${expectedBirthdayId}`
    );
    return undefined;
  }
  return record;
}

export async function deleteRingtoneById(ringtoneId: string): Promise<void> {
  if (!ringtoneId) return;
  await runTx(STORE_RINGTONES, 'readwrite', (store) => store.delete(ringtoneId));
}

export async function deleteRingtonesForBirthday(birthdayId: string): Promise<void> {
  const items = await getRingtonesForBirthday(birthdayId);
  for (const item of items) {
    await deleteRingtoneById(item.ringtoneId);
  }
}

export async function getAllRingtonesForOwner(ownerId: string): Promise<StoredRingtoneRecord[]> {
  const all = await runTx<StoredRingtoneRecord[]>(STORE_RINGTONES, 'readonly', (store) =>
    store.getAll()
  );
  return all.filter((item) => item.ownerId === ownerId);
}

// --- Offline Birthdays Mirror (Supports Offline-First & Local-Only Mode) ---

export async function saveLocalBirthday(record: BirthdayProfile): Promise<void> {
  await runTx(STORE_BIRTHDAYS, 'readwrite', (store) => store.put(record));
}

export async function saveLocalBirthdaysBatch(records: BirthdayProfile[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BIRTHDAYS, 'readwrite');
    const store = tx.objectStore(STORE_BIRTHDAYS);
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncLocalBirthdaysForOwner(
  ownerId: string,
  records: BirthdayProfile[]
): Promise<void> {
  const existing = await getLocalBirthdaysForOwner(ownerId);
  const keepIds = new Set(records.map((r) => r.id));
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BIRTHDAYS, 'readwrite');
    const store = tx.objectStore(STORE_BIRTHDAYS);
    for (const old of existing) {
      if (!keepIds.has(old.id)) {
        store.delete(old.id);
      }
    }
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalBirthday(id: string): Promise<void> {
  await runTx(STORE_BIRTHDAYS, 'readwrite', (store) => store.delete(id));
}

export async function getLocalBirthdaysForOwner(ownerId: string): Promise<BirthdayProfile[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BIRTHDAYS, 'readonly');
    const store = tx.objectStore(STORE_BIRTHDAYS);
    const index = store.index('ownerId');
    const req = index.getAll(ownerId);
    req.onsuccess = () => resolve(req.result as BirthdayProfile[]);
    req.onerror = () => reject(req.error);
  });
}

// --- Fired Notification Deduplication ---

export async function hasNotificationFired(dedupKey: string): Promise<boolean> {
  const found = await runTx<{ dedupKey: string; firedAt: number } | undefined>(
    STORE_FIRED,
    'readonly',
    (store) => store.get(dedupKey)
  );
  return Boolean(found);
}

export async function markNotificationFired(dedupKey: string): Promise<void> {
  await runTx(STORE_FIRED, 'readwrite', (store) =>
    store.put({ dedupKey, firedAt: Date.now() })
  );
}
