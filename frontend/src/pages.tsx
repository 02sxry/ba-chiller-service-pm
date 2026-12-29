import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowUpRight, CalendarCheck2, CircleCheckBig, Clock3, Layers3, RefreshCcw, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, type Metrics } from './lib/api'
import { getBangkokDate } from './lib/date'

function MetricCard({ title, value, note, tone, icon: Icon }: { title: string; value: number; note: string; tone: string; icon: typeof Layers3 }) {
  return (
    <article className={`metric-card ${tone}`}>
      <div className="metric-heading"><span>{title}</span><div className="metric-icon"><Icon size={19} /></div></div>
      <strong>{value.toLocaleString('th-TH')}</strong>
      <small>{note}</small>
    </article>
  )
}

function RecordCount({ total, visible, label = 'รายการ', fetching = false }: { total?: number; visible?: number; label?: string; fetching?: boolean }) {
  if (total === undefined) return <span className="count-badge loading">กำลังโหลด…</span>
  const filtered = visible !== undefined && visible !== total
  return (
    <span className={`count-badge${fetching ? ' loading' : ''}`} aria-live="polite">
      {filtered
        ? `แสดง ${visible.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} ${label}`
        : `ทั้งหมด ${total.toLocaleString('th-TH')} ${label}`}
      {fetching ? ' · กำลังอัปเดต…' : ''}
    </span>
  )
}

const CHART_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const FULL_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const CHART_COLORS = ['#16877d', '#397bad', '#c57b19', '#7659a8', '#cf5d72', '#4d8290']

function MonthlyEquipmentChart({ series }: { series: Metrics['monthly_equipment_appointments'] }) {
  const maxValue = Math.max(1, ...series.flatMap((item) => item.monthly_counts))
  if (series.length === 0) return <div className="chart-empty">ยังไม่มีรอบ PM ในแผนปีนี้</div>
  return (
    <div className="appointment-chart" role="img" aria-label="แผนภูมิจำนวนเครื่องตามแผน PM แยกตามเดือนและชื่ออุปกรณ์">
      <div className="chart-legend">
        {series.map((item, index) => <span key={item.equipment_name}><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />{item.equipment_name}<b>{item.total.toLocaleString('th-TH')}</b></span>)}
      </div>
      <div className="chart-scroll">
        <div className="chart-months">
          {CHART_MONTHS.map((month, monthIndex) => {
            const monthTotal = series.reduce((total, item) => total + (item.monthly_counts[monthIndex] ?? 0), 0)
            return <div className="chart-month" key={month}>
              <strong>{monthTotal || '—'}</strong>
              <div className="chart-bars">
                {series.map((item, seriesIndex) => {
                  const value = item.monthly_counts[monthIndex] ?? 0
                  return <i key={item.equipment_name} style={{ height: `${Math.max(value ? 8 : 0, (value / maxValue) * 100)}%`, background: CHART_COLORS[seriesIndex % CHART_COLORS.length] }} title={`${month} ${item.equipment_name}: ${value} เครื่องตามแผน`} />
                })}
              </div>
              <span>{month}</span>
            </div>
          })}
        </div>
      </div>
    </div>
  )
}

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  UNSCHEDULED: 'ยังไม่กำหนดวัน',
  PENDING_CONFIRMATION: 'รอยืนยัน',
  CONFIRMED: 'ยืนยันแล้ว',
  RESCHEDULE_REQUESTED: 'ขอเลื่อนนัด',
}

function MonthlyAppointmentPlans({ groups }: { groups: Metrics['monthly_appointment_plans'] }) {
  const [selectedMonth, setSelectedMonth] = useState(0)
  const visibleGroups = selectedMonth ? groups.filter((group) => group.month === selectedMonth) : groups
  const total = groups.reduce((sum, group) => sum + group.appointments.length, 0)
  if (groups.length === 0) return null
  return (
    <section className="monthly-plan-list">
      <div className="monthly-plan-heading">
        <div><h3>เครื่องตามแผนแต่ละเดือน</h3><p>แสดงทุกรอบในแผน PM แม้ยังไม่ได้รับวันนัดจากช่าง</p></div>
        <label>ดูเดือน
          <select value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))}>
            <option value={0}>ทุกเดือน ({total.toLocaleString('th-TH')} รอบ)</option>
            {groups.map((group) => <option key={group.month} value={group.month}>{FULL_MONTHS[group.month - 1]} ({group.appointments.length})</option>)}
          </select>
        </label>
      </div>
      <div className="monthly-plan-groups">
        {visibleGroups.map((group) => <article className="monthly-plan-group" key={group.month}>
          <header><strong>{FULL_MONTHS[group.month - 1]}</strong><span>{group.appointments.length.toLocaleString('th-TH')} รอบ</span></header>
          <div>
            {group.appointments.map((appointment) => <div className="appointment-plan-row" key={appointment.pm_slot_id}>
              {appointment.scheduled_date
                ? <time dateTime={appointment.scheduled_date}>{new Date(`${appointment.scheduled_date}T00:00:00Z`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })}</time>
                : <span className="date-pending">รอวันนัด</span>}
              <p><strong>{appointment.hospital_name}</strong><small>{[appointment.equipment_name, appointment.model && `รุ่น ${appointment.model}`, appointment.serial_number && `เลขเครื่อง ${appointment.serial_number}`, appointment.room_location && `สถานที่ ${appointment.room_location}`].filter(Boolean).join(' · ')}</small></p>
              <span className={`status-pill ${appointment.status.toLowerCase()}`}>{APPOINTMENT_STATUS_LABELS[appointment.status] ?? appointment.status}</span>
            </div>)}
          </div>
        </article>)}
      </div>
    </section>
  )
}

export function Dashboard() {
  const today = getBangkokDate()
  const currentYear = today.year
  const buddhistYear = currentYear + 543
  const [year, setYear] = useState(() => getBangkokDate().year)
  const query = useQuery({
    queryKey: ['dashboard', year],
    queryFn: () => api<Metrics>(`/dashboard?year=${year}`),
  })
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health') })
  const user = useQuery({ queryKey: ['current-user'], queryFn: () => api<{ role: string }>('/auth/me') })
  const data = query.data
  const tasks = [
    {
      title: `รอบ PM เดือน${FULL_MONTHS[today.month - 1]}ที่ยังไม่มีวันนัด`,
      count: (year === currentYear ? data?.monthly_appointment_plans.find((group) => group.month === today.month)?.appointments : undefined)
        ?.filter((item) => item.status === 'UNSCHEDULED').length ?? 0,
      to: `/slots?unscheduled=1&year=${currentYear}&month=${today.month}`,
      icon: Wrench, tone: 'blue', scope: 'ปีปัจจุบัน', visible: year === currentYear,
    },
    {
      title: 'นัดที่เลยวันแล้วยังรอยืนยัน', count: data?.past_due_unconfirmed ?? 0,
      to: `/calendar?overdue=1&year=${year}`, icon: Clock3, tone: 'amber', scope: 'ปีแผนที่เลือก', visible: true,
    },
    {
      title: 'คำขอเลื่อนนัดรออนุมัติ', count: data?.reschedule_requests ?? 0,
      to: `/reschedules?year=${year}`, icon: CalendarCheck2, tone: 'amber', scope: 'ปีแผนที่เลือก', visible: user.data?.role === 'ADMIN',
    },
    {
      title: 'ตารางจากช่างรออนุมัติ', count: data?.pending_approval ?? 0,
      to: '/intakes?ready=1', icon: Layers3, tone: 'blue', scope: 'ทุกปี', visible: user.data?.role === 'ADMIN',
    },
    {
      title: 'งาน LINE ส่งไม่สำเร็จหรือรอตรวจสอบ', count: data?.failed_notifications ?? 0,
      to: '/notifications?issues=1', icon: AlertTriangle, tone: 'red', scope: 'ทุกปี', visible: user.data?.role === 'ADMIN',
    },
  ].filter((task) => task.visible)
  const integrationStatus = (name: string) => health.data?.integrations[name] ?? 'กำลังตรวจสอบ'
  const integrationTone = (value: string) => value === 'configured' || value === 'enabled' ? 'ok' : value === 'mock' ? 'mock' : 'off'
  return (
    <>
      <section className="page-heading">
        <div><p className="eyebrow">ศูนย์ควบคุมงานบริการ</p><h1>ภาพรวมการนัดหมาย PM</h1><p>ติดตามภาระตามแผนและสถานะนัดหมาย โดยไม่อนุมานผลการเข้าบริการ</p></div>
        <div className="heading-actions">
          <label>ปีแผน<select value={year} onChange={(event) => setYear(Number(event.target.value))}><option value={currentYear}>{buddhistYear}</option><option value={currentYear + 1}>{buddhistYear + 1}</option></select></label>
          <button className="secondary" onClick={() => query.refetch()}><RefreshCcw size={16} /> อัปเดต</button>
        </div>
      </section>
      {query.isError && <div className="callout danger"><AlertTriangle size={20} /><span>โหลดข้อมูลไม่ได้ กรุณาตรวจสอบ API และเข้าสู่ระบบ</span></div>}
      <section className="metrics-grid">
        <MetricCard title="รอบ PM ทั้งปี" value={data?.total_pm_slots ?? 0} note={`แผนปี ${year + 543}`} tone="navy" icon={Layers3} />
        <MetricCard title="โรงพยาบาลยืนยัน" value={data?.confirmed_appointments ?? 0} note="ยืนยันวันนัดล่วงหน้า" tone="green" icon={CircleCheckBig} />
        <MetricCard title="รอการยืนยัน" value={data?.pending_confirmation ?? 0} note="ส่งข้อเสนอแล้ว" tone="amber" icon={Clock3} />
        <MetricCard title="ยังไม่ได้นัด" value={data?.unscheduled_slots ?? 0} note="PM Slot ไม่มีนัดปัจจุบัน" tone="blue" icon={CalendarCheck2} />
      </section>
      <section className="dashboard-columns">
        <article className="panel">
          <div className="panel-header"><h2>งานค้าง</h2></div>
          <div className="queue-list">
            {tasks.map(({ title, to, count, icon: Icon, tone, scope }) => (
              <Link className="queue-link" key={to} to={to}>
                <span className={`queue-icon ${tone}`}><Icon aria-hidden="true" /></span>
                <p><strong>{title}</strong><small>{scope}</small></p>
                <b>{data ? count.toLocaleString('th-TH') : '—'}</b>
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </article>
        <article className="panel health-panel">
          <div className="panel-header"><div><span className="panel-kicker">INTEGRATION HEALTH</span><h2>สถานะการเชื่อมต่อ</h2></div></div>
          {['line', 'google', 'gemini'].map((name) => { const value = integrationStatus(name); return <div className="health-row" key={name}><span><i className={`status-dot ${integrationTone(value)}`} />{name === 'line' ? 'LINE Messaging API' : name === 'google' ? 'Google Workspace' : 'Gemini'}</span><em>{value}</em></div> })}
          <div className="health-row"><span><i className={(data?.failed_notifications ?? 0) > 0 ? 'status-dot error' : 'status-dot ok'} /> Notification jobs</span><em>{data?.failed_notifications ?? 0} ผิดพลาด</em></div>
        </article>
      </section>
      <article className="panel chart-panel">
        <div className="panel-header"><div><span className="panel-kicker">MONTHLY PM PLAN</span><h2>จำนวนเครื่องตามแผน PM รายเดือน</h2><p>นับจากรอบ PM ในแผนของปีที่เลือก แยกตามชื่ออุปกรณ์ ไม่จำเป็นต้องมีวันนัดแล้ว</p></div><RecordCount total={data?.monthly_equipment_appointments.reduce((sum, item) => sum + item.total, 0)} label="เครื่อง-เดือน" fetching={query.isFetching} /></div>
        <MonthlyEquipmentChart series={data?.monthly_equipment_appointments ?? []} />
        <MonthlyAppointmentPlans groups={data?.monthly_appointment_plans ?? []} />
      </article>
      <div className="scope-note"><CalendarCheck2 size={18} /><span><strong>ความหมายของ “ยืนยันแล้ว”</strong> โรงพยาบาลยอมรับวันนัดล่วงหน้า ระบบไม่ถือว่าเป็นหลักฐานว่างาน PM ดำเนินการเสร็จแล้ว</span></div>
    </>
  )
}

export function Placeholder({ title }: { title: string }) {
  return <section className="page-heading"><div><p className="eyebrow">BA_PMnotification</p><h1>{title}</h1><p>โมดูลนี้เชื่อมกับ business API และสิทธิ์ผู้ใช้งานจากระบบกลาง</p></div></section>
}

type Hospital = { id: string; hospital_code: string; hospital_name: string; active: boolean }
type Equipment = { id: string; equipment_code: string; hospital_id: string; equipment_name: string; model: string | null; serial_number: string | null; room_location?: string | null; active: boolean }
const EQUIPMENT_NAMES = ['Varian', 'C-Rad', 'Chiller', 'VisionRT']

function normalizeEquipmentNumber(form: { equipment_name: string; serial_number: string }) {
  const serialNumber = form.serial_number.trim()
  if (!serialNumber) return ''
  const isChiller = form.equipment_name.toLowerCase() === 'chiller'
  const baseSerialNumber = serialNumber.replace(/-CH$/i, '')
  return isChiller ? `${baseSerialNumber}-CH` : baseSerialNumber
}

function equipmentPlanLabel(item: Equipment, hospitalName?: string) {
  return [
    hospitalName || 'ไม่พบโรงพยาบาล',
    item.equipment_name,
    item.model ? `รุ่น ${item.model}` : null,
    item.serial_number ? `เลขเครื่อง ${item.serial_number}` : null,
    item.room_location ? `สถานที่ ${item.room_location}` : null,
  ].filter(Boolean).join(' · ')
}

function equipmentDetailLabel(item: Equipment) {
  return [
    item.equipment_name,
    item.model ? `รุ่น ${item.model}` : null,
    item.serial_number ? `เลขเครื่อง ${item.serial_number}` : null,
    item.room_location ? `สถานที่ ${item.room_location}` : null,
  ].filter(Boolean).join(' · ')
}

export function HospitalsPage() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['hospitals', 'active'], queryFn: () => api<Hospital[]>('/hospitals?active=true') })
  const archived = useQuery({ queryKey: ['hospitals', 'archive'], queryFn: () => api<Hospital[]>('/hospitals?active=false') })
  const [form, setForm] = useState({ hospital_code: '', hospital_name: '' })
  const [savedHospital, setSavedHospital] = useState('')
  const hospitalNameInput = useRef<HTMLInputElement>(null)
  const create = useMutation({
    mutationFn: () => api<Hospital>('/hospitals', { method: 'POST', body: JSON.stringify({ ...form, hospital_name: form.hospital_name.trim(), hospital_code: form.hospital_code.trim() || null }) }),
    onSuccess: async (hospital) => {
      setSavedHospital(hospital.hospital_name)
      setForm({ hospital_code: '', hospital_name: '' })
      await client.invalidateQueries({ queryKey: ['hospitals'] })
      hospitalNameInput.current?.focus()
    },
  })
  const archive = useMutation({ mutationFn: (id: string) => api<Hospital>(`/hospitals/${id}`, { method: 'DELETE' }), onSuccess: () => { client.invalidateQueries({ queryKey: ['hospitals'] }); client.invalidateQueries({ queryKey: ['equipment'] }); client.invalidateQueries({ queryKey: ['slots'] }); client.invalidateQueries({ queryKey: ['appointments'] }) } })
  const remove = useMutation({ mutationFn: (id: string) => api<Hospital>(`/hospitals/${id}/permanent`, { method: 'DELETE' }), onSuccess: () => client.invalidateQueries({ queryKey: ['hospitals'] }) })
  return <>
    <section className="page-heading"><div><p className="eyebrow">MASTER DATA</p><h1>โรงพยาบาล</h1><p>ระบบสร้างรหัสภายในอัตโนมัติ และใช้ aliases เพื่อจับคู่ชื่อจากตารางช่าง</p></div></section>
    <section className="workspace-grid">
      <article className="panel"><div className="panel-header"><h2>รายการโรงพยาบาล</h2><RecordCount total={query.data?.length} label="โรงพยาบาล" fetching={query.isFetching} /></div>
        <div className="data-list">{query.data?.map((hospital) => <div key={hospital.id}><p><strong>{hospital.hospital_name}</strong><small>รหัสภายใน {hospital.hospital_code}</small></p><i className="active-state">ใช้งาน</i><button className="text-button" type="button" onClick={() => window.confirm(`เก็บ ${hospital.hospital_name} เข้า Archive ใช่หรือไม่\n\nอุปกรณ์ แผน PM และนัดที่ยังเปิดอยู่จะถูกปิดตาม`) && archive.mutate(hospital.id)}>เก็บเข้า Archive</button></div>)}</div>
      </article>
      <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); create.mutate() }}>
        <div><span className="panel-kicker">ADD MASTER DATA</span><h2>เพิ่มโรงพยาบาล</h2></div>
        <label>ชื่อโรงพยาบาล<input ref={hospitalNameInput} value={form.hospital_name} onChange={(event) => { setForm({ ...form, hospital_name: event.target.value }); setSavedHospital(''); create.reset() }} required /></label>
        {savedHospital && <div className="success-note">บันทึก {savedHospital} แล้ว · กรอกโรงพยาบาลถัดไปได้เลย</div>}
        {(create.error || archive.error) && <div className="login-error">{(create.error || archive.error)?.message}</div>}
        <button className="primary" disabled={create.isPending || !form.hospital_name.trim()}>บันทึกโรงพยาบาล</button>
      </form>
    </section>
    <article className="panel"><div className="panel-header"><h2>Archive โรงพยาบาล</h2><RecordCount total={archived.data?.length} label="โรงพยาบาล" fetching={archived.isFetching} /></div>{remove.error && <div className="login-error">{remove.error.message}</div>}<div className="data-list">{archived.data?.map((hospital) => <div key={hospital.id}><p><strong>{hospital.hospital_name}</strong><small>{hospital.hospital_code}</small></p><i>Archived</i><button className="text-button" type="button" onClick={() => window.confirm(`ลบ ${hospital.hospital_name} ถาวรใช่หรือไม่\n\nทำได้เมื่อไม่มีอุปกรณ์ นัดหมาย หรือกลุ่ม LINE อ้างอิงเท่านั้น`) && remove.mutate(hospital.id)}>ลบถาวร</button></div>)}{archived.data?.length === 0 && <div className="empty-state">ยังไม่มีโรงพยาบาลใน Archive</div>}</div></article>
  </>
}

export function PlannerPage() {
  const equipment = useQuery({ queryKey: ['equipment'], queryFn: () => api<Equipment[]>('/equipment') })
  const hospitals = useQuery({ queryKey: ['hospitals', 'active'], queryFn: () => api<Hospital[]>('/hospitals?active=true') })
  const client = useQueryClient()
  const [hospitalId, setHospitalId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [frequency, setFrequency] = useState(4)
  const [startMonth, setStartMonth] = useState(() => getBangkokDate().month)
  const [year, setYear] = useState(() => getBangkokDate().year)
  const activeHospitalIds = useMemo(() => new Set(hospitals.data?.map((hospital) => hospital.id)), [hospitals.data])
  const preview = useQuery({
    queryKey: ['plan-preview', year, frequency, startMonth],
    queryFn: () => api<{ display_periods_th: string[] }>('/plans/preview', {
      method: 'POST', body: JSON.stringify({ plan_year: year, annual_frequency: frequency, planning_mode: 'AUTOMATIC', start_month: startMonth }),
    }),
  })
  const approve = useMutation({
    mutationFn: () => api('/plans/approve', {
      method: 'POST',
      body: JSON.stringify({
        equipment_id: equipmentId,
        plan_year: year,
        annual_frequency: frequency,
        planning_mode: 'AUTOMATIC',
        start_month: startMonth,
      }),
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['slots'] }),
  })
  const recalculate = useMutation({
    mutationFn: () => api('/plans/recalculate', {
      method: 'PUT',
      body: JSON.stringify({
        equipment_id: equipmentId,
        plan_year: year,
        annual_frequency: frequency,
        planning_mode: 'AUTOMATIC',
        start_month: startMonth,
      }),
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['slots'] }),
  })
  return <>
    <section className="page-heading"><div><p className="eyebrow">ANNUAL PLANNING</p><h1>วางแผน PM รายปี</h1><p>Preview ไม่เขียนข้อมูลจริงจนกว่า Admin จะเลือกอุปกรณ์และอนุมัติ</p></div></section>
    <section className="planner-layout">
      <form className="panel form-panel" onSubmit={(event) => event.preventDefault()}>
        <label>โรงพยาบาล<select value={hospitalId} onChange={(event) => { setHospitalId(event.target.value); setEquipmentId(''); approve.reset(); recalculate.reset() }} required><option value="">เลือกโรงพยาบาล</option>{hospitals.data?.map((hospital) => <option value={hospital.id} key={hospital.id}>{hospital.hospital_name}</option>)}</select></label>
        <label>อุปกรณ์<select value={equipmentId} disabled={!hospitalId} onChange={(event) => { setEquipmentId(event.target.value); approve.reset(); recalculate.reset() }} required><option value="">{hospitalId ? 'เลือกอุปกรณ์' : 'เลือกโรงพยาบาลก่อน'}</option>{equipment.data?.filter((item) => item.active && activeHospitalIds.has(item.hospital_id) && item.hospital_id === hospitalId).map((item) => <option value={item.id} key={item.id}>{equipmentDetailLabel(item)}</option>)}</select></label>
        <label>ปีแผน (พ.ศ.)<input type="number" value={year + 543} onChange={(event) => { setYear(Number(event.target.value) - 543); approve.reset(); recalculate.reset() }} /></label>
        <label>จำนวนครั้งต่อปี<select value={frequency} onChange={(event) => { setFrequency(Number(event.target.value)); approve.reset(); recalculate.reset() }}>{[1,2,3,4,6,12].map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>เดือนเริ่มกระจาย<select value={startMonth} onChange={(event) => { setStartMonth(Number(event.target.value)); approve.reset(); recalculate.reset() }}>{['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'].map((month, index) => <option value={index + 1} key={month}>{month}</option>)}</select></label>
        <button className="secondary" type="button" disabled={preview.isFetching} onClick={() => preview.refetch()}>{preview.isFetching ? 'กำลังคำนวณ…' : 'คำนวณรอบใหม่'}</button>
        <button className="primary" type="button" disabled={!preview.data || !equipmentId || approve.isPending} onClick={() => approve.mutate()}>อนุมัติและสร้าง PM Slots</button>
        <button className="secondary" type="button" disabled={!preview.data || !equipmentId || recalculate.isPending} onClick={() => window.confirm('คำนวณรอบของแผนเดิมใหม่ใช่หรือไม่ ระบบจะทำได้เฉพาะแผนที่ยังไม่มีนัดหมาย') && recalculate.mutate()}>คำนวณแผนเดิมใหม่</button>
        {approve.isSuccess && <div className="success-note">อนุมัติแผนและสร้าง Slots สำเร็จ</div>}
        {recalculate.isSuccess && <div className="success-note">คำนวณรอบของแผนเดิมใหม่แล้ว</div>}
        {(approve.error || recalculate.error) && <div className="login-error">{(approve.error || recalculate.error)?.message}</div>}
      </form>
      <article className="panel preview-panel"><span className="panel-kicker">PLAN PREVIEW</span><div className="panel-header"><h2>รอบที่เสนอ</h2><RecordCount total={preview.data?.display_periods_th.length} label="รอบ" fetching={preview.isFetching} /></div>{preview.isFetching ? <p>กำลังคำนวณรอบ…</p> : preview.data ? <div className="month-grid">{preview.data.display_periods_th.map((period) => <span key={period}>{period}</span>)}</div> : <p>ไม่สามารถคำนวณ Preview ได้</p>}{preview.error && <div className="login-error">{preview.error.message}</div>}<div className="scope-note">ระบบคำนวณใหม่อัตโนมัติเมื่อเปลี่ยนปี จำนวนครั้ง หรือเดือนเริ่มต้น และแสดงปีให้ชัดเจนเมื่อรอบข้ามปี</div></article>
    </section>
  </>
}

export function EquipmentPage() {
  const client = useQueryClient()
  const hospitals = useQuery({ queryKey: ['hospitals', 'active'], queryFn: () => api<Hospital[]>('/hospitals?active=true') })
  const equipment = useQuery({ queryKey: ['equipment'], queryFn: () => api<Equipment[]>('/equipment') })
  const me = useQuery({ queryKey: ['current-user'], queryFn: () => api<{ role: string }>('/auth/me') })
  const [form, setForm] = useState({ hospital_id: '', equipment_name: '', model: '', serial_number: '', room_location: '' })
  const create = useMutation({
    mutationFn: () => api('/equipment', { method: 'POST', body: JSON.stringify({ ...form, model: form.model || null, serial_number: normalizeEquipmentNumber(form) || null, room_location: form.room_location || null }) }),
    onSuccess: () => { setForm({ hospital_id: '', equipment_name: '', model: '', serial_number: '', room_location: '' }); client.invalidateQueries({ queryKey: ['equipment'] }) },
  })
  const archive = useMutation({
    mutationFn: (id: string) => api<Equipment>(`/equipment/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['equipment'] })
      client.invalidateQueries({ queryKey: ['equipment-archive'] })
      client.invalidateQueries({ queryKey: ['slots'] })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['appointments'] })
    },
  })
  const hospitalNames = useMemo(() => new Map(hospitals.data?.map((hospital) => [hospital.id, hospital.hospital_name])), [hospitals.data])
  const activeHospitalIds = useMemo(() => new Set(hospitals.data?.map((hospital) => hospital.id)), [hospitals.data])
  const activeEquipment = useMemo(
    () => equipment.data?.filter((item) => item.active && activeHospitalIds.has(item.hospital_id)) ?? [],
    [equipment.data, activeHospitalIds],
  )
  return <>
    <section className="page-heading"><div><p className="eyebrow">MASTER DATA</p><h1>ฐานข้อมูลอุปกรณ์</h1><p>ระบบสร้างรหัสภายในให้อัตโนมัติ ผู้ใช้ไม่ต้องกรอกรหัส · อุปกรณ์ที่เก็บแล้วจะอยู่ใน Archive และจะปิดแผน PM ที่ยังใช้งานอยู่ตามไปด้วย</p></div></section>
    <section className="workspace-grid">
      <article className="panel">
        <div className="panel-header"><h2>รายการอุปกรณ์</h2><RecordCount total={equipment.data ? activeEquipment.length : undefined} label="อุปกรณ์" fetching={equipment.isFetching} /></div>
        <div className="data-list">{activeEquipment.map((item) => <div key={item.id}><p><strong>{item.equipment_name}</strong><small>{hospitalNames.get(item.hospital_id) ?? 'ไม่พบโรงพยาบาล'}{item.model ? ` · รุ่น ${item.model}` : ''}{item.serial_number ? ` · เลขเครื่อง ${item.serial_number}` : ''}{item.room_location ? ` · สถานที่ ${item.room_location}` : ''}</small></p><i className="active-state">ใช้งาน</i>{me.data?.role === 'ADMIN' && <button className="text-button" type="button" onClick={() => window.confirm(`เก็บ ${item.equipment_name} เข้า Archive ใช่หรือไม่`) && archive.mutate(item.id)}>เก็บเข้า Archive</button>}</div>)}</div>
      </article>
      <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); create.mutate() }}>
        <div><span className="panel-kicker">ADD EQUIPMENT</span><h2>เพิ่มอุปกรณ์</h2></div>
        <label>โรงพยาบาล<select value={form.hospital_id} onChange={(event) => setForm({ ...form, hospital_id: event.target.value })} required><option value="">เลือกโรงพยาบาล</option>{hospitals.data?.map((hospital) => <option value={hospital.id} key={hospital.id}>{hospital.hospital_name}</option>)}</select></label>
        <label>ชื่ออุปกรณ์<select value={form.equipment_name} onChange={(event) => setForm({ ...form, equipment_name: event.target.value })} required><option value="">เลือกชื่ออุปกรณ์</option>{EQUIPMENT_NAMES.map((name) => <option value={name} key={name}>{name}</option>)}</select></label>
        <label>รุ่น<input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} placeholder="ถ้ามีให้กรอก" /></label>
        <label>เลขเครื่อง<input value={form.serial_number} onChange={(event) => setForm({ ...form, serial_number: event.target.value })} onBlur={() => setForm({ ...form, serial_number: normalizeEquipmentNumber(form) })} required placeholder="เช่น 001" />{form.equipment_name === 'Chiller' && <small>ระบบจะเติม -CH ต่อท้ายอัตโนมัติ</small>}</label>
        <label>สถานที่ติดตั้ง<input value={form.room_location} onChange={(event) => setForm({ ...form, room_location: event.target.value })} /></label>
        {(create.error || archive.error) && <div className="login-error">{(create.error || archive.error)?.message}</div>}
        <button className="primary" disabled={create.isPending}>บันทึกอุปกรณ์</button>
      </form>
    </section>
  </>
}

export function EquipmentArchivePage() {
  const client = useQueryClient()
  const hospitals = useQuery({ queryKey: ['hospitals', 'all'], queryFn: () => api<Hospital[]>('/hospitals') })
  const archived = useQuery({ queryKey: ['equipment-archive'], queryFn: () => api<Equipment[]>('/equipment/archive') })
  const remove = useMutation({
    mutationFn: (id: string) => api<Equipment>(`/equipment/${id}/permanent`, { method: 'DELETE' }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['equipment-archive'] }); client.invalidateQueries({ queryKey: ['equipment'] }) },
  })
  const hospitalNames = useMemo(() => new Map(hospitals.data?.map((hospital) => [hospital.id, hospital.hospital_name])), [hospitals.data])
  return <>
    <section className="page-heading"><div><p className="eyebrow">EQUIPMENT ARCHIVE</p><h1>Archive อุปกรณ์</h1><p>อุปกรณ์ที่เก็บจากหน้าฐานข้อมูลอุปกรณ์ การลบถาวรทำได้เฉพาะหน้านี้และเฉพาะ Admin ถ้ามีนัดหมายอยู่ ระบบจะให้เก็บประวัติไว้</p></div></section>
    <article className="panel">
      <div className="panel-header"><h2>รายการใน Archive</h2><RecordCount total={archived.data?.length} label="อุปกรณ์" fetching={archived.isFetching} /></div>
      {remove.error && <div className="login-error">{remove.error.message}</div>}
      <div className="data-list">{archived.data?.map((item) => <div key={item.id}><p><strong>{item.equipment_name}</strong><small>{item.equipment_code} · {hospitalNames.get(item.hospital_id) ?? 'ไม่พบโรงพยาบาล'}{item.model ? ` · รุ่น ${item.model}` : ''}{item.serial_number ? ` · เลขเครื่อง ${item.serial_number}` : ''}</small></p><i>Archived</i><button className="text-button" type="button" onClick={() => window.confirm(`ลบ ${item.equipment_name} ถาวรใช่หรือไม่\n\nแผน PM ที่ปิดแล้วจะถูกลบด้วย และการลบนี้ย้อนกลับไม่ได้`) && remove.mutate(item.id)}>ลบถาวร</button></div>)}{archived.data?.length === 0 && <div className="empty-state">ยังไม่มีอุปกรณ์ใน Archive</div>}</div>
    </article>
  </>
}

export function DatabaseEntryPage() {
  const client = useQueryClient();
  const hospitals = useQuery({
    queryKey: ["hospitals", "active"],
    queryFn: () => api<Hospital[]>("/hospitals?active=true"),
  });
  const equipment = useQuery({
    queryKey: ["equipment"],
    queryFn: () => api<Equipment[]>("/equipment"),
  });
  const activeHospitalIds = useMemo(
    () => new Set(hospitals.data?.map((hospital) => hospital.id)),
    [hospitals.data],
  );
  const hospitalById = useMemo(
    () => new Map(hospitals.data?.map((hospital) => [hospital.id, hospital])),
    [hospitals.data],
  );
  const activeEquipment = useMemo(
    () =>
      equipment.data?.filter(
        (item) => item.active && activeHospitalIds.has(item.hospital_id),
      ) ?? [],
    [equipment.data, activeHospitalIds],
  );
  const [hospitalForm, setHospitalForm] = useState({ hospital_name: "" });
  const [savedHospital, setSavedHospital] = useState("");
  const [savedEquipment, setSavedEquipment] = useState("");
  const [savedPlanEquipmentId, setSavedPlanEquipmentId] = useState("");
  const hospitalNameInput = useRef<HTMLInputElement>(null);
  const [equipmentForm, setEquipmentForm] = useState({
    hospital_id: "",
    equipment_name: "",
    model: "",
    serial_number: "",
    room_location: "",
  });
  const [planForm, setPlanForm] = useState(() => {
    const today = getBangkokDate();
    return {
      equipment_id: "",
      year: today.year,
      frequency: 4,
      start_month: today.month,
    };
  });
  const [planPreview, setPlanPreview] = useState<string[]>([]);
  const [editingHospital, setEditingHospital] = useState<Hospital | null>(null);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(
    null,
  );
  const createHospital = useMutation({
    mutationFn: () =>
      api<Hospital>("/hospitals", {
        method: "POST",
        body: JSON.stringify(hospitalForm),
      }),
    onSuccess: async (hospital) => {
      setSavedHospital(hospital.hospital_name);
      setHospitalForm({ hospital_name: "" });
      setEquipmentForm((current) => ({
        ...current,
        hospital_id: hospital.id,
      }));
      await client.invalidateQueries({ queryKey: ["hospitals"] });
      hospitalNameInput.current?.focus();
    },
  });
  const updateHospital = useMutation({
    mutationFn: () =>
      api<Hospital>(`/hospitals/${editingHospital?.id}`, {
        method: "PATCH",
        body: JSON.stringify(hospitalForm),
      }),
    onSuccess: () => {
      setEditingHospital(null);
      setHospitalForm({ hospital_name: "" });
      client.invalidateQueries({ queryKey: ["hospitals"] });
    },
  });
  const deactivateHospital = useMutation({
    mutationFn: (id: string) =>
      api<Hospital>(`/hospitals/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["hospitals"] }),
  });
  const createEquipment = useMutation({
    mutationFn: () =>
      api<Equipment>("/equipment", {
        method: "POST",
        body: JSON.stringify({
          ...equipmentForm,
          model: equipmentForm.model || null,
          serial_number: normalizeEquipmentNumber(equipmentForm) || null,
          room_location: equipmentForm.room_location || null,
        }),
      }),
    onMutate: () => setSavedEquipment(""),
    onSuccess: async (createdEquipment) => {
      setSavedEquipment(equipmentDetailLabel(createdEquipment));
      setSavedPlanEquipmentId("");
      setPlanForm((current) => ({
        ...current,
        equipment_id: createdEquipment.id,
      }));
      setPlanPreview([]);
      setEquipmentForm({
        hospital_id: "",
        equipment_name: "",
        model: "",
        serial_number: "",
        room_location: "",
      });
      await client.invalidateQueries({ queryKey: ["equipment"] });
    },
  });
  const updateEquipment = useMutation({
    mutationFn: () =>
      api<Equipment>(`/equipment/${editingEquipment?.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...equipmentForm,
          model: equipmentForm.model || null,
          serial_number: normalizeEquipmentNumber(equipmentForm) || null,
          room_location: equipmentForm.room_location || null,
        }),
      }),
    onSuccess: () => {
      setEditingEquipment(null);
      setEquipmentForm({
        hospital_id: "",
        equipment_name: "",
        model: "",
        serial_number: "",
        room_location: "",
      });
      client.invalidateQueries({ queryKey: ["equipment"] });
    },
  });
  const deactivateEquipment = useMutation({
    mutationFn: (id: string) =>
      api<Equipment>(`/equipment/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["equipment"] });
      client.invalidateQueries({ queryKey: ["equipment-archive"] });
      client.invalidateQueries({ queryKey: ["slots"] });
      client.invalidateQueries({ queryKey: ["dashboard"] });
      client.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
  const previewPlan = useMutation({
    mutationFn: () =>
      api<{ display_periods_th: string[] }>("/plans/preview", {
        method: "POST",
        body: JSON.stringify({
          plan_year: planForm.year,
          annual_frequency: planForm.frequency,
          planning_mode: "AUTOMATIC",
          start_month: planForm.start_month,
        }),
      }),
    onMutate: () => setSavedPlanEquipmentId(""),
    onSuccess: (data) => setPlanPreview(data.display_periods_th),
  });
  const createPlan = useMutation({
    mutationFn: () =>
      api("/plans/approve", {
        method: "POST",
        body: JSON.stringify({
          equipment_id: planForm.equipment_id,
          plan_year: planForm.year,
          annual_frequency: planForm.frequency,
          planning_mode: "AUTOMATIC",
          start_month: planForm.start_month,
        }),
      }),
    onSuccess: async () => {
      setSavedPlanEquipmentId(planForm.equipment_id);
      setPlanPreview([]);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["slots"] }),
        client.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
  });
  const recalculatePlan = useMutation({
    mutationFn: () =>
      api("/plans/recalculate", {
        method: "PUT",
        body: JSON.stringify({
          equipment_id: planForm.equipment_id,
          plan_year: planForm.year,
          annual_frequency: planForm.frequency,
          planning_mode: "AUTOMATIC",
          start_month: planForm.start_month,
        }),
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["slots"] });
      client.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
  const months = [
    "มกราคม",
    "กุมภาพันธ์",
    "มีนาคม",
    "เมษายน",
    "พฤษภาคม",
    "มิถุนายน",
    "กรกฎาคม",
    "สิงหาคม",
    "กันยายน",
    "ตุลาคม",
    "พฤศจิกายน",
    "ธันวาคม",
  ];
  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">DATABASE ENTRY</p>
          <h1>กรอกข้อมูลฐานข้อมูล</h1>
          <p>
            หน้า Admin สำหรับเพิ่ม แก้ไข และปิดใช้งานข้อมูลหลัก
            ข้อมูลจะบันทึกเข้า SQL Server
          </p>
        </div>
      </section>
      <section className="workspace-grid">
        <form
          className="panel form-panel"
          onSubmit={(event) => {
            event.preventDefault();
            editingHospital ? updateHospital.mutate() : createHospital.mutate();
          }}
        >
          <div>
            <span className="panel-kicker">STEP 1</span>
            <h2>{editingHospital ? "แก้ไขโรงพยาบาล" : "เพิ่มโรงพยาบาล"}</h2>
          </div>
          <label>
            ชื่อโรงพยาบาล
            <input
              ref={hospitalNameInput}
              value={hospitalForm.hospital_name}
              onChange={(event) => {
                setHospitalForm({
                  ...hospitalForm,
                  hospital_name: event.target.value,
                });
                setSavedHospital("");
                createHospital.reset();
                updateHospital.reset();
              }}
              required
            />
          </label>
          {savedHospital && !editingHospital && (
            <div className="success-note">
              บันทึก {savedHospital} แล้ว · ระบบเลือกโรงพยาบาลนี้ในขั้นเพิ่มอุปกรณ์ให้แล้ว
              และสามารถกรอกโรงพยาบาลถัดไปได้ทันที
            </div>
          )}
          {(createHospital.error || updateHospital.error) && (
            <div className="login-error">
              {(createHospital.error || updateHospital.error)?.message}
            </div>
          )}
          <button
            className="primary"
            disabled={
              createHospital.isPending ||
              updateHospital.isPending ||
              !hospitalForm.hospital_name.trim()
            }
          >
            {editingHospital ? "บันทึกการแก้ไข" : "บันทึกโรงพยาบาล"}
          </button>
          {editingHospital && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                setEditingHospital(null);
                setHospitalForm({ hospital_name: "" });
              }}
            >
              ยกเลิกการแก้ไข
            </button>
          )}
        </form>
        <form
          className="panel form-panel"
          onSubmit={(event) => {
            event.preventDefault();
            editingEquipment
              ? updateEquipment.mutate()
              : createEquipment.mutate();
          }}
        >
          <div>
            <span className="panel-kicker">STEP 2</span>
            <h2>{editingEquipment ? "แก้ไขอุปกรณ์" : "เพิ่มอุปกรณ์"}</h2>
          </div>
          <label>
            โรงพยาบาล
            <select
              value={equipmentForm.hospital_id}
              onChange={(event) =>
                setEquipmentForm({
                  ...equipmentForm,
                  hospital_id: event.target.value,
                })
              }
              required
            >
              <option value="">เลือกโรงพยาบาล</option>
              {hospitals.data?.map((hospital) => (
                <option value={hospital.id} key={hospital.id}>
                  {hospital.hospital_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            ชื่ออุปกรณ์
            <select
              value={equipmentForm.equipment_name}
              onChange={(event) =>
                setEquipmentForm({
                  ...equipmentForm,
                  equipment_name: event.target.value,
                })
              }
              required
            >
              <option value="">เลือกชื่ออุปกรณ์</option>
              {EQUIPMENT_NAMES.map((name) => (
                <option value={name} key={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            รุ่น
            <input
              value={equipmentForm.model}
              onChange={(event) =>
                setEquipmentForm({
                  ...equipmentForm,
                  model: event.target.value,
                })
              }
              placeholder="ถ้ามีให้กรอก"
            />
          </label>
          <label>
            เลขเครื่อง
            <input
              value={equipmentForm.serial_number}
              onChange={(event) =>
                setEquipmentForm({
                  ...equipmentForm,
                  serial_number: event.target.value,
                })
              }
              onBlur={() =>
                setEquipmentForm({
                  ...equipmentForm,
                  serial_number: normalizeEquipmentNumber(equipmentForm),
                })
              }
              required
              placeholder="เช่น 001"
            />
            {equipmentForm.equipment_name === "Chiller" && (
              <small>ระบบจะเติม -CH ต่อท้ายอัตโนมัติ</small>
            )}
          </label>
          <label>
            สถานที่ติดตั้ง
            <input
              value={equipmentForm.room_location}
              onChange={(event) =>
                setEquipmentForm({
                  ...equipmentForm,
                  room_location: event.target.value,
                })
              }
            />
          </label>
          {(createEquipment.error || updateEquipment.error) && (
            <div className="login-error">
              {(createEquipment.error || updateEquipment.error)?.message}
            </div>
          )}
          {savedEquipment && !editingEquipment && (
            <div className="success-note">
              บันทึก {savedEquipment} แล้ว · ระบบเลือกอุปกรณ์นี้ในขั้นสร้างแผน PM ให้แล้ว
            </div>
          )}
          <button
            className="primary"
            disabled={createEquipment.isPending || updateEquipment.isPending}
          >
            {editingEquipment ? "บันทึกการแก้ไข" : "บันทึกอุปกรณ์"}
          </button>
          {editingEquipment && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                setEditingEquipment(null);
                setEquipmentForm({
                  hospital_id: "",
                  equipment_name: "",
                  model: "",
                  serial_number: "",
                  room_location: "",
                });
              }}
            >
              ยกเลิกการแก้ไข
            </button>
          )}
        </form>
        <form
          className="panel form-panel"
          onSubmit={(event) => {
            event.preventDefault();
            previewPlan.mutate();
          }}
        >
          <div>
            <span className="panel-kicker">STEP 3</span>
            <h2>สร้างแผน PM</h2>
          </div>
          <label>
            โรงพยาบาลและอุปกรณ์
            <select
              value={planForm.equipment_id}
              onChange={(event) =>
                setPlanForm({ ...planForm, equipment_id: event.target.value })
              }
              required
            >
              <option value="">เลือกโรงพยาบาลและอุปกรณ์</option>
              {equipment.data
                ?.filter(
                  (item) =>
                    item.active && activeHospitalIds.has(item.hospital_id),
                )
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {equipmentPlanLabel(
                      item,
                      hospitalById.get(item.hospital_id)?.hospital_name,
                    )}
                  </option>
                ))}
            </select>
          </label>
          <label>
            ปีแผน (พ.ศ.)
            <input
              type="number"
              value={planForm.year + 543}
              onChange={(event) =>
                setPlanForm({
                  ...planForm,
                  year: Number(event.target.value) - 543,
                })
              }
              required
            />
          </label>
          <label>
            จำนวนครั้งต่อปี
            <select
              value={planForm.frequency}
              onChange={(event) =>
                setPlanForm({
                  ...planForm,
                  frequency: Number(event.target.value),
                })
              }
            >
              {[1, 2, 3, 4, 6, 12].map((value) => (
                <option key={value} value={value}>
                  {value} ครั้ง
                </option>
              ))}
            </select>
          </label>
          <label>
            เดือนเริ่มต้น
            <select
              value={planForm.start_month}
              onChange={(event) =>
                setPlanForm({
                  ...planForm,
                  start_month: Number(event.target.value),
                })
              }
            >
              {months.map((month, index) => (
                <option value={index + 1} key={month}>
                  {month}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            type="submit"
            disabled={previewPlan.isPending}
          >
            ดูตัวอย่างรอบ (ยังไม่บันทึก)
          </button>
          {planPreview.length > 0 && (
            <>
              <div className="month-grid">
                {planPreview.map((month) => (
                  <span key={month}>{month}</span>
                ))}
              </div>
              <div className="scope-note">
                ตัวอย่างนี้ยังไม่ถูกบันทึก กรุณากดปุ่มสีเขียวด้านล่างเพื่อสร้างรอบ PM จริง
              </div>
              <button
                className="primary"
                type="button"
                disabled={createPlan.isPending}
                onClick={() => createPlan.mutate()}
              >
                บันทึกแผนและสร้าง {planPreview.length} รอบ PM
              </button>
              <button
                className="secondary"
                type="button"
                disabled={recalculatePlan.isPending}
                onClick={() =>
                  window.confirm(
                    "คำนวณรอบของแผนเดิมใหม่ใช่หรือไม่ ระบบจะทำได้เฉพาะแผนที่ยังไม่มีนัดหมาย",
                  ) && recalculatePlan.mutate()
                }
              >
                คำนวณแผนเดิมใหม่
              </button>
            </>
          )}
          {(createPlan.error || recalculatePlan.error) && (
            <div className="login-error">
              {(createPlan.error || recalculatePlan.error)?.message}
            </div>
          )}
          {createPlan.isSuccess && savedPlanEquipmentId === planForm.equipment_id && (
            <div className="success-note">
              สร้างแผน PM และรอบ PM แล้ว · <a href="/slots">เปิดหน้ารอบ PM</a>
            </div>
          )}
          {recalculatePlan.isSuccess && (
            <div className="success-note">คำนวณรอบของแผนเดิมใหม่แล้ว</div>
          )}
        </form>
      </section>
      <section className="workspace-grid">
        <article className="panel">
          <div className="panel-header">
            <h2>โรงพยาบาลที่มีอยู่</h2>
            <RecordCount total={hospitals.data?.length} label="โรงพยาบาล" fetching={hospitals.isFetching} />
          </div>
          <div className="data-list">
            {hospitals.data?.map((hospital) => (
              <div key={hospital.id}>
                <p>
                  <strong>{hospital.hospital_name}</strong>
                  <small>รหัสภายใน {hospital.hospital_code}</small>
                </p>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    setEditingHospital(hospital);
                    setHospitalForm({ hospital_name: hospital.hospital_name });
                  }}
                >
                  แก้ไข
                </button>
                <button
                  className="text-button"
                  type="button"
                  onClick={() =>
                    window.confirm(
                      `ปิดใช้งาน ${hospital.hospital_name} ใช่หรือไม่`,
                    ) && deactivateHospital.mutate(hospital.id)
                  }
                >
                  ปิดใช้งาน
                </button>
              </div>
            ))}
          </div>
        </article>
        <article className="panel">
          <div className="panel-header">
            <h2>อุปกรณ์ที่มีอยู่</h2>
            <RecordCount total={equipment.data ? activeEquipment.length : undefined} label="อุปกรณ์" fetching={equipment.isFetching} />
          </div>
          <div className="data-list">
            {activeEquipment.map((item) => (
                <div key={item.id}>
                  <p>
                    <strong>{item.equipment_name}</strong>
                    <small>
                      {hospitalById.get(item.hospital_id)?.hospital_name || "ไม่พบโรงพยาบาล"}
                      {item.model ? ` · รุ่น ${item.model}` : ""}
                      {item.serial_number
                        ? ` · เลขเครื่อง ${item.serial_number}`
                        : ""}
                      {item.room_location
                        ? ` · สถานที่ ${item.room_location}`
                        : ""}
                    </small>
                  </p>
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => {
                      setEditingEquipment(item);
                      setEquipmentForm({
                        hospital_id: item.hospital_id,
                        equipment_name: item.equipment_name,
                        model: item.model || "",
                        serial_number: item.serial_number || "",
                        room_location: item.room_location || "",
                      });
                    }}
                  >
                    แก้ไข
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    onClick={() =>
                      window.confirm(
                        `ปิดใช้งาน ${item.equipment_name} ใช่หรือไม่`,
                      ) && deactivateEquipment.mutate(item.id)
                    }
                  >
                    ปิดใช้งาน
                  </button>
                </div>
              ))}
          </div>
        </article>
      </section>
    </>
  );
}

type Slot = {
  id: string;
  equipment_id: string;
  yearly_plan_id: string;
  plan_year: number;
  planned_month: number;
  active: boolean;
  version: number;
};

export function SlotsPage() {
  const [params] = useSearchParams()
  const unscheduledOnly = params.get('unscheduled') === '1'
  const slots = useQuery({
    queryKey: ["slots"],
    queryFn: () => api<Slot[]>("/slots"),
    refetchOnMount: "always",
  });
  const equipment = useQuery({
    queryKey: ["equipment"],
    queryFn: () => api<Equipment[]>("/equipment"),
    refetchOnMount: "always",
  });
  const hospitals = useQuery({
    queryKey: ["hospitals", "all"],
    queryFn: () => api<Hospital[]>("/hospitals"),
    refetchOnMount: "always",
  });
  const [equipmentId, setEquipmentId] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState(() => params.get('year') ?? '');
  const [month, setMonth] = useState(() => params.get('month') ?? '');
  const plans = useQuery({
    queryKey: ['dashboard', Number(year)],
    queryFn: () => api<Metrics>(`/dashboard?year=${Number(year)}`),
    enabled: unscheduledOnly && Boolean(year),
  })
  const unscheduledIds = useMemo(() => new Set(plans.data?.monthly_appointment_plans.flatMap(
    (group) => group.appointments.filter((item) => item.status === 'UNSCHEDULED').map((item) => item.pm_slot_id),
  )), [plans.data])
  const user = useQuery({ queryKey: ['current-user'], queryFn: () => api<{ role: string }>('/auth/me') })
  const monthNames = [
    "มกราคม",
    "กุมภาพันธ์",
    "มีนาคม",
    "เมษายน",
    "พฤษภาคม",
    "มิถุนายน",
    "กรกฎาคม",
    "สิงหาคม",
    "กันยายน",
    "ตุลาคม",
    "พฤศจิกายน",
    "ธันวาคม",
  ];
  const equipmentById = useMemo(
    () => new Map(equipment.data?.map((item) => [item.id, item])),
    [equipment.data],
  );
  const hospitalById = useMemo(
    () => new Map(hospitals.data?.map((item) => [item.id, item])),
    [hospitals.data],
  );
  const activeHospitalIds = useMemo(
    () => new Set(hospitals.data?.filter((item) => item.active).map((item) => item.id)),
    [hospitals.data],
  );
  const years = useMemo(
    () => [...new Set(slots.data?.map((slot) => slot.plan_year) ?? [])].sort((a, b) => a - b),
    [slots.data],
  );
  const visible = useMemo(
    () => slots.data?.filter((slot) => {
      const item = equipmentById.get(slot.equipment_id);
      return (
        (!unscheduledOnly || unscheduledIds.has(slot.id)) &&
        (!equipmentId || slot.equipment_id === equipmentId) &&
        (!hospitalId || item?.hospital_id === hospitalId) &&
        (!model || item?.model === model) &&
        (!year || slot.plan_year === Number(year)) &&
        (!month || slot.planned_month === Number(month))
      );
    }) ?? [],
    [slots.data, equipmentById, equipmentId, hospitalId, model, year, month, unscheduledOnly, unscheduledIds],
  );
  const models = useMemo(
    () => [...new Set(
      equipment.data
        ?.filter(
          (item) =>
            item.active &&
            activeHospitalIds.has(item.hospital_id) &&
            (!hospitalId || item.hospital_id === hospitalId),
        )
        .map((item) => item.model)
        .filter((item): item is string => Boolean(item)) ?? [],
    )].sort(),
    [equipment.data, activeHospitalIds, hospitalId],
  );
  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">PM SLOTS</p>
          <h1>รอบ PM</h1>
          <p>รอบที่สร้างจาก PM Plan และเชื่อมต่อกับอุปกรณ์จริง</p>
          {unscheduledOnly && <p>เฉพาะรอบที่ยังไม่มีวันนัด · <Link to="/slots" onClick={() => { setYear(''); setMonth('') }}>ดูรอบทั้งหมด</Link></p>}
        </div>
        <div className="heading-actions">
          <button
            className="secondary"
            type="button"
            disabled={slots.isFetching || equipment.isFetching || hospitals.isFetching}
            onClick={() => {
              void slots.refetch();
              void equipment.refetch();
              void hospitals.refetch();
              if (unscheduledOnly && year) void plans.refetch();
            }}
          >
            <RefreshCcw size={16} /> อัปเดตรายการ
          </button>
        </div>
      </section>
      {(slots.error || equipment.error || hospitals.error || plans.error) && (
        <div className="login-error" role="alert">
          {(slots.error || equipment.error || hospitals.error || plans.error)?.message}
        </div>
      )}
      <section className="panel">
        <div className="panel-header">
          <h2>รายการรอบ PM</h2>
          <RecordCount total={slots.data?.length} visible={visible.length} label="รอบ" fetching={slots.isFetching || equipment.isFetching || hospitals.isFetching} />
        </div>
        <div className="heading-actions filter-row">
          <label>
            โรงพยาบาล
            <select
              value={hospitalId}
              onChange={(event) => setHospitalId(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {hospitals.data?.filter((item) => item.active).map((item) => (
                <option value={item.id} key={item.id}>
                  {item.hospital_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            เครื่อง
            <select
              value={equipmentId}
              onChange={(event) => setEquipmentId(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {equipment.data
                ?.filter(
                  (item) =>
                    item.active &&
                    activeHospitalIds.has(item.hospital_id) &&
                    (!hospitalId || item.hospital_id === hospitalId),
                )
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.equipment_name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            รุ่น
            <select
              value={model}
              onChange={(event) => setModel(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {models.map((item) => (
                <option value={item} key={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            ปี
            <select
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              {!unscheduledOnly && <option value="">ทั้งหมด</option>}
              {years.map((item) => (
                <option value={item} key={item}>
                  {item + 543}
                </option>
              ))}
            </select>
          </label>
          <label>
            เดือน
            <select
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {monthNames.map((item, index) => (
                <option value={index + 1} key={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="data-list">
          {visible.map((slot) => {
            const item = equipmentById.get(slot.equipment_id);
            return (
              <div key={slot.id}>
                <p>
                  <strong>{item?.equipment_name ?? "ไม่พบอุปกรณ์"}</strong>
                  <small>
                    {item
                      ? `${hospitalById.get(item.hospital_id)?.hospital_name ?? ""}${item.model ? ` · รุ่น ${item.model}` : ""}${item.serial_number ? ` · เลขเครื่อง ${item.serial_number}` : ""}${item.room_location ? ` · สถานที่ ${item.room_location}` : ""}`
                      : ""}{" "}
                    · ปี {slot.plan_year + 543} · เดือน {slot.planned_month}
                  </small>
                </p>
                <i className="active-state">{unscheduledOnly ? 'รอวันนัด' : 'สร้างแล้ว'}</i>
                {unscheduledOnly && user.data?.role === 'ADMIN' && <Link to="/intakes">ตรวจตารางจากช่าง</Link>}
              </div>
            );
          })}
          {unscheduledOnly && plans.isLoading && <div className="empty-state">กำลังโหลดรอบที่ยังไม่มีวันนัด…</div>}
          {visible.length === 0 && !(unscheduledOnly && (plans.isLoading || plans.isError)) && (
            <div className="empty-state">ยังไม่มี PM Slot ตามตัวกรอง</div>
          )}
        </div>
      </section>
    </>
  );
}

type AppointmentSummary = {
  id: string;
  reference: string;
  pm_slot_id: string;
  hospital_id: string;
  equipment_id: string;
  hospital_name: string;
  equipment_name: string;
  equipment_model: string | null;
  serial_number: string | null;
  room_location: string | null;
  plan_year: number;
  planned_month: number;
  scheduled_date: string;
  status: string;
  revision_number: number;
  confirmed_date: string | null;
  admin_changed_after_confirmation: boolean;
  notification_warning: boolean;
};

type RescheduleRequestRecord = {
  id: string;
  appointment_id: string;
  appointment_reference: string;
  appointment_version: number;
  hospital_name: string;
  equipment_name: string;
  current_date: string;
  preferred_date: string | null;
  message: string | null;
  source_group_id: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export function RescheduleRequestsPage() {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const year = params.get('year')
  const query = useQuery({
    queryKey: ['reschedule-requests', year],
    queryFn: () => api<RescheduleRequestRecord[]>(year ? `/reschedule-requests?plan_year=${encodeURIComponent(year)}` : '/reschedule-requests'),
  })
  const [selected, setSelected] = useState<RescheduleRequestRecord | null>(null)
  const [scheduledDate, setScheduledDate] = useState('')
  const [reason, setReason] = useState('')
  const approve = useMutation({
    mutationFn: () => api(`/reschedule-requests/${selected?.id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ scheduled_date: scheduledDate, expected_appointment_version: selected?.appointment_version, reason: reason || null }),
    }),
    onSuccess: () => {
      setSelected(null)
      setScheduledDate('')
      setReason('')
      client.invalidateQueries({ queryKey: ['reschedule-requests'] })
      client.invalidateQueries({ queryKey: ['appointments'] })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
  const choose = (item: RescheduleRequestRecord) => {
    setSelected(item)
    setScheduledDate(item.preferred_date ?? '')
    setReason(item.message ?? '')
    approve.reset()
  }
  const thaiDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { dateStyle: 'long' })
  const minimumDate = selected
    ? new Date(new Date(selected.updated_at).getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : ''

  return <>
    <section className="page-heading"><div><p className="eyebrow">RESCHEDULE APPROVAL</p><h1>คำขอเลื่อนนัด</h1><p>ตรวจวันเดิมและวันที่โรงพยาบาลเสนอ ก่อนอนุมัติส่งวันใหม่กลับไปยืนยันอีกครั้ง</p>{year && <p>ปีแผน {Number(year) + 543} · <Link to="/reschedules">ดูทุกปี</Link></p>}</div></section>
    <section className={selected ? 'workspace-grid' : undefined}>
      <article className="panel">
        <div className="panel-header"><h2>รายการรออนุมัติ</h2><RecordCount total={query.data?.length} label="คำขอ" fetching={query.isFetching} /></div>
        {query.isLoading && <div className="empty-state">กำลังโหลดคำขอเลื่อนนัด…</div>}
        {query.isError && <div className="login-error" role="alert">{query.error.message}</div>}
        <div className="reschedule-list">
          {query.data?.map((item) => <button className={`reschedule-card${selected?.id === item.id ? ' selected' : ''}`} type="button" key={item.id} onClick={() => choose(item)}>
            <div><span className="code-chip">{item.appointment_reference}</span><strong>{item.hospital_name}</strong><small>{item.equipment_name}</small></div>
            <div className="date-change"><span>{thaiDate(item.current_date)}</span><b>→</b><strong>{item.preferred_date ? thaiDate(item.preferred_date) : 'ยังไม่ระบุวันใหม่'}</strong></div>
            <p>{item.message || 'ไม่มีข้อความเพิ่มเติม'}</p><em>ตรวจและอนุมัติ</em>
          </button>)}
        </div>
        {query.data?.length === 0 && !query.isLoading && <div className="empty-state">ไม่มีคำขอเลื่อนนัดที่ค้างอยู่</div>}
      </article>
      {selected && <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); approve.mutate() }}>
        <span className="panel-kicker">ADMIN APPROVAL</span><h2>อนุมัติวันนัดใหม่</h2>
        <div className="scope-note"><span><strong>{selected.hospital_name}</strong><br />{selected.equipment_name}<br />วันเดิม {thaiDate(selected.current_date)}</span></div>
        <label>วันนัดใหม่<input type="date" min={minimumDate} value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} required /><small>เลือกย้อนหลังได้ไม่เกิน 30 วันนับจากวันที่รับคำขอ</small></label>
        <label>หมายเหตุ<textarea rows={4} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} /></label>
        <p>เมื่ออนุมัติ ระบบจะสร้าง Revision ใหม่และส่งข้อความ LINE ให้โรงพยาบาลยืนยันวันอีกครั้ง</p>
        {approve.error && <div className="login-error" role="alert">{approve.error.message}</div>}
        {approve.isSuccess && <div className="success-note">อนุมัติและสร้างข้อเสนอวันใหม่แล้ว</div>}
        <button className="primary" disabled={approve.isPending || !scheduledDate}>{approve.isPending ? 'กำลังอนุมัติและเตรียมส่ง LINE…' : 'อนุมัติวันใหม่'}</button>
        <button className="secondary" type="button" onClick={() => setSelected(null)}>ยกเลิก</button>
      </form>}
    </section>
  </>
}
const statusThai: Record<string, string> = {
  DRAFT: "ร่าง",
  PENDING_APPROVAL: "รออนุมัติ",
  PENDING_CONFIRMATION: "รอยืนยัน",
  CONFIRMED: "ยืนยันแล้ว",
  RESCHEDULE_REQUESTED: "ขอเลื่อนนัด",
  CANCELLED: "ยกเลิก",
  SUPERSEDED: "แทนที่แล้ว",
};

export function AppointmentsPage({
  title = "ปฏิทินนัดหมาย",
  status,
}: {
  title?: string;
  status?: string;
}) {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const overdueOnly = params.get('overdue') === '1'
  const planYear = params.get('year')
  const today = getBangkokDate().isoDate
  const me = useQuery({ queryKey: ['current-user'], queryFn: () => api<{ role: string }>('/auth/me') })
  const query = useQuery({
    queryKey: ["appointments", status],
    queryFn: () =>
      api<AppointmentSummary[]>(
        `/appointments${status ? `?status=${status}` : ""}`,
      ),
  });
  const equipment = useQuery({
    queryKey: ["equipment"],
    queryFn: () => api<Equipment[]>("/equipment"),
  });
  const hospitals = useQuery({
    queryKey: ["hospitals", "all"],
    queryFn: () => api<Hospital[]>("/hospitals"),
  });
  const activeHospitalIds = useMemo(
    () => new Set(hospitals.data?.filter((item) => item.active).map((item) => item.id)),
    [hospitals.data],
  );
  const [equipmentId, setEquipmentId] = useState("");
  const [hospitalId, setHospitalId] = useState("");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [viewMode, setViewMode] = useState<'agenda' | 'table'>('agenda')
  const [showArchive, setShowArchive] = useState(false)
  const archive = useMutation({ mutationFn: (id: string) => api(`/appointments/${id}`, { method: 'DELETE' }), onSuccess: () => { client.invalidateQueries({ queryKey: ['appointments'] }); client.invalidateQueries({ queryKey: ['dashboard'] }); client.invalidateQueries({ queryKey: ['notifications'] }) } })
  const remove = useMutation({ mutationFn: (id: string) => api(`/appointments/${id}/permanent`, { method: 'DELETE' }), onSuccess: () => { client.invalidateQueries({ queryKey: ['appointments'] }); client.invalidateQueries({ queryKey: ['dashboard'] }); client.invalidateQueries({ queryKey: ['intakes'] }) } })
  const visible = useMemo(
    () => query.data?.filter(
      (item) =>
        (showArchive ? item.status === 'CANCELLED' : item.status !== 'CANCELLED') &&
        (!equipmentId || item.equipment_id === equipmentId) &&
        (!hospitalId || item.hospital_id === hospitalId) &&
        (!month || item.scheduled_date.startsWith(month)) &&
        (!statusFilter || item.status === statusFilter) &&
        (!planYear || item.plan_year === Number(planYear)) &&
        (!overdueOnly || (item.status === 'PENDING_CONFIRMATION' && item.scheduled_date < today)) &&
        (!search || [item.reference, item.hospital_name, item.equipment_name, item.equipment_model, item.serial_number, item.room_location].some((value) => value?.toLocaleLowerCase('th-TH').includes(search.toLocaleLowerCase('th-TH')))),
    ) ?? [],
    [query.data, equipmentId, hospitalId, month, search, showArchive, statusFilter, planYear, overdueOnly, today],
  );
  const monthOptions = useMemo(() => [...new Set(query.data?.map((item) => item.scheduled_date.slice(0, 7)) ?? [])].sort(), [query.data])
  const agenda = useMemo(() => visible.reduce<Record<string, AppointmentSummary[]>>((groups, item) => {
    const key = item.scheduled_date.slice(0, 7)
    ;(groups[key] ??= []).push(item)
    return groups
  }, {}), [visible])
  const thaiDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">APPOINTMENT OPERATIONS</p>
          <h1>{title}</h1>
          <p>เลือกดูเฉพาะโรงพยาบาลหรือเครื่องที่ต้องการได้ นัดที่ยกเลิกจะอยู่ใน Archive</p>
          {overdueOnly && <p>เฉพาะนัดที่เลยวันแล้วยังรอยืนยัน · <Link to="/calendar">ดูนัดทั้งหมด</Link></p>}
        </div>
        {!overdueOnly && <button className="secondary" type="button" onClick={() => setShowArchive((value) => !value)}>{showArchive ? 'กลับไปรายการใช้งาน' : 'ดู Archive นัดหมาย'}</button>}
      </section>
      <article className="panel table-panel">
        <div className="panel-header table-summary">
          <h2>รายการนัดหมาย</h2>
          <RecordCount total={query.data?.length} visible={visible.length} label="นัดหมาย" fetching={query.isFetching} />
        </div>
        <div className="heading-actions filter-row">
          <label className="search-filter">
            ค้นหา
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="โรงพยาบาล เครื่อง รุ่น S/N…" />
          </label>
          <label>
            โรงพยาบาล
            <select
              value={hospitalId}
              onChange={(event) => setHospitalId(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {hospitals.data?.filter((item) => item.active).map((item) => (
                <option value={item.id} key={item.id}>
                  {item.hospital_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            เครื่อง
            <select
              value={equipmentId}
              onChange={(event) => setEquipmentId(event.target.value)}
            >
              <option value="">ทั้งหมด</option>
              {equipment.data
                ?.filter(
                  (item) =>
                    item.active &&
                    activeHospitalIds.has(item.hospital_id) &&
                    (!hospitalId || item.hospital_id === hospitalId),
                )
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.equipment_name}
                  </option>
                ))}
            </select>
          </label>
          <label>เดือน<select value={month} onChange={(event) => setMonth(event.target.value)}><option value="">ทั้งหมด</option>{monthOptions.map((value) => <option key={value} value={value}>{new Date(`${value}-01T00:00:00`).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}</option>)}</select></label>
          {!status && <label>สถานะ<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">ทั้งหมด</option>{Object.entries(statusThai).filter(([key]) => !['DRAFT', 'PENDING_APPROVAL', 'SUPERSEDED'].includes(key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
          <div className="view-toggle" aria-label="รูปแบบการแสดงผล"><button type="button" className={viewMode === 'agenda' ? 'active' : ''} onClick={() => setViewMode('agenda')}>แบบวาระ</button><button type="button" className={viewMode === 'table' ? 'active' : ''} onClick={() => setViewMode('table')}>ตาราง</button></div>
        </div>
        {query.isLoading && <div className="empty-state">กำลังโหลดนัดหมาย…</div>}
        {query.isError && <div className="login-error" role="alert">{query.error.message}</div>}
        {viewMode === 'agenda' && <div className="appointment-agenda">
          {Object.entries(agenda).map(([key, items]) => <section className="agenda-month" key={key}>
            <header><h3>{new Date(`${key}-01T00:00:00`).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}</h3><span>{items.length.toLocaleString('th-TH')} นัดหมาย</span></header>
            {items.map((item) => <div className="agenda-row" key={item.id}>
              <time><strong>{new Date(`${item.scheduled_date}T00:00:00`).toLocaleDateString('th-TH', { day: '2-digit' })}</strong><span>{new Date(`${item.scheduled_date}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'short' })}</span></time>
              <div><strong>{item.hospital_name}</strong><span>{item.equipment_name}{item.equipment_model ? ` · รุ่น ${item.equipment_model}` : ''}</span><small>{item.serial_number ? `S/N ${item.serial_number}` : 'ไม่ระบุ S/N'}{item.room_location ? ` · ${item.room_location}` : ''}</small></div>
              <div className="agenda-meta"><span className={`status-pill ${item.status.toLowerCase()}`}>{statusThai[item.status] ?? item.status}</span><small>{item.reference} · Revision #{item.revision_number}</small>
                {overdueOnly && me.data?.role === 'ADMIN' && <Link to={`/notifications?appointment=${item.id}`}>ตรวจงานส่ง LINE ของนัดนี้</Link>}
              </div>
              {me.data?.role === 'ADMIN' && <div className="agenda-action">{item.status === 'CANCELLED' ? <button className="text-button" type="button" onClick={() => window.confirm(`ลบนัด ${item.reference} ถาวรใช่หรือไม่`) && remove.mutate(item.id)}>ลบถาวร</button> : <button className="text-button" type="button" onClick={() => window.confirm(`ยกเลิกนัด ${item.reference} และเก็บเข้า Archive ใช่หรือไม่`) && archive.mutate(item.id)}>Archive</button>}</div>}
            </div>)}
          </section>)}
        </div>}
        {viewMode === 'table' && <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>อ้างอิง</th>
                <th>วันนัด</th>
                <th>โรงพยาบาล / อุปกรณ์</th>
                <th>รอบแผน</th>
                <th>สถานะ</th>
                <th>Revision</th>
                {me.data?.role === 'ADMIN' && <th>จัดการ</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="code-chip">{item.reference}</span>
                  </td>
                  <td>
                    {thaiDate(item.scheduled_date)}
                  </td>
                  <td>
                    <strong>{item.hospital_name}</strong>
                    <small>{item.equipment_name}</small>
                  </td>
                  <td>
                    ปี {item.plan_year + 543} · เดือน {item.planned_month}
                  </td>
                  <td>
                    <span
                      className={`status-pill ${item.status.toLowerCase()}`}
                    >
                      {statusThai[item.status] ?? item.status}
                    </span>
                    {item.admin_changed_after_confirmation && (
                      <small className="warning-text">
                        ยืนยันเดิม — Admin เปลี่ยนวัน
                      </small>
                    )}
                    {overdueOnly && me.data?.role === 'ADMIN' && <small><Link to={`/notifications?appointment=${item.id}`}>ตรวจงานส่ง LINE ของนัดนี้</Link></small>}
                    {item.notification_warning && (
                      <small className="warning-text">แจ้งเตือนไม่สำเร็จ</small>
                    )}
                  </td>
                  <td>#{item.revision_number}</td>
                  {me.data?.role === 'ADMIN' && <td>{item.status === 'CANCELLED' ? <button className="text-button" type="button" onClick={() => window.confirm(`ลบนัด ${item.reference} ถาวรใช่หรือไม่\n\nRevision, token และงานแจ้งเตือนของนัดนี้จะถูกลบ การลบย้อนกลับไม่ได้`) && remove.mutate(item.id)}>ลบถาวร</button> : <button className="text-button" type="button" onClick={() => window.confirm(`ยกเลิกนัด ${item.reference} และเก็บเข้า Archive ใช่หรือไม่`) && archive.mutate(item.id)}>ยกเลิก / Archive</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        {(archive.error || remove.error) && <div className="login-error">{(archive.error || remove.error)?.message}</div>}
        {visible.length === 0 && (
          <div className="empty-state">ยังไม่มีนัดหมายตามตัวกรอง</div>
        )}
      </article>
    </>
  );
}

type IntakeItem = { hospital_text?: string | null; hospital_match_id?: string | null; hospital_match_label?: string | null; hospital_match_score?: number | null; equipment_text?: string | null; proposed_date?: string | null; notes?: string | null; appointment_id?: string }
type Intake = { id: string; source_event_id: string; raw_text: string | null; parsed_data: IntakeItem & { items?: IntakeItem[] }; state: string; validation_errors: string[] }
type IntakeSelection = { intakeId: string; index: number; item: IntakeItem }
type MatchSuggestion = { record_id: string; label: string; score: number }

function IntakeApprovalForm({ selection, onSuccess }: { selection: IntakeSelection; onSuccess: () => void }) {
  const [hospitalId, setHospitalId] = useState(selection.item.hospital_match_id ?? '')
  const [equipmentId, setEquipmentId] = useState('')
  const [slotId, setSlotId] = useState('')
  const [date, setDate] = useState(selection.item.proposed_date ?? '')
  const hospitals = useQuery({ queryKey: ['hospitals', 'active'], queryFn: () => api<Hospital[]>('/hospitals?active=true') })
  const equipment = useQuery({ queryKey: ['equipment'], queryFn: () => api<Equipment[]>('/equipment') })
  const slots = useQuery({ queryKey: ['slots'], queryFn: () => api<Slot[]>('/slots') })
  const appointments = useQuery({ queryKey: ['appointments', undefined], queryFn: () => api<AppointmentSummary[]>('/appointments') })
  const hospitalMatchText = selection.item.hospital_text || selection.item.notes || ''
  const hospitalMatches = useQuery({
    queryKey: ['matching', 'hospitals', hospitalMatchText],
    queryFn: () => api<MatchSuggestion[]>(`/matching/hospitals?text=${encodeURIComponent(hospitalMatchText)}`),
    enabled: Boolean(hospitalMatchText),
  })
  const equipmentMatches = useQuery({
    queryKey: ['matching', 'equipment', hospitalId, selection.item.equipment_text],
    queryFn: () => api<MatchSuggestion[]>(`/matching/equipment?hospital_id=${hospitalId}&text=${encodeURIComponent(selection.item.equipment_text || '')}`),
    enabled: Boolean(hospitalId && selection.item.equipment_text),
  })
  const occupiedSlots = useMemo(
    () => new Set(appointments.data?.map((appointment) => appointment.pm_slot_id)),
    [appointments.data],
  )
  const availableSlots = slots.data?.filter((slot) => slot.equipment_id === equipmentId && !occupiedSlots.has(slot.id)) ?? []
  const selectedSlot = availableSlots.find((slot) => slot.id === slotId)
  useEffect(() => {
    const best = hospitalMatches.data?.[0]
    const second = hospitalMatches.data?.[1]
    const confident = best && best.score >= 65 && (best.score >= 85 || !second || best.score - second.score >= 8)
    if (!hospitalId && confident) setHospitalId(best.record_id)
  }, [hospitalMatches.data, hospitalId])
  useEffect(() => {
    const best = equipmentMatches.data?.[0]
    if (!equipmentId && best && best.score >= 70) setEquipmentId(best.record_id)
  }, [equipmentMatches.data, equipmentId])
  const approve = useMutation({
    mutationFn: () => api(`/intakes/${selection.intakeId}/items/${selection.index}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        hospital_id: hospitalId,
        equipment_id: equipmentId,
        pm_slot_id: slotId,
        scheduled_date: date,
        expected_slot_version: selectedSlot?.version,
      }),
    }),
    onSuccess,
  })
  const selectedEquipment = equipment.data?.find((item) => item.id === equipmentId)
  const [year, month, day] = date.split('-')
  const proposalDate = date ? `${day}/${month}/${String(Number(year) + 543).slice(-2)}` : ''
  const scheduledMonth = selectedSlot && `${selectedSlot.plan_year}-${String(selectedSlot.planned_month).padStart(2, '0')}`

  return <form className="panel form-panel" onSubmit={(event) => {
    event.preventDefault()
    if (selectedSlot && date) approve.mutate()
  }}>
    <h2>ตรวจข้อมูลและอนุมัตินัด</h2>
    <p>{selection.item.notes || [selection.item.hospital_text, selection.item.equipment_text].filter(Boolean).join(' · ')}</p>
    {hospitalMatches.data?.[0] && <div className="scope-note"><span>ระบบคาดว่า: <strong>{hospitalMatches.data[0].label}</strong> ({hospitalMatches.data[0].score}%)</span>{hospitalMatches.data.slice(0, 3).map((match) => <button type="button" className="text-button" key={match.record_id} onClick={() => { setHospitalId(match.record_id); setEquipmentId(''); setSlotId('') }}>{match.label} {match.score}%</button>)}</div>}
    <label>โรงพยาบาล<select required value={hospitalId} onChange={(event) => {
      setHospitalId(event.target.value)
      setEquipmentId('')
      setSlotId('')
    }}>
      <option value="">เลือกโรงพยาบาล</option>
      {hospitals.data?.map((item) => <option value={item.id} key={item.id}>{item.hospital_name}</option>)}
    </select></label>
    <label>อุปกรณ์<select required value={equipmentId} disabled={!hospitalId} onChange={(event) => {
      setEquipmentId(event.target.value)
      setSlotId('')
    }}>
      <option value="">เลือกอุปกรณ์</option>
      {equipment.data?.filter((item) => item.active && item.hospital_id === hospitalId).map((item) =>
        <option value={item.id} key={item.id}>{[item.equipment_name, item.model, item.serial_number].filter(Boolean).join(' · ')}</option>
      )}
    </select></label>
    <label>วันเสนอเข้าดำเนินงาน<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
    <label>รอบ PM<select required value={slotId} disabled={!availableSlots.length} onChange={(event) => setSlotId(event.target.value)}>
      <option value="">เลือกรอบ PM</option>
      {availableSlots.map((slot) => <option value={slot.id} key={slot.id}>เดือน {slot.planned_month} / {slot.plan_year + 543}</option>)}
    </select></label>
    {equipmentId && slots.isSuccess && appointments.isSuccess && !availableSlots.length && <p>ไม่มีรอบ PM ว่างสำหรับอุปกรณ์นี้</p>}
    {date && scheduledMonth && !date.startsWith(scheduledMonth) && <p className="warning-text">วันนัดอยู่คนละเดือนกับรอบ PM ที่เลือก</p>}
    {selectedEquipment && proposalDate && <div className="scope-note">
      <span>ขออนุญาตแจ้งวันเข้า PM {selectedEquipment.equipment_name}<br />
      {selectedEquipment.room_location || 'สถานที่ติดตั้ง'} - {proposalDate}<br />
      ไม่ทราบว่าสะดวกไหมครับ</span>
    </div>}
    {(approve.error || hospitals.error || equipment.error || slots.error || appointments.error) &&
      <div className="login-error" role="alert">{(approve.error || hospitals.error || equipment.error || slots.error || appointments.error)?.message}</div>}
    <button className="primary" disabled={!selectedSlot || !date || !appointments.isSuccess || approve.isPending}>อนุมัติและสร้างนัด</button>
  </form>
}

export function ApprovalQueuePage() {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const readyOnly = params.get('ready') === '1'
  const query = useQuery({ queryKey: ['intakes'], queryFn: () => api<Intake[]>('/intakes') })
  const [selection, setSelection] = useState<IntakeSelection | null>(null)
  const [saved, setSaved] = useState(false)
  const remove = useMutation({
    mutationFn: ({ intakeId, index }: { intakeId: string; index: number }) => api(`/intakes/${intakeId}/items/${index}`, { method: 'DELETE' }),
    onSuccess: () => {
      setSelection(null)
      void client.invalidateQueries({ queryKey: ['intakes'] })
      void client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
  const intakeRows = useMemo(
    () => query.data?.filter((intake) => !readyOnly || intake.state === 'READY_FOR_APPROVAL').flatMap((intake) =>
      (intake.parsed_data.items ?? [intake.parsed_data]).map((item, index) => ({ intake, item, index }))
        .filter(({ item }) => !readyOnly || !item.appointment_id),
    ) ?? [],
    [query.data, readyOnly],
  )
  return <>
    <section className="page-heading"><div><p className="eyebrow">ADMIN APPROVAL</p><h1>ตารางจากช่างและคิวอนุมัติ</h1><p>ตรวจชื่อโรงพยาบาล อุปกรณ์ และวันที่ก่อนอนุมัตินัด</p></div></section>
    {readyOnly && <p>เฉพาะตารางที่พร้อมอนุมัติ · <Link to="/intakes">ดูตารางทั้งหมด</Link></p>}
    <section className={selection ? 'workspace-grid' : undefined}>
      <article className="panel">
        <div className="panel-header"><h2>รายการจากช่าง</h2><RecordCount total={query.data ? intakeRows.length : undefined} label="รายการ" fetching={query.isFetching} /></div>
        {saved && <div className="success-note" role="status">สร้างนัดแล้ว · รอโรงพยาบาลยืนยัน</div>}
        {query.isError && <div className="login-error" role="alert">{query.error.message}</div>}
        <div className="data-list">
          {intakeRows.map(({ intake, item, index }) => {
            const hospitalLabel = item.hospital_match_label
              ? `${item.hospital_match_label}${item.hospital_text && item.hospital_text !== item.hospital_match_label ? ` (จาก “${item.hospital_text}”)` : ''}`
              : item.hospital_text
            const label = [hospitalLabel, item.equipment_text, item.proposed_date].filter(Boolean).join(' · ')
            const canApprove = !item.appointment_id && ['PARSED', 'NEEDS_REVIEW', 'READY_FOR_APPROVAL'].includes(intake.state)
            return <div key={`${intake.id}:${index}`}>
              <p><strong>{label || item.notes || intake.raw_text || intake.source_event_id}</strong>
                {label && <small>{item.notes || intake.raw_text}</small>}
                {intake.validation_errors.length > 0 && <small>{intake.validation_errors.join(' · ')}</small>}
              </p>
              {item.appointment_id && <i className="active-state">สร้างนัดแล้ว</i>}
              {canApprove && <button className="text-button" onClick={() => {
                setSaved(false)
                setSelection({ intakeId: intake.id, index, item })
              }}>ตรวจและสร้างนัด</button>}
              {canApprove && <button className="text-button danger-text" disabled={remove.isPending} onClick={() => {
                if (window.confirm('ต้องการลบรายการจากช่างนี้ใช่หรือไม่?')) remove.mutate({ intakeId: intake.id, index })
              }}>ลบรายการ</button>}
            </div>
          })}
          {intakeRows.length === 0 && <div className="empty-state">ยังไม่มีตารางจากช่าง</div>}
        </div>
        {remove.error && <div className="login-error" role="alert">{remove.error.message}</div>}
      </article>
      {selection && <IntakeApprovalForm
        key={`${selection.intakeId}:${selection.index}`}
        selection={selection}
        onSuccess={() => {
          setSelection(null)
          setSaved(true)
          void client.invalidateQueries({ queryKey: ['intakes'] })
          void client.invalidateQueries({ queryKey: ['appointments'] })
          void client.invalidateQueries({ queryKey: ['dashboard'] })
        }}
      />}
    </section>
  </>
}

type SyncEvent = { id: string; direction: string; entity_type: string; status: string; attempts: number; last_error: string | null; created_at: string }
export function GoogleSyncPage() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['sync-events'], queryFn: () => api<SyncEvent[]>('/google-sync/events') })
  const action = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: 'run' | 'retry' }) => api<SyncEvent>(`/google-sync/events/${id}/${kind}`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['sync-events'] }),
  })
  return <><section className="page-heading"><div><p className="eyebrow">GOOGLE WORKSPACE</p><h1>Google Sheets Sync</h1><p>กรอกและแก้ไขข้อมูลผ่าน Dashboard แล้วระบบส่งข้อมูลไป Google Sheets เป็นรายงาน</p></div></section><section className="workspace-grid"><article className="panel"><div className="panel-header"><h2>Sync events</h2><RecordCount total={query.data?.length} label="เหตุการณ์" fetching={query.isFetching} /></div><div className="data-list">{query.data?.map((event) => <div key={event.id}><span className="code-chip">{event.direction}</span><p><strong>{event.entity_type}</strong><small>{event.last_error || `พยายาม ${event.attempts} ครั้ง`}</small></p><i className={event.status === 'APPLIED' ? 'active-state' : ''}>{event.status}</i>{event.direction === 'OUTBOUND' && event.status === 'PENDING' && <button className="text-button" onClick={() => action.mutate({ id: event.id, kind: 'run' })} disabled={action.isPending}>ส่งตอนนี้</button>}{event.direction === 'OUTBOUND' && ['FAILED', 'CONFLICT'].includes(event.status) && <button className="text-button" onClick={() => action.mutate({ id: event.id, kind: 'retry' })} disabled={action.isPending}>ลองใหม่</button>}</div>)}</div></article><article className="panel form-panel"><span className="panel-kicker">DASHBOARD FIRST</span><h2>การกรอกข้อมูล</h2><p>ไม่ต้องกรอกข้อมูลซ้ำใน Google Sheets ให้สร้างหรือแก้ไขโรงพยาบาล อุปกรณ์ และแผน PM จากเมนูใน Dashboard แล้วระบบจะส่งข้อมูลไปยังชีต View ตามรอบ sync</p><p>ชีต Input ใช้เป็นพื้นที่รับข้อมูลของระบบเท่านั้น ผู้ใช้ไม่ควรแก้ไขโดยตรง</p></article></section></>
}

type LineGroup = { id: string; line_group_id: string; group_type: string; hospital_id: string | null; active: boolean }
type DiscoveredLineGroup = { id: string; line_group_id: string; group_name: string | null; picture_url: string | null; last_seen_at: string; registered: boolean; group_type: string | null; hospital_id: string | null }
export function LineGroupsPage() {
  const client = useQueryClient()
  const hospitals = useQuery({ queryKey: ['hospitals', 'active'], queryFn: () => api<Hospital[]>('/hospitals?active=true') })
  const groups = useQuery({ queryKey: ['line-groups'], queryFn: () => api<LineGroup[]>('/line-groups') })
  const discovered = useQuery({ queryKey: ['line-groups', 'discovered'], queryFn: () => api<DiscoveredLineGroup[]>('/line-groups/discovered'), refetchInterval: 10_000 })
  const [form, setForm] = useState({ line_group_id: '', group_type: 'HOSPITAL', hospital_id: '' })
  const create = useMutation({ mutationFn: () => api('/line-groups', { method: 'POST', body: JSON.stringify({ ...form, hospital_id: form.group_type === 'HOSPITAL' ? form.hospital_id : null }) }), onSuccess: () => { setForm({ line_group_id: '', group_type: 'HOSPITAL', hospital_id: '' }); client.invalidateQueries({ queryKey: ['line-groups'] }); client.invalidateQueries({ queryKey: ['line-groups', 'discovered'] }) } })
  const archive = useMutation({ mutationFn: (id: string) => api<LineGroup>(`/line-groups/${id}`, { method: 'DELETE' }), onSuccess: () => client.invalidateQueries({ queryKey: ['line-groups'] }) })
  const remove = useMutation({ mutationFn: (id: string) => api<LineGroup>(`/line-groups/${id}/permanent`, { method: 'DELETE' }), onSuccess: () => { client.invalidateQueries({ queryKey: ['line-groups'] }); client.invalidateQueries({ queryKey: ['line-groups', 'discovered'] }) } })
  const hospitalNames = useMemo(() => new Map(hospitals.data?.map((hospital) => [hospital.id, hospital.hospital_name])), [hospitals.data])
  const pending = discovered.data?.filter((group) => !group.registered) ?? []
  return <>
    <section className="page-heading"><div><p className="eyebrow">AUTHORIZED DESTINATIONS</p><h1>กลุ่ม LINE</h1><p>เชิญ LINE Official Account เข้ากลุ่มแล้วส่งข้อความ 1 ครั้ง ระบบจะดึงชื่อกลุ่มมาให้เลือกโดยอัตโนมัติ</p></div><button className="secondary" type="button" onClick={() => discovered.refetch()}>ตรวจหากลุ่มใหม่</button></section>
    <section className="workspace-grid">
      <article className="panel"><div className="panel-header"><h2>กลุ่มที่พบและรอตั้งค่า</h2><RecordCount total={pending.length} label="กลุ่ม" fetching={discovered.isFetching} /></div><div className="data-list">
        {pending.map((group) => <div key={group.id}>{group.picture_url ? <img src={group.picture_url} alt="" width="42" height="42" style={{ borderRadius: '50%', objectFit: 'cover' }} /> : <span className="code-chip">LINE</span>}<p><strong>{group.group_name || 'กลุ่ม LINE ที่ยังไม่ทราบชื่อ'}</strong><small>พบล่าสุด {new Date(group.last_seen_at).toLocaleString('th-TH')}</small></p><button className="text-button" type="button" onClick={() => setForm({ line_group_id: group.line_group_id, group_type: 'HOSPITAL', hospital_id: '' })}>เลือกกลุ่มนี้</button></div>)}
        {!discovered.isLoading && pending.length === 0 && <div className="empty-state">ยังไม่มีกลุ่มใหม่ — เชิญบอทเข้ากลุ่มและส่งข้อความหนึ่งครั้ง</div>}
      </div></article>
      <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); create.mutate() }}><span className="panel-kicker">ADMIN APPROVAL</span><h2>กำหนดหน้าที่กลุ่ม</h2><label>กลุ่มที่เลือก<input value={discovered.data?.find((group) => group.line_group_id === form.line_group_id)?.group_name || form.line_group_id} readOnly placeholder="เลือกจากรายการกลุ่มที่พบ" required /></label><label>ประเภทกลุ่ม<select value={form.group_type} onChange={(event) => setForm({ ...form, group_type: event.target.value, hospital_id: '' })}><option value="HOSPITAL">กลุ่มโรงพยาบาล</option><option value="TECHNICIAN">กลุ่มช่าง</option><option value="ADMIN">กลุ่มผู้ดูแลระบบ</option></select></label>{form.group_type === 'HOSPITAL' && <label>โรงพยาบาล<select value={form.hospital_id} onChange={(event) => setForm({ ...form, hospital_id: event.target.value })} required><option value="">เลือกโรงพยาบาล</option>{hospitals.data?.map((hospital) => <option value={hospital.id} key={hospital.id}>{hospital.hospital_name}</option>)}</select></label>}{create.error && <div className="login-error">{create.error.message}</div>}<button className="primary" disabled={create.isPending || !form.line_group_id}>{create.isPending ? 'กำลังบันทึก…' : 'อนุญาตและบันทึกกลุ่ม'}</button><p>กลุ่มจะยังไม่มีสิทธิ์รับหรือส่งข้อมูลจนกว่า Admin กดบันทึก</p></form>
    </section>
    <article className="panel"><div className="panel-header"><h2>กลุ่มที่ลงทะเบียนแล้ว</h2><RecordCount total={groups.data?.length} label="กลุ่ม" fetching={groups.isFetching} /></div>{(archive.error || remove.error) && <div className="login-error">{(archive.error || remove.error)?.message}</div>}<div className="data-list">{groups.data?.map((group) => { const found = discovered.data?.find((item) => item.line_group_id === group.line_group_id); return <div key={group.id}><span className="code-chip">{group.group_type}</span><p><strong>{found?.group_name || group.line_group_id}</strong><small>{group.hospital_id ? hospitalNames.get(group.hospital_id) : 'กลุ่มภายในบริษัท'}</small></p><i className={group.active ? 'active-state' : ''}>{group.active ? 'อนุญาต' : 'Archived'}</i>{group.active ? <button className="text-button" type="button" onClick={() => window.confirm(`เก็บกลุ่ม ${found?.group_name || group.line_group_id} เข้า Archive ใช่หรือไม่`) && archive.mutate(group.id)}>เก็บเข้า Archive</button> : <button className="text-button" type="button" onClick={() => window.confirm(`ลบการผูกกลุ่มนี้ถาวรใช่หรือไม่\n\nหลังลบ กลุ่มจะกลับไปรอตั้งค่าใหม่`) && remove.mutate(group.id)}>ลบถาวร</button>}</div> })}</div></article>
  </>
}

type NotificationJob = { id: string; kind: string; destination_id: string; appointment_id: string | null; status: string; attempts: number; last_error: string | null; provider_message_id: string | null; message_text: string; created_at: string }
type MessageTemplateRecord = { id: string; template_key: string; label: string; content: string; variables: string[]; version: number; updated_at: string }

export function MessageTemplatesPage() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['message-templates'], queryFn: () => api<MessageTemplateRecord[]>('/message-templates') })
  const [selectedKey, setSelectedKey] = useState('')
  const [content, setContent] = useState('')
  const selected = query.data?.find((template) => template.template_key === selectedKey)

  useEffect(() => {
    if (!selectedKey && query.data?.length) {
      setSelectedKey(query.data[0].template_key)
      setContent(query.data[0].content)
    }
  }, [query.data, selectedKey])

  const save = useMutation({
    mutationFn: () => api<MessageTemplateRecord>(`/message-templates/${selected?.template_key}`, {
      method: 'PATCH',
      body: JSON.stringify({ content, expected_version: selected?.version }),
    }),
    onSuccess: (updated) => {
      client.setQueryData<MessageTemplateRecord[]>(['message-templates'], (current) => current?.map((item) => item.id === updated.id ? updated : item))
      setContent(updated.content)
    },
  })

  function choose(template: MessageTemplateRecord) {
    setSelectedKey(template.template_key)
    setContent(template.content)
    save.reset()
  }

  return <>
    <section className="page-heading"><div><p className="eyebrow">LINE MESSAGE TEMPLATES</p><h1>Template ข้อความ</h1><p>แก้ข้อความสำหรับงาน LINE ใหม่ รวมถึงข้อความแนะนำตัวเมื่อเชิญบอทเข้ากลุ่ม</p></div><button className="secondary" onClick={() => query.refetch()}><RefreshCcw size={16} /> โหลดใหม่</button></section>
    <section className="workspace-grid">
      <article className="panel"><div className="panel-header"><h2>รายการ Template</h2><RecordCount total={query.data?.length} label="Template" fetching={query.isFetching} /></div>{query.isError && <div className="login-error">{query.error.message}</div>}<div className="data-list">{query.data?.map((template) => <div key={template.id}><p><strong>{template.label}</strong><small>{template.template_key}</small></p><i>{template.template_key === selectedKey ? 'กำลังแก้ไข' : `รุ่น ${template.version}`}</i><button className="text-button" type="button" onClick={() => choose(template)}>เลือก</button></div>)}</div></article>
      <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
        <h2>{selected?.label ?? 'เลือก Template'}</h2>
        {selected && <><label>ข้อความ<textarea rows={10} value={content} onChange={(event) => setContent(event.target.value)} maxLength={4000} required /></label><small>{content.length.toLocaleString('th-TH')} / 4,000 ตัวอักษร</small>{selected.variables.length > 0 && <div className="scope-note"><span><strong>ตัวแปรที่ใช้ได้</strong><br />{selected.variables.map((variable) => `{${variable}}`).join(' · ')}</span></div>}<div className="scope-note"><span>การแก้ไขมีผลกับงานที่สร้างหลังจากบันทึก งานเดิมในเมนู “งานส่ง LINE” จะไม่ถูกเปลี่ยนย้อนหลัง</span></div>{save.error && <div className="login-error">{save.error.message}</div>}{save.isSuccess && <div className="scope-note"><CircleCheckBig size={18} /><span>บันทึก Template แล้ว</span></div>}<button className="primary" disabled={!content.trim() || content === selected.content || save.isPending}>{save.isPending ? 'กำลังบันทึก…' : 'บันทึก Template'}</button><button className="secondary" type="button" onClick={() => setContent(selected.content)}>คืนค่าก่อนแก้</button></>}
      </form>
    </section>
  </>
}

export function NotificationJobsPage() {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const issuesOnly = params.get('issues') === '1'
  const appointment = params.get('appointment')
  const filters = new URLSearchParams()
  if (issuesOnly) filters.set('issues_only', 'true')
  if (appointment) filters.set('appointment_id', appointment)
  const query = useQuery({
    queryKey: ['notifications', issuesOnly, appointment],
    queryFn: () => api<NotificationJob[]>(`/notifications?${filters}`),
    refetchInterval: 5_000,
  })
  const retry = useMutation({
    mutationFn: (id: string) => api<NotificationJob>(`/notifications/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['dashboard'] })
      return client.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
  const [editing, setEditing] = useState<NotificationJob | null>(null)
  const [messageText, setMessageText] = useState('')
  const saveMessage = useMutation({ mutationFn: () => api<NotificationJob>(`/notifications/${editing?.id}/message`, { method: 'PATCH', body: JSON.stringify({ message_text: messageText }) }), onSuccess: () => { setEditing(null); setMessageText(''); client.invalidateQueries({ queryKey: ['notifications'] }) } })
  return <><section className="page-heading"><div><p className="eyebrow">LINE OUTBOX</p><h1>งานส่ง LINE</h1><p>ตรวจและแก้ข้อความก่อนส่งจริง โดยปุ่มยืนยันนัดและขอเลื่อนนัดยังคงอยู่</p>{(issuesOnly || appointment) && <p>{issuesOnly ? 'เฉพาะงานที่ส่งไม่สำเร็จหรือรอตรวจสอบ' : 'เฉพาะงานส่งของนัดนี้'} · <Link to="/notifications">ดูงานส่งทั้งหมด</Link></p>}</div><button className="secondary" onClick={() => query.refetch()}><RefreshCcw size={16} /> ตรวจอีกครั้ง</button></section><section className={editing ? 'workspace-grid' : undefined}><article className="panel"><div className="panel-header"><h2>รายการส่งข้อความ</h2><RecordCount total={query.data?.length} label="งาน" fetching={query.isFetching} /></div>{query.isError && <div className="login-error">{query.error.message}</div>}<div className="data-list">{query.data?.map((job) => <div key={job.id}><span className="code-chip">{job.kind}</span><p><strong>{job.status}</strong><small>{job.message_text.replaceAll('\n', ' · ')}</small><small>{job.last_error || (job.provider_message_id ? `LINE รับงานแล้ว · ${job.provider_message_id}` : `พยายาม ${job.attempts} ครั้ง`)}</small></p><i className={job.status === 'ACCEPTED' ? 'active-state' : ''}>{new Date(job.created_at).toLocaleString('th-TH')}</i>{!['ACCEPTED', 'SENDING'].includes(job.status) && <button className="text-button" onClick={() => { setEditing(job); setMessageText(job.message_text) }}>แก้ข้อความ</button>}{['PENDING', 'FAILED', 'REVIEW_REQUIRED'].includes(job.status) && <button className="text-button" onClick={() => retry.mutate(job.id)} disabled={retry.isPending}>{job.status === 'PENDING' ? 'ส่งตอนนี้' : 'ส่งซ้ำ'}</button>}</div>)}{query.data?.length === 0 && <div className="empty-state">{issuesOnly ? 'ไม่มีงานส่ง LINE ที่ต้องตรวจสอบ' : 'ยังไม่มีงานส่ง LINE'}</div>}</div>{retry.error && <div className="login-error">{retry.error.message}</div>}</article>{editing && <form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); saveMessage.mutate() }}><h2>แก้ข้อความก่อนส่ง</h2><textarea rows={8} value={messageText} onChange={(event) => setMessageText(event.target.value)} maxLength={4000} required /><small>{messageText.length.toLocaleString('th-TH')} / 4,000 ตัวอักษร</small><div className="scope-note">ระบบจะเก็บปุ่มยืนยันนัดและขอเลื่อนนัดไว้ในข้อความ LINE</div>{saveMessage.error && <div className="login-error">{saveMessage.error.message}</div>}<button className="primary" disabled={!messageText.trim() || saveMessage.isPending}>บันทึกข้อความ</button><button className="secondary" type="button" onClick={() => setEditing(null)}>ยกเลิก</button></form>}</section></>
}

export function ReportsPage() {
  const currentYear = getBangkokDate().year
  const [year, setYear] = useState(() => getBangkokDate().year)
  const query = useQuery({ queryKey: ['dashboard', year], queryFn: () => api<Metrics>(`/dashboard?year=${year}`) })
  const rows = [
    ['รอบ PM ตามแผน', query.data?.total_pm_slots ?? 0], ['นัดที่มี confirmation', query.data?.confirmed_appointments ?? 0],
    ['รอการยืนยัน', query.data?.pending_confirmation ?? 0], ['ยังไม่ได้นัด', query.data?.unscheduled_slots ?? 0],
    ['ขอเลื่อนนัด', query.data?.reschedule_requests ?? 0], ['Admin เปลี่ยนวัน', query.data?.admin_changed_appointments ?? 0],
    ['ยกเลิกนัด', query.data?.cancelled_appointments ?? 0], ['PM backlog', query.data?.unscheduled_backlog ?? 0],
  ] as const
  return <><section className="page-heading"><div><p className="eyebrow">PLANNING REPORTS</p><h1>รายงานสถานะนัดหมาย</h1><p>รายงานตาม plan year และไม่อนุมานว่างานบริการเสร็จ</p></div><div className="heading-actions"><label>ปีแผน<select value={year} onChange={(event) => setYear(Number(event.target.value))}><option value={currentYear}>{currentYear + 543}</option><option value={currentYear + 1}>{currentYear + 544}</option></select></label></div></section><article className="panel report-grid">{rows.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value.toLocaleString('th-TH')}</strong></div>)}</article><div className="scope-note"><CalendarCheck2 size={18} /><span>จำนวน confirmation เป็นการยอมรับวันนัดล่วงหน้า ไม่มีข้อมูล Completed หรือ actual service count ในรายงานนี้</span></div></>
}

type Health = {
  status: string
  database: string
  integrations: Record<string, string>
  readiness: {
    environment: string
    timezone: string
    line_credentials: boolean
    line_allowlist_count: number
    google_credentials: boolean
    google_targets: boolean
    google_real_provider: boolean
    notifications_enabled: boolean
    notification_kill_switch: boolean
    safe_for_local_uat: boolean
  }
}
export function SettingsPage() {
  const query = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health') })
  const readiness = query.data?.readiness
  const checks = [
    ['SQL Server', query.data?.database === 'ok', query.data?.database ?? 'กำลังตรวจสอบ'],
    ['LINE credentials', readiness?.line_credentials, readiness?.line_credentials ? 'พร้อม' : 'ยังไม่ได้ตั้งค่า'],
    ['LINE allowlist', Boolean(readiness?.line_allowlist_count), readiness ? `${readiness.line_allowlist_count} ปลายทาง` : 'กำลังตรวจสอบ'],
    ['Google credentials', readiness?.google_credentials, readiness?.google_credentials ? 'พร้อม' : 'ยังไม่ได้ตั้งค่า'],
    ['Google target IDs', readiness?.google_targets, readiness?.google_targets ? 'พร้อม' : 'ยังไม่ได้ตั้งค่า'],
    ['Google real provider', readiness?.google_real_provider, readiness?.google_real_provider ? 'เปิด' : 'Mock'],
  ] as const
  return <><section className="page-heading"><div><p className="eyebrow">UAT & GO-LIVE READINESS</p><h1>ตั้งค่าและความพร้อมระบบ</h1><p>ตรวจสถานะจาก Backend โดยไม่แสดงรหัสลับ และยังไม่ส่งข้อความจริงระหว่าง UAT</p></div><button className="secondary" onClick={() => query.refetch()}><RefreshCcw size={16} /> ตรวจอีกครั้ง</button></section>{readiness?.safe_for_local_uat && <div className="scope-note"><CircleCheckBig size={19} /><span><strong>โหมด UAT ปลอดภัย</strong> Notification ปิดอยู่และ Kill switch เปิดอยู่ จึงยังไม่ส่ง LINE จริง</span></div>}<article className="panel readiness-grid">{checks.map(([label, passed, detail]) => <div key={label} className={passed ? 'ready' : 'pending'}><span>{passed ? <CircleCheckBig size={18} /> : <Clock3 size={18} />}{label}</span><strong>{detail}</strong></div>)}</article><article className="panel go-live-panel"><div><span className="panel-kicker">LOCAL UAT</span><h2>ขั้นเตรียมก่อนเปิดใช้งานจริง</h2></div><ol><li>กรอก LINE credentials ในไฟล์ <code>backend/.env</code> โดยไม่ใส่ค่าลับลง GitHub</li><li>เชิญบอทเข้ากลุ่มและส่งข้อความ แล้วอนุญาตกลุ่มจากเมนู “กลุ่ม LINE”</li><li>กรอก Google credential file และ Spreadsheet/Drive ID หากต้องใช้การ Sync</li><li>ทดสอบข้อมูล โรงพยาบาล อุปกรณ์ แผน PM การนัด และสิทธิ์ผู้ใช้ให้ผ่านก่อน</li><li>เมื่อขึ้น Server จริงจึงตั้ง Public HTTPS webhook ไปที่ <code>/api/v1/line/webhook</code></li><li>เปิดการส่งจริงเป็นขั้นตอนสุดท้าย หลังตรวจ allowlist และสำรองฐานข้อมูลแล้วเท่านั้น</li></ol></article><div className="callout"><AlertTriangle size={19} /><span>ห้ามใส่ Channel secret, access token หรือไฟล์ Service Account ลง GitHub ระบบจะอ่านค่าจาก <code>backend/.env</code> บนเครื่องที่รันเท่านั้น</span></div></>
}

type UserRecord = { id: string; username: string | null; display_name: string; role: 'ADMIN' | 'VIEWER'; active: boolean }
export function UsersPage() {
  const client = useQueryClient()
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<UserRecord[]>('/users') })
  const me = useQuery({ queryKey: ['current-user'], queryFn: () => api<UserRecord>('/auth/me') })
  const [form, setForm] = useState({ username: '', display_name: '', password: '', role: 'VIEWER' })
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null)
  const create = useMutation({
    mutationFn: () => api<UserRecord>('/users', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { setForm({ username: '', display_name: '', password: '', role: 'VIEWER' }); client.invalidateQueries({ queryKey: ['users'] }) },
  })
  const update = useMutation({
    mutationFn: () => api<UserRecord>(`/users/${editingUser?.id}`, { method: 'PATCH', body: JSON.stringify({ display_name: form.display_name, role: form.role, ...(form.password ? { password: form.password } : {}) }) }),
    onSuccess: () => { setEditingUser(null); setForm({ username: '', display_name: '', password: '', role: 'VIEWER' }); client.invalidateQueries({ queryKey: ['users'] }); client.invalidateQueries({ queryKey: ['current-user'] }) },
  })
  const deactivate = useMutation({
    mutationFn: (id: string) => api<UserRecord>(`/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  })
  const removePermanently = useMutation({
    mutationFn: (id: string) => api<UserRecord>(`/users/${id}/permanent`, { method: 'DELETE' }),
    onSuccess: () => { resetForm(); client.invalidateQueries({ queryKey: ['users'] }) },
  })
  const resetForm = () => { setEditingUser(null); setForm({ username: '', display_name: '', password: '', role: 'VIEWER' }) }
  return <><section className="page-heading"><div><p className="eyebrow">ACCESS CONTROL</p><h1>ผู้ใช้งานและสิทธิ์</h1><p>เฉพาะ Admin เท่านั้นที่สร้าง แก้ไขสิทธิ์ ปิดใช้งาน และลบบัญชีผู้ใช้ได้</p></div></section><section className="workspace-grid"><article className="panel"><div className="panel-header"><h2>ผู้ใช้งาน</h2><RecordCount total={users.data?.length} label="บัญชี" fetching={users.isFetching} /></div><div className="data-list">{users.data?.map((user) => <div key={user.id}><p><strong>{user.username}</strong><small>{user.display_name}</small></p><i className={user.active ? 'active-state' : ''}>{user.active ? (user.role === 'ADMIN' ? 'Admin' : 'Viewer') : 'ปิดใช้งาน'}</i><button className="text-button" type="button" onClick={() => { setEditingUser(user); setForm({ username: user.username || '', display_name: user.display_name, password: '', role: user.role }) }}>แก้ไข</button>{user.id !== me.data?.id && user.active && <button className="text-button" type="button" onClick={() => window.confirm(`ปิดใช้งาน User ${user.username} ใช่หรือไม่`) && deactivate.mutate(user.id)}>ปิดใช้งาน</button>}{user.id !== me.data?.id && <button className="text-button" type="button" onClick={() => window.confirm(`ลบบัญชี User ${user.username} ถาวรใช่หรือไม่\n\nการลบนี้ย้อนกลับไม่ได้`) && removePermanently.mutate(user.id)}>ลบถาวร</button>}</div>)}</div></article><form className="panel form-panel" onSubmit={(event) => { event.preventDefault(); editingUser ? update.mutate() : create.mutate() }}><h2>{editingUser ? 'แก้ไขผู้ใช้งาน' : 'สร้างผู้ใช้ใหม่'}</h2><label>User ID<input value={form.username} disabled={Boolean(editingUser)} onChange={(event) => setForm({ ...form, username: event.target.value })} required /></label><label>ชื่อที่แสดง<input value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} required /></label><label>รหัสผ่าน {editingUser ? '(เว้นว่างได้ถ้าไม่เปลี่ยน)' : '(อย่างน้อย 4 ตัวอักษร)'}<input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={editingUser ? undefined : 4} required={!editingUser} /></label><label>สิทธิ์<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="VIEWER">Viewer — ดูข้อมูล</option><option value="ADMIN">Admin — จัดการระบบ</option></select></label>{(create.error || update.error || removePermanently.error) && <div className="login-error">{(create.error || update.error || removePermanently.error)?.message}</div>}<button className="primary" disabled={create.isPending || update.isPending}>{editingUser ? 'บันทึกการแก้ไข' : 'สร้างผู้ใช้'}</button>{editingUser && <button className="secondary" type="button" onClick={resetForm}>ยกเลิก</button>}</form></section></>
}

type Draft = { id: string; draft_type: string; status: string; original_text: string; suggestions: { label: string; score: number }[] }
export function DraftsPage() {
  const query = useQuery({ queryKey: ['drafts'], queryFn: () => api<Draft[]>('/drafts?status=PENDING') })
  return <><section className="page-heading"><div><p className="eyebrow">ADMIN REVIEW</p><h1>ตรวจข้อมูลร่าง</h1><p>ข้อมูลไม่แน่ชัดจะไม่ถูกสร้างเป็น Master Data จนกว่า Admin พิจารณา</p></div></section><article className="panel"><div className="panel-header"><h2>Draft รอตรวจสอบ</h2><RecordCount total={query.data?.length} label="รายการ" fetching={query.isFetching} /></div><div className="data-list">{query.data?.map((draft) => <div key={draft.id}><span className="code-chip">{draft.draft_type}</span><p><strong>{draft.original_text}</strong><small>{draft.suggestions[0] ? `ใกล้เคียง ${draft.suggestions[0].label} · ${draft.suggestions[0].score}%` : 'ไม่พบข้อมูลใกล้เคียง'}</small></p><i>{draft.status}</i></div>)}{query.data?.length === 0 && <div className="empty-state">ไม่มี Draft รอตรวจสอบ</div>}</div></article></>
}

