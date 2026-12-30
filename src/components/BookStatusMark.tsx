import type { Status } from '../types'
import { starColors } from '../data/readingConstellation'

const marks: Record<Status, string> = {
  Completed: 'M -2.7 0 L -0.7 2 L 2.9 -2.1',
  'In Progress': 'M 0 -2.8 V 0 L 2.3 1',
  'Not Started': 'M -2.3 0 H 2.3',
}

export function BookStatusMark({ status, x, y }: { status: Status; x?: number; y?: number }) {
  return (
    <svg aria-hidden="true" className="reading-status-mark" x={x} y={y}
      width="14" height="14" viewBox="-7 -7 14 14" style={{ color: starColors[status] }}>
      <circle r="5.8" fill="currentColor" stroke="#080e1a" strokeWidth="1.2" />
      <path d={marks[status]} fill="none" stroke="#080e1a" strokeWidth="1.55"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
