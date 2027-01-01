/* The Team HUB phone app (mobile/, Dec 2026): what the web app does differently inside the iPhone and Android app.
 * Loaded by the web app page only when it runs inside the app (window.Capacitor says so); the website never loads it.
 *  • Sign-in: Google won't sign in inside an app's web view, so the app shows only "Email me a code" (for now).
 *  • Notifications: the phone's own alerts (Apple / Google), not Web Push. The phone's address goes to the HUB like a
 *    Web Push subscription (Push.gs pushSubscribe_), and the EzerOS server sends generic alerts (server/worker/push.js).
 *  • Hardware-backed unlock: session tokens live in iOS Keychain (biometry-bound SecAccessControl, ThisDeviceOnly) and
 *    Android Keystore (BiometricPrompt + CryptoObject) via SecureSession, never in localStorage or sessionStorage.
 *    Fails closed on cold start and after 5 minutes away; stays unlocked in native process RAM across same-session
 *    page changes and clears on background timeout, sign-out, or session expiry.
 *  • Links to other sites open in the phone's browser (Capacitor's allowNavigation, mobile/capacitor.config.json).
 *  • Welcome (not signed in): Sign In To My Church, Try The Demo (the Cedar Hill sample at /sample/, with an Exit Demo
 *    bar), or Bring Team HUB To Your Church (the setup form, in the phone's browser).
 * Uses only Capacitor's own bridge (no bundler): plugins are reached by their registered names.
 */
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var plug = function (n) { try { return C.registerPlugin(n); } catch (e) { return (C.Plugins || {})[n]; } };
  var Push = plug('PushNotifications'), App = plug('App'), Secure = plug('SecureSession'), Browser = plug('Browser');
  var platform = C.getPlatform();   // 'ios' or 'android'
  document.documentElement.classList.add('ez-native', 'ez-' + platform);

  // ── Sign-in: hide Google (it refuses embedded web views); the emailed code works the same in the app ──
  var css = document.createElement('style');
  css.textContent = 'html.ez-native a.btn[href^="https://accounts.google.com"],html.ez-native a.btn[href^="https://accounts.google.com"]+div{display:none!important}' +
    '#ezlock{position:fixed;inset:0;z-index:2147483647;background:#070d16;color:#eef3f8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;font-family:Lexend,system-ui,sans-serif;text-align:center;padding:24px}' +
    '#ezwelcome{position:fixed;inset:0;z-index:2147483640;background:#070d16;color:#eef3f8;font-family:Lexend,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;padding-top:calc(24px + env(safe-area-inset-top));text-align:center;overflow:auto}' +
    '#ezwelcome .ezw-in{max-width:380px;width:100%}#ezwelcome .ezw-logo{width:84px;height:84px;border-radius:22px;margin:0 auto 18px;background:#0b6683 url(/app-icon-1024.png) center/cover}' +
    '#ezwelcome .ezw-cap{font-size:14px;letter-spacing:3px;font-weight:600;color:#8fd3e6}#ezwelcome h1{font-size:32px;margin:4px 0 10px;font-weight:600}#ezwelcome p{color:#b6c3d1;line-height:1.45;margin:0 0 24px;font-size:16px}' +
    '#ezwelcome button,#ezwelcome a{display:block;width:100%;border-radius:24px;padding:15px;font:600 17px Lexend,system-ui,sans-serif;text-decoration:none;margin-top:12px;border:0}' +
    '#ezwelcome .ezw-b1{background:#0b6683;color:#fff}#ezwelcome .ezw-b2{background:#eef3f8;color:#0a1220}#ezwelcome .ezw-note{color:#8fa0b3;font-size:13px;margin-top:8px;line-height:1.4}' +
    '#ezwelcome .ezw-line{border-top:1px solid #1f2a3a;margin:26px 0 18px}#ezwelcome .ezw-q{color:#b6c3d1;font-size:15px}#ezwelcome .ezw-b3{background:transparent;color:#8fd3e6;border:1px solid #2b3a4e!important}' +
    '#ezdemobar{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:2147483645;display:flex;justify-content:space-between;align-items:center;gap:10px;background:#c98a1b;color:#1d1300;border-radius:16px;padding:10px 14px;font:500 14px Lexend,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.4)}' +
    '#ezdemobar a{color:#1d1300;font-weight:700;text-decoration:underline}' +
    '#ezlock button{border:0;border-radius:22px;padding:12px 24px;font:600 16px inherit;background:#0b6683;color:#fff}#ezlock .ezl2{background:transparent;color:#8fd3e6}';
  (document.head || document.documentElement).appendChild(css);

  // ── Welcome (first open, not signed in): Sign In To My Church, Try The Demo, or Bring Team HUB To Your Church ──
  // Try The Demo opens the made-up Cedar Hill sample (ezeros.com/sample/, runs on the phone, no account). The church
  // setup form opens in the phone's browser; nothing is sold in the app (Apple rule 3.1).
  var DEMO = /^\/sample\//.test(location.pathname);
  var SIGNOUT = (function () {
    if (location.pathname === '/signout') return true;
    try { return new URLSearchParams(location.search).has('signout'); } catch (e) { return false; }
  })();
  var HOSTED = /^[a-z0-9-]+\.ezeros\.app$/.test(location.hostname);
  var DEFAULT_DOOR_BASE = HOSTED ? location.origin : 'https://ezeros-bethel-test.gage-c0c.workers.dev';
  var LOCK_MS = 5 * 60000;
  var TOK_KEY = 'ez_native_tok';
  var MSG_KEY = 'ez_native_msg';
  var SKIP_WELCOME_KEY = 'ez_native_skip_welcome';

  if (DEMO) {   // the demo: a bar to leave it, back to Welcome
    var bar = function () {
      if (!document.body || document.getElementById('ezdemobar')) return;
      var d = document.createElement('div'); d.id = 'ezdemobar';
      d.innerHTML = '<span><b>DEMO</b> · Cedar Hill is made up</span><a href="/app/" id="ezdemoexit">Exit Demo</a>';
      document.body.appendChild(d);
    };
    new MutationObserver(bar).observe(document, { childList: true, subtree: true }); bar();
  }

  var welcomeDone = false;
  try {
    // Scrub legacy sessionStorage flags (unlock is hardware-backed in SecureSession, never a sessionStorage flag).
    sessionStorage.removeItem('ez_native_away');
    if (sessionStorage.getItem(SKIP_WELCOME_KEY) === '1') {
      sessionStorage.removeItem(SKIP_WELCOME_KEY);
      welcomeDone = true;
    }
    // Remove any obsolete unlock flag key if present from an older build.
    var oldKey = ['ez', 'native', 'unlock'].join('_');
    if (sessionStorage.getItem(oldKey) !== null) sessionStorage.removeItem(oldKey);
  } catch (e) {}

  // Synchronously purge _va* keys and extract+delete any legacy localStorage session tokens before page scripts run.
  var legacySessions = [];
  if (!DEMO) {
    try {
      Object.keys(localStorage).forEach(function (k) {
        var m = /^ez_app_([a-z0-9-]{2,40})_s$/.exec(k);
        if (m) {
          var tok = localStorage.getItem(k);
          if (tok) legacySessions.push({ id: m[1], s: tok });
          localStorage.removeItem(k);
          return;
        }
        if (/^ez_app_.+_va/i.test(k) || /_va[nlr]?_/i.test(k) || /_pg_|_fr_|_copies$/.test(k)) {
          localStorage.removeItem(k);
        }
      });
    } catch (e) {}
  }

  // ── Hardware-backed session state (unlocked tokens live only in this private closure + native RAM) ──
  var memSessions = {};
  var knownChurches = [];
  var hasStoredSession = false;
  var booting = !DEMO;
  var awayAt = 0;
  var locked = false;
  var locking = false;
  var inactiveCovered = false;
  var bioPending = false;
  var signingOut = false;
  var lockEl = null;
  var lockClickRoot = null;
  var unlockResolve = null;
  var unlockPromise = Promise.resolve();
  var pendingToken = '';
  var registered = false;

  function signedIn() {
    return Object.keys(memSessions).length > 0 || hasStoredSession || knownChurches.length > 0;
  }
  function isLocked() {
    return booting || locked;
  }
  function getSession(churchId) {
    if (booting || locked || !churchId) return '';
    return memSessions[churchId] || '';
  }
  function hasSession(churchId) {
    if (!churchId) return signedIn();
    return !!(memSessions[churchId] || knownChurches.indexOf(churchId) >= 0);
  }
  function firstChurch() {
    var keys = Object.keys(memSessions);
    if (keys.length) return keys[0];
    return knownChurches[0] || '';
  }
  function listSessions() {
    if (booting || locked) return [];
    return Object.keys(memSessions).map(function (id) { return { id: id, s: memSessions[id] }; });
  }

  function welcome() {
    if (DEMO || welcomeDone || signedIn() || document.getElementById('ezwelcome')) return;
    if (booting || locked || !document.getElementById('ezEmail') || !document.body) return;   // only over the sign-in card
    var w = document.createElement('div'); w.id = 'ezwelcome';
    w.innerHTML = '<div class="ezw-in"><div class="ezw-logo"></div><div class="ezw-cap">TEAM HUB</div><h1>Welcome</h1>' +
      '<p>Your church team in one place: action items, time off, projects, prayer and more.</p>' +
      '<button type="button" id="ezwSign" class="ezw-b1">Sign In To My Church</button>' +
      '<button type="button" id="ezwDemo" class="ezw-b2">Try The Demo</button>' +
      '<div class="ezw-note">A made-up church, Cedar Hill. Look around as an admin, staff, a leader or the board.</div>' +
      '<div class="ezw-line"></div><div class="ezw-q">Is your church new to Team HUB?</div>' +
      '<a href="https://ezeros.com/setup" id="ezwSetup" class="ezw-b3">Bring Team HUB To Your Church</a></div>';
    document.body.appendChild(w);
    w.querySelector('#ezwSign').onclick = function () { welcomeDone = true; w.remove(); var e = document.getElementById('ezEmail'); if (e) e.focus(); };
    w.querySelector('#ezwDemo').onclick = function () { location.href = '/sample/'; };
    w.querySelector('#ezwSetup').onclick = function (e) {   // the phone's browser, not the app (EzerOS.com would stay in the app)
      e.preventDefault();
      if (Browser && Browser.open) Browser.open({ url: 'https://ezeros.com/setup' }).catch(function () { window.open('https://ezeros.com/setup', '_blank'); });
      else window.open('https://ezeros.com/setup', '_blank');
    };
  }
  new MutationObserver(welcome).observe(document, { childList: true, subtree: true });

  function within(go, ms) {
    var ac = typeof AbortController === 'function' ? new AbortController() : null, t;
    return Promise.race([
      go(ac ? ac.signal : undefined),
      new Promise(function (ok, no) { t = setTimeout(function () { if (ac) ac.abort(); no(new Error('timeout')); }, ms || 3000); })
    ]).then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
  }

  function clearLocalSessions() {
    awayAt = 0;
    memSessions = {};
    knownChurches = [];
    hasStoredSession = false;
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (/^ez_app_.+_s$/.test(k) || /^ez_app_.+_va/i.test(k) || /_va[nlr]?_/i.test(k) || /_pg_|_fr_|_copies$/.test(k)) {
          localStorage.removeItem(k);
        }
      });
      ['ez_app_church', 'ez_app_church_name', 'ez_app_list', 'ez_app_pick', 'ez_app_ret'].forEach(function (k) {
        localStorage.removeItem(k);
      });
      sessionStorage.removeItem('ez_tab_church');
    } catch (e) {}
  }

  function unregisterDevicePush() {
    registered = false;
    pendingToken = '';
    try { localStorage.removeItem(TOK_KEY); localStorage.removeItem('ez_native_pushAt'); } catch (e) {}
    if (Push && Push.unregister) { try { Push.unregister().catch(function () {}); } catch (e) {} }
    if (Push && Push.removeAllDeliveredNotifications) { try { Push.removeAllDeliveredNotifications().catch(function () {}); } catch (e) {} }
  }

  function setBodyInert(on) {
    if (!document.body) return;
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el.id === 'ezlock') return;
      if (on) {
        el.inert = true;
        el.setAttribute('inert', '');
        el.setAttribute('aria-hidden', 'true');
      } else {
        el.inert = false;
        el.removeAttribute('inert');
        el.removeAttribute('aria-hidden');
      }
    });
  }

  function bindLockClick() {
    var root = document.documentElement;
    if (!root || lockClickRoot === root) return;
    lockClickRoot = root;
    document.addEventListener('click', onLockClick, true);
  }

  function ensureLockOverlay() {
    if (!(locked || inactiveCovered) || !document.body) return;
    var d = document.getElementById('ezlock') || lockEl;
    if (!d) {
      d = document.createElement('div');
      d.id = 'ezlock';
      d.innerHTML = '<div style="font-size:15px;letter-spacing:3px;font-weight:600;color:#8fd3e6">TEAM HUB</div>' +
        '<div style="font-size:22px;font-weight:600">Unlock Your HUB</div>' +
        '<button type="button" id="ezlockgo">Unlock</button>' +
        '<button type="button" id="ezlocksign" class="ezl2">Sign In Again</button>';
    }
    lockEl = d;
    if (!d.isConnected) document.body.appendChild(d);
    setBodyInert(true);
    bindLockClick();
  }

  function hideLockOverlay() {
    if (lockEl) { lockEl.remove(); lockEl = null; }
    var d = document.getElementById('ezlock');
    if (d) d.remove();
    setBodyInert(false);
  }

  function armLock() {
    if (locked) return;
    locked = true;
    unlockPromise = new Promise(function (res) { unlockResolve = res; });
  }

  function releaseLock() {
    locked = false;
    locking = false;
    inactiveCovered = false;
    bioPending = false;
    hideLockOverlay();
    var res = unlockResolve; unlockResolve = null;
    if (res) res();
    if (pendingToken) sendToken(pendingToken);
  }

  function doorTargetsFor(sessions) {
    var doorBase = window.EZ_DOOR_BASE || DEFAULT_DOOR_BASE;
    var csrf = HOSTED ? ((document.cookie.match(/(?:^|; )__Host-ez_csrf=([^;]+)/) || [])[1] || '') : '';
    var out = [], seen = {};
    (sessions || []).forEach(function (c) {
      if (!c || !c.id || !c.s || seen[c.id]) return;
      seen[c.id] = 1;
      out.push({
        door: doorBase + '/app/door?church=' + encodeURIComponent(c.id),
        session: c.s,
        headers: HOSTED ? { 'x-ez-csrf': csrf } : {}
      });
    });
    return out;
  }

  function requireSignIn(msg, extraSessions) {
    if (signingOut) return;
    signingOut = true;
    locking = false;
    bioPending = false;
    welcomeDone = true;
    // Keep the lock overlay covering the page until location.replace('/app/') completes.
    armLock();
    ensureLockOverlay();

    var allSessions = [];
    if (Array.isArray(extraSessions)) allSessions = allSessions.concat(extraSessions);
    Object.keys(memSessions).forEach(function (id) {
      if (memSessions[id]) allSessions.push({ id: id, s: memSessions[id] });
    });
    memSessions = {};
    var targets = doorTargetsFor(allSessions);
    var appUrl = location.origin + '/app/';

    var pushDone = unregisterPush(targets, appUrl, within).catch(function () {});
    var signOutDone = pushDone.then(function () {
      if (HOSTED) {
        var csrf = (document.cookie.match(/(?:^|; )__Host-ez_csrf=([^;]+)/) || [])[1] || '';
        return within(function (sig) {
          return fetch('/auth/out', { method: 'POST', redirect: 'error', signal: sig, headers: { 'x-ez-csrf': csrf } });
        }, 3000).catch(function () {});
      }
      return Promise.all(targets.map(function (t) {
        return within(function (sig) {
          return fetch(t.door, {
            method: 'POST',
            signal: sig,
            headers: t.headers || {},
            body: JSON.stringify({ action: 'signOut', session: t.session })
          });
        }, 3000).catch(function () {});
      }));
    }).catch(function () {});

    var clearNative = (Secure && typeof Secure.clearAllSessions === 'function')
      ? Secure.clearAllSessions().catch(function () {})
      : Promise.resolve();

    Promise.all([signOutDone, clearNative]).then(function () {
      clearLocalSessions();
      try {
        sessionStorage.setItem(MSG_KEY, msg || 'Please sign in again.');
        sessionStorage.setItem(SKIP_WELCOME_KEY, '1');
      } catch (e) {}
      location.replace('/app/');
    });
  }

  function isCancelError(err) {
    var code = err && err.code;
    var msg = String((err && err.message) || err || '');
    return code === 'canceled' || code === 10 || code === 16 || code === '10' || code === '16' || /cancel|dismiss/i.test(msg);
  }

  function askBio() {
    if (!locked || bioPending || signingOut) return;
    if (!Secure || typeof Secure.unlockSession !== 'function') {
      requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.');
      return;
    }
    bioPending = true;
    Secure.unlockSession({ reason: 'Unlock your Team HUB', title: 'Unlock Team HUB' })
      .then(function (res) {
        bioPending = false;
        var map = res && res.sessions;
        if (!res || !res.unlocked || !map || !Object.keys(map).length) {
          requireSignIn('Biometric unlock could not be completed. Please sign in again.');
          return;
        }
        memSessions = {};
        Object.keys(map).forEach(function (k) { if (map[k]) memSessions[k] = String(map[k]); });
        knownChurches = Object.keys(memSessions);
        hasStoredSession = knownChurches.length > 0;
        releaseLock();
      })
      .catch(function (err) {
        bioPending = false;
        if (isCancelError(err)) return;   // stays locked: tap Unlock or Sign In Again
        requireSignIn('Biometric unlock could not be completed. Please sign in again.');
      });
  }

  function onLockClick(e) {
    if (!locked || signingOut) return;
    var t = e && e.target;
    if (!t || !t.closest) return;
    if (t.closest('#ezlockgo')) {
      e.preventDefault();
      e.stopPropagation();
      askBio();
    } else if (t.closest('#ezlocksign')) {
      e.preventDefault();
      e.stopPropagation();
      requireSignIn('Sign in with your email to open your HUB.');
    }
  }

  // The sign-in card's first line names Google; inside the app it doesn't apply.
  function fixSignInWords() {
    Array.prototype.forEach.call(document.querySelectorAll('#app .card p'), function (p) {
      if (/^Sign in with Google, or get a code by email\./.test(p.textContent)) p.textContent = 'Type the email your church added you with and we\u2019ll send you a code. You stay signed in for 30 days.';
    });
    // the page writes a fresh document for some screens: put the style and lock screen back
    if (!css.isConnected) (document.head || document.documentElement).appendChild(css);
    if (locked || inactiveCovered) ensureLockOverlay();
  }
  new MutationObserver(fixSignInWords).observe(document, { childList: true, subtree: true });

  function lock() {
    if (DEMO || SIGNOUT || !signedIn() || signingOut) return;
    if (locking) return;
    var prevSessions = Object.keys(memSessions).map(function (id) { return { id: id, s: memSessions[id] }; });
    memSessions = {};
    armLock();
    locking = true;
    ensureLockOverlay();
    if (!Secure || typeof Secure.isAvailable !== 'function') {
      requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', prevSessions);
      return;
    }
    var lockNative = typeof Secure.lockSession === 'function' ? Secure.lockSession().catch(function () {}) : Promise.resolve();
    lockNative.then(function () { return Secure.isAvailable(); }).then(function (a) {
      if (!a || !a.available) {
        requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', prevSessions);
        return;
      }
      prevSessions = null;
      ensureLockOverlay();
      askBio();
    }).catch(function () {
      requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', prevSessions);
    });
  }

  function saveSession(churchId, token) {
    churchId = String(churchId || '');
    token = String(token || '');
    if (!churchId || !token) return Promise.resolve({ persisted: false, unlocked: false });
    memSessions[churchId] = token;
    if (knownChurches.indexOf(churchId) < 0) knownChurches.push(churchId);
    locked = false;
    locking = false;
    inactiveCovered = false;
    bioPending = false;
    try { localStorage.removeItem('ez_app_' + churchId + '_s'); } catch (e) {}
    if (!Secure || typeof Secure.setSession !== 'function') {
      return Promise.resolve({ persisted: false, unlocked: true });
    }
    return Secure.setSession({ church: churchId, token: token }).then(function (res) {
      if (res && res.persisted) hasStoredSession = true;
      return res || { persisted: false, unlocked: true };
    }).catch(function () {
      return { persisted: false, unlocked: true };
    });
  }

  function clearSession(churchId) {
    churchId = String(churchId || '');
    if (churchId) {
      delete memSessions[churchId];
      knownChurches = knownChurches.filter(function (c) { return c !== churchId; });
      try { localStorage.removeItem('ez_app_' + churchId + '_s'); } catch (e) {}
      if (!knownChurches.length && !Object.keys(memSessions).length) hasStoredSession = false;
      if (Secure && typeof Secure.clearSession === 'function') {
        return Secure.clearSession({ church: churchId }).catch(function () {});
      }
    }
    return Promise.resolve();
  }

  function clearAllSessions() {
    memSessions = {};
    knownChurches = [];
    hasStoredSession = false;
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (/^ez_app_.+_s$/.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    if (Secure && typeof Secure.clearAllSessions === 'function') {
      return Secure.clearAllSessions().catch(function () {});
    }
    return Promise.resolve();
  }

  // ── Fail-closed startup bootstrap: migrate legacy localStorage tokens, check native SecureSession state ──
  function bootInit() {
    if (DEMO) { booting = false; return Promise.resolve(); }
    if (!Secure || typeof Secure.getStatus !== 'function') {
      booting = false;
      if (legacySessions.length) {
        var toRevoke = legacySessions.slice();
        legacySessions = [];
        requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', toRevoke);
      }
      return Promise.resolve();
    }

    var migrate = Promise.resolve();
    if (legacySessions.length) {
      var toMigrate = legacySessions.slice();
      legacySessions = [];
      migrate = (typeof Secure.isAvailable === 'function' ? Secure.isAvailable() : Promise.resolve({ available: false }))
        .then(function (a) {
          if (!a || !a.available) {
            booting = false;
            requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', toMigrate);
            return false;
          }
          return toMigrate.reduce(function (p, item) {
            return p.then(function () {
              return Secure.setSession({ church: item.id, token: item.s, lockAfter: true });
            });
          }, Promise.resolve()).then(function () { return true; });
        }).catch(function () {
          booting = false;
          requireSignIn('Biometric unlock is unavailable on this device. Please sign in again.', toMigrate);
          return false;
        });
    }

    return migrate.then(function (okToContinue) {
      if (okToContinue === false || signingOut) { booting = false; return; }
      return Secure.getStatus().then(function (st) {
        st = st || {};
        knownChurches = Array.isArray(st.churches) ? st.churches.slice() : [];
        hasStoredSession = !!st.hasStored;
        if (st.unlocked && knownChurches.length > 0 && typeof Secure.getSessions === 'function') {
          return Secure.getSessions().then(function (r) {
            var map = (r && r.sessions) || {};
            memSessions = {};
            Object.keys(map).forEach(function (k) { if (map[k]) memSessions[k] = String(map[k]); });
            knownChurches = Object.keys(memSessions);
            booting = false;
            if (!knownChurches.length && hasStoredSession && !SIGNOUT) {
              armLock();
              if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lock, { once: true }); else lock();
            }
          }).catch(function () {
            booting = false;
            if (hasStoredSession && !SIGNOUT) {
              armLock();
              if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lock, { once: true }); else lock();
            }
          });
        }
        booting = false;
        if (hasStoredSession && !SIGNOUT) {
          armLock();
          if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lock, { once: true }); else lock();
        }
      }).catch(function () {
        booting = false;
        locked = false;
      });
    });
  }
  var readyPromise = bootInit();

  if (App && App.addListener) App.addListener('appStateChange', function (s) {
    if (signingOut) return;
    if (!s.isActive) {
      if (!awayAt) awayAt = Date.now();
      if (Secure && typeof Secure.noteBackground === 'function') { try { Secure.noteBackground().catch(function () {}); } catch (e) {} }
      if (!DEMO && !SIGNOUT && (signedIn() || locked)) {
        inactiveCovered = true;
        ensureLockOverlay();
      }
      return;
    }
    var elapsed = awayAt ? (Date.now() - awayAt) : 0;
    awayAt = 0;
    var fgCheck = (Secure && typeof Secure.noteForeground === 'function')
      ? Secure.noteForeground().catch(function () { return { expired: false }; })
      : Promise.resolve({ expired: false });
    fgCheck.then(function (fg) {
      inactiveCovered = false;
      if (elapsed > LOCK_MS || (fg && fg.expired)) {
        lock();
        return;
      }
      if (!locked) {
        hideLockOverlay();
        if (typeof window.EZ_CALL === 'function' && signedIn()) window.EZ_CALL('badge').catch(function () {});
      } else {
        ensureLockOverlay();
      }
    });
  });

  // ── Notifications ──
  function sendToken(token) {
    token = String(token || '');
    if (!token) return;
    try { localStorage.setItem(TOK_KEY, token); } catch (e) {}
    if (isLocked() || typeof window.EZ_CALL !== 'function') { pendingToken = token; return; }
    pendingToken = '';
    window.EZ_CALL('pushSubscribe', { args: { sub: { native: platform === 'ios' ? 'apns' : 'fcm', token: token } } })
      .then(function () { try { localStorage.setItem('ez_native_pushAt', String(Date.now())); } catch (e) {} }).catch(function () {});
  }

  function unregisterPush(targets, appUrl, withinFn) {
    var tok = '';
    try { tok = localStorage.getItem(TOK_KEY) || ''; } catch (e) {}
    var reqs = [];
    if (tok && Array.isArray(targets)) {
      targets.forEach(function (t) {
        if (!t || !t.door || !t.session) return;
        var go = function (sig) {
          return fetch(t.door, {
            method: 'POST',
            signal: sig,
            headers: t.headers || {},
            body: JSON.stringify({ action: 'pushUnsubscribe', session: t.session, app: appUrl || '', args: { token: tok } })
          });
        };
        reqs.push((typeof withinFn === 'function' ? withinFn(go, 3000) : go()).catch(function () {}));
      });
    }
    return Promise.all(reqs).then(function () {
      unregisterDevicePush();
      return true;
    }).catch(function () {
      unregisterDevicePush();
      return true;
    });
  }

  function onAuthFail(churchId) {
    if (churchId) clearSession(churchId);
    else clearAllSessions();
    unregisterDevicePush();
  }

  if (Push && Push.createChannel && platform === 'android') {
    Push.createChannel({ id: 'hub', name: 'Team HUB', description: 'Things that need you', importance: 4, visibility: 0 }).catch(function () {});   // VISIBILITY_PRIVATE (0)
  }
  if (Push && Push.addListener) {
    Push.addListener('registration', function (t) { if (t && t.value) sendToken(t.value); });
    Push.addListener('registrationError', function () {});
    // Tapping a notification opens the HUB's home page, where the bell shows what's waiting.
    Push.addListener('pushNotificationActionPerformed', function () {
      if (!/^\/app\/?$/.test(location.pathname) || /[?&]page=(?!home)/.test(location.search)) location.href = '/app/';
    });
  }

  // Called by the web app shell once signed in / unlocked.
  window.EZ_NATIVE = {
    platform: platform,
    ready: function () { return readyPromise; },
    isLocked: isLocked,
    whenUnlocked: function () { return locked ? unlockPromise : readyPromise; },
    getSession: getSession,
    hasSession: hasSession,
    firstChurch: firstChurch,
    listSessions: listSessions,
    saveSession: saveSession,
    clearSession: clearSession,
    clearAllSessions: clearAllSessions,
    pushSetup: function () {
      if (isLocked() || !Push || registered || !signedIn()) return;
      if (pendingToken) sendToken(pendingToken);
      Push.checkPermissions().then(function (p) {
        if (p.receive === 'granted') return 'granted';
        if (p.receive === 'denied') return 'denied';
        return Push.requestPermissions().then(function (q) { return q.receive; });
      }).then(function (state) {
        if (state !== 'granted') return;
        registered = true; Push.register();   // the address arrives in 'registration' above (every launch: it can change)
        if (Push.removeAllDeliveredNotifications) Push.removeAllDeliveredNotifications().catch(function () {});
      }).catch(function () {});
    },
    unregisterPush: unregisterPush,
    onAuthFail: onAuthFail,
    lock: lock
  };
})();
