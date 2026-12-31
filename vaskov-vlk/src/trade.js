export const shop = { x: 12, z: -13 }
export const items = [
  {
    id: 'beanie',
    perk: '35% less cold buildup',
    cold: 0.65,
    slot: 'hat',
    name: 'Ember beanie',
    cost: 1,
    color: '#e85935',
  },
  {
    id: 'ranger',
    perk: '25% shorter hunter sight range',
    detection: 0.75,
    slot: 'hat',
    name: 'Ranger hat',
    cost: 3,
    color: '#bb8e59',
  },
  {
    id: 'crown',
    perk: '35% faster stamina recovery',
    recovery: 1.35,
    slot: 'hat',
    name: 'Summit crown',
    cost: 6,
    color: '#ffcd54',
  },
  {
    id: 'plaid',
    perk: '55% less cold buildup',
    cold: 0.45,
    slot: 'coat',
    name: 'Lumberjack plaid',
    cost: 2,
    color: '#c32f36',
  },
  {
    id: 'rescue',
    perk: '30% less bullet damage',
    bullet: 0.7,
    slot: 'coat',
    name: 'Rescue vest',
    cost: 4,
    color: '#ff7f23',
  },
  {
    id: 'night',
    perk: '25% less hunger and cold buildup',
    cold: 0.75,
    hunger: 0.75,
    slot: 'coat',
    name: 'Midnight mantle',
    cost: 5,
    color: '#8363c8',
  },
]
const catalog = Object.fromEntries(items.map((i) => [i.id, i]))
export function gearFactor(g, stat) {
  if (g.human) return 1
  const { hat, coat } = g.account
  return (catalog[hat]?.[stat] ?? 1) * (catalog[coat]?.[stat] ?? 1)
}
export const walletKey = 'frostpine.wardrobe'
export function wallet(data = {}) {
  const owned = items
    .filter((i) => Array.isArray(data?.owned) && data.owned.includes(i.id))
    .map((i) => i.id)
  const equipped = (slot) =>
    items.find(
      (i) => i.slot === slot && i.id === data?.[slot] && owned.includes(i.id),
    )?.id || null
  return {
    bones: Number.isSafeInteger(data?.bones) && data.bones > 0 ? data.bones : 0,
    owned,
    hat: equipped('hat'),
    coat: equipped('coat'),
  }
}
export function outfit(account, id) {
  const item = items.find((i) => i.id === id)
  if (!item) return false
  if (!account.owned.includes(id)) {
    if (account.bones < item.cost) return false
    account.bones -= item.cost
    account.owned.push(id)
  }
  account[item.slot] = account[item.slot] === id ? null : id
  return true
}

export function tradeTick(g, input) {
  const w = g.wolf
  const pressed = input.shop && !g.shopHeld
  g.shopHeld = input.shop
  g.atShop = false
  if (g.hidden || g.lift || g.dig || g.courtship) return
  let found = 0
  for (const a of g.actors) {
    if (!a.hunter || !a.dead || a.eaten || a.looted) continue
    const d = Math.hypot(w.x - a.x, w.z - a.z)
    // Don't lose a pickup if the wolf runs over the body before the
    // bone appears. Allow a little extra reach once it has landed.
    if (d > (g.time - a.downAt < 0.85 ? 1.2 : 2.2) || !g.clear(w, a)) continue
    a.looted = true
    a.lootedAt = g.time
    found++
  }
  if (found) {
    g.account.bones += found
    g.events.push('bone')
    g.say(
      (found === 1 ? 'Bone collected' : 'Bones collected') + '  ·  +' + found,
    )
  }
  g.atShop = Math.hypot(w.x - shop.x, w.z - shop.z) < 3.25
  if (pressed && g.atShop) g.shopping = true
}
