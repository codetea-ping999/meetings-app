import { loadMeetings, writeMeetingChange } from '@/lib/storage'
import { createMeetingStore } from './meeting-state'

export const useMeetings = createMeetingStore({ load: loadMeetings, write: writeMeetingChange })
