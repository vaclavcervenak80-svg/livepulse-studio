import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { wolf } from '../src/wildlife/wolf.js'
import { deer } from '../src/wildlife/deer.js'
import { hare } from '../src/wildlife/hare.js'
import { bear } from '../src/wildlife/bear.js'
import { hunter } from '../src/wildlife/hunter.js'
import { hound } from '../src/wildlife/hound.js'
import { kangaroo } from '../src/wildlife/kangaroo.js'
import { figure, figures } from '../src/frontier/figures.js'
import { guardHair } from '../src/wildlife/wolf-fur.js'
import { critterParts } from '../src/critter-art.js'
import { gatorGeometry } from '../src/alligator.js'
import { observer } from '../src/aboard.js'
import { dreamGeometry, beasts } from '../src/dream-art.js'
import { packGeometry } from '../src/geometry-file.js'
import { packBody } from '../src/rig-file.js'

const source = createHash('sha256')
for (const filename of [
  'scripts/bake.mjs',
  'src/geometry-file.js',
  'src/aboard.js',
  'src/alligator.js',
  'src/critter-art.js',
  'src/dream-art.js',
  'src/rig-file.js',
  'src/frontier/figures.js',
  'package-lock.json',
  ...readdirSync('src/wildlife')
    .sort()
    .map((name) => 'src/wildlife/' + name),
])
  source.update(readFileSync(filename))
const version = source.digest('hex').slice(0, 12)
const rigs = {
  Wolf: wolf,
  Bear: bear,
  Hare: hare,
  Stag: (d) => deer(true, d),
  Doe: (d) => deer(false, d),
  Hunter: hunter,
  Human: (d) => hunter(d, true),
  Hound: hound,
  Kangaroo: kangaroo,
}
for (const kind of Object.keys(figures)) rigs[kind] = (d) => figure(kind, d)
const dir = 'public/rigs/'
mkdirSync(dir, { recursive: true })
const index = {}
const parts = {
  Critters: critterParts,
  Animals: () => ({
    Alligator: gatorGeometry(),
    mushrooms: dreamGeometry('mushrooms'),
  }),
  Special: () => ({
    Observer: observer(),
    ...Object.fromEntries(
      Object.keys(beasts).map((kind) => [kind, dreamGeometry(kind)]),
    ),
  }),
  Guard: () => ({ hair: guardHair(wolf(true), 9500) }),
  Tufts: () => ({ hair: guardHair(wolf(true), 5000) }),
}
for (const [kind, make] of Object.entries({ ...rigs, ...parts })) {
  const path = kind.replaceAll(' ', '-') + '-' + version + '.bin'
  index[kind] = path
  if (existsSync(dir + path)) continue
  const body = parts[kind]
    ? Buffer.from(packGeometry(make()))
    : Buffer.concat(
        [false, true].map((detail) => Buffer.from(packBody(make(detail)))),
      )
  const bytes = gzipSync(body, { level: 4 })
  console.log(kind, Math.round(bytes.length / 1024) + ' KB')
  const tmp = dir + path + '.' + process.pid
  writeFileSync(tmp, bytes)
  renameSync(tmp, dir + path)
}
const manifest = JSON.stringify(index)
if (
  !existsSync(dir + 'index.json') ||
  readFileSync(dir + 'index.json', 'utf8') !== manifest
)
  writeFileSync(dir + 'index.json', manifest)

// Only remove superseded generated files once the new manifest is complete.
const used = new Set(Object.values(index))
for (const path of readdirSync(dir)) {
  if (/^[A-Za-z-]+-[a-f0-9]{12}\.bin$/.test(path) && !used.has(path))
    unlinkSync(dir + path)
}
