const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const legacy = fs.readFileSync('legacy.html', 'utf8');
const home = fs.readFileSync('index.html', 'utf8');

test('PRBSA adds no new public section or navigation', () => {
  assert.doesNotMatch(home, /PRBSA|legacy\.html#prbsa/i);
  assert.doesNotMatch(legacy, /id="(?:prbsaPage|sbPRBSA)"|href="#prbsa"/i);
});

test('PRBSA is a school, and existing school and club options remain distinct', () => {
  const start = legacy.indexOf('const CLUBS_LIST =');
  const end = legacy.indexOf("return { club: s, escuela: null };", legacy.indexOf('function normalizeClub('));
  const source = legacy.slice(start, legacy.indexOf('\n}', end) + 2);
  for (const [value, expected] of [
    ['PRBSA', { escuela: 'PRBSA', club: null }],
    ['ECEDAO', { escuela: 'ECEDAO', club: null }],
    ['Morovis Table Tennis Club', { escuela: null, club: 'Morovis Table Tennis Club' }],
  ]) {
    const result = vm.runInNewContext(source + '\nJSON.stringify(normalizeClub(value))', { value });
    assert.deepEqual(JSON.parse(result), expected);
  }
});

test('PRBSA uses the existing generic profile school badge and admin dropdown', () => {
  assert.match(legacy, /const escuelaVal = player\.escuela/);
  assert.match(legacy, /escuelaEl\.textContent = escuelaVal/);
  assert.match(legacy, /ESCUELAS_LIST\.includes\(currentEscuela\)/);
});
