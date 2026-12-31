import { terrainPixels } from './contours.js'
self.onmessage = ({ data: spec }) => {
  const pixels = terrainPixels(spec)
  self.postMessage({ spec, pixels }, [pixels.buffer])
}
