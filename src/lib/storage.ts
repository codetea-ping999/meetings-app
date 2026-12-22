import { get, update } from 'idb-keyval'
import type { Meeting } from '@/types/meeting'

const DB_KEY = 'meetings-app:v1'
export type MeetingChange = { id: string; meeting: Meeting | null }

function readMeetings(data: unknown): Meeting[] {
  return Array.isArray(data) ? data as Meeting[] : []
}

export async function loadMeetings(): Promise<Meeting[]> {
  return readMeetings(await get(DB_KEY))
}

export function applyMeetingChange(data: unknown, { id, meeting }: MeetingChange): Meeting[] {
  const meetings = readMeetings(data)
  if (!meeting) return meetings.filter(item => item.id !== id)
  if (!meetings.some(item => item.id === id)) return [meeting, ...meetings]
  return meetings.map(item => item.id === id ? meeting : item)
}

export async function writeMeetingChange(change: MeetingChange): Promise<void> {
  await update(DB_KEY, data => applyMeetingChange(data, change))
}
