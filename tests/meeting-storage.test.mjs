import assert from 'node:assert/strict'
import test from 'node:test'
import { applyMeetingChange } from '../src/lib/storage.ts'
import { createMeetingStore } from '../src/store/meeting-state.ts'

const first = { id: 'first', title: 'First' }
const second = { id: 'second', title: 'Second' }

test('applying a meeting write preserves unrelated stored records and their order', () => {
  const addedInAnotherTab = { id: 'another', title: 'Another' }
  const stored = [addedInAnotherTab, first, second]
  const renamed = { ...first, title: 'Renamed' }
  const updated = applyMeetingChange(stored, { id: first.id, meeting: renamed })
  assert.deepEqual(updated, [addedInAnotherTab, renamed, second])
  assert.deepEqual(applyMeetingChange(updated, { id: second.id, meeting: null }), [addedInAnotherTab, renamed])
  assert.deepEqual(applyMeetingChange(undefined, { id: second.id, meeting: second }), [second])
})

test('a board update saves the original meeting after switching and ignores a deleted meeting', async () => {
  const writes = []
  const store = createMeetingStore({
    load: async () => [first, second],
    write: async change => { writes.push(change) },
  })
  await store.getState().load()
  store.getState().setActive(second.id)
  store.getState().setBoard(first.id, { document: 'board' }, ['edited'], ['removed'])

  assert.equal(store.getState().activeId, second.id)
  assert.deepEqual(writes, [{
    id: first.id,
    meeting: { ...first, boardSnapshot: { document: 'board' }, protectedShapeIds: ['edited'], deletedShapeIds: ['removed'] },
  }])
  assert.equal(store.getState().meetings[1], second)

  store.getState().deleteMeeting(first.id)
  store.getState().setBoard(first.id, {}, [], [])
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[1], { id: first.id, meeting: null })
})

test('loading can be retried and concurrent initial loads share one read', async () => {
  let reads = 0
  const store = createMeetingStore({
    load: async () => {
      reads++
      if (reads === 1) throw new Error('read failed')
      return []
    },
    write: async () => {},
  })
  const initialLoad = store.getState().load()
  assert.equal(store.getState().load(), initialLoad)
  await initialLoad
  assert.equal(store.getState().loadError, true)
  assert.equal(store.getState().ready, false)
  assert.deepEqual(store.getState().meetings, [])

  await store.getState().load()
  assert.equal(store.getState().loadError, false)
  assert.equal(store.getState().ready, true)
  assert.equal(store.getState().meetings.length, 1)

  store.getState().deleteMeeting(store.getState().activeId)
  await store.getState().load()
  assert.deepEqual(store.getState().meetings, [])
  assert.equal(reads, 2)
})

test('a late failed write cannot replace a more recent change when retrying', async () => {
  const writes = []
  const store = createMeetingStore({
    load: async () => [first],
    write: change => new Promise((resolve, reject) => { writes.push({ change, resolve, reject }) }),
  })
  await store.getState().load()
  store.getState().rename('Draft')
  store.getState().rename('Final')
  writes[1].reject(new Error('write failed'))
  writes[0].reject(new Error('older write failed'))
  await Promise.resolve()
  assert.equal(store.getState().saveError, true)
  assert.equal(store.getState().saving, false)

  store.getState().retrySave()
  assert.deepEqual(writes[2].change, writes[1].change)
  assert.equal(store.getState().saving, true)
  writes[2].resolve()
  await Promise.resolve()
  assert.equal(store.getState().saveError, false)
  assert.equal(store.getState().saving, false)
})
