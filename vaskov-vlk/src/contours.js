import { regionAt } from './climate.js'
import { height } from './basins.js'
const colors = [
  ['#24383d', '#43555c'],
  ['#234231', '#42654b'],
  ['#594327', '#7f6035'],
  ['#613426', '#8f5743'],
]
export function terrainPixels({ seed, x, z, size }, n = 320) {
  const pixels = new Uint8ClampedArray(n * n * 4)
  const shades = colors.map((row) => row.map((s) => parseInt(s.slice(1), 16)))
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const u = x + size * ((2 * i) / n - 1),
        v = z + size * ((2 * j) / n - 1)
      const h = height(u, v),
        zone = regionAt(seed, u, v)
      const contour = Math.abs(h * 2 - Math.round(h * 2)) < 0.065
      const color = shades[zone][+contour],
        k = (j * n + i) * 4
      pixels[k] = color >> 16
      pixels[k + 1] = (color >> 8) & 255
      pixels[k + 2] = color & 255
      pixels[k + 3] = 255
    }
  return pixels
}
