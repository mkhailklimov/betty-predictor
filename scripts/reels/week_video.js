// Weekly forecast video: every match of the week, three looks mixed per match.
//   hook     text-led: one sharp question per match
//   panel    broadcast analyst: table position, per-game numbers, last five, three facts
//   tactics  tactics board: last league line-ups on a pitch, top scorers lit
//   forecast model win/draw/win, expected goals, the Betty pick
// init(data, {mode: 'long'}) -> 16:9 video of all matches
// init(data, {mode: 'short', match: '<event id>'}) -> 9:16 short for one match
// renderAt(seconds) draws one frame; no clocks, so the recorder can step frame by frame.

const PUB = '/frontend/public'
const BOT = '@bettyscores_bot'
let SCENES = []
let PORTRAIT = false
let STAGE_W = 1920, STAGE_H = 1080

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const crest = (side) => (side.crest.betty ? PUB + side.crest.src : side.crest.src)
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'))
const per = (a, b) => (b ? a / b : 0)

function kickoff(iso) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })
  return `${day}, ${time} UK`
}

function luminance(hex) {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

function scene(cls, html, dur, strip) {
  const div = document.createElement('div')
  div.className = 'scene ' + cls
  div.innerHTML = html + (strip ? `<div class="strip cap"><span class="tag">Betty forecast</span><span>${strip}</span></div>` : '') +
    `<div class="bug">Predict free in Telegram ${BOT}</div>`
  document.getElementById('stage').appendChild(div)
  SCENES.push({ div, dur, anims: [...div.querySelectorAll('[data-in]')] })
}

// ---------- scenes ----------

function introScene(data) {
  const crests = []
  for (const m of data.matches) crests.push(m.home, m.away)
  scene('intro', `
    <div class="abs center" style="top:${PORTRAIT ? 420 : 210}px">
      <div class="intro-title" data-in="0.1" data-anim="up">BETTY<br>FORECASTS</div>
      <div class="intro-sub cap lime" data-in="0.6" data-anim="up">${esc(data.title)} | ${esc(data.dates)}</div>
      <div class="intro-line" data-in="1.0" data-anim="fade">${data.matches.length} matches. Form, goals, line-ups. Our pick for each.</div>
    </div>
    <div class="mosaic">${crests.map((s, i) => `<img class="crest" src="${crest(s)}" data-in="${(1.3 + i * 0.07).toFixed(2)}" data-anim="pop">`).join('')}</div>
  `, 6)
}

function tableScene(data) {
  const teams = new Map()
  for (const m of data.matches) for (const s of [m.home, m.away]) teams.set(s.id, s)
  const rows = [...teams.values()].sort((a, b) => a.table.rank - b.table.rank)
  const half = Math.ceil(rows.length / 2)
  const head = `<div class="trow head cap"><span>#</span><span></span><span>Team</span><span class="num">P</span><span class="num">GD</span><span class="pts">Pts</span><span class="dots" style="justify-content:flex-end">Last 5</span></div>`
  const row = (s, i) => `<div class="trow" data-in="${(0.3 + i * 0.09).toFixed(2)}" data-anim="left">
      <span class="mute">${s.table.rank}</span><img class="crest" src="${crest(s)}"><span>${esc(s.short)}</span>
      <span class="num">${s.table.played}</span><span class="num">${s.table.gf - s.table.ga > 0 ? '+' : ''}${s.table.gf - s.table.ga}</span>
      <span class="pts">${s.table.points}</span>
      <span class="dots">${s.form.map((f) => `<span class="dot ${f.res}">${f.res}</span>`).join('')}</span></div>`
  scene('table', `
    <div class="abs cap lime" style="left:110px;top:100px;font-size:34px" data-in="0" data-anim="fade">The table before the round</div>
    <div class="tbl">
      <div>${head}${rows.slice(0, half).map((s, i) => row(s, i)).join('')}</div>
      <div>${head}${rows.slice(half).map((s, i) => row(s, i + half)).join('')}</div>
    </div>`, 9)
}

function hookScene(m, strip, dur) {
  const words = m.hook.split(' ')
  scene('hook', `
    <div class="abs center" style="top:${PORTRAIT ? 330 : 150}px">
      <div class="hook-crests" data-in="0" data-anim="fade">
        <img class="crest" src="${crest(m.home)}"><span class="v cap">v</span><img class="crest" src="${crest(m.away)}">
      </div>
      <div class="kick" style="margin-top:22px" data-in="0.2" data-anim="fade">${esc(m.home.short)} v ${esc(m.away.short)} | ${kickoff(m.kickoff)}</div>
    </div>
    <div class="abs center hook-q" style="top:${PORTRAIT ? 760 : 520}px">${words.map((w, i) =>
      `<span data-in="${(0.35 + i * 0.12).toFixed(2)}" data-anim="up">${esc(w)}</span>`).join(' ')}</div>
  `, dur, strip)
}

function cmpRow(label, hv, av, dec, lowerWins, t0) {
  const max = Math.max(hv, av, 0.01)
  const hw = hv === av ? false : lowerWins ? hv < av : hv > av
  const aw = hv === av ? false : !hw
  return `<div class="crow">
    <div class="lbl cap" data-in="${t0}" data-anim="fade">${label}</div>
    <div class="v h" data-in="${t0}" data-anim="count" data-to="${hv}" data-dec="${dec}">0</div>
    <div class="bars">
      <div class="bar h ${hw ? 'win' : ''}"><i style="width:${(100 * hv / max).toFixed(1)}%" data-in="${t0}" data-d="0.7" data-anim="grow"></i></div>
      <div class="bar a ${aw ? 'win' : ''}"><i style="width:${(100 * av / max).toFixed(1)}%" data-in="${t0}" data-d="0.7" data-anim="grow"></i></div>
    </div>
    <div class="v a" data-in="${t0}" data-anim="count" data-to="${av}" data-dec="${dec}">0</div>
  </div>`
}

function panelScene(m, strip, dur) {
  const h = m.home, a = m.away
  const col = (s, k) => `<div class="team-col ${k}" data-in="0" data-anim="${k === 'h' ? 'left' : 'right'}">
      <img class="crest" src="${crest(s)}">
      <div class="side-name" style="margin-top:18px">${esc(s.short)}</div>
      <div class="side-sub">${ordinal(s.table.rank)} | ${s.table.points} pts | ${s.table.w}W ${s.table.d}D ${s.table.l}L</div>
    </div>`
  const hv = h.venue_record, av = a.venue_record
  const vpts = (r) => per(3 * r.w + r.d, r.played)
  const step = PORTRAIT ? 0.45 : 0.4
  const factStart = PORTRAIT ? 3.6 : 3.2
  scene('panel', `
    ${col(h, 'h')}${col(a, 'a')}
    <div class="cmp">
      ${cmpRow('Points per game', per(h.table.points, h.table.played), per(a.table.points, a.table.played), 2, false, 0.4)}
      ${cmpRow('Goals scored per game', per(h.table.gf, h.table.played), per(a.table.gf, a.table.played), 2, false, 0.4 + step)}
      ${cmpRow('Goals conceded per game', per(h.table.ga, h.table.played), per(a.table.ga, a.table.played), 2, true, 0.4 + 2 * step)}
      ${cmpRow(`Points per game ${esc(h.short)} at home | ${esc(a.short)} away`, vpts(hv), vpts(av), 2, false, 0.4 + 3 * step)}
      <div class="crow" style="height:auto"><div class="lbl cap" data-in="${0.4 + 4 * step}" data-anim="fade">Last five league games, oldest first</div></div>
      <div class="formrow">
        <div class="dots">${h.form.map((f, i) => `<span class="dot ${f.res}" data-in="${(0.5 + 4 * step + i * 0.07).toFixed(2)}" data-anim="pop">${f.res}</span>`).join('')}</div>
        <div class="dots">${a.form.map((f, i) => `<span class="dot ${f.res}" data-in="${(0.5 + 4 * step + i * 0.07).toFixed(2)}" data-anim="pop">${f.res}</span>`).join('')}</div>
      </div>
    </div>
    <div class="facts">${m.facts.map((f, i) => `<div class="fact" data-in="${(factStart + i * 1.1).toFixed(2)}" data-anim="left">${esc(f)}</div>`).join('')}</div>
  `, dur, strip)
}

function pitchSVG(w, hgt, vertical) {
  const L = vertical ? hgt : w, S = vertical ? w : hgt   // long and short sides
  const p = (x, y) => (vertical ? [y, L - x] : [x, y])  // draw in landscape terms, rotate for portrait
  const rect = (x, y, rw, rh) => {
    const [x1, y1] = p(x, y), [x2, y2] = p(x + rw, y + rh)
    return `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}"/>`
  }
  const stripes = []
  for (let i = 0; i < 12; i++) {
    const [x1, y1] = p(i * L / 12, 0), [x2, y2] = p((i + 1) * L / 12, S)
    stripes.push(`<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" fill="${i % 2 ? '#1d3f1b' : '#224a1f'}"/>`)
  }
  const [cx, cy] = p(L / 2, S / 2)
  const [h1x, h1y] = p(L / 2, 0), [h2x, h2y] = p(L / 2, S)
  const box = S * 0.6, six = S * 0.28
  return `<svg viewBox="0 0 ${w} ${hgt}">
    ${stripes.join('')}
    <g fill="none" stroke="rgba(255,255,255,.55)" stroke-width="3">
      ${rect(0, 0, L, S)}
      <line x1="${h1x}" y1="${h1y}" x2="${h2x}" y2="${h2y}"/>
      <circle cx="${cx}" cy="${cy}" r="${S * 0.13}"/>
      ${rect(0, (S - box) / 2, L * 0.15, box)}${rect(L * 0.85, (S - box) / 2, L * 0.15, box)}
      ${rect(0, (S - six) / 2, L * 0.05, six)}${rect(L * 0.95, (S - six) / 2, L * 0.05, six)}
    </g>
    <g id="arrows"></g>
  </svg>`
}

function placePlayers(side, home, w, hgt, star) {
  const lu = side.lineup
  if (!lu) return { html: '', starXY: null }
  const n = lu.lines.length
  const out = []
  let starXY = null
  const fill = side.color && side.color !== '#444444' ? side.color : (home ? '#FAF9F6' : '#ECF39E')
  const ink = luminance(fill) > 0.55 ? '#111' : '#fff'
  lu.lines.forEach((line, li) => {
    const depth = li === 0 ? 0.04 : 0.15 + (li - 1) * (0.28 / Math.max(n - 2, 1))   // own half 0 .. 0.43
    line.forEach((pl, i) => {
      let lat = (i + 1) / (line.length + 1)            // 0 = player's left
      let x, y
      if (!PORTRAIT) {                                    // home attacks right, away attacks left
        x = (home ? depth : 1 - depth) * w
        y = (home ? lat : 1 - lat) * hgt
      } else {                                            // home attacks up, away attacks down
        y = (home ? 1 - depth : depth) * hgt
        x = (home ? lat : 1 - lat) * w
      }
      const isStar = star && pl.name === star.name
      if (isStar) starXY = [x, y]
      const tIn = (0.5 + li * 0.18 + (home ? 0 : 0.09)).toFixed(2)
      out.push(`<div class="pl ${isStar ? 'star' : ''}" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px" data-in="${tIn}" data-anim="pop">
        <div class="disc" style="background:${fill};color:${ink}">${esc(pl.jersey)}</div><div class="nm">${esc(pl.short)}</div></div>`)
    })
  })
  return { html: out.join(''), starXY }
}

function tacticsScene(m, strip, dur) {
  const w = PORTRAIT ? 940 : 1660, hgt = PORTRAIT ? 1320 : 800
  const hp = placePlayers(m.home, true, w, hgt, m.home.scorer)
  const ap = placePlayers(m.away, false, w, hgt, m.away.scorer)
  const goalFor = (home) => (PORTRAIT ? [w / 2, home ? 0 : hgt] : [home ? w : 0, hgt / 2])
  // Curved run toward goal; home bends one way, away the other, so the two arrows never sit on each other.
  const arrow = (xy, home) => {
    if (!xy) return ''
    const [gx, gy] = goalFor(home)
    const x0 = xy[0], y0 = xy[1]
    const x2 = x0 + (gx - x0) * 0.8, y2 = y0 + (gy - y0) * 0.8
    const dx = x2 - x0, dy = y2 - y0, d = Math.hypot(dx, dy)
    const bend = 0.22 * d   // same sign: the runs go opposite ways, so the curves land on opposite sides
    const cx = (x0 + x2) / 2 - dy / d * bend, cy = (y0 + y2) / 2 + dx / d * bend
    let len = 0, px = x0, py = y0
    for (let i = 1; i <= 40; i++) {
      const t = i / 40, qx = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x2, qy = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y2
      len += Math.hypot(qx - px, qy - py); px = qx; py = qy
    }
    const ang = Math.atan2(y2 - cy, x2 - cx)
    const hx = (a) => (x2 - 28 * Math.cos(ang + a)).toFixed(0) + ',' + (y2 - 28 * Math.sin(ang + a)).toFixed(0)
    const L = len.toFixed(0)
    return `<g data-in="2.2" data-d="0.9" data-anim="draw" data-len="${L}">
      <path d="M${x0.toFixed(0)},${y0.toFixed(0)} Q${cx.toFixed(0)},${cy.toFixed(0)} ${x2.toFixed(0)},${y2.toFixed(0)}" fill="none" stroke="#ECF39E" stroke-width="7" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L}"/>
      <polyline points="${hx(0.45)} ${x2.toFixed(0)},${y2.toFixed(0)} ${hx(-0.45)}" fill="none" stroke="#ECF39E" stroke-width="7" stroke-linecap="round" class="head" opacity="0"/></g>`
  }
  const lbl = (s) => s.lineup ? `${esc(s.short)} ${esc(s.lineup.formation)}<small>last match v ${esc(s.lineup.vs)}</small>` : `${esc(s.short)}<small>no line-up yet</small>`
  const scorerLine = (s) => s.scorer ? `${esc(s.scorer.name)} <span class="lime">${s.scorer.goals ?? ''} goals</span>` : ''
  const L = PORTRAIT
    ? { hl: 'left:70px;top:1675px', al: 'left:70px;top:255px', hs: 'right:70px;top:1680px;text-align:right', as: 'right:70px;top:260px;text-align:right' }
    : { hl: 'left:130px;top:118px', al: 'right:130px;top:118px;text-align:right', hs: 'left:130px;top:990px', as: 'right:130px;top:990px;text-align:right' }
  scene('tactics', `
    <div class="formlbl" style="${L.hl}" data-in="0.1" data-anim="fade">${lbl(m.home)}</div>
    <div class="formlbl" style="${L.al}" data-in="0.1" data-anim="fade">${lbl(m.away)}</div>
    <div class="pitch">${pitchSVG(w, hgt, PORTRAIT)}${hp.html}${ap.html}</div>
    <div class="scorer" style="${L.hs}" data-in="1.8" data-anim="fade">Top scorer: ${scorerLine(m.home)}</div>
    <div class="scorer" style="${L.as}" data-in="1.8" data-anim="fade">Top scorer: ${scorerLine(m.away)}</div>
  `, dur, strip)
  const sc = SCENES[SCENES.length - 1]
  sc.div.querySelector('#arrows').innerHTML = arrow(hp.starXY, true) + arrow(ap.starXY, false)
  sc.anims = [...sc.div.querySelectorAll('[data-in]')]
}

function forecastScene(m, strip, dur) {
  const p = m.model.p, bk = m.odds ? m.odds.p : null
  const top = p.indexOf(Math.max(...p))
  const labels = [`${m.home.short} win`, 'Draw', `${m.away.short} win`]
  const pbars = `<div class="pbars">${p.map((v, i) => `<div class="pcol ${i === top ? 'top' : ''}">
      <div class="track"><i style="height:${v}%" data-in="${(1.0 + i * 0.15).toFixed(2)}" data-d="0.7" data-anim="growy"></i></div>
      <div class="pct" data-in="${(1.0 + i * 0.15).toFixed(2)}" data-anim="count" data-to="${v}" data-dec="0" data-suffix="%">0</div>
      <div class="lb cap">${esc(labels[i])}</div>
      ${bk ? `<div class="bk">Bookmakers ${bk[i]}%</div>` : ''}</div>`).join('')}</div>`
  const xg = `<div class="lb cap mute" style="text-align:center;font-size:26px;margin-bottom:8px" data-in="0.1" data-anim="fade">Expected goals</div>
    <div class="xg" data-in="0.1" data-anim="fade"><img class="crest" src="${crest(m.home)}">
      <span class="n" data-in="0.2" data-anim="count" data-to="${m.model.xg_home}" data-dec="2">0</span><span class="dash">-</span>
      <span class="n" data-in="0.2" data-anim="count" data-to="${m.model.xg_away}" data-dec="2">0</span><img class="crest" src="${crest(m.away)}"></div>`
  const pick = `<div class="pick" data-in="2.0" data-anim="pop">
      <div class="k cap lime">Betty pick</div>
      <div class="s">${m.model.pick[0]}:${m.model.pick[1]}</div>
      <div class="w">The score with the most expected Betty points</div></div>`
  const cta = `<div class="cta" data-in="2.6" data-anim="up">Your score? Predict free: <b>${BOT}</b></div>`
  const html = PORTRAIT
    ? `<div class="abs" style="left:60px;right:60px;top:260px">${xg}</div>
       <div class="abs" style="left:60px;right:60px;top:600px">${pbars}</div>
       <div class="abs" style="left:170px;right:170px;top:1150px">${pick}</div>
       <div class="abs center" style="top:1560px">${cta}</div>`
    : `<div class="abs" style="left:110px;width:900px;top:170px">${xg}</div>
       <div class="abs" style="left:110px;width:900px;top:470px">${pbars}</div>
       <div class="abs" style="left:1140px;width:660px;top:250px">${pick}</div>
       <div class="abs" style="left:1140px;width:660px;top:720px;text-align:center">${cta}</div>`
  scene('forecast', html, dur, strip)
}

function outroScene(data) {
  scene('outro', `
    <div class="abs cap lime" style="left:120px;top:110px;font-size:40px" data-in="0" data-anim="fade">The Betty picks</div>
    <div class="og">${data.matches.map((m, i) => `<div class="orow" data-in="${(0.3 + i * 0.12).toFixed(2)}" data-anim="up">
      <img class="crest" src="${crest(m.home)}"><span class="hn">${esc(m.home.short)}</span>
      <span class="sc">${m.model.pick[0]}:${m.model.pick[1]}</span>
      <span class="an">${esc(m.away.short)}</span><img class="crest" src="${crest(m.away)}"></div>`).join('')}</div>
    <div class="abs center" style="top:800px">
      <div class="cta" style="font-size:52px" data-in="2.2" data-anim="up">Think you can beat the numbers?</div>
      <div class="cta" style="margin-top:16px" data-in="2.6" data-anim="up">Predict all ${data.matches.length} free in Telegram: <b>${BOT}</b></div>
      <div class="intro-line" style="margin-top:14px;font-size:32px" data-in="3.0" data-anim="fade">Telegram Stars every week for the best predictors</div>
    </div>`, 9)
}

function shortCtaScene(data) {
  scene('cta', `
    <div class="abs center" style="top:620px">
      <div class="intro-title" style="font-size:150px" data-in="0" data-anim="up">YOUR<br>SCORE?</div>
      <div class="cta" style="margin-top:40px;font-size:52px" data-in="0.4" data-anim="up">Predict free in Telegram</div>
      <div class="cta" style="margin-top:12px;font-size:64px" data-in="0.6" data-anim="up"><b>${BOT}</b></div>
      <div class="intro-line" data-in="1.0" data-anim="fade">All ${data.matches.length} matches of the week: full video on our channel</div>
    </div>`, 4)
}

// ---------- engine ----------

function init(data, opts = {}) {
  const mode = opts.mode || 'long'
  PORTRAIT = mode === 'short'
  document.body.className = PORTRAIT ? 'portrait' : 'landscape'
  ;[STAGE_W, STAGE_H] = PORTRAIT ? [1080, 1920] : [1920, 1080]
  SCENES = []
  document.querySelectorAll('.scene').forEach((s) => s.remove())
  if (!PORTRAIT) {
    introScene(data)
    tableScene(data)
    data.matches.forEach((m, i) => {
      const strip = `${esc(data.title)} | Match ${i + 1} of ${data.matches.length}`
      hookScene(m, strip, 3.6)
      panelScene(m, strip, 8.5)
      tacticsScene(m, strip, 5.5)
      forecastScene(m, strip, 5)
    })
    outroScene(data)
  } else {
    const m = data.matches.find((x) => x.id === String(opts.match))
    if (!m) throw new Error('no match ' + opts.match)
    const strip = esc(data.title)
    hookScene(m, strip, 4.5)
    panelScene(m, strip, 10.5)
    tacticsScene(m, strip, 7)
    forecastScene(m, strip, 6.5)
    shortCtaScene(data)
  }
  let t = 0
  for (const s of SCENES) { s.start = t; t += s.dur }
  renderAt(0)
  return t
}

const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => 1 - Math.pow(1 - x, 3)

function renderAt(t) {
  const idx = Math.max(0, SCENES.findIndex((s) => t >= s.start && t < s.start + s.dur))
  const i = t >= SCENES[SCENES.length - 1].start + SCENES[SCENES.length - 1].dur ? SCENES.length - 1 : idx
  SCENES.forEach((s, k) => { s.div.style.display = k === i ? 'block' : 'none' })
  const s = SCENES[i]
  const lt = t - s.start
  for (const el of s.anims) {
    const p = ease(clamp((lt - parseFloat(el.dataset.in)) / parseFloat(el.dataset.d || 0.45)))
    switch (el.dataset.anim) {
      case 'up': el.style.opacity = p; el.style.transform = `translateY(${(1 - p) * 40}px)`; break
      case 'left': el.style.opacity = p; el.style.transform = `translateX(${(1 - p) * -60}px)`; break
      case 'right': el.style.opacity = p; el.style.transform = `translateX(${(1 - p) * 60}px)`; break
      case 'pop': el.style.opacity = p; el.style.transform = `scale(${0.6 + 0.4 * p})`; break
      case 'grow': el.style.transform = `scaleX(${p})`; break
      case 'growy': el.style.transform = `scaleY(${p})`; break
      case 'count': {
        const dec = parseInt(el.dataset.dec || '0', 10)
        el.textContent = (parseFloat(el.dataset.to) * p).toFixed(dec) + (el.dataset.suffix || '')
        el.style.opacity = Math.min(1, p * 3)
        break
      }
      case 'draw': {
        const len = parseFloat(el.dataset.len)
        el.querySelector('path').setAttribute('stroke-dashoffset', String(len * (1 - p)))
        el.querySelector('.head').setAttribute('opacity', p > 0.95 ? '1' : '0')
        break
      }
      default: el.style.opacity = p
    }
  }
  // Wipe across every scene change (not at the very start or end).
  const wipe = document.getElementById('wipe')
  let x = -1.4
  for (let k = 1; k < SCENES.length; k++) {
    const b = SCENES[k].start
    if (Math.abs(t - b) < 0.3) { x = -1.4 + (t - (b - 0.3)) / 0.6 * 2.4; break }
  }
  wipe.style.left = (x * STAGE_W).toFixed(0) + 'px'
  wipe.style.width = (1.4 * STAGE_W) + 'px'
}

// Resolves when every image has loaded; a failed one is requested again (up to 3 tries).
async function ready() {
  const imgs = [...document.querySelectorAll('#stage img')]
  for (let attempt = 0; attempt < 3; attempt++) {
    await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = r }))))
    const bad = imgs.filter((im) => !im.naturalWidth)
    if (!bad.length) return 0
    bad.forEach((im) => { im.src = im.src.split('?')[0] + '?retry=' + attempt })
  }
  return imgs.filter((im) => !im.naturalWidth).map((im) => im.src)
}

window.ready = ready
window.init = init
window.renderAt = renderAt
