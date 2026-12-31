import { familyAt } from './pack.js'
import { dress } from './gear.js'
import * as T from 'three'
import { height, angle, clamp, direction } from './sim.js'
import { animal } from './animals.js'
import { winterLight } from './atmosphere.js'
import { createWolf } from './wolf.js'
import { alienHuman, alienView, formClock, forms } from './forms.js'
import { carriedRifle, heldRifle } from './player-rifle.js'
import { thrower, throwingArm } from './moves.js'
const { sin, cos, PI, max, min } = Math
/** The player's wolf stands this much larger than the rig it is built on. */
export const playerSize = 1.53
const undressed = { hat: null, coat: null }

/**
 * Eye height to add to the world's 0.88 m first-person camera. Story scenes
 * film through a "human" that never shifted, so their framing is untouched.
 */
export function eyeRise(game, size = playerSize) {
  const jump = game.jumpHeight || 0,
    shift = game.shift || 0
  if (game.human && !shift) return jump
  return jump + 0.88 * (size - 1) * (1 - shift) + 0.73 * shift
}
/** Third-person framing: follow the size, but let the wolf fill more of it. */
export function framing(game, size = playerSize) {
  const jump = game.jumpHeight || 0
  return {
    // The camera lags a leap a little so that its height can be read.
    focus:
      (game.human ? 1.18 : 0.87 * (1 + (size - 1) * 0.72)) +
      jump -
      0.55 * (1 - Math.exp(-jump * 0.8)),
    range: game.human ? 3.96 : 3.24 * (1 + (size - 1) * 0.56),
    close: game.human ? 1.12 : 1.12 * (1 + (size - 1) * 0.6),
  }
}

export function player(scene, camera) {
  const wolf = createWolf({ forms: true })
  const traveler = {
    x: 0,
    z: 0,
    yaw: 0,
    kind: 'Human',
    player: true,
    speed: 0,
    walk: 0,
    alert: 0,
    bite: 0,
  }
  const man = animal(traveler)
  const hurl = thrower(man),
    shoulder = carriedRifle(man),
    alien = alienHuman(man),
    // Keep the throwing arm the camera's last child.
    sights = heldRifle(camera, winterLight),
    feelers = alienView(camera),
    arm = throwingArm(camera, winterLight),
    form = formClock()
  // The first-person muzzle belongs to the camera; it takes on each form's cast.
  const snout = camera.children.find((o) => o.isMesh && o.renderOrder === 20)
  const white = new T.Color(0xffffff),
    dusk = new T.Color(0x676974),
    tint = new T.Color()
  function castSnout() {
    if (!snout) return
    const f = forms[form.kind]
    snout.material.color.copy(white)
    snout.material.emissive.copy(dusk)
    if (!f) return
    snout.material.color.lerp(tint.setHex(f.tint), form.power)
    snout.material.emissive.lerp(tint.setHex(f.glow), form.power)
  }
  const palms = [sights.skin, camera.children.at(-1).children[0].material]
  const anchor = new T.Group()
  scene.add(man, anchor)
  anchor.add(wolf)
  const lit = new Set()
  for (const root of [man, anchor])
    root.traverse((o) => {
      if (o.material?.isMeshStandardMaterial && !lit.has(o.material)) {
        winterLight(o.material)
        lit.add(o.material)
      }
    })
  const focus = new T.Vector3(),
    eye = new T.Vector3(),
    offset = new T.Vector3()
  let body = 0,
    camRange = 3.5,
    markingView = 0,
    prev,
    oldYaw = 0,
    paces = 0,
    oldSteps = 0,
    feeding = 0,
    flying = 0,
    landing = 0
  return (game, dt, third, motion, zoom = 1, eating) => {
    const w = game.wolf,
      t = game.time
    if (prev !== game) {
      body = w.yaw
      prev = game
      markingView = 0
      camRange = 3.5
      oldYaw = body
      oldSteps = game.steps
      feeding = flying = landing = 0
    }
    const bond = game.courtship
    form.step(game, dt)
    castSnout()
    // The courtship is choreographed muzzle to muzzle with a wolf of rig size.
    const size = bond ? 1 : playerSize * form.size
    // Strides are longer in a bigger body. Accumulate, so that growing in the
    // middle of a run cannot rescale the distance already covered.
    paces += max(0, game.steps - oldSteps) / size
    oldSteps = game.steps
    const jump = game.jumpHeight || 0
    if (jump) flying = max(flying, jump)
    else if (flying) {
      landing = min(1, 0.45 + flying * 0.4)
      flying = 0
    }
    landing = max(0, landing - dt * 4.2)
    const give = landing * landing
    feeding += ((eating ? 1 : 0) - feeding) * (1 - Math.exp(-dt * 6))
    const hidden = game.hidden
    const y = height(w.x, w.z) + game.lift + jump
    const run = game.speed > 0.15
    const marking = third && !game.human && game.markProgress > 0
    const turn =
      run ||
      game.bite ||
      game.feed ||
      !third ||
      marking ||
      shoulder.facing(game)
    const heading = marking
      ? direction(w, game.markSpot || game.groundMark) - PI * 0.565
      : run && !shoulder.facing(game)
        ? Math.atan2(game.vx, -game.vz)
        : w.yaw
    if (bond) body = bond.yaw
    else if (turn) body += angle(heading - body) * (1 - Math.exp(-dt * 15))
    const yawRate = clamp(angle(body - oldYaw) / max(0.001, dt), -5, 5)
    oldYaw = body
    const limp =
      game.limp && run ? Math.pow(max(0, sin(game.steps * 1.9)), 3) : 0
    const change = sin(game.shift * PI)
    const show = (third || !!bond) && !hidden
    anchor.visible = show && !game.human
    man.visible = show && !!game.human
    const bite = game.bite ? 1 - game.bite / 0.35 : 0
    if (anchor.visible) {
      dress(wolf, forms[form.kind]?.bare ? undressed : game.account)
      const fx = sin(body) * 0.55,
        fz = -cos(body) * 0.55
      const slope =
        Math.atan(
          (height(w.x + fx, w.z + fz) - height(w.x - fx, w.z - fz)) / 1.1,
        ) * Math.exp(-jump * 4)
      // A longer neck reaches past the meal, so stand back from it.
      const back = feeding * (size - 1) * 0.8
      anchor.position.set(
        w.x - sin(body) * back,
        y - 0.068 * limp,
        w.z + cos(body) * back,
      )
      anchor.rotation.set(slope - 0.093 * limp, -body, 0.09 * limp, 'YXZ')
      anchor.scale.set(
        size * (1 - change * 0.19) * (1 + 0.05 * give),
        size * (1 + 0.59 * change) * (1 - 0.13 * give),
        size * (1 - 0.36 * change) * (1 + 0.03 * give),
      )
      wolf.animate(
        {
          time: t + (bond?.time || 0),
          bond,
          speed: game.speed / size,
          steps: paces,
          form,
          jump: jump && {
            height: jump / size,
            velocity: game.jumpVelocity || 0,
          },
          drop: (jump + game.lift) / anchor.scale.y,
          stalk: !!game.stalk,
          bite,
          feed: eating,
          howl: game.howl ? 1 - game.howl / 1.6 : 0,
          dig: game.dig,
          mark: game.markProgress,
          burrow: hidden,
          turn: yawRate,
          backward: false,
          limp,
        },
        dt,
      )
    }
    if (man.visible) {
      Object.assign(traveler, {
        x: w.x,
        z: w.z,
        yaw: body,
        speed: game.speed,
        walk: (game.steps * 1.65) / 1.36,
        bite: sin(PI * bite),
      })
      man.scale.set(1, 1 - change * 0.43, 1)
      man.updatePose(y - limp * 0.086 - give * 0.05, t)
      shoulder(game, dt)
      hurl(game.throwTime || 0)
      const grade = (a) =>
        Math.atan(
          height(w.x + sin(a) * 0.5, w.z - cos(a) * 0.5) -
            height(w.x - sin(a) * 0.5, w.z + cos(a) * 0.5),
        )
      alien(
        form,
        t,
        jump + game.lift,
        grade(body),
        // Positive roll lifts the right-hand side.
        grade(body + PI / 2),
      )
    }
    const within = !show && !hidden && game.human
    arm(game.throwTime || 0, within)
    sights(game, within, motion)
    feelers(form, t, within, motion, palms)
    if (!show) {
      camera.position.y +=
        game.lift + eyeRise(game, size) - (0.055 * limp + 0.1 * give) * motion
      if (hidden) camera.position.y = y + 0.19
      return null
    }
    if (bond) {
      // A side view frames both muzzles. After the fade, come around to
      // the front so the pups can run into view between their parents.
      const { partner, side, yaw, time, pups } = bond
      const cx = (w.x + partner.x) / 2,
        cz = (w.z + partner.z) / 2
      focus.set(cx, height(cx, cz) + (pups ? 0.55 : 0.68), cz)
      const az =
        yaw +
        side *
          (pups ? 0.37 + (time - familyAt) * 0.14 : 1.75 - min(time, 3) * 0.095)
      const range =
        (pups
          ? 2.58
          : 2.15 +
            Math.max(0, Math.hypot(w.x - partner.x, w.z - partner.z) - 1.6) *
              0.62) * max(1, 1.43 / camera.aspect)
      offset.set(sin(az), pups ? 0.27 : 0.15, -cos(az))
      // Use the opposite bank or rise above foreground obstructions.
      eye.copy(focus).addScaledVector(offset, range)
      for (let d = 0.24; d <= range; d += 0.21) {
        const point = { x: cx + offset.x * d, z: cz + offset.z * d }
        if (
          game
            .nearby(point)
            .some((o) => Math.hypot(point.x - o.x, point.z - o.z) < o.r + 0.18)
        ) {
          eye.copy(focus).addScaledVector(offset, max(0.6, d - 0.3))
          eye.y += Math.sqrt(max(0, range * range - d * d))
          break
        }
      }
      camera.position.copy(eye)
      camera.lookAt(focus)
      return body
    }
    // Stationary orbit lets the player inspect the front and sides of the coat.
    // Pull the camera inward against trees and high rocks before they block it.
    const frame = framing(game, size)
    focus.set(
      w.x,
      height(w.x, w.z) + game.lift + frame.focus - (game.stalk ? 0.21 : 0),
      w.z,
    )
    const tilt = clamp(0.22 - w.pitch, -0.23, 1.16)
    offset.set(-sin(w.yaw) * cos(tilt), sin(tilt), cos(w.yaw) * cos(tilt))
    let maxRange = frame.range * (camera.aspect < 0.86 ? 1.23 : 1) * zoom
    for (let l = 0.32; l <= maxRange; l += 0.14) {
      eye.copy(focus).addScaledVector(offset, l)
      if (
        game
          .nearby(eye)
          .some(
            (o) =>
              (eye.x - o.x) ** 2 + (eye.z - o.z) ** 2 < (o.r + 0.245) ** 2 &&
              (!o.rock || eye.y < height(o.x, o.z) + o.h + 0.2),
          )
      ) {
        maxRange = max(0.27, l - 0.19)
        break
      }
    }
    camRange = min(maxRange, camRange + dt * 5.5)
    eye.copy(focus).addScaledVector(offset, camRange)
    eye.y = max(eye.y, height(eye.x, eye.z) + 0.35)
    camera.position.copy(eye)
    if (camRange < frame.close) {
      anchor.visible = man.visible = false
    }
    markingView +=
      ((game.markProgress ? 1 : 0) - markingView) * (1 - Math.exp(-dt * 12))
    focus.y +=
      0.17 - 0.52 * markingView - 0.75 * max(0, 1 - zoom) * (1 - markingView)
    camera.lookAt(focus)
    return body
  }
}
