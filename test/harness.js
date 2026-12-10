// Runs the template's ___TESTS___ scenarios with mocked server-side GTM APIs.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const tplPath = path.join(__dirname, '..', 'template.tpl');
const tpl = fs.readFileSync(tplPath, 'utf8');

function section(name) {
  const start = tpl.indexOf(name);
  if (start < 0) throw new Error('Missing section ' + name);
  const rest = tpl.slice(start + name.length);
  const match = rest.match(/\n___[A-Z][A-Z0-9_]*___\n/);
  const body = match ? rest.slice(0, match.index) : rest;
  return body.replace(/^\n/, '').replace(/\s+$/, '');
}

function parseScenarios(text) {
  const scenarios = [];
  let current = null;
  let inCode = false;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nameMatch = line.match(/^- name: (.*)$/);
    if (nameMatch) {
      if (current) scenarios.push(current);
      current = {name: nameMatch[1].trim(), codeLines: []};
      inCode = false;
      continue;
    }
    if (current && /^  code: \|-$/.test(line)) {
      inCode = true;
      continue;
    }
    if (!inCode) continue;
    if (line.startsWith('    ')) current.codeLines.push(line.slice(4));
    else if (line.trim() === '') current.codeLines.push('');
    else inCode = false;
  }
  if (current) scenarios.push(current);
  return scenarios;
}

function equal(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i];
    if (!Object.prototype.hasOwnProperty.call(b, key) || !equal(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function checkTemplate() {
  if (!tpl.includes('___TERMS_OF_SERVICE___')) {
    throw new Error('Gallery Terms of Service section is missing');
  }
  const info = JSON.parse(section('___INFO___'));
  if (info.displayName !== 'Kickbite Server-Side Tag') {
    throw new Error('Unexpected display name');
  }
  if (!info.containerContexts || info.containerContexts.indexOf('SERVER') < 0) {
    throw new Error('Template is not a server tag');
  }
  if (!equal(info.categories, ['ANALYTICS', 'ATTRIBUTION'])) {
    throw new Error('Unexpected categories');
  }
  JSON.parse(section('___TEMPLATE_PARAMETERS___'));

  const code = section('___SANDBOXED_JS_FOR_SERVER___');
  // Empty string means the API needs no permission. Every other value is the
  // server permission publicId that API requires.
  const apiPermission = {
    JSON: '',
    Math: '',
    generateRandom: '',
    getCookieValues: 'get_cookies',
    getEventData: 'read_event_data',
    getTimestampMillis: '',
    getType: '',
    getContainerVersion: 'read_container_data',
    logToConsole: 'logging',
    makeNumber: '',
    makeString: '',
    parseUrl: '',
    sendHttpRequest: 'send_http',
    setCookie: 'set_cookies',
    sha256Sync: ''
  };
  const permissions = JSON.parse(section('___SERVER_PERMISSIONS___'));
  const ids = permissions.map(function(entry) {
    return entry.instance.key.publicId;
  });
  const usedApis = {};
  const requirePattern = /require\('([^']+)'\)/g;
  let requireMatch;
  while ((requireMatch = requirePattern.exec(code))) {
    const name = requireMatch[1];
    if (!Object.prototype.hasOwnProperty.call(apiPermission, name)) {
      throw new Error('Unexpected API ' + name);
    }
    usedApis[name] = true;
    const permission = apiPermission[name];
    if (permission && ids.indexOf(permission) < 0) {
      throw new Error(name + ' is missing permission ' + permission);
    }
  }
  const containerData = permissions.filter(function(entry) {
    return entry.instance.key.publicId === 'read_container_data';
  })[0];
  if (!containerData || !containerData.instance.param || containerData.instance.param.length !== 0) {
    throw new Error('read_container_data must be present with no configuration');
  }

  const blob = JSON.stringify(permissions);
  if (blob.indexOf('https://tr.kickbite.io/*') < 0) {
    throw new Error('HTTP permission is missing the Kickbite endpoint');
  }
  if (blob.indexOf('http://') >= 0) throw new Error('Insecure HTTP permission');
  ['"_kbuid"', '"_fbp"', '"_ga"', '"_gcl_aw"', '"FPID"', '"tracking-customerId"'].forEach(function(name) {
    if (blob.indexOf(name) < 0) throw new Error('Missing cookie permission ' + name);
  });
  const logging = permissions.filter(function(entry) {
    return entry.instance.key.publicId === 'logging';
  })[0];
  const loggingEnv = logging.instance.param.filter(function(param) {
    return param.key === 'environments';
  })[0];
  if (!loggingEnv || loggingEnv.value.string !== 'all') {
    throw new Error('Logging must run in every environment, not only debug');
  }

  const eventPermission = permissions.filter(function(entry) {
    return entry.instance.key.publicId === 'read_event_data';
  })[0];
  const params = {};
  eventPermission.instance.param.forEach(function(param) {
    params[param.key] = param.value;
  });
  if (!params.eventDataAccess || params.eventDataAccess.string !== 'specific') {
    throw new Error('Event data access is not limited to specific keys');
  }
  const permitted = params.keyPatterns.listItem.map(function(item) {
    return item.string;
  });
  const used = eventKeysUsedByTemplate(code);
  permitted.sort();
  used.sort();
  if (!equal(permitted, used)) {
    throw new Error('Event data keys differ.\npermitted: ' + permitted.join(',') +
      '\nused: ' + used.join(','));
  }

  const metadata = fs.readFileSync(path.join(__dirname, '..', 'metadata.yaml'), 'utf8');
  if (metadata.indexOf('https://github.com/juangarzonkickbite/kickbite-server-side-tag#readme') < 0) {
    throw new Error('Documentation URL is not the GitHub README');
  }
  if (!info.brand || info.brand.id !== 'brand_kickbite' || info.brand.displayName !== 'Kickbite') {
    throw new Error('Brand id or display name is wrong');
  }
  if (!info.brand.thumbnail || info.brand.thumbnail.indexOf('data:image/png;base64,') !== 0) {
    throw new Error('Template thumbnail is missing');
  }
  if (tpl.indexOf('Use this with read-only cookie mode when the container is on a different domain') < 0) {
    throw new Error('Visitor ID event field help must mention read-only mode on another domain');
  }
  if (tpl.indexOf('cannot set a cookie on gamma.nl') < 0) {
    throw new Error('Cookie domain help must say the container cannot set the shop cookie');
  }
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  if (readme.indexOf('Same-domain container:') < 0 ||
      readme.indexOf('Cross-domain container:') < 0 ||
      readme.indexOf('matches the visitor cookie in the browser') < 0) {
    throw new Error('Preview steps must distinguish same-domain and cross-domain');
  }
  if (readme.indexOf('That id is a placeholder: confirm it with the customer') < 0) {
    throw new Error('README must say the OneTrust group id is a placeholder');
  }
  if (readme.indexOf('7 days') < 0 || readme.indexOf('24 hours') < 0) {
    throw new Error('README must describe the Safari script-cookie cap');
  }
  if (readme.indexOf('server-set') < 0 || readme.indexOf('FPID') < 0) {
    throw new Error('README must mention server-set FPID as the longer-lived id');
  }
  if (readme.indexOf('1.849,00') < 0 || readme.indexOf('1,849') < 0 ||
      readme.indexOf('explicit net of 0') < 0) {
    throw new Error('README must document the revenue rule');
  }
  if (readme.indexOf('## Behaviour changes') < 0) {
    throw new Error('README must describe behaviour changes for existing installs');
  }
  if (readme.indexOf('sent raw') < 0 && readme.indexOf('not hashed') < 0) {
    throw new Error('README must say the new customer id is sent unhashed');
  }
  if (readme.indexOf('www.acceptatie.gamma.nl') < 0) {
    throw new Error('README must list www.acceptatie hosts');
  }
  if (readme.indexOf('Not sent: no valid visitor id') < 0) {
    throw new Error('README must document the missing visitor id failure');
  }
}

function eventKeysUsedByTemplate(code) {
  const start = code.indexOf('const EVENT_KEYS = [');
  const end = code.indexOf('];', start);
  if (start < 0 || end < 0) throw new Error('EVENT_KEYS is missing');
  const keys = [];
  const list = code.slice(start, end);
  const quoted = /'([^']+)'/g;
  let match;
  while ((match = quoted.exec(list))) keys.push(match[1]);
  const dotted = /getEventData\(parent \+ '\.' \+ child\)/g;
  if (!dotted.test(code)) {
    throw new Error('Nested event reads must stay on getEventData(parent + child)');
  }
  ['consent_state.analytics_storage', 'common_cookie._fbp', 'common_cookie._ga', 'common_cookie._gcl_aw']
    .forEach(function(path) {
      if (code.indexOf("'" + path.split('.')[0] + "'") < 0) {
        throw new Error('Missing nested read ' + path);
      }
      keys.push(path);
    });
  return keys;
}

function createRunner(templateCode) {
  return function runScenario(scenario) {
    const calls = {};
    const mocks = {};

    function record(name, args) {
      if (!calls[name]) calls[name] = [];
      calls[name].push(args);
    }

    function getType(value) {
      if (value === null) return 'null';
      if (Array.isArray(value)) return 'array';
      return typeof value;
    }

    const defaults = {
      JSON: JSON,
      Math: Math,
      Promise: Promise,
      getType: getType,
      makeString: function(value) {
        return String(value);
      },
      makeNumber: function(value) {
        return Number(value);
      },
      getTimestampMillis: function() {
        return Date.now();
      },
      getEventData: function() {
        return undefined;
      },
      parseUrl: function(url) {
        let parsed;
        try {
          parsed = new URL(url);
        } catch (error) {
          return undefined;
        }
        const searchParams = {};
        parsed.searchParams.forEach(function(value, key) {
          if (searchParams[key] === undefined) searchParams[key] = value;
          else if (Array.isArray(searchParams[key])) searchParams[key].push(value);
          else searchParams[key] = [searchParams[key], value];
        });
        return {
          href: parsed.href,
          search: parsed.search,
          searchParams: searchParams
        };
      },
      getCookieValues: function() {
        return [];
      },
      setCookie: function() {},
      generateRandom: function(min, max) {
        return min + Math.floor(Math.random() * (max - min + 1));
      },
      sha256Sync: function(input, options) {
        const digest = crypto.createHash('sha256').update(String(input), 'utf8');
        const encoding = options && options.outputEncoding;
        if (encoding === 'hex') return digest.digest('hex');
        if (encoding === 'base64') return digest.digest('base64');
        return digest.digest('base64url');
      },
      getContainerVersion: function() {
        return {debugMode: true, previewMode: true};
      },
      logToConsole: function() {},
      sendHttpRequest: function() {
        return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
      }
    };

    function requireApi(name) {
      if (name === 'JSON' || name === 'Math' || name === 'Promise') return defaults[name];
      return function() {
        const args = Array.prototype.slice.call(arguments);
        record(name, args);
        if (Object.prototype.hasOwnProperty.call(mocks, name)) {
          const mocked = mocks[name];
          if (typeof mocked === 'function') return mocked.apply(null, args);
          return mocked;
        }
        if (typeof defaults[name] !== 'function') {
          throw new Error('No API ' + name);
        }
        return defaults[name].apply(null, args);
      };
    }

    function mock(name, value) {
      mocks[name] = value;
    }

    function runCode(input) {
      const data = {};
      const source = input || {};
      Object.keys(source).forEach(function(key) {
        data[key] = source[key];
      });
      data.gtmOnSuccess = function() {
        record('gtmOnSuccess', Array.prototype.slice.call(arguments));
      };
      data.gtmOnFailure = function() {
        record('gtmOnFailure', Array.prototype.slice.call(arguments));
      };
      const fn = new Function('data', 'require', '"use strict";\n' + templateCode);
      return fn(data, requireApi);
    }

    function fail(message) {
      const error = new Error(message);
      error.isAssertion = true;
      throw error;
    }

    function assertThat(actual) {
      return {
        isEqualTo: function(expected) {
          if (!equal(actual, expected)) {
            fail('expected ' + JSON.stringify(expected) + ' but got ' + JSON.stringify(actual));
          }
        },
        isTrue: function() {
          if (actual !== true) fail('expected true but got ' + JSON.stringify(actual));
        },
        isString: function() {
          if (typeof actual !== 'string') fail('expected a string but got ' + JSON.stringify(actual));
        },
        hasLength: function(length) {
          if (actual == null || actual.length !== length) {
            fail('expected length ' + length + ' but got ' + JSON.stringify(actual));
          }
        }
      };
    }

    function assertApi(name) {
      const list = calls[name] || [];
      return {
        wasCalled: function() {
          if (!list.length) fail(name + ' was not called');
        },
        wasNotCalled: function() {
          if (list.length) fail(name + ' was called ' + list.length + ' time(s)');
        },
        wasCalledWith: function() {
          const expected = Array.prototype.slice.call(arguments);
          const found = list.some(function(args) {
            return args.length === expected.length && equal(args, expected);
          });
          if (!found) {
            fail(name + ' was not called with ' + JSON.stringify(expected) +
              '; calls were ' + JSON.stringify(list));
          }
        }
      };
    }

    const fn = new Function(
      'mock',
      'runCode',
      'assertThat',
      'assertApi',
      'require',
      '"use strict";\n' + scenario.codeLines.join('\n')
    );
    fn(mock, runCode, assertThat, assertApi, requireApi);
  };
}

function main() {
  checkTemplate();
  const scenarios = parseScenarios(section('___TESTS___'));
  if (!scenarios.length) throw new Error('No test scenarios found');
  const runScenario = createRunner(section('___SANDBOXED_JS_FOR_SERVER___'));
  let passed = 0;
  const failures = [];
  scenarios.forEach(function(scenario) {
    try {
      runScenario(scenario);
      passed += 1;
      console.log('PASS ' + scenario.name);
    } catch (error) {
      failures.push({name: scenario.name, error: error});
      console.log('FAIL ' + scenario.name);
      console.log('  ' + (error && error.stack ? error.stack : error));
    }
  });
  console.log(passed + ' passing, ' + failures.length + ' failing');
  if (failures.length || passed !== scenarios.length) process.exit(1);
}

main();
