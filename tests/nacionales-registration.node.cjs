const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('nacionales.html', 'utf8');
const script = html.match(/<script>\s*('use strict';[\s\S]*?)<\/script>/)[1];
const entryPoint = script.lastIndexOf('\n(async () => {');
assert.ok(entryPoint > 0);

function setup({ fetch, rpc } = {}) {
  const nodes = new Map();
  const note = {};
  const el = id => {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', innerHTML: '', addEventListener() {}, querySelector: () => el('nested'),
      classList: { toggle() {} }, focus() { note.focus = id; },
      scrollIntoView() { note.scroll = id; },
    });
    return nodes.get(id);
  };
  const ctx = vm.createContext({
    window: { TTMPR_MEMBERSHIP_CONFIG: { supabaseUrl: 'https://example.invalid' } },
    document: { getElementById: el }, fetch, URL, rpcMock: rpc, clearTimeout, setTimeout,
  });
  vm.runInContext(script.slice(0, entryPoint) + (rpc ? '\nrpc = rpcMock;' : ''), ctx);
  return { run: s => vm.runInContext(s, ctx), el, note };
}

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test('late search response cannot change the selected player', async () => {
  const old = deferred();
  const app = setup({ fetch: url => url.includes('eq.101') ? old.promise :
    Promise.resolve({ ok: true, json: async () => [{ member_id: 102, nombre_completo: 'Bea Prueba' }] }) });
  app.el('q').value = '101';
  const first = app.run('lookup()');
  app.el('q').value = '102';
  await app.run('lookup()');
  old.resolve({ ok: true, json: async () => [{ member_id: 101, nombre_completo: 'Ana Prueba' }] });
  await first;
  assert.equal(app.run('state.cand.member_id'), 102);
});

test('late identity verification is ignored after switching players', async () => {
  const old = deferred();
  const app = setup({ rpc: () => old.promise });
  app.run("pickCand({member_id:101,nombre_completo:'Ana Prueba'})");
  const first = app.run("verify('2001-03-04')");
  app.run("pickCand({member_id:102,nombre_completo:'Bea Prueba'})");
  old.resolve({ ok: true, jugador: { member_id: 101 } });
  await first;
  assert.equal(app.run('state.cand.member_id'), 102);
  assert.equal(app.run('state.verifying'), false);
  assert.equal(app.run('state.v'), null);
});

test('shows payment immediately after receipt and prevents duplicate submission', async () => {
  const pending = deferred();
  const refresh = deferred();
  const calls = [];
  const app = setup({ rpc: (name, body) => {
    calls.push({ name, body });
    return name === 'nac_inscribir' ? pending.promise : refresh.promise;
  } });
  app.run(`Object.assign(state, {
    abiertas:true, elig:true, dob:'2001-03-04',
    v:{jugador:{membresia_ok:true, nombre:'Ana Prueba', member_id:101, sexo:'F'}},
    sel:new Set(['df'])
  })`);
  await app.run('send()');
  assert.equal(calls.length, 0, 'doubles must have a partner');
  app.run("state.partners.df = { member_id: 201, nombre: 'Otra Jugadora' }");
  const first = app.run('send()');
  await app.run('send()');
  pending.resolve({ ok: true, inscripcion_id: 987, total: 40, eventos: [] });
  await first;
  assert.equal(calls.filter(c => c.name === 'nac_inscribir').length, 1);
  assert.equal(JSON.stringify(calls[0].body.p_eventos), '[{"evento":"df","pareja":201}]');
  assert.match(app.el('summary').innerHTML, /#987 recibida/);
  assert.match(app.el('summary').innerHTML, /Pago pendiente/);
  assert.match(app.el('summary').innerHTML, /%23987/);
  assert.equal(app.note.focus, 'paymentHeading');
  assert.equal(app.note.scroll, 'paymentHeading');
  refresh.resolve({ ok: false });
});

test('membership screens identify the federation, including the receipt message', () => {
  const membership = fs.readFileSync('membresia.html', 'utf8');
  assert.match(membership, /<title>[^<]*Federación Puertorriqueña de Tenis de Mesa/);
  assert.doesNotMatch(membership, /TTM(?: |%20)PR/i);
  const whatsApp = membership.match(/href="(https:\/\/wa\.me\/[^"]+)"/)[1];
  assert.match(new URL(whatsApp).searchParams.get('text'), /membresía de la Federación Puertorriqueña de Tenis de Mesa/);
});

test('only a provider-generated payment link is accepted; WhatsApp is never a payment link', () => {
  const ctx = vm.createContext({ window: {}, URL });
  vm.runInContext(fs.readFileSync('membership-config.js', 'utf8'), ctx);
  const safeUrl = ctx.window.fptmAthMovilPayUrl;
  const valid = 'https://pagos.athmovilapp.com/pagoPorCodigo.html?id=00000000-0000-4000-8000-000000000001';
  assert.equal(safeUrl(valid), valid);
  for (const url of [undefined, '', 'javascript:alert(1)', 'https://wa.me/17872483994',
    valid.replace('https:', 'http:'), valid.replace('.com/', '.com.example.org/'),
    valid.replace('/pagoPorCodigo.html', '/index.html'), valid + '&next=https://wa.me/',
    valid.replace('pagos.', 'example@pagos.')]) assert.equal(safeUrl(url), '');
});

test('Nacionales payment fallback keeps the amount and /FPRTM without a WhatsApp payment button', () => {
  const app = setup();
  app.run(`Object.assign(state,{v:{jugador:{nombre:'Ana Prueba',member_id:101}},done:{inscripcion_id:987,total:40}}); renderSummary()`);
  const summary = app.el('summary').innerHTML;
  assert.match(summary, /Pagar a un negocio.*\$40\.00.*\/FPRTM/);
  assert.doesNotMatch(summary, /id="athPayLink"/);
  assert.match(summary, /<details id="receiptStep"\s*>[\s\S]+Ya pagué:[\s\S]+https:\/\/wa\.me\/17872483994/);
});
