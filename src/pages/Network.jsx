import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Marker, Popup, useMap, Circle } from 'react-leaflet'
import { MapPin, Navigation, Phone, Clock, Search, LocateFixed, Radio } from 'lucide-react'
import { useStore } from '../lib/store.js'
import { stockMap } from '../lib/analytics.js'
import { Card, PageHeader, cx } from '../components/ui.jsx'

const hav = (a, b) => { const R = 6371, r = (x) => (x * Math.PI) / 180; const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) }
// Teardrop map pin drawn in SVG (no external marker images needed)
const pinIcon = (color, { selected = false, home = false } = {}) => {
  const w = selected ? 46 : 32, h = Math.round(w * 1.33)
  return L.divIcon({
    className: '',
    iconSize: [w, h], iconAnchor: [w / 2, h], popupAnchor: [0, -h + 6],
    html: `<div class="mv-pin${selected ? ' mv-pin--sel' : ''}" style="--c:${color};width:${w}px;height:${h}px">
      ${selected ? '<span class="mv-pin__pulse"></span>' : ''}
      <svg viewBox="0 0 24 32" width="${w}" height="${h}"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z" fill="var(--c)" stroke="#fff" stroke-width="1.6"/>
      <circle cx="12" cy="12" r="5.2" fill="#fff"/>${home ? '<path d="M12 8.6l3.6 3v3.6h-2.4v-2.4h-2.4v2.4H8.4v-3.6z" fill="var(--c)"/>' : '<path d="M10.9 9h2.2v2h2v2.2h-2v2h-2.2v-2h-2V11h2z" fill="var(--c)"/>'}</svg></div>`,
  })
}
const youIcon = L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="mv-you"><span></span></div>' })

// Fly to the selected pharmacy, then open its popup so the pin is clearly identified
function Fly({ to, markers }) {
  const map = useMap()
  useEffect(() => {
    if (!to) return
    map.flyTo([to.lat, to.lng], 15, { duration: 0.9 })
    const t = setTimeout(() => markers.current[to.id]?.openPopup(), 950)
    return () => clearTimeout(t)
  }, [to])
  return null
}

export default function Network() {
  const s = useStore()
  const [mid, setMid] = useState('m1')
  const [q, setQ] = useState('')
  const [me, setMe] = useState({ lat: 12.9716, lng: 77.5946, label: 'City centre (default)' })
  const [focus, setFocus] = useState(null)
  const markers = useRef({})
  const [onlyStock, setOnlyStock] = useState(true)
  const home = useMemo(() => stockMap(s.batches), [s.batches])
  const m = s.medicines.find((x) => x.id === mid)

  const list = useMemo(() => s.pharmacies.map((p, i) => ({ ...p, qty: i === 0 ? home[mid] || 0 : s.network[p.id]?.[mid] ?? 0, dist: hav(me, p) })).sort((a, b) => a.dist - b.dist), [s.pharmacies, s.network, home, mid, me])
  const shown = list.filter((p) => !onlyStock || p.qty > 0)
  const nearest = list.find((p) => p.qty > 0)
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setMe({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'Your location' }), () => {})
  const color = (q) => (q === 0 ? '#f43f5e' : q < m.reorderLevel * 0.3 ? '#f59e0b' : '#10b98c')
  const lastEvt = s.feed.find((f) => f.ph)

  return (
    <div>
      <PageHeader title="Nearby Pharmacies" sub="Live stock across the network · find the closest store that has it.">
        <div className="hidden items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 sm:flex dark:text-emerald-400"><Radio size={14} /> {lastEvt ? `Last update: ${lastEvt.text}` : 'Realtime channel open'}</div>
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="flex max-h-[calc(100vh-180px)] flex-col">
          <div className="space-y-3 border-b border-slate-100 p-4 dark:border-white/5">
            <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className="input pl-9" placeholder="Search medicine…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-auto">{s.medicines.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())).map((x) => <button key={x.id} onClick={() => setMid(x.id)} className={cx('rounded-lg px-2.5 py-1 text-xs font-medium transition', x.id === mid ? 'bg-brand-500 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10')}>{x.name}</button>)}</div>
            <div className="flex items-center justify-between gap-2">
              <button className="btn-outline !py-1.5 text-xs" onClick={locate}><LocateFixed size={14} /> Use my location</button>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyStock} onChange={(e) => setOnlyStock(e.target.checked)} className="accent-emerald-500" /> In stock only</label>
            </div>
            {nearest && <div className="rounded-xl bg-gradient-to-r from-brand-500/15 to-transparent p-3 text-sm"><div className="text-xs muted">Nearest with {m.name}</div><div className="font-semibold">{nearest.name} · {nearest.dist.toFixed(1)} km · {nearest.qty} units</div></div>}
          </div>
          <div className="flex-1 space-y-2 overflow-auto p-3">
            {shown.map((p) => (
              <button key={p.id + p.qty} onClick={() => setFocus(p)} className={cx('w-full animate-fade-up rounded-xl border p-3 text-left transition hover:border-brand-500/50', focus?.id === p.id ? 'border-brand-500 bg-brand-500/5' : 'border-slate-200 dark:border-white/10')}>
                <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">{p.name}</div><div className="text-xs muted">{p.address}</div></div><div className="text-right"><div className="font-display text-lg font-bold" style={{ color: color(p.qty) }}>{p.qty}</div><div className="text-[10px] muted">units</div></div></div>
                <div className="mt-2 flex items-center gap-3 text-xs muted"><span className="flex items-center gap-1"><Navigation size={12} />{p.dist.toFixed(1)} km</span>{p.open24 && <span className="flex items-center gap-1"><Clock size={12} />24×7</span>}<span className="flex items-center gap-1"><Phone size={12} />{p.phone}</span></div>
              </button>
            ))}
          </div>
        </Card>
        <Card className="relative h-[calc(100vh-180px)] min-h-[420px] overflow-hidden p-1.5">
          <MapContainer center={[me.lat, me.lng]} zoom={12} className="h-full w-full" scrollWheelZoom>
            <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Fly to={focus} markers={markers} />
            <Circle center={[me.lat, me.lng]} radius={250} pathOptions={{ color: 'rgb(var(--accent-500))', fillOpacity: 0.12, weight: 1 }} />
            <Marker position={[me.lat, me.lng]} icon={youIcon} zIndexOffset={-100}><Popup><b>{me.label}</b></Popup></Marker>
            {list.map((p) => (
              <Marker key={p.id} ref={(r) => { if (r) markers.current[p.id] = r }} position={[p.lat, p.lng]} icon={pinIcon(color(p.qty), { selected: focus?.id === p.id, home: p.id === 'ph1' })} zIndexOffset={focus?.id === p.id ? 1000 : 0} eventHandlers={{ click: () => setFocus(p) }}>
                <Popup><b>{p.name}</b><br />{p.address}<br />{m.name}: <b>{p.qty}</b> units · {p.dist.toFixed(1)} km<br /><a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`}>Directions →</a></Popup>
              </Marker>
            ))}
          </MapContainer>
          <div className="absolute bottom-5 left-5 z-[500] flex gap-3 rounded-xl bg-white/90 px-3 py-2 text-xs shadow-lg backdrop-blur dark:bg-slate-900/90">
            {[['#10b98c', 'In stock'], ['#f59e0b', 'Low'], ['#f43f5e', 'Out']].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
            <span className="flex items-center gap-1.5"><MapPin size={12} className="text-accent-500" />{me.label}</span>
          </div>
        </Card>
      </div>
    </div>
  )
}
