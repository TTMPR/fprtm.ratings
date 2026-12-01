const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const legacy = fs.readFileSync('legacy.html', 'utf8');
const home = fs.readFileSync('index.html', 'utf8');

test('PRBSA is reachable from the home page, desktop nav and clubs', () => {
  assert.match(home, /href="legacy\.html#prbsa"/);
  assert.match(legacy, /id="sbPRBSA" onclick="showPage\('prbsa'\)"/);
  assert.match(legacy, /href="#prbsa">PRBSA/);
  assert.match(legacy, /prbsa:\s+'prbsaPage'/);
});

test('PRBSA is a school, and existing school and club options remain distinct', () => {
  const start = legacy.indexOf('const CLUBS_LIST =');
  const end = legacy.indexOf("return { club: s, escuela: null };", legacy.indexOf('function normalizeClub('));
  const source = legacy.slice(start, legacy.indexOf('\n}', end) + 2);
  for (const [value, expected] of [
    ['PRBSA', { escuela: 'PRBSA', club: null }],
    ['Puerto Rico Bilingual Sports Academy', { escuela: 'PRBSA', club: null }],
    ['ECEDAO', { escuela: 'ECEDAO', club: null }],
    ['Morovis Table Tennis Club', { escuela: null, club: 'Morovis Table Tennis Club' }],
  ]) {
    const result = vm.runInNewContext(source + '\nJSON.stringify(normalizeClub(value))', { value });
    assert.deepEqual(JSON.parse(result), expected);
  }
});

test('roster reads the approved public view and renders the school as text', () => {
  assert.match(legacy, /sbGet\('api_jugadores',\s*'\?select=member_id,nombre,apellido,sexo,club,escuela,rating,rating_inicio,membresia_vence'\s*\+\s*'&escuela=eq\.PRBSA/);
  assert.match(legacy, /escuelaEl\.textContent = escuelaVal/);
  assert.match(legacy, /showProfile\(player, 'prbsa'\)/);
});
