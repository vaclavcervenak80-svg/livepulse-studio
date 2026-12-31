import { items, outfit } from './trade.js'
const el = (id) => document.getElementById(id)
export const display = { angle: 1.02, gear: {} }
export function openStore(account, save, close) {
  let slot = 'hat',
    selected
  const tabs = el('shop-tabs'),
    list = el('goods'),
    action = el('buy')
  const price = (n) => n + (n === 1 ? ' bone' : ' bones')
  function choose(item) {
    selected = item
    el('perk').textContent = item.perk
    const owned = account.owned.includes(item.id),
      worn = account[slot] === item.id
    display.gear = { ...account, [slot]: item.id }
    for (const row of list.children)
      row.setAttribute('aria-pressed', row.dataset.id === item.id)
    el('balance').textContent = price(account.bones)
    action.disabled = !owned && item.cost > account.bones
    action.textContent = worn
      ? 'Remove ' + item.name
      : owned
        ? 'Equip ' + item.name
        : action.disabled
          ? 'Short by ' + price(item.cost - account.bones)
          : 'Buy & equip  ·  ' + price(item.cost)
  }
  function fill(tab, keep) {
    display.slot = slot = tab
    list.replaceChildren()
    for (const button of tabs.children)
      button.setAttribute('aria-pressed', button.dataset.slot === slot)
    const choices = items.filter((i) => i.slot === slot)
    for (const i of choices) {
      const row = document.createElement('button')
      const label =
        account[slot] === i.id
          ? 'Equipped'
          : account.owned.includes(i.id)
            ? 'Owned'
            : price(i.cost)
      row.dataset.id = i.id
      row.setAttribute('aria-description', i.perk)
      row.innerHTML =
        '<i style="--sample:' +
        i.color +
        '"></i>' +
        i.name +
        '<span>' +
        label +
        '</span>'
      row.onclick = () => choose(i)
      list.append(row)
    }
    choose(keep || choices.find((i) => i.id === account[slot]) || choices[0])
  }
  for (const button of tabs.children)
    button.onclick = () => fill(button.dataset.slot)
  action.onclick = () => {
    const removing = account[slot] === selected.id
    if (outfit(account, selected.id)) {
      save()
      fill(slot, selected)
      if (removing) display.gear = { ...account }
    }
  }
  el('leave').onclick = close
  display.angle = 1.02
  const spin = el('turntable')
  spin.onpointerdown = (e) => {
    spin.setPointerCapture(e.pointerId)
    let x = e.clientX
    spin.onpointermove = (ev) => {
      if (spin.hasPointerCapture(ev.pointerId)) {
        display.angle += (ev.clientX - x) * 0.013
        x = ev.clientX
      }
    }
  }
  fill('hat')
}
