import type { BrowserDirectoryHandle } from './types'

const DATABASE_NAME = 'iconcat-inspector'
const DATABASE_VERSION = 1
const DIRECTORY_STORE = 'directories'
const RECENT_DIRECTORY_KEY = 'recent'

export async function loadCachedDirectoryHandle(): Promise<BrowserDirectoryHandle | undefined> {
  if (!canUseIndexedDb()) {
    return undefined
  }

  const database = await openDatabase()
  return getValue<BrowserDirectoryHandle>(database, DIRECTORY_STORE, RECENT_DIRECTORY_KEY)
}

export async function storeCachedDirectoryHandle(handle: BrowserDirectoryHandle) {
  if (!canUseIndexedDb()) {
    return
  }

  const database = await openDatabase()
  await putValue(database, DIRECTORY_STORE, handle, RECENT_DIRECTORY_KEY)
}

export async function clearCachedDirectoryHandle() {
  if (!canUseIndexedDb()) {
    return
  }

  const database = await openDatabase()
  await deleteValue(database, DIRECTORY_STORE, RECENT_DIRECTORY_KEY)
}

export async function hasDirectoryReadPermission(handle: BrowserDirectoryHandle) {
  if (!handle.queryPermission) {
    return true
  }

  return await handle.queryPermission({ mode: 'read' }) === 'granted'
}

function canUseIndexedDb() {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined'
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(DIRECTORY_STORE)) {
        database.createObjectStore(DIRECTORY_STORE)
      }
    }

    request.onerror = () => reject(request.error || new Error('Could not open inspector cache.'))
    request.onsuccess = () => resolve(request.result)
  })
}

function getValue<T>(database: IDBDatabase, storeName: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).get(key)

    request.onerror = () => reject(request.error || new Error('Could not read inspector cache.'))
    request.onsuccess = () => resolve(request.result as T | undefined)
  })
}

function putValue(database: IDBDatabase, storeName: string, value: unknown, key: string) {
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite')
    const request = transaction.objectStore(storeName).put(value, key)

    request.onerror = () => reject(request.error || new Error('Could not write inspector cache.'))
    transaction.onerror = () => reject(transaction.error || new Error('Could not write inspector cache.'))
    transaction.oncomplete = () => resolve()
  })
}

function deleteValue(database: IDBDatabase, storeName: string, key: string) {
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite')
    const request = transaction.objectStore(storeName).delete(key)

    request.onerror = () => reject(request.error || new Error('Could not clear inspector cache.'))
    transaction.onerror = () => reject(transaction.error || new Error('Could not clear inspector cache.'))
    transaction.oncomplete = () => resolve()
  })
}
