import { openDB } from 'idb'

export const DB_NAME = 'harvex-offline-db'
export const DB_VERSION = 1
export const LOT_QUEUE_STORE = 'lotQueue'
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

const queueListeners = new Set()
let activeFlushPromise = null

function notifyQueueListeners() {
  for (const listener of queueListeners) {
    try {
      listener()
    } catch {
      // Isolate listener errors so one subscriber never breaks queue notifications.
    }
  }
}

/**
 * Subscribe to IndexedDB queue changes (enqueue, dequeue, or flush updates).
 * Returns an unsubscribe function.
 */
export function subscribeQueueChange(listener) {
  queueListeners.add(listener)
  return () => {
    queueListeners.delete(listener)
  }
}

/**
 * Open (and initialize if needed) the HARVEX IndexedDB database.
 */
export function getDB() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(LOT_QUEUE_STORE)) {
        const store = db.createObjectStore(LOT_QUEUE_STORE, {
          keyPath: 'id',
          autoIncrement: true,
        })
        store.createIndex('createdAt', 'createdAt')
      }
    },
  })
}

/**
 * Persist a lot intake payload into IndexedDB for later sequential sync.
 */
export async function enqueueLot(payload) {
  const db = await getDB()
  const record = {
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  }
  const id = await db.add(LOT_QUEUE_STORE, record)
  const saved = { ...record, id }
  notifyQueueListeners()
  return saved
}

/**
 * Return all queued lot records in FIFO order (by auto-incremented id).
 */
export async function getQueuedLots() {
  const db = await getDB()
  return db.getAll(LOT_QUEUE_STORE)
}

/**
 * Return the current count of queued lot records waiting to sync.
 */
export async function getQueuedCount() {
  const db = await getDB()
  return db.count(LOT_QUEUE_STORE)
}

/**
 * Remove a successfully synced lot record from the queue.
 */
export async function removeQueuedLot(id) {
  const db = await getDB()
  await db.delete(LOT_QUEUE_STORE, id)
  notifyQueueListeners()
}

/**
 * Update metadata (attempts, lastError) for a queued lot record.
 */
export async function updateQueuedLot(record) {
  const db = await getDB()
  await db.put(LOT_QUEUE_STORE, record)
  notifyQueueListeners()
}

/**
 * Post a single lot payload to the FastAPI backend.
 * Marks network errors and 5xx responses as retryable so callers can queue them.
 */
export async function postLotToApi(payload) {
  let response
  try {
    response = await fetch(`${API_BASE_URL}/api/lots`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch (networkErr) {
    const err = new Error(
      networkErr?.message || 'Network unreachable while contacting backend',
    )
    err.isRetryable = true
    throw err
  }

  if (!response.ok) {
    let detail = `Server error (${response.status})`
    try {
      const body = await response.json()
      if (body?.detail) {
        detail =
          typeof body.detail === 'string'
            ? body.detail
            : JSON.stringify(body.detail)
      }
    } catch {
      // Ignore non-JSON error bodies and keep HTTP status summary.
    }

    const err = new Error(detail)
    err.status = response.status
    err.isRetryable = response.status >= 500
    throw err
  }

  return response.json()
}

/**
 * Submit a lot directly when online, or persist it to IndexedDB when offline
 * or when the backend fails with a network or 5xx error.
 */
export async function submitLotOrQueue(payload) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queuedItem = await enqueueLot(payload)
    return {
      status: 'queued',
      queuedItem,
      reason: 'Browser is offline',
    }
  }

  try {
    const data = await postLotToApi(payload)
    return {
      status: 'synced',
      data,
    }
  } catch (err) {
    if (err.isRetryable) {
      const queuedItem = await enqueueLot(payload)
      return {
        status: 'queued',
        queuedItem,
        reason: err.message,
      }
    }
    throw err
  }
}

/**
 * Flush all queued lots sequentially in FIFO order.
 * Concurrent calls share the active flush promise to avoid duplicate POSTs.
 */
export async function flushLotQueue({ onProgress } = {}) {
  if (activeFlushPromise) {
    return activeFlushPromise
  }

  activeFlushPromise = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        synced: 0,
        remaining: await getQueuedCount(),
        errors: [],
      }
    }

    const items = await getQueuedLots()
    let synced = 0
    const errors = []

    for (const item of items) {
      try {
        const result = await postLotToApi(item.payload)
        await removeQueuedLot(item.id)
        synced += 1
        onProgress?.({ synced, total: items.length, item, result })
      } catch (err) {
        await updateQueuedLot({
          ...item,
          attempts: (item.attempts || 0) + 1,
          lastError: err.message,
        })
        errors.push({ id: item.id, message: err.message, retryable: !!err.isRetryable })

        // Stop sequential flush on connectivity/5xx outage; keep trying subsequent
        // items if a single older payload failed validation (4xx).
        if (err.isRetryable) {
          break
        }
      }
    }

    return {
      synced,
      remaining: await getQueuedCount(),
      errors,
    }
  })()

  try {
    return await activeFlushPromise
  } finally {
    activeFlushPromise = null
  }
}
