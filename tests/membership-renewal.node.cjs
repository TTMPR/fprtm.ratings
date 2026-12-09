const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const membershipHtml = fs.readFileSync('membresia.html', 'utf8');
const config = fs.readFileSync('membership-config.js', 'utf8');
const migration = fs.readFileSync('sql/api_busqueda_membresia_todos_jugadores.sql', 'utf8');

test('membership form inline JavaScript parses correctly', () => {
  const scripts = [...membershipHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Function(scripts[0][1]));
});

test('renewal searches all canonical Member IDs and does not depend on legacy app', () => {
  assert.match(membershipHtml, /rest\/v1\/api_busqueda_membresia/);
  assert.match(membershipHtml, /member_id_text/);
  assert.match(membershipHtml, /nombre_busqueda/);
  assert.match(membershipHtml, /findExactOfficialPlayer/);
  assert.doesNotMatch(membershipHtml, /fetch\(['"]legacy\.html['"]/);
  assert.doesNotMatch(membershipHtml, /rest\/v1\/api_jugadores/);
  assert.match(config, /supabasePublishableKey/);
});

test('database directory minimizes personal data and prevents reused member IDs', () => {
  assert.match(migration, /security_invoker=true/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS base_member_id_unique_idx/);
  const fields = migration.match(/RETURNS TABLE \(([\s\S]*?)\)\s*LANGUAGE sql/);
  assert.ok(fields, 'typed, limited return columns are required');
  assert.doesNotMatch(fields[1], /\bemail\b|address|date_of_birth|phone|guardian/i);
});

test('membership saves pending before enabling an athlete-named WhatsApp proof', () => {
  const save = membershipHtml.indexOf("const res=await fetch(SUPABASE_URL+'/rest/v1/membership_requests'");
  const proof = membershipHtml.indexOf("$('proofLink').href=");
  assert.ok(save >= 0 && proof > save);
  assert.match(membershipHtml, /id="proofLink"[^>]+hidden/);
  assert.match(membershipHtml, /id="paymentCard" hidden/);
  assert.match(membershipHtml.slice(save, proof), /if\(!res\.ok\) throw/);
  assert.match(membershipHtml, /ath_confirmation:'pending'/);
  assert.match(membershipHtml, /Atleta: '\+athlete/);
  assert.match(membershipHtml, /const athlete=payload\.first_name\+' '\+payload\.last_name/);
  assert.doesNotMatch(membershipHtml, /proofSentToJoel|href="https:\/\/wa\.me\//);
});

test('admin approves a membership without creating a club affiliation', async () => {
  const legacy = fs.readFileSync('legacy.html', 'utf8');
  const approve = legacy.match(/async function approveMembershipRequest\(reqId\) \{[\s\S]*?(?=\nasync function rejectMembershipRequest)/)?.[0];
  assert.ok(approve);
  const invoke = new Function('ctx', `
    let currentUser={}, pendingRequests=[ctx.req], _supabase=ctx.db, document=ctx.document,
      _historialData, ALL_PLAYERS, RANK_BY_ID={}, MEMBERS, _photoUploadPlayer;
    const generateMemberId=async()=>12345, loadPlayers=async()=>[], loadMembers=async()=>[],
      renderMembers=()=>{}, updateStats=()=>{}, filterPlayers=()=>{};
    ${approve}
    return approveMembershipRequest(1);
  `);
  for (const [type, club, expected] of [
    ['new', null, ''], ['new', '   ', ''], ['new', 'Club Ficticio', 'Club Ficticio'], ['renewal', null, undefined],
  ]) {
    const req = {id:1, type, club, existing_player_id:type==='renewal'?12:null, first_name:'Atleta',
      last_name:'Ejemplo', dob:'1990-01-01', email:'atleta@example.test', sex:'M', city:'San Juan'};
    const calls=[];
    const db={from(table){return {
      insert(body){calls.push([table,body]);return Promise.resolve({error:body.Club==null?{message:'Club must not be null'}:null});},
      update(body){calls.push([table,body]);return {eq:async()=>({error:null})};},
      select(){return {eq(){return {limit:async()=>({data:[],error:null})};}};},
    };}};
    const element={style:{},remove(){}};
    await invoke({req,db,document:{getElementById:()=>element}});
    assert.equal(calls[0]?.[0],'Base de Datos');
    assert.equal(calls[0]?.[1]?.Club,expected);
    assert.equal(calls[1]?.[0],'membership_requests');
    assert.equal(calls[1]?.[1]?.status,'approved');
  }
});
