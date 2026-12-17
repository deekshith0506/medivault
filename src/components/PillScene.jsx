// Three.js hero: glossy two-tone capsules and tablets floating in space.
// Loaded lazily (see Scene3D.jsx) so the main bundle stays light.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// deterministic pseudo-random so the layout is identical on every visit
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 } }

// colour pairs come from the active palette, plus two warm accents for variety
const pairsFor = (p) => [[p.brand[500], '#f8fafc'], [p.accent[500], '#f8fafc'], [p.brand[400], p.brand[50]], [p.accent[400], '#f8fafc'], ['#f59e0b', '#fff7ed'], [p.brand[600], '#f1f5f9']]

// shared geometry: a capsule split into two coloured halves
const R = 0.32, H = 0.5
const geo = {
  cyl: new THREE.CylinderGeometry(R, R, H, 40, 1, true),
  capTop: new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
  capBot: new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  tablet: new THREE.CylinderGeometry(0.42, 0.42, 0.17, 56),
  score: new THREE.BoxGeometry(0.7, 0.03, 0.04),
}
const mat = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.24, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0.4, sheenColor: new THREE.Color('#ffffff') })

function Floater({ item, pointer }) {
  const ref = useRef()
  const [hover, setHover] = useState(false)
  const target = useRef(1)
  useFrame((state, dt) => {
    const g = ref.current; if (!g) return
    const t = state.clock.elapsedTime
    g.rotation.x += dt * item.spin[0]
    g.rotation.y += dt * item.spin[1]
    g.rotation.z += dt * item.spin[2] * 0.4
    // gentle bobbing plus a slight push away from the cursor
    g.position.y = item.pos[1] + Math.sin(t * item.speed + item.phase) * 0.28 + pointer.current.y * item.depth * 0.25
    g.position.x = item.pos[0] + Math.cos(t * item.speed * 0.7 + item.phase) * 0.15 + pointer.current.x * item.depth * 0.35
    target.current = hover ? 1.22 : 1
    const s = THREE.MathUtils.damp(g.scale.x, item.scale * target.current, 8, dt)
    g.scale.setScalar(s)
  })
  const onOver = (e) => { e.stopPropagation(); setHover(true); item.spin = item.spin.map((v) => v * 3) }
  const onOut = () => { setHover(false); item.spin = item.spin.map((v) => v / 3) }
  return (
    <group ref={ref} position={item.pos} rotation={item.rot} scale={item.scale} onPointerOver={onOver} onPointerOut={onOut}>
      {item.kind === 'capsule' ? (
        <>
          <mesh geometry={geo.cyl} material={item.matA} position={[0, H / 4, 0]} scale={[1, 0.5, 1]} />
          <mesh geometry={geo.capTop} material={item.matA} position={[0, H / 2, 0]} />
          <mesh geometry={geo.cyl} material={item.matB} position={[0, -H / 4, 0]} scale={[1, 0.5, 1]} />
          <mesh geometry={geo.capBot} material={item.matB} position={[0, -H / 2, 0]} />
        </>
      ) : (
        <>
          <mesh geometry={geo.tablet} material={item.matB} />
          <mesh geometry={geo.score} material={item.matA} position={[0, 0.09, 0]} />
        </>
      )}
    </group>
  )
}

function Dust({ count = 160, color = '#a7f3da' }) {
  const ref = useRef()
  const positions = useMemo(() => { const r = rng(7), a = new Float32Array(count * 3); for (let i = 0; i < count; i++) { a[i * 3] = (r() - 0.5) * 14; a[i * 3 + 1] = (r() - 0.5) * 9; a[i * 3 + 2] = (r() - 0.5) * 6 - 1 } return a }, [count])
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.02 })
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} /></bufferGeometry>
      <pointsMaterial size={0.035} color={color} transparent opacity={0.7} sizeAttenuation depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  )
}

function Rig({ pointer }) {
  useFrame((state, dt) => {
    const c = state.camera
    c.position.x = THREE.MathUtils.damp(c.position.x, pointer.current.x * 0.7, 3, dt)
    c.position.y = THREE.MathUtils.damp(c.position.y, pointer.current.y * 0.45, 3, dt)
    c.lookAt(0, 0, 0)
  })
  return null
}

export default function PillScene({ palette, count = 18, xRange = [-4.6, 4.6], yRange = [-3, 3], seed = 3, fog, onReady }) {
  const fogColor = fog || palette.brand[950]
  const pointer = useRef({ x: 0, y: 0 })
  const items = useMemo(() => {
    const r = rng(seed), PAIRS = pairsFor(palette)
    return Array.from({ length: count }, (_, i) => {
      const [a, b] = PAIRS[i % PAIRS.length]
      const z = -3.4 + r() * 3.1   // keep everything a little behind the focal plane
      return {
        kind: i % 3 === 2 ? 'tablet' : 'capsule',
        pos: [xRange[0] + r() * (xRange[1] - xRange[0]), yRange[0] + r() * (yRange[1] - yRange[0]), z],
        rot: [r() * Math.PI, r() * Math.PI, r() * Math.PI],
        spin: [(r() - 0.5) * 0.6, (r() - 0.5) * 0.8, (r() - 0.5) * 0.4],
        speed: 0.4 + r() * 0.6, phase: r() * Math.PI * 2,
        scale: 0.6 + r() * 0.45, depth: 0.4 + (z + 3.4) / 4,
        matA: mat(a), matB: mat(b),
      }
    })
  }, [count, seed, palette])

  useEffect(() => {
    const move = (e) => { pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.current.y = -((e.clientY / window.innerHeight) * 2 - 1) }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [])

  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0, 7], fov: 45 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} onCreated={() => onReady?.()} style={{ background: 'transparent' }}>
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#ffffff', palette.brand[900], 0.7]} />
      <directionalLight position={[4, 6, 5]} intensity={2.4} />
      <directionalLight position={[-5, -2, 2]} intensity={0.6} color={palette.accent[300]} />
      <pointLight position={[-3, -3, 3]} intensity={18} color={palette.brand[500]} distance={14} />
      <pointLight position={[4, 2, -2]} intensity={14} color={palette.accent[400]} distance={14} />
      <fog attach="fog" args={[fogColor, 6, 13]} />
      <Rig pointer={pointer} />
      {items.map((it, i) => <Floater key={i} item={it} pointer={pointer} />)}
      <Dust color={palette.brand[200]} />
    </Canvas>
  )
}
