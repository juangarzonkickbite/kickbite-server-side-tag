// Tests for adobe-launch/kbuid-cookie.js. No extra dependencies.
const assert = require('assert');
const install = require('../adobe-launch/kbuid-cookie.js');

const VALID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const FROM_CRYPTO = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
const FROM_MATH = '00000000-0000-4000-8000-000000000000';

const saved = {
  window: global.window,
  document: global.document,
  random: Math.random
};

function restore() {
  Math.random = saved.random;
  if (saved.window === undefined) delete global.window;
  else global.window = saved.window;
  if (saved.document === undefined) delete global.document;
  else global.document = saved.document;
}

function hostOf(hostname) {
  return String(hostname || '').toLowerCase();
}

function domainBase(domainAttr) {
  const domain = String(domainAttr || '').toLowerCase();
  return domain.charAt(0) === '.' ? domain.substring(1) : domain;
}

// Host-only cookies are visible only on the host that set them.
// A Domain attribute is visible on that domain and its subdomains.
function cookieVisible(cookie, hostname) {
  const host = hostOf(hostname);
  if (!cookie.domain) return cookie.host === host;
  const base = domainBase(cookie.domain);
  return host === base || host.slice(-(base.length + 1)) === '.' + base;
}

function createDocument(hostname, initial) {
  const cookies = [];
  const writes = [];
  let currentHost = hostOf(hostname);

  function upsert(name, value, domain, host) {
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i];
      const sameDomain = cookie.domain === domain;
      const sameHost = domain || cookie.host === host;
      if (cookie.name === name && sameDomain && sameHost) {
        cookie.value = value;
        return;
      }
    }
    cookies.push({name: name, value: value, domain: domain, host: host});
  }

  if (initial) {
    Object.keys(initial).forEach(function (name) {
      const spec = initial[name];
      if (spec && typeof spec === 'object') {
        upsert(name, spec.value, spec.domain || '', spec.host || currentHost);
      } else {
        upsert(name, spec, '', currentHost);
      }
    });
  }

  const doc = {};
  Object.defineProperty(doc, 'cookie', {
    configurable: true,
    get: function () {
      const visible = [];
      cookies.forEach(function (cookie) {
        if (cookieVisible(cookie, currentHost)) {
          visible.push(cookie.name + '=' + cookie.value);
        }
      });
      return visible.join('; ');
    },
    set: function (str) {
      writes.push(String(str));
      const parts = String(str).split(';');
      const first = parts[0];
      const eq = first.indexOf('=');
      const name = first.substring(0, eq).replace(/^\s+|\s+$/g, '');
      const value = first.substring(eq + 1);
      let domain = '';
      for (let i = 1; i < parts.length; i++) {
        const attr = parts[i].replace(/^\s+|\s+$/g, '');
        if (attr.toLowerCase().indexOf('domain=') === 0) {
          domain = attr.substring(attr.indexOf('=') + 1).replace(/^\s+|\s+$/g, '');
        }
      }
      upsert(name, value, domain, currentHost);
    }
  });
  doc.writes = writes;
  doc.setHost = function (host) {
    currentHost = hostOf(host);
  };
  return doc;
}

function fillCrypto(byte) {
  return {
    getRandomValues: function (buf) {
      for (let i = 0; i < buf.length; i++) buf[i] = byte;
      return buf;
    }
  };
}

function isVisitorId(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

function usePage(hostname, options) {
  const opts = options || {};
  const doc = opts.document || createDocument(hostname, opts.cookies);
  if (doc.setHost) doc.setHost(hostname);
  const listeners = [];
  const win = {
    location: {hostname: hostname},
    OnetrustActiveGroups: opts.groups,
    addEventListener: function(type, fn) {
      listeners.push({type: type, fn: fn});
    },
    dispatchEvent: function(event) {
      listeners.forEach(function(entry) {
        if (entry.type === event.type) entry.fn(event);
      });
    }
  };
  if (opts.optanon !== undefined) win.OptanonActiveGroups = opts.optanon;
  if (opts.crypto) win.crypto = opts.crypto;
  if (opts.cryptoOnWindow) win.crypto = opts.cryptoOnWindow;
  global.window = win;
  global.document = doc;
  return {win: win, doc: doc};
}

function assertCookieShape(written, domain) {
  assert.ok(written.indexOf('path=/') >= 0, written);
  assert.ok(written.indexOf('max-age=34560000') >= 0, written);
  assert.ok(written.indexOf('Secure') >= 0, written);
  assert.ok(written.indexOf('SameSite=Lax') >= 0, written);
  if (domain) {
    assert.ok(written.indexOf('Domain=' + domain) >= 0, written);
  } else {
    assert.strictEqual(written.toLowerCase().indexOf('domain='), -1, written);
  }
}

const tests = [];
function test(name, fn) {
  tests.push({name: name, fn: fn});
}

test('creates a lowercase UUID v4 when the cookie is missing', function () {
  const page = usePage('www.gamma.nl', {crypto: fillCrypto(0xff)});
  const id = install();
  assert.strictEqual(id, FROM_CRYPTO);
  assert.ok(isVisitorId(id));
  assert.strictEqual(page.win.kbGetVisitorId(), FROM_CRYPTO);
  assert.strictEqual(page.doc.writes.length, 1);
  assert.ok(page.doc.writes[0].indexOf('_kbuid=' + FROM_CRYPTO) === 0, page.doc.writes[0]);
  assertCookieShape(page.doc.writes[0], '.gamma.nl');
});

test('uses window.crypto.getRandomValues when the global crypto object is missing', function () {
  let calls = 0;
  const cryptoObj = {
    getRandomValues: function (buf) {
      calls += 1;
      for (let i = 0; i < buf.length; i++) buf[i] = 0xff;
      return buf;
    }
  };
  usePage('gamma.nl', {cryptoOnWindow: cryptoObj});
  const id = install();
  assert.strictEqual(calls, 1);
  assert.strictEqual(id, FROM_CRYPTO);
});

test('falls back to Math.random when crypto.getRandomValues is missing', function () {
  Math.random = function () { return 0; };
  usePage('www.karwei.nl');
  const id = install();
  assert.strictEqual(id, FROM_MATH);
  assert.ok(isVisitorId(id));
});

test('keeps a valid cookie and renews the expiry', function () {
  let calls = 0;
  const cryptoObj = {
    getRandomValues: function () {
      calls += 1;
      throw new Error('a valid cookie must be kept');
    }
  };
  const page = usePage('www.gamma.nl', {
    cookies: {_kbuid: VALID, other: 'keep'},
    crypto: cryptoObj
  });
  const id = install();
  assert.strictEqual(id, VALID);
  assert.strictEqual(calls, 0);
  assert.strictEqual(page.doc.writes.length, 1);
  assert.ok(page.doc.writes[0].indexOf('_kbuid=' + VALID) === 0, page.doc.writes[0]);
  assertCookieShape(page.doc.writes[0], '.gamma.nl');
  assert.strictEqual(page.win.kbGetVisitorId(), VALID);
  assert.strictEqual(page.doc.writes.length, 1);
  assert.ok(page.doc.cookie.indexOf('other=keep') >= 0, page.doc.cookie);
});

test('replaces an invalid cookie', function () {
  const page = usePage('karwei.nl', {
    cookies: {_kbuid: 'not-a-uuid'},
    crypto: fillCrypto(0xff)
  });
  const id = install();
  assert.strictEqual(id, FROM_CRYPTO);
  assert.ok(isVisitorId(id));
  assert.notStrictEqual(id, 'not-a-uuid');
  assertCookieShape(page.doc.writes[0], '.karwei.nl');
});

test('sets the parent domain for each production host', function () {
  const hosts = {
    'gamma.nl': '.gamma.nl',
    'www.gamma.nl': '.gamma.nl',
    'WWW.GAMMA.NL': '.gamma.nl',
    'karwei.nl': '.karwei.nl',
    'www.karwei.nl': '.karwei.nl'
  };
  Object.keys(hosts).forEach(function (host) {
    const page = usePage(host, {crypto: fillCrypto(0xff)});
    install();
    assertCookieShape(page.doc.writes[0], hosts[host]);
  });
});

test('acceptance hosts are host-only by default', function () {
  [
    'acceptatie.gamma.nl',
    'www.acceptatie.gamma.nl',
    'acceptatie.karwei.nl',
    'www.acceptatie.karwei.nl',
    'acceptie.karwei.nl',
    'www.acceptie.karwei.nl'
  ].forEach(function (host) {
    const page = usePage(host, {crypto: fillCrypto(0xff)});
    const id = install();
    assert.strictEqual(id, FROM_CRYPTO);
    assert.ok(page.doc.writes[0].indexOf('_kbuid_acc=' + FROM_CRYPTO) === 0, page.doc.writes[0]);
    assertCookieShape(page.doc.writes[0], '');
  });
});

test('acceptance hosts can use the parent domain when configured', function () {
  const page = usePage('acceptatie.gamma.nl', {crypto: fillCrypto(0xff)});
  install({acceptanceHostOnly: false});
  assert.ok(page.doc.writes[0].indexOf('_kbuid_acc=') === 0, page.doc.writes[0]);
  assertCookieShape(page.doc.writes[0], '.gamma.nl');
  const karwei = usePage('acceptie.karwei.nl', {crypto: fillCrypto(0xff)});
  install({acceptanceHostOnly: false});
  assert.ok(karwei.doc.writes[0].indexOf('_kbuid_acc=') === 0, karwei.doc.writes[0]);
  assertCookieShape(karwei.doc.writes[0], '.karwei.nl');
});

test('acceptance hosts do not adopt the production visitor id', function () {
  const PROD = '11111111-1111-4111-8111-111111111111';
  const cases = [
    {host: 'acceptatie.gamma.nl', shop: 'www.gamma.nl', domain: '.gamma.nl'},
    {host: 'acceptatie.karwei.nl', shop: 'www.karwei.nl', domain: '.karwei.nl'},
    {host: 'acceptie.karwei.nl', shop: 'karwei.nl', domain: '.karwei.nl'}
  ];
  cases.forEach(function (entry) {
    const jar = createDocument(entry.shop);
    jar.cookie = '_kbuid=' + PROD + '; path=/; max-age=34560000; Secure; SameSite=Lax; Domain=' + entry.domain;
    jar.cookie = 'shop_only=1';
    jar.setHost(entry.host);
    assert.ok(jar.cookie.indexOf('_kbuid=' + PROD) >= 0, jar.cookie);
    assert.strictEqual(jar.cookie.indexOf('shop_only='), -1, jar.cookie);

    const before = jar.writes.length;
    const page = usePage(entry.host, {document: jar, crypto: fillCrypto(0xff)});
    const id = install();
    const written = page.doc.writes[before];
    assert.notStrictEqual(id, PROD);
    assert.strictEqual(id, FROM_CRYPTO);
    assert.ok(written.indexOf('_kbuid_acc=' + FROM_CRYPTO) === 0, written);
    assertCookieShape(written, '');

    jar.setHost(entry.shop);
    assert.ok(jar.cookie.indexOf('_kbuid=' + PROD) >= 0, jar.cookie);
    assert.strictEqual(jar.cookie.indexOf('_kbuid_acc='), -1, jar.cookie);
  });
});

test('unknown hosts do nothing', function () {
  let calls = 0;
  const logs = [];
  const originalLog = console.log;
  console.log = function () {
    logs.push(Array.prototype.slice.call(arguments).join(' '));
  };
  const cryptoObj = {
    getRandomValues: function () {
      calls += 1;
      throw new Error('unknown host must not create an id');
    }
  };
  try {
    ['example.com', 'intergamma.cloud', 'shop.gamma.nl'].forEach(function (host) {
      const page = usePage(host, {
        cookies: {_kbuid: VALID},
        crypto: cryptoObj
      });
      const id = install();
      assert.strictEqual(id, '');
      assert.strictEqual(page.doc.writes.length, 0);
      assert.strictEqual(page.win.kbGetVisitorId(), '');
      assert.strictEqual(page.doc.cookie, '_kbuid=' + VALID);
      assert.ok(logs.some(function (line) {
        return line.indexOf('Kickbite visitor id:') === 0 &&
          line.indexOf(host) >= 0;
      }), logs.join('\n'));
    });
    assert.strictEqual(calls, 0);
  } finally {
    console.log = originalLog;
  }
});

test('consent off sets the cookie with no OneTrust groups', function () {
  const page = usePage('www.gamma.nl', {crypto: fillCrypto(0xff)});
  const id = install();
  assert.strictEqual(page.win.OnetrustActiveGroups, undefined);
  assert.strictEqual(id, FROM_CRYPTO);
  assert.strictEqual(page.doc.writes.length, 1);
});

test('consent on sets the cookie only when the OneTrust group is present', function () {
  const denied = usePage('www.gamma.nl', {crypto: fillCrypto(0xff), groups: ',C0001,C0003,'});
  const deniedId = install({requireConsent: true});
  assert.strictEqual(deniedId, '');
  assert.strictEqual(denied.doc.writes.length, 0);

  const longer = usePage('www.gamma.nl', {crypto: fillCrypto(0xff), groups: ',C00020,'});
  assert.strictEqual(install({requireConsent: true}), '');
  assert.strictEqual(longer.doc.writes.length, 0);

  const missing = usePage('gamma.nl', {crypto: fillCrypto(0xff)});
  assert.strictEqual(install({requireConsent: true}), '');
  assert.strictEqual(missing.doc.writes.length, 0);

  const allowed = usePage('www.karwei.nl', {
    crypto: fillCrypto(0xff),
    groups: ',C0001,C0002,C0003,'
  });
  assert.strictEqual(install({requireConsent: true}), FROM_CRYPTO);
  assertCookieShape(allowed.doc.writes[0], '.karwei.nl');

  const exact = usePage('karwei.nl', {crypto: fillCrypto(0xff), groups: 'C0002'});
  assert.strictEqual(install({requireConsent: true, consentGroup: 'C0002'}), FROM_CRYPTO);
  assert.strictEqual(exact.doc.writes.length, 1);

  const spaced = usePage('gamma.nl', {crypto: fillCrypto(0xff), groups: ', C0001 , C0002 ,'});
  assert.strictEqual(install({requireConsent: true}), FROM_CRYPTO);
  assert.strictEqual(spaced.doc.writes.length, 1);
});

test('consent on leaves an existing cookie in place', function () {
  const valid = usePage('www.gamma.nl', {
    cookies: {_kbuid: VALID},
    groups: ',C0001,'
  });
  assert.strictEqual(install({requireConsent: true}), '');
  assert.strictEqual(valid.doc.writes.length, 0);
  assert.strictEqual(valid.win.kbGetVisitorId(), '');
  assert.ok(valid.doc.cookie.indexOf('_kbuid=' + VALID) >= 0, valid.doc.cookie);

  const invalid = usePage('www.gamma.nl', {
    cookies: {_kbuid: 'not-a-uuid'},
    crypto: fillCrypto(0xff),
    groups: ''
  });
  assert.strictEqual(install({requireConsent: true}), '');
  assert.strictEqual(invalid.doc.writes.length, 0);
  assert.strictEqual(invalid.doc.cookie, '_kbuid=not-a-uuid');
});

test('repeated calls return the same id when the cookie cannot be stored', function () {
  let calls = 0;
  const cryptoObj = {
    getRandomValues: function (buf) {
      calls += 1;
      for (let i = 0; i < buf.length; i++) buf[i] = calls;
      return buf;
    }
  };
  const doc = {};
  Object.defineProperty(doc, 'cookie', {
    configurable: true,
    get: function () { return ''; },
    set: function () { throw new Error('cookie blocked'); }
  });
  const page = usePage('www.gamma.nl', {document: doc, crypto: cryptoObj});
  const first = install();
  const second = page.win.kbGetVisitorId();
  assert.ok(isVisitorId(first));
  assert.strictEqual(second, first);
  assert.strictEqual(calls, 1);
});

test('reads tracking-customerId and treats an empty value as logged out', function () {
  const page = usePage('www.gamma.nl', {
    cookies: {'tracking-customerId': 'loyalty-42'},
    crypto: fillCrypto(0xff)
  });
  install();
  assert.strictEqual(page.win.kbGetCustomerId(), 'loyalty-42');

  const empty = usePage('karwei.nl', {
    cookies: {'tracking-customerId': ''},
    crypto: fillCrypto(0xff)
  });
  install();
  assert.strictEqual(empty.win.kbGetCustomerId(), '');

  const named = usePage('www.karwei.nl', {
    cookies: {loyalty: 'abc'},
    crypto: fillCrypto(0xff)
  });
  install({customerCookieName: 'loyalty'});
  assert.strictEqual(named.win.kbGetCustomerId(), 'abc');
});

test('customer id is hidden when required consent is missing', function () {
  const denied = usePage('www.gamma.nl', {
    cookies: {'tracking-customerId': 'loyalty-42'},
    groups: ',C0001,'
  });
  install({requireConsent: true});
  assert.strictEqual(denied.win.kbGetCustomerId(), '');

  const allowed = usePage('www.gamma.nl', {
    cookies: {'tracking-customerId': 'loyalty-42'},
    optanon: ',C0001,C0002,'
  });
  install({requireConsent: true});
  assert.strictEqual(allowed.win.kbGetCustomerId(), 'loyalty-42');
});

test('OptanonActiveGroups matches the group id inside the comma list', function () {
  const allowed = usePage('www.gamma.nl', {
    crypto: fillCrypto(0xff),
    optanon: ',C0002,'
  });
  assert.strictEqual(allowed.win.OnetrustActiveGroups, undefined);
  assert.strictEqual(install({requireConsent: true}), FROM_CRYPTO);

  const longer = usePage('karwei.nl', {
    crypto: fillCrypto(0xff),
    optanon: ',C0001,C00020,C0003,'
  });
  assert.strictEqual(install({requireConsent: true}), '');
  assert.strictEqual(longer.doc.writes.length, 0);

  const wrapped = usePage('gamma.nl', {
    crypto: fillCrypto(0xff),
    groups: 'C0001,C0004,C0003'
  });
  assert.strictEqual(install({requireConsent: true, consentGroup: ',C0004,'}), FROM_CRYPTO);
});

test('a same-page consent revoke drops the cached id and clears the cookie', function () {
  const page = usePage('www.gamma.nl', {
    crypto: fillCrypto(0xff),
    groups: ',C0001,C0002,'
  });
  const id = install({requireConsent: true});
  assert.strictEqual(page.win.kbGetVisitorId(), id);
  page.win.OnetrustActiveGroups = ',C0001,';
  assert.strictEqual(page.win.kbGetVisitorId(), '');
  assert.ok(page.doc.cookie.indexOf(id) >= 0, page.doc.cookie);

  page.win.dispatchEvent({type: 'OneTrustGroupsUpdated', detail: ['C0001']});
  assert.strictEqual(page.win.kbGetVisitorId(), '');
  const cleared = page.doc.writes[page.doc.writes.length - 1];
  assert.ok(cleared.indexOf('_kbuid=;') === 0, cleared);
  assert.ok(cleared.indexOf('max-age=0') >= 0, cleared);
  assert.ok(cleared.indexOf('Domain=.gamma.nl') >= 0, cleared);
  assert.strictEqual(page.doc.cookie.indexOf(id), -1, page.doc.cookie);

  page.win.dispatchEvent({type: 'OneTrustGroupsUpdated', detail: ['C0001', 'C0002']});
  assert.strictEqual(page.win.kbGetVisitorId(), id);
});

test('a non-list OneTrust detail is ignored and the live groups are read', function () {
  const page = usePage('www.gamma.nl', {
    crypto: fillCrypto(0xff),
    groups: ',C0001,C0002,'
  });
  const id = install({requireConsent: true});
  assert.strictEqual(page.win.kbGetVisitorId(), id);
  page.win.dispatchEvent({type: 'OneTrustGroupsUpdated', detail: {groups: ''}});
  assert.strictEqual(page.win.kbGetVisitorId(), id);
  assert.ok(page.doc.cookie.indexOf(id) >= 0, page.doc.cookie);
  page.win.OnetrustActiveGroups = ',C0001,';
  page.win.dispatchEvent({type: 'OneTrustGroupsUpdated', detail: 0});
  assert.strictEqual(page.win.kbGetVisitorId(), '');
  const cleared = page.doc.writes[page.doc.writes.length - 1];
  assert.ok(cleared.indexOf('max-age=0') >= 0, cleared);
});

test('consent off keeps returning the id when OneTrust groups change', function () {
  const page = usePage('www.gamma.nl', {
    crypto: fillCrypto(0xff),
    groups: ',C0002,'
  });
  const id = install();
  assert.strictEqual(page.win.OnetrustActiveGroups, ',C0002,');
  page.win.OnetrustActiveGroups = '';
  page.win.dispatchEvent({type: 'OneTrustGroupsUpdated', detail: []});
  assert.strictEqual(page.win.kbGetVisitorId(), id);
  assert.strictEqual(page.doc.writes.length, 1);
});

test('cookie access errors are swallowed', function () {
  const doc = {};
  Object.defineProperty(doc, 'cookie', {
    configurable: true,
    get: function () { throw new Error('cookie blocked'); },
    set: function () { throw new Error('cookie blocked'); }
  });
  const page = usePage('www.gamma.nl', {document: doc, crypto: fillCrypto(0xff)});
  let id = '';
  assert.doesNotThrow(function () {
    id = install();
  });
  assert.strictEqual(id, FROM_CRYPTO);
  assert.doesNotThrow(function () {
    assert.strictEqual(page.win.kbGetVisitorId(), FROM_CRYPTO);
  });
});

function main() {
  let passed = 0;
  const failures = [];
  tests.forEach(function (entry) {
    try {
      entry.fn();
      passed += 1;
      console.log('PASS ' + entry.name);
    } catch (error) {
      failures.push(entry.name);
      console.log('FAIL ' + entry.name);
      console.log('  ' + (error && error.stack ? error.stack : error));
    } finally {
      restore();
    }
  });
  console.log(passed + ' passing, ' + failures.length + ' failing');
  if (failures.length) process.exit(1);
}

main();
