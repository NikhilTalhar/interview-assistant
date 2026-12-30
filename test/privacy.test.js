const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { PrivacyManager, isSafeExternalUrl } = require('../dist/app/privacy');

function createMockWindow() {
  const calls = [];
  const listeners = new Map();
  let destroyed = false;

  return {
    calls,
    setContentProtection(enable) {
      calls.push(enable);
    },
    isDestroyed() {
      return destroyed;
    },
    once(event, listener) {
      listeners.set(event, listener);
    },
    close() {
      destroyed = true;
      const fn = listeners.get('closed');
      if (fn) fn();
    },
  };
}

describe('PrivacyManager', () => {
  it('defaults to enabled and protects newly registered windows on win32', () => {
    const pm = new PrivacyManager({ platform: 'win32' });
    const win = createMockWindow();

    const status = pm.registerWindow(win);

    assert.equal(status.enabled, true);
    assert.equal(status.supported, true);
    assert.equal(status.appliedCount, 1);
    assert.equal(status.warning, null);
    assert.deepEqual(win.calls, [true]);
  });

  it('toggles and reapplies protection across multiple windows', () => {
    const pm = new PrivacyManager({ platform: 'win32' });
    const mainWin = createMockWindow();
    const childWin = createMockWindow();

    pm.registerWindow(mainWin);
    pm.registerWindow(childWin);

    const offStatus = pm.toggle();
    assert.equal(offStatus.enabled, false);
    assert.equal(offStatus.appliedCount, 2);
    assert.deepEqual(mainWin.calls, [true, false]);
    assert.deepEqual(childWin.calls, [true, false]);

    const onStatus = pm.setEnabled(true);
    assert.equal(onStatus.enabled, true);
    assert.deepEqual(mainWin.calls, [true, false, true]);
    assert.deepEqual(childWin.calls, [true, false, true]);
  });

  it('prunes closed windows automatically', () => {
    const pm = new PrivacyManager({ platform: 'win32' });
    const win1 = createMockWindow();
    const win2 = createMockWindow();

    pm.registerWindow(win1);
    pm.registerWindow(win2);
    win1.close();

    const status = pm.setEnabled(false);
    assert.equal(status.appliedCount, 1);
    assert.deepEqual(win1.calls, [true]);
    assert.deepEqual(win2.calls, [true, false]);
  });

  it('reports unsupported platform warning without throwing', () => {
    const pm = new PrivacyManager({ platform: 'linux' });
    const win = createMockWindow();

    const status = pm.registerWindow(win);

    assert.equal(status.supported, false);
    assert.ok(status.warning && status.warning.includes('linux'));
    assert.deepEqual(win.calls, []);
  });

  it('captures setContentProtection errors as a warning', () => {
    const pm = new PrivacyManager({ platform: 'win32' });
    const failingWin = {
      setContentProtection() {
        throw new Error('DWM unavailable');
      },
    };

    const status = pm.registerWindow(failingWin);

    assert.ok(status.warning && status.warning.includes('DWM unavailable'));
  });
});

describe('isSafeExternalUrl', () => {
  it('allows https and http URLs', () => {
    assert.equal(isSafeExternalUrl('https://console.groq.com/keys'), true);
    assert.equal(isSafeExternalUrl('http://localhost:3000'), true);
  });

  it('blocks unsafe or malformed URLs', () => {
    assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
    assert.equal(isSafeExternalUrl('file:///C:/Windows/System32/cmd.exe'), false);
    assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeExternalUrl(''), false);
    assert.equal(isSafeExternalUrl('not-a-url'), false);
  });
});
