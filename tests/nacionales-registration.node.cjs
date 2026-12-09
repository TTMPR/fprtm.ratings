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

test('membership screen identifies the federation', () => {
  const membership = fs.readFileSync('membresia.html', 'utf8');
  assert.match(membership, /<title>[^<]*Federación Puertorriqueña de Tenis de Mesa/);
  assert.doesNotMatch(membership, /TTM(?: |%20)PR/i);
});

function membershipSetup(type, fetch) {
  const membership = fs.readFileSync('membresia.html', 'utf8');
  const nodes = new Map();
  const el = id => {
    if (!nodes.has(id)) {
      const classes = { toggle() {}, add() {}, remove() {} };
      nodes.set(id, {
        value: '', hidden: id === 'paymentCard' || id === 'proofLink',
        listeners: {}, classList: classes,
        addEventListener(name, callback) { this.listeners[name] = callback; },
        focus() {}, scrollIntoView() {},
      });
    }
    return nodes.get(id);
  };
  const ctx = vm.createContext({
    window: {
      TTMPR_MEMBERSHIP_CONFIG: {
        supabaseUrl: 'https://example.invalid', supabasePublishableKey: 'fixture',
        paymentEnabled: true, annualFee: 20, supportWhatsApp: '15550123456',
      },
    },
    document: { getElementById: el, querySelectorAll: () => [] },
    location: { search: '?type=' + type }, URL, URLSearchParams, fetch, setTimeout, clearTimeout,
  });
  vm.runInContext(membership.match(/<script>\s*([\s\S]*?)<\/script>/)[1], ctx);
  if (type === 'renewal') {
    vm.runInContext("selectPlayer({member_id:101,nombre:'Ana',apellido:'Prueba',nombre_completo:'Ana Prueba'}, {classList:{add(){}}})", ctx);
  } else {
    el('firstName').value = 'Ana';
    el('lastName').value = 'Prueba';
  }
  el('email').value = 'fixture@example.invalid';
  el('dob').value = '2001-03-04';
  return { el, submit: () => el('membershipForm').listeners.submit({ preventDefault() {} }) };
}

for (const type of ['new', 'renewal']) {
  test('membership ' + type + ' prepares the athlete receipt only after a successful save', async () => {
    const posted = deferred();
    const saved = deferred();
    const app = membershipSetup(type, (url, init) => {
      if (init.method !== 'POST') return Promise.resolve({ ok: true, json: async () => [] });
      assert.match(url, /\/rest\/v1\/membership_requests$/);
      posted.resolve(JSON.parse(init.body));
      return saved.promise;
    });
    assert.equal(app.el('proofLink').href, undefined);
    assert.equal(app.el('proofLink').hidden, true);
    const submitting = app.submit();
    const payload = await posted.promise;
    assert.equal(payload.status, 'pending');
    assert.equal(payload.ath_confirmation, 'pending');
    assert.equal(app.el('proofLink').href, undefined);
    assert.equal(app.el('paymentCard').hidden, true);
    saved.resolve({ ok: true });
    await submitting;
    assert.equal(app.el('proofLink').hidden, false);
    const url = new URL(app.el('proofLink').href);
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.pathname, '/15550123456');
    const message = url.searchParams.get('text');
    assert.match(message, /Atleta: Ana Prueba/);
    assert.equal(message.includes('Member ID: 101'), type === 'renewal');
    assert.doesNotMatch(message, /fixture@example\.invalid|2001-03-04/);
  });
}

test('failed membership save does not expose the WhatsApp receipt link', async () => {
  const app = membershipSetup('new', async (_url, init) => init.method === 'POST'
    ? { ok: false }
    : { ok: true, json: async () => [] });
  await app.submit();
  assert.equal(app.el('proofLink').hidden, true);
  assert.equal(app.el('proofLink').href, undefined);
  assert.equal(app.el('paymentCard').hidden, true);
  assert.match(app.el('status').textContent, /No se pudo guardar/);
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
