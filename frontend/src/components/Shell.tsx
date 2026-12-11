import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Activity, Archive, Bell, Building2, CalendarDays, ChevronDown, ChevronLeft, ChevronRight,
  Database, FileClock, FileSpreadsheet, Gauge, History, Hospital, LogOut, Menu, MessageSquareText, Settings,
  Stethoscope, Users, Wrench, X,
} from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { api } from '../lib/api'

type NavigationItem = readonly [label: string, path: string, icon: LucideIcon]

const overviewItem: NavigationItem = ['ภาพรวม', '/', Gauge]

const navigationGroups: readonly { key: string; label: string; icon: LucideIcon; items: readonly NavigationItem[] }[] = [
  {
    key: 'master', label: 'ข้อมูลหลัก', icon: Database, items: [
      ['กรอกข้อมูลฐานข้อมูล', '/data-entry', Database],
      ['โรงพยาบาล', '/hospitals', Hospital],
      ['ฐานข้อมูลอุปกรณ์', '/equipment', Database],
      ['Archive อุปกรณ์', '/equipment-archive', Archive],
    ],
  },
  {
    key: 'appointments', label: 'แผนและนัดหมาย', icon: CalendarDays, items: [
      ['วางแผน PM รายปี', '/planner', CalendarDays],
      ['รอบ PM', '/slots', FileClock],
      ['ตารางจากช่าง', '/intakes', Wrench],
      ['ปฏิทินนัดหมาย', '/calendar', CalendarDays],
      ['การยืนยันนัด', '/confirmations', Bell],
      ['คำขอเลื่อนนัด', '/reschedules', Activity],
    ],
  },
  {
    key: 'reports', label: 'รายงานและการเชื่อมต่อ', icon: Building2, items: [
      ['รายงาน', '/reports', Building2],
      ['ประวัติการแก้ไข', '/history', History],
      ['Google Sheets', '/sheets', FileSpreadsheet],
      ['LINE Groups', '/line-groups', Users],
    ],
  },
  {
    key: 'system', label: 'ระบบ', icon: Settings, items: [
      ['งานส่ง LINE', '/notifications', Bell],
      ['Template ข้อความ', '/message-templates', MessageSquareText],
      ['ผู้ใช้งานและสิทธิ์', '/users', Users],
      ['ตั้งค่าและความพร้อม', '/settings', Settings],
    ],
  },
] as const

const allNavigationItems: readonly NavigationItem[] = [overviewItem, ...navigationGroups.flatMap((group) => group.items)]

type CurrentUser = { username: string | null; display_name: string; role: 'ADMIN' | 'VIEWER' }

function isPathActive(pathname: string, path: string) {
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)
}

export function Shell({ children, onLogout }: { children: ReactNode; onLogout: () => void }) {
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const user = useQuery({ queryKey: ['current-user'], queryFn: () => api<CurrentUser>('/auth/me') })

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    const activeGroup = navigationGroups.find((group) => group.items.some(([, path]) => isPathActive(location.pathname, path)))
    if (activeGroup) setExpandedGroups((current) => ({ ...current, [activeGroup.key]: true }))
  }, [location.pathname])

  const bangkokDateTime = useMemo(() => ({
    date: new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(now),
    time: new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now),
  }), [now])
  const displayName = user.data?.display_name || user.data?.username || 'ผู้ใช้งาน'
  const initials = displayName.trim().slice(0, 2).toUpperCase() || 'BA'

  return (
    <div className={`app-shell ${compact ? 'compact' : ''}`}>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Stethoscope size={22} /></div>
          <div className="brand-copy"><strong>BA_PMnotification</strong><span>NOTIFICATION & PM</span></div>
          <button className="icon-button close-mobile" onClick={() => setOpen(false)} aria-label="ปิดเมนู"><X /></button>
        </div>
        <nav>
          {compact ? allNavigationItems.map(([label, path, Icon]) => (
            <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)} title={label}>
              <Icon size={18} /><span>{label}</span>
            </NavLink>
          )) : <>
            <NavLink to={overviewItem[1]} end onClick={() => setOpen(false)} title={overviewItem[0]}>
              <Gauge size={18} /><span>{overviewItem[0]}</span>
            </NavLink>
            {navigationGroups.map((group) => {
            const GroupIcon = group.icon
            const expanded = Boolean(expandedGroups[group.key])
            return (
              <section className="nav-group" key={group.key}>
                <button type="button" className="nav-group-toggle" onClick={() => setExpandedGroups((current) => ({ ...current, [group.key]: !expanded }))} title={group.label} aria-expanded={expanded}>
                  <GroupIcon size={16} /><span>{group.label}</span>{expanded ? <ChevronDown className="nav-chevron" size={15} /> : <ChevronRight className="nav-chevron" size={15} />}
                </button>
                {expanded && <div className="nav-group-items">
                  {group.items.map(([label, path, Icon]) => (
                    <NavLink key={path} to={path} onClick={() => setOpen(false)} title={label}>
                      <Icon size={18} /><span>{label}</span>
                    </NavLink>
                  ))}
                </div>}
              </section>
            )
            })}
          </>}
        </nav>
        <button className="collapse-button" onClick={() => setCompact((value) => !value)}>
          {compact ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          <span>ย่อเมนู</span>
        </button>
      </aside>
      {open && <button className="overlay" onClick={() => setOpen(false)} aria-label="ปิดเมนู" />}
      <main>
        <header className="topbar">
          <button className="icon-button menu-mobile" onClick={() => setOpen(true)} aria-label="เปิดเมนู"><Menu /></button>
          <div className="environment"><span className="live-dot" /> UAT ในเครื่อง · การส่งจริงปิดอยู่</div>
          <div className="topbar-right">
            <div className="live-clock" aria-label={`วันและเวลาประเทศไทย ${bangkokDateTime.date} ${bangkokDateTime.time}`}><span>{bangkokDateTime.date}</span><strong>{bangkokDateTime.time}</strong></div>
            <div className="profile">
              <div className="profile-copy"><strong>{displayName}</strong><span>User ID {user.data?.username ?? '—'} · {user.data?.role === 'ADMIN' ? 'Admin' : 'Viewer'}</span></div>
              <div className="avatar">{initials}</div>
              <button className="text-button" onClick={() => { localStorage.removeItem('ba_access_token'); onLogout() }} aria-label="ออกจากระบบ"><LogOut size={16} /><span className="logout-label">ออกจากระบบ</span></button>
            </div>
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  )
}
