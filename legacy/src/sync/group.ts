/**
 * The group features (owner and students, announcements, shared courses, assigned tests). They exist only in projects
 * where supabase/migrations/001_group.sql has been run; anywhere else `my_role` is missing and nothing is shown.
 * Every permission is enforced by the database, so these calls are only the way to reach it.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './client'
import { useSync } from './sync'
export { deleteAccount } from './sync'
import type { Unit } from '../types/models'

export type Role = 'owner' | 'student'
export interface Member { email: string; role: Role; note: string | null; added_at: string; joined: boolean }
export interface Announcement { id: string; title: string; body: string; created_at: string }
export interface SharedCourse { id: string; title: string; payload: { name: string; short: string; units: Unit[] }; created_at: string }
export interface TestQuestion { text: string; options: string[] }
export interface Assignment { id: string; title: string; due_date: string | null; questions: TestQuestion[]; closed: boolean; created_at: string }
export interface Result { assignment_id: string; user_id: string; email: string | null; score: number; total: number; submitted_at: string }

export interface GroupData {
  announcements: Announcement[]
  courses: SharedCourse[]
  assignments: Assignment[]
  /** The person's own results; for the owner, everyone's. */
  results: Result[]
  members: Member[]
}
interface State { userId?: string; role?: Role; data?: GroupData; error?: string }

let state: State = {}
const listeners = new Set<() => void>()
const set = (next: State) => { state = next; listeners.forEach((l) => l()) }

async function list<T>(table: string): Promise<T[]> {
  const { data, error } = await supabase!.from(table).select('*').order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as T[]
}

export async function loadGroup(userId: string): Promise<void> {
  if (!supabase) return
  if (state.userId !== userId) set({ userId })
  const { data: role, error } = await supabase.rpc('my_role')
  if (state.userId !== userId) return
  // No such function (migration not run), not on the list, or offline: no group features.
  if (error || (role !== 'owner' && role !== 'student')) return set({ userId, role: error ? state.role : undefined, data: error ? state.data : undefined })
  try {
    const [announcements, courses, assignments, results, members] = await Promise.all([
      list<Announcement>('announcements'),
      list<SharedCourse>('shared_courses'),
      list<Assignment>('assignments'),
      supabase.from('assignment_results').select('*').order('submitted_at', { ascending: false }).then((r) => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as Result[] }),
      role === 'owner' ? supabase.rpc('list_members').then((r) => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as Member[] }) : Promise.resolve([]),
    ])
    if (state.userId === userId) set({ userId, role, data: { announcements, courses, assignments, results, members } })
  } catch (e) {
    if (state.userId === userId) set({ userId, role, data: state.data, error: e instanceof Error ? e.message : 'Could not load the group.' })
  }
}

/** The signed-in person's group, loaded once per account. `role` is undefined where there are no group features. */
export function useGroup(): State {
  const sync = useSync()
  const value = useSyncExternalStore((cb) => (listeners.add(cb), () => listeners.delete(cb)), () => state)
  const ready = sync.phase === 'synced' || sync.phase === 'syncing'
  useEffect(() => {
    if (ready && sync.userId && state.userId !== sync.userId) void loadGroup(sync.userId)
  }, [ready, sync.userId])
  return value.userId === sync.userId ? value : {}
}

/** Runs a change, then reloads. Returns the database's reason when it refused. */
async function change(run: () => PromiseLike<{ error: { message: string } | null }>): Promise<string | undefined> {
  if (!supabase) return 'Sign-in is not set up in this build.'
  const { error } = await run()
  if (error) return /failed to fetch|networkerror|load failed/i.test(error.message) ? 'No connection. Nothing was changed.' : error.message
  if (state.userId) await loadGroup(state.userId)
  return undefined
}

export const addMember = (email: string, note: string) => change(() => supabase!.rpc('add_member', { p_email: email, p_note: note || null }))
export const removeMember = (email: string) => change(() => supabase!.rpc('remove_member', { p_email: email }))
export const postAnnouncement = (title: string, body: string) => change(() => supabase!.from('announcements').insert({ title, body }))
export const shareCourse = (title: string, payload: SharedCourse['payload']) => change(() => supabase!.from('shared_courses').insert({ title, payload }))
export const removeShared = (table: 'announcements' | 'shared_courses' | 'assignments', id: string) => change(() => supabase!.from(table).delete().eq('id', id))
export const setTest = (title: string, due: string | null, questions: TestQuestion[], answers: number[]) => change(() => supabase!.rpc('create_assignment', { p_title: title, p_due: due, p_questions: questions, p_answers: answers }))
export const submitTest = (id: string, answers: number[]) => change(() => supabase!.rpc('submit_assignment', { p_id: id, p_answers: answers }))
export const closeTest = (id: string, closed: boolean) => change(() => supabase!.from('assignments').update({ closed }).eq('id', id))
