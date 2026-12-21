export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface AnchoredPlacement {
  left: number
  top: number
  /** Hauteur à donner à la bulle (son contenu défile à l'intérieur si elle est plus haute). */
  height: number
  side: 'below' | 'above'
  /** Défilement du conteneur (px, positif = vers le bas) à appliquer avant de poser la bulle ; 0 si rien à faire. */
  scrollBy: number
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max))

/**
 * Place une bulle sous la case si la place suffit, sinon au-dessus (l'inverse avec `prefer` = `above`). Si ni l'un ni l'autre ne suffit mais que
 * le défilement possible du conteneur (`scroll`) permet de tout faire tenir, `scrollBy` dit de combien défiler ;
 * en dernier recours la bulle se réduit à la plus grande place libre (et défile en interne).
 * `view` est la zone réellement utilisable : sans barre d'onglets ni barre flottante.
 */
export function placeAnchored(
  cell: Rect,
  pop: { width: number; height: number },
  view: { width: number; top: number; bottom: number },
  margin = 8,
  scroll: { up: number; down: number } = { up: 0, down: 0 },
  prefer: 'below' | 'above' = 'below',
): AnchoredPlacement {
  const left = clamp(cell.left + cell.width / 2 - pop.width / 2, margin, view.width - margin - pop.width)
  const h = pop.height
  const spaceBelow = (top: number) => view.bottom - margin - (top + cell.height + margin)
  const spaceAbove = (top: number) => top - view.top - 2 * margin

  const place = (cellTop: number, scrollBy: number): AnchoredPlacement => {
    const below = spaceBelow(cellTop)
    const above = spaceAbove(cellTop)
    if (prefer === 'above' && h <= above) return { left, top: cellTop - margin - h, height: h, side: 'above', scrollBy }
    if (h <= below) return { left, top: cellTop + cell.height + margin, height: h, side: 'below', scrollBy }
    if (h <= above) return { left, top: cellTop - margin - h, height: h, side: 'above', scrollBy }
    if (below >= above) {
      const height = Math.max(0, below)
      return { left, top: cellTop + cell.height + margin, height, side: 'below', scrollBy }
    }
    const height = Math.max(0, above)
    return { left, top: cellTop - margin - height, height, side: 'above', scrollBy }
  }

  if (h <= spaceBelow(cell.top) || h <= spaceAbove(cell.top)) return place(cell.top, 0)

  // Défilement du conteneur : la case monte (dy > 0) pour laisser la bulle en dessous, ou descend (dy < 0) pour l'au-dessus.
  const dyBelow = cell.top - (view.bottom - 2 * margin - h - cell.height)
  const dyAbove = cell.top - (view.top + 2 * margin + h)
  const candidates: number[] = []
  if (dyBelow > 0 && dyBelow <= scroll.down && cell.top - dyBelow >= view.top + margin) candidates.push(dyBelow)
  if (dyAbove < 0 && -dyAbove <= scroll.up && cell.top - dyAbove + cell.height <= view.bottom - margin) candidates.push(dyAbove)
  if (candidates.length > 0) {
    const dy = candidates.reduce((best, d) => (Math.abs(d) < Math.abs(best) ? d : best))
    return place(cell.top - dy, dy)
  }
  return place(cell.top, 0)
}
