// A rounded pad impact, snow compacting under load, and a softer scuff
// as the toes push off. Each render has a different grain pattern.
export const pawRate = 24000
export function snowStep(random = Math.random) {
  return pawStep(0, random)
}
export function pawStep(zone, random = Math.random) {
  const out = new Float32Array(pawRate * 0.32)
  let thump = 0,
    bass = 0,
    pad = 0,
    snow = 0,
    powder = 0,
    grain = 0
  const grass = zone === 1,
    leaves = zone === 2,
    stone = zone === 3
  const release = 0.093 + random() * 0.044
  const rate = stone ? 35 : grass ? 20 : 24
  const weight = 0.82 + random() * 0.32
  for (let i = 0; i < out.length; i++) {
    const t = i / pawRate
    const n = random() * 2 - 1
    bass += 0.048 * (n - bass)
    pad += 0.048 * (bass - pad)
    thump += 0.032 * (pad - thump)
    snow += 0.23 * (n - snow)
    powder += 0.48 * (snow - powder)
    grain *= leaves ? 0.987 : stone ? 0.969 : 0.977
    if (random() < (leaves ? 0.009 : stone ? 0.006 : 0.004))
      grain += random() * 0.8
    const load = (1 - Math.exp(-t * 85)) * Math.exp(-rate * t)
    const scuff = Math.exp(-((t - release) ** 2) / 0.0018)
    // Soft vegetation brushes the pad on release. The sharper leaf and
    // gravel layers arrive in short, irregular clusters under the toes.
    const surface = grass
      ? (snow - pad) * (0.09 * load + 0.18 * scuff) +
        (powder - snow) * 0.045 * scuff
      : leaves
        ? (powder - pad) *
            (0.24 + grain * 0.78) *
            (0.56 * load + 0.25 * scuff) +
          (n - powder) * grain * 0.068 * (load + scuff)
        : stone
          ? (snow - pad) * 0.75 * load +
            (n - snow) * (0.038 + grain * 0.275) * (0.53 * load + 0.24 * scuff)
          : (powder - pad) * (0.28 + grain) * (0.61 * load + 0.19 * scuff) +
            (snow - powder) * (0.09 + grain) * (0.24 * load + 0.11 * scuff)
    out[i] =
      Math.min(1, t * 110, (0.32 - t) * 30) *
      Math.tanh(
        (3.9 * weight * thump + 1.2 * pad) * load +
          0.18 *
            Math.sin(2 * Math.PI * t * (76 * weight + 40 * Math.exp(-28 * t))) *
            load +
          surface,
      )
  }
  return out
}
