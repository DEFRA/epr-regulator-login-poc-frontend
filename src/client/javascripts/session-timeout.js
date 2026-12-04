const ANNOUNCE_AT_SECONDS = [60, 30, 10]
const ACTIVITY_EVENTS = [
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click'
]
const MILLISECONDS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const CLIENT_MARGIN_MS = 2000
const MAX_TIMER_MS = 2 ** 31 - 1

export function toSafeRelativeUrl(value) {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : null
}

function plural(count, unit) {
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

export function formatDuration(totalSeconds) {
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE)
  const seconds = totalSeconds % SECONDS_PER_MINUTE
  return [
    minutes > 0 && plural(minutes, 'minute'),
    seconds > 0 && plural(seconds, 'second')
  ]
    .filter(Boolean)
    .join(' ')
}

export function newlyReachedMilestone(remainingSeconds, announced) {
  const reached = ANNOUNCE_AT_SECONDS.filter(
    (milestone) => remainingSeconds <= milestone && !announced.has(milestone)
  )
  reached.forEach((milestone) => announced.add(milestone))
  return reached.length > 0
}

export function isNavigationTarget(target) {
  return Boolean(target?.closest?.('a[href], form, button[type="submit"]'))
}

export function shouldKeepAlive({
  now,
  lastContact,
  intervalMs,
  warningShown,
  extending,
  final
}) {
  return (
    !warningShown && !extending && !final && now - lastContact >= intervalMs
  )
}

function init() {
  const dialog = document.getElementById('session-timeout-warning')
  if (!dialog) {
    return
  }

  const extendUrl = toSafeRelativeUrl(dialog.dataset.extendUrl)
  const expiredUrl = toSafeRelativeUrl(dialog.dataset.expiredUrl)
  const warningAfterMs = Number.parseInt(dialog.dataset.warningAfterMs, 10)
  const expireAfterMs = Number.parseInt(dialog.dataset.expireAfterMs, 10)
  const keepAliveMs = Number.parseInt(dialog.dataset.keepAliveMs, 10)
  if (
    !extendUrl ||
    !expiredUrl ||
    Number.isNaN(warningAfterMs) ||
    Number.isNaN(expireAfterMs) ||
    Number.isNaN(keepAliveMs)
  ) {
    return
  }

  const countdownEl = document.getElementById('session-timeout-countdown')
  const announcementEl = document.getElementById(
    'session-timeout-countdown-announcement'
  )
  const titleEl = document.getElementById('session-timeout-warning-title')
  const extendButton = document.getElementById('session-timeout-extend')
  const finalEl = document.getElementById('session-timeout-final')
  const stayTextEl = document.getElementById('session-timeout-stay-text')

  let warnAt = 0
  let expiresAt = 0
  let lastContact = dialog.dataset.renewed === 'true' ? Date.now() : 0
  let controller = new AbortController()
  let warningTimer = null
  let countdownTimer = null
  let warningShown = false
  let extending = false
  let final = dialog.dataset.final === 'true'
  let announced = new Set()

  function applyFinal() {
    extendButton.hidden = final
    stayTextEl.hidden = final
    finalEl.hidden = !final
    dialog.setAttribute(
      'aria-describedby',
      final
        ? 'session-timeout-warning-description session-timeout-final'
        : 'session-timeout-warning-description'
    )
  }

  function setDeadlines(nextWarningAfterMs, nextExpireAfterMs) {
    warnAt = Date.now() + nextWarningAfterMs
    expiresAt = Math.max(warnAt, warnAt + nextExpireAfterMs - CLIENT_MARGIN_MS)
  }

  function expireNow() {
    clearTimeout(warningTimer)
    clearInterval(countdownTimer)
    window.location.href = expiredUrl
  }

  function openDialog() {
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else {
      dialog.setAttribute('open', '')
      titleEl.focus()
    }
  }

  function closeDialog() {
    if (typeof dialog.close === 'function') {
      dialog.close()
    } else {
      dialog.removeAttribute('open')
    }
  }

  function tick() {
    const remaining = Math.ceil(
      (expiresAt - Date.now()) / MILLISECONDS_PER_SECOND
    )
    if (remaining <= 0) {
      if (!extending) {
        expireNow()
      }
      return
    }
    countdownEl.textContent = formatDuration(remaining)
    if (newlyReachedMilestone(remaining, announced)) {
      announcementEl.textContent = `You will be signed out in ${formatDuration(remaining)}.`
    }
  }

  function showWarning() {
    if (warningShown) {
      return
    }
    warningShown = true
    announced = new Set()
    applyFinal()
    tick()
    clearInterval(countdownTimer)
    countdownTimer = setInterval(tick, MILLISECONDS_PER_SECOND)
    openDialog()
  }

  function reconcile() {
    clearTimeout(warningTimer)
    const now = Date.now()
    if (now >= expiresAt) {
      if (!extending) {
        expireNow()
      }
    } else if (now >= warnAt) {
      showWarning()
    } else {
      warningTimer = setTimeout(reconcile, Math.min(warnAt - now, MAX_TIMER_MS))
    }
  }

  function hideWarning() {
    warningShown = false
    clearInterval(countdownTimer)
    announcementEl.textContent = ''
    closeDialog()
  }

  async function renew(silent) {
    extending = true
    extendButton.disabled = true
    try {
      const response = await fetch(extendUrl, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ crumb: dialog.dataset.crumb })
      })
      if (!response.ok) {
        lastContact = Date.now()
        if (!silent || response.type === 'opaqueredirect') {
          expireNow()
        }
        return
      }
      const next = await response.json()
      if (
        !Number.isFinite(next.warningAfterMs) ||
        !Number.isFinite(next.expireAfterMs)
      ) {
        lastContact = Date.now()
        if (!silent) {
          expireNow()
        }
        return
      }
      extending = false
      lastContact = Date.now()
      final = next.final === true
      setDeadlines(next.warningAfterMs, next.expireAfterMs)
      if (!silent || Date.now() < warnAt) {
        hideWarning()
      }
      applyFinal()
      reconcile()
    } catch {
      lastContact = Date.now()
      if (!silent) {
        expireNow()
      }
    } finally {
      extending = false
      extendButton.disabled = false
    }
  }

  function onActivity(event) {
    if (isNavigationTarget(event.target)) {
      return
    }
    if (
      shouldKeepAlive({
        now: Date.now(),
        lastContact,
        intervalMs: keepAliveMs,
        warningShown,
        extending,
        final
      })
    ) {
      renew(true)
    }
  }

  dialog.addEventListener('cancel', (event) => event.preventDefault())
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
    }
  })
  dialog.addEventListener('close', () => {
    if (warningShown) {
      openDialog()
    }
  })
  extendButton.addEventListener('click', () => renew(false))
  ACTIVITY_EVENTS.forEach((eventName) =>
    document.addEventListener(eventName, onActivity, { passive: true })
  )
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      reconcile()
    }
  })
  window.addEventListener('pageshow', reconcile)
  window.addEventListener('pagehide', () => {
    controller.abort()
    controller = new AbortController()
  })

  setDeadlines(warningAfterMs, expireAfterMs)
  applyFinal()
  reconcile()
}

export default { init }
