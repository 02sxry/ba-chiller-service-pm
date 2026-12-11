import { CircleCheckBig, CircleX, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { OPERATION_EVENT, type OperationDetail } from '../lib/api'

export function OperationToast() {
  const [operation, setOperation] = useState<OperationDetail | null>(null)

  useEffect(() => {
    let timer: number | undefined
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<OperationDetail>).detail
      window.clearTimeout(timer)
      setOperation(detail)
      if (detail.status !== 'loading') {
        timer = window.setTimeout(() => setOperation((current) => current?.id === detail.id ? null : current), detail.status === 'error' ? 6000 : 3200)
      }
    }
    window.addEventListener(OPERATION_EVENT, receive)
    return () => { window.removeEventListener(OPERATION_EVENT, receive); window.clearTimeout(timer) }
  }, [])

  if (!operation) return null
  return (
    <div className={`operation-toast ${operation.status}`} role={operation.status === 'error' ? 'alert' : 'status'} aria-live="polite">
      {operation.status === 'loading' && <LoaderCircle className="spin" size={20} />}
      {operation.status === 'success' && <CircleCheckBig size={20} />}
      {operation.status === 'error' && <CircleX size={20} />}
      <span>{operation.message}</span>
    </div>
  )
}
