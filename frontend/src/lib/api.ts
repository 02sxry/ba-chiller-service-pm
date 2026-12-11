export type Metrics = {
  total_pm_slots: number
  confirmed_appointments: number
  pending_confirmation: number
  pending_approval: number
  reschedule_requests: number
  unscheduled_slots: number
  upcoming_appointments: number
  past_due_unconfirmed: number
  unscheduled_backlog: number
  cancelled_appointments: number
  admin_changed_appointments: number
  failed_notifications: number
  sync_errors: number
  monthly_equipment_appointments: {
    equipment_name: string
    monthly_counts: number[]
    total: number
  }[]
  monthly_appointment_plans: {
    month: number
    appointments: {
      pm_slot_id: string
      scheduled_date: string | null
      hospital_name: string
      equipment_name: string
      model: string | null
      serial_number: string | null
      room_location: string | null
      status: string
    }[]
  }[]
}

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api/v1'
const API_TIMEOUT_MS = 20_000
export const OPERATION_EVENT = 'ba:operation'
export type OperationDetail = { status: 'loading' | 'success' | 'error'; message: string; id: number }
let operationId = 0

function operationLabel(path: string, method: string) {
  if (path === '/auth/token') return 'ตรวจสอบการเข้าสู่ระบบ'
  if (path.includes('/reschedule-requests/') && path.endsWith('/approve')) return 'อนุมัติคำขอเลื่อนนัด'
  if (method === 'DELETE') return 'ลบหรือเก็บรายการ'
  if (method === 'PATCH' || method === 'PUT') return 'บันทึกการแก้ไข'
  return 'บันทึกข้อมูล'
}

function announce(detail: OperationDetail) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPERATION_EVENT, { detail }))
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const mutation = method !== 'GET' && method !== 'HEAD'
  const id = ++operationId
  const label = operationLabel(path, method)
  if (mutation) announce({ id, status: 'loading', message: `${label}…` })
  const token = localStorage.getItem('ba_access_token')
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const controller = new AbortController()
  let timedOut = false
  const abortFromCaller = () => controller.abort()
  options.signal?.addEventListener('abort', abortFromCaller, { once: true })
  const timeout = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, API_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers, signal: controller.signal })
  } catch (cause) {
    const error = timedOut
      ? new Error('Backend ตอบช้าเกิน 20 วินาที กรุณาตรวจสอบ SQL Server แล้วลองใหม่')
      : cause instanceof TypeError
        ? new Error('เชื่อมต่อ Backend ไม่สำเร็จ กรุณาตรวจสอบว่า Backend ยังเปิดอยู่')
        : cause
    if (mutation) announce({ id, status: 'error', message: error instanceof Error ? error.message : `${label}ไม่สำเร็จ` })
    if (error instanceof Error) throw error
    throw cause
  } finally {
    globalThis.clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abortFromCaller)
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: 'ไม่สามารถเชื่อมต่อระบบได้' }))
    const detail = body.detail
    const message = Array.isArray(detail)
      ? detail.map((item) => typeof item === 'string' ? item : item?.msg ?? JSON.stringify(item)).join(' · ')
      : typeof detail === 'object' && detail !== null
        ? JSON.stringify(detail)
        : detail ?? 'เกิดข้อผิดพลาด'
    if (mutation) announce({ id, status: 'error', message: `${label}ไม่สำเร็จ: ${message}` })
    throw new Error(message)
  }
  const result = await response.json() as T
  if (mutation) announce({ id, status: 'success', message: `${label}สำเร็จ` })
  return result
}

export async function login(username: string, password: string) {
  const result = await api<{ access_token: string }>('/auth/token', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  localStorage.setItem('ba_access_token', result.access_token)
}

