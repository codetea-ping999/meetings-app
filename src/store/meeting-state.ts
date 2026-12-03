import { create } from 'zustand'
import type { MeetingChange } from '@/lib/storage'
import type { Analysis, Meeting, TranscriptLine } from '@/types/meeting'

type MeetingStore = {
  meetings: Meeting[]
  activeId: string | null
  ready: boolean
  loadError: boolean
  saveError: boolean
  saving: boolean
  load: () => Promise<void>
  retrySave: () => void
  newMeeting: () => void
  setActive: (id: string) => void
  rename: (title: string) => void
  appendTranscript: (line: TranscriptLine) => void
  applyAnalysis: (analysis: Analysis) => void
  setBoard: (id: string, snapshot: unknown, protectedIds: string[], deletedIds: string[]) => void
  stopMeeting: () => void
  deleteMeeting: (id: string) => void
}

type MeetingStorage = {
  load: () => Promise<Meeting[]>
  write: (change: MeetingChange) => Promise<void>
}

export function createMeetingStore(storage: MeetingStorage) {
  return create<MeetingStore>((set, get) => {
    let loading: Promise<void> | undefined
    const pending = new Map<string, { change: MeetingChange; failed: boolean }>()

    function updateSaveStatus() {
      const writes = [...pending.values()]
      set({ saving: writes.some(write => !write.failed), saveError: writes.some(write => write.failed) })
    }

    function persist(change: MeetingChange) {
      const write = { change, failed: false }
      pending.set(change.id, write)
      const result = storage.write(change)
      updateSaveStatus()
      void result.then(() => {
        if (pending.get(change.id) !== write) return
        pending.delete(change.id)
        updateSaveStatus()
      }, () => {
        if (pending.get(change.id) !== write) return
        write.failed = true
        updateSaveStatus()
      })
    }

    function updateMeeting(id: string | null, update: (meeting: Meeting) => Meeting) {
      const current = get().meetings.find(meeting => meeting.id === id)
      if (!current) return
      const meeting = update(current)
      set(state => ({ meetings: state.meetings.map(item => item === current ? meeting : item) }))
      persist({ id: meeting.id, meeting })
    }

    return {
      meetings: [], activeId: null, ready: false, loadError: false, saveError: false, saving: false,
      load: () => {
        if (get().ready) return Promise.resolve()
        if (loading) return loading
        loading = storage.load().then(meetings => {
          set({ meetings, activeId: meetings[0]?.id ?? null, ready: true, loadError: false })
          if (meetings.length === 0) get().newMeeting()
        }, () => set({ loadError: true })).finally(() => { loading = undefined })
        set({ loadError: false })
        return loading
      },
      retrySave: () => {
        for (const write of [...pending.values()]) {
          if (write.failed) persist(write.change)
        }
      },
      newMeeting: () => {
        if (!get().ready) return
        const now = new Date()
        const meeting: Meeting = {
          id: crypto.randomUUID(), title: `新しい会議 ${now.toLocaleDateString('ja-JP')}`,
          startedAt: now.toISOString(), endedAt: null,
          transcript: [], analysis: null, boardSnapshot: null,
          protectedShapeIds: [], deletedShapeIds: [],
        }
        set(state => ({ meetings: [meeting, ...state.meetings], activeId: meeting.id }))
        persist({ id: meeting.id, meeting })
      },
      setActive: id => set(state => ({ activeId: state.meetings.some(m => m.id === id) ? id : state.activeId })),
      rename: title => updateMeeting(get().activeId, meeting => ({ ...meeting, title: title.slice(0, 100) })),
      appendTranscript: line => updateMeeting(get().activeId, meeting => ({ ...meeting, transcript: [...meeting.transcript, line] })),
      applyAnalysis: analysis => updateMeeting(get().activeId, meeting => ({ ...meeting, analysis })),
      setBoard: (id, boardSnapshot, protectedShapeIds, deletedShapeIds) =>
        updateMeeting(id, meeting => ({ ...meeting, boardSnapshot, protectedShapeIds, deletedShapeIds })),
      stopMeeting: () => updateMeeting(get().activeId, meeting => ({ ...meeting, endedAt: new Date().toISOString() })),
      deleteMeeting: id => {
        const { meetings, activeId } = get()
        if (!meetings.some(meeting => meeting.id === id)) return
        const remaining = meetings.filter(meeting => meeting.id !== id)
        set({ meetings: remaining, activeId: activeId === id ? (remaining[0]?.id ?? null) : activeId })
        persist({ id, meeting: null })
      },
    }
  })
}
