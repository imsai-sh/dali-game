// Grid coordinates only. The detailed tracks stay in the cell transport.
export const grid = 200
export const pageSize = 32
export type PlaceCell = { area: string; x: number; y: number; z: number }
export type Page = { offset: number; places: [string, string][] }
export type DirectoryEvent =
  | { total: number }
  | { page: Page }
  | { found: string; cell?: PlaceCell }
export function validCell(cell: unknown): cell is PlaceCell {
  if (!cell || typeof cell !== 'object') return false
  const { area, x, y, z } = cell as PlaceCell
  return (
    typeof area === 'string' &&
    /^[a-z0-9][a-z0-9-]{0,62}$/.test(area) &&
    [x, y, z].every(Number.isSafeInteger) &&
    y >= 0 &&
    y <= 25 &&
    Math.hypot((x * grid) / 15700, (z * grid) / 21100) <= 1.012
  )
}
