import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { frameBudget } from '../src/performance.js'

const root = path.resolve(import.meta.dirname, '..')

test('Android package and version are set correctly', () => {
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8')
  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8')
  assert.match(gradle, /namespace "sk\.vasek\.vlk"/)
  assert.match(gradle, /applicationId "sk\.vasek\.vlk"/)
  assert.match(gradle, /versionCode 1/)
  assert.match(gradle, /versionName "1\.0"/)
  assert.match(manifest, /android:label="@string\/app_name"/)
})

test('Project has Slovak app metadata and developer contact', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const strings = fs.readFileSync(path.join(root, 'android/app/src/main/res/values/strings.xml'), 'utf8')
  assert.match(html, /<html lang="sk">/)
  assert.match(html, /vaclavcervenak80@gmail\.com/)
  assert.match(strings, /Vaškov vlk/)
})

test('Adaptive quality lowers medium preset after sustained low FPS', () => {
  const budget = frameBudget()
  let result
  for (let i = 0; i < 120; i++) result = budget('medium', 0, 1 / 30, true)
  assert.equal(result.pixels, 1800000)
})

test('Adaptive quality is paused when automatic lowering is disabled', () => {
  const budget = frameBudget()
  let result
  for (let i = 0; i < 180; i++) result = budget('high', 0, 1 / 20, false)
  assert.equal(result.pixels, 7000000)
})
