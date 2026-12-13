import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { IconRotate2 } from '@tabler/icons-react'
import type { Vector } from './qubit'

const home = { azimuth: 0.58, elevation: 0.4 }
const radius = 104
const axes: Vector[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]

function camera({ azimuth, elevation }: typeof home) {
  const ca = Math.cos(azimuth),
    sa = Math.sin(azimuth)
  const ce = Math.cos(elevation),
    se = Math.sin(elevation)
  // Dot products with the camera's right, down and toward-viewer axes.
  return ([x, y, z]: Vector) => {
    const forward = x * ca + y * sa
    return {
      x: radius * (y * ca - x * sa),
      y: radius * (forward * se - z * ce),
      depth: forward * ce + z * se,
    }
  }
}

type Projection = ReturnType<typeof camera>
type Point = ReturnType<Projection>
const coords = (p: Point) => p.x.toFixed(2) + ',' + p.y.toFixed(2)

// Project actual 3D circles. Split the paths so rear arcs stay visibly dashed.
function grid(project: Projection) {
  const arcs = ['', '']
  function circle(at: (a: number) => Vector, steps = 96) {
    let previous = project(at(0))
    let last = -1
    for (let k = 1; k <= steps; k++) {
      const next = project(at((2 * Math.PI * k) / steps))
      const side = previous.depth + next.depth < 0 ? 0 : 1
      if (side !== last) arcs[side] += 'M' + coords(previous)
      arcs[side] += 'L' + coords(next)
      last = side
      previous = next
    }
  }
  for (const z of [-0.5, 0, 0.5]) {
    const r = Math.sqrt(1 - z * z)
    circle((a) => [r * Math.cos(a), r * Math.sin(a), z])
  }
  for (const angle of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
    circle((a) => [Math.cos(angle) * Math.cos(a), Math.sin(angle) * Math.cos(a), Math.sin(a)])
  }
  return arcs
}

const clamp = (value: number) => Math.max(-1.16, Math.min(1.16, value))

export function BlochSphere({ vector, qubit }: { vector: Vector; qubit: number }) {
  const id = useId()
  const [view, setView] = useState(home)
  const drag = useRef<{ id: number; x: number; y: number; start: typeof home } | null>(null)
  const project = camera(view)
  const [rear, front] = grid(project)
  const tip = project(vector)
  const length = Math.hypot(tip.x, tip.y)
  const center = Math.hypot(...vector) < 1e-9
  const angle = (Math.atan2(tip.y, tip.x) * 180) / Math.PI
  const floor = project([vector[0], vector[1], 0])

  function begin(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: view }
  }
  function rotate(event: PointerEvent<SVGSVGElement>) {
    const initial = drag.current
    if (!initial || initial.id !== event.pointerId) return
    setView({
      azimuth: initial.start.azimuth - (event.clientX - initial.x) * 0.012,
      elevation: clamp(initial.start.elevation + (event.clientY - initial.y) * 0.012),
    })
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    const turn = Math.PI / 12
    const { azimuth, elevation } = view
    switch (event.key) {
      case 'ArrowLeft':
        setView({ azimuth: azimuth + turn, elevation })
        break
      case 'ArrowRight':
        setView({ azimuth: azimuth - turn, elevation })
        break
      case 'ArrowUp':
        setView({ azimuth, elevation: clamp(elevation - turn) })
        break
      case 'ArrowDown':
        setView({ azimuth, elevation: clamp(elevation + turn) })
        break
      case 'Home':
        setView(home)
        break
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div className="bloch">
      <svg
        className="sphere"
        viewBox="-161 -141 322 282"
        tabIndex={0}
        role="img"
        aria-label={
          'Bloch sphere for q' +
          qubit +
          '. Vector ' +
          vector.map((n) => n.toFixed(4)).join(', ') +
          '. Drag or use arrow keys to rotate. Home resets the view.'
        }
        onPointerDown={begin}
        onPointerMove={rotate}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onKeyDown={keyboard}
      >
        <defs>
          <radialGradient id={id} cx="32%" cy="24%" r="80%">
            <stop stopColor="#fff" />
            <stop offset="0.65" stopColor="#f2f7ff" />
            <stop offset="1" stopColor="#dce8ff" />
          </radialGradient>
        </defs>
        <circle r={radius} fill={'url(#' + id + ')'} stroke="#89a3de" strokeWidth="1.2" />
        <g fill="none" strokeWidth="0.9">
          <path d={rear} stroke="#b6c8eb" strokeDasharray="3 4" />
          <path d={front} stroke="#8da9dc" />
        </g>
        {axes.map((unit, i) => {
          const axis = project(unit)
          const label = ['X', 'Y', 'Z'][i]
          const visible = i === 2 || (Math.abs(axis.x) > 22 && Math.hypot(axis.x, axis.y) > 29)
          // Keep pole labels outside the silhouette at steep camera angles.
          const scale = 123 / Math.max(1, Math.hypot(axis.x, axis.y))
          return (
            <g key={label} className="sphere-axis">
              <line x1={-axis.x} y1={-axis.y} x2={0} y2={0} strokeDasharray="4 3" />
              <line x1={0} y1={0} x2={axis.x * 1.08} y2={axis.y * 1.08} />
              {visible && (
                <text x={axis.x * scale} y={axis.y * scale}>
                  {i === 2 ? 'Z  |0⟩' : label}
                </text>
              )}
              {i === 2 && <text y={123}>|1⟩</text>}
            </g>
          )
        })}
        {!center && (
          <path
            d={'M0,0L' + coords(floor) + 'L' + coords(tip)}
            fill="none"
            stroke="var(--blue)"
            strokeOpacity=".58"
            strokeDasharray="3 3"
          />
        )}
        <circle r="3" fill="#2e426b" />
        {center ? (
          <g fill="var(--blue)">
            <circle r="15" opacity=".13" />
            <circle r="8.5" stroke="#fff" strokeWidth="2.5" />
          </g>
        ) : length < 15 ? (
          <circle cx={tip.x} cy={tip.y} r="5" fill="var(--blue)" stroke="white" strokeWidth="1.5" />
        ) : (
          <g transform={'rotate(' + angle + ')'} fill="var(--blue)">
            <line
              x1="0"
              y1="0"
              x2={length - 8}
              y2="0"
              stroke="var(--blue)"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
            <path transform={'translate(' + length + ' 0)'} d="M0 0L-14 -6.5L-11 0L-14 6.5Z" />
          </g>
        )}
      </svg>
      <div className="orbit-controls">
        <span>Drag to rotate</span>
        <button
          onClick={() => setView(home)}
          title="Reset view (Home)"
          aria-label="Reset sphere view"
        >
          <IconRotate2 /> Reset
        </button>
      </div>
    </div>
  )
}
