export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface Placement {
  left: number
  top: number
  /** Hauteur à donner à la bulle (la liste défile à l'intérieur si elle est plus haute). */
  height: number
  side: 'right' | 'left' | 'over'
  /** Position verticale de la flèche, relative au haut de la bulle. */
  arrowTop: number
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max))

/**
 * Place une bulle contre une case : à droite, sinon à gauche, sinon (écran étroit) centrée
 * sous ou au-dessus de la case. Elle reste toujours dans la vue et ne couvre jamais la case.
 */
export function placePopover(
  cell: Rect,
  pop: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 8,
): Placement {
  const maxHeight = viewport.height - 2 * margin
  let height = Math.min(pop.height, maxHeight)
  const cellRight = cell.left + cell.width
  const cellBottom = cell.top + cell.height
  const center = cell.top + cell.height / 2

  if (cellRight + margin + pop.width <= viewport.width - margin || cell.left - margin - pop.width >= margin) {
    const right = cellRight + margin + pop.width <= viewport.width - margin
    const top = clamp(cell.top, margin, viewport.height - margin - height)
    return { left: right ? cellRight + margin : cell.left - margin - pop.width, top, height, side: right ? 'right' : 'left', arrowTop: center - top }
  }

  const left = clamp((viewport.width - pop.width) / 2, margin, viewport.width - margin - pop.width)
  const spaceBelow = viewport.height - margin - (cellBottom + margin)
  const spaceAbove = cell.top - margin - margin
  let top: number
  if (height <= spaceBelow) top = cellBottom + margin
  else if (height <= spaceAbove) top = cell.top - margin - height
  else if (spaceBelow >= spaceAbove) {
    height = Math.max(0, spaceBelow)
    top = cellBottom + margin
  } else {
    height = Math.max(0, spaceAbove)
    top = cell.top - margin - height
  }
  return { left, top, height, side: 'over', arrowTop: center - top }
}
