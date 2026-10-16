import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
const url=process.env.WESTERN_PLAY_URL??'http://127.0.0.1:5186';
let ownedServer;
try{await fetch(url);}catch{
  ownedServer=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5186','--strictPort'],{stdio:'ignore'});
  let ready=false;for(let i=0;i<40;i++){try{await fetch(url);ready=true;break;}catch{await new Promise(resolve=>setTimeout(resolve,250));}}
  if(!ready){ownedServer.kill();throw Error('Western graphics server did not start');}
}
const {chromium}=await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const folder='artifacts/western-playable-v0.1/browser';fs.mkdirSync(folder,{recursive:true});
const errors=[],failed=[];let passed=0;
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});page.on('response',r=>{if(r.status()>=400)failed.push(r.url());});
async function check(name,run){try{await run();passed++;console.log(name+': PASS');}catch(e){console.log(name+': FAIL '+e.stack);throw e;}}
async function dismiss(){for(let i=0;i<30;i++){const button=page.locator('#battle-return-button, #strategic-reaction-continue-button').first();if(!await button.count())return;await button.click();}throw new Error('unbounded public overlays');}
async function fixture(kind){
  await page.evaluate(async kind=>{
    const api=await import('/src/regional/index.ts');const session=api.createWesternHumanPlaySession(42,'cardora');
    if(kind==='rest')session.world.forces.cardora_vanguard.strength=2000;
    if(kind==='defeat'){const testFixtures=await import('/scripts/western-recruitment-fixtures.ts');testFixtures.makePermanentNoForces(session);}
    if(kind==='counterattack'){
      const target=session.world.territories.cardora_sector_02,entry=target.adjacentTerritoryIds.find(id=>session.world.territories[id].ownerFactionId!=='cardora');
      session.world.forces.cardora_vanguard.territoryId='cardora_sector_03';session.world.forces.cardora_guard.territoryId=target.id;
      target.controlPoints.push({id:target.id+'_inner',name:'주 방어선',kind:'castle'});
      const enemy=Object.values(session.world.forces).find(f=>f.factionId===session.world.territories[entry].ownerFactionId&&f.id.endsWith('_vanguard'));
      enemy.territoryId=target.id;enemy.strength=1739;target.activeFront={attackerFactionId:enemy.factionId,attackerForceId:enemy.id,depth:1,entryTerritoryId:entry};api.validateRegionalWorldState(session.world);
    }
    if(kind==='winner'){
      for(const t of Object.values(session.world.territories))t.ownerFactionId='cardora';for(const f of Object.values(session.world.forces))if(f.factionId!=='cardora'){delete session.world.commanders[f.commanderId];delete session.world.forces[f.id];}
    }
    if(kind==='battle'){
      const command=api.listHumanLegalCommands(session).find(c=>c.kind==='ATTACK'&&c.forceId==='cardora_vanguard');const target=session.world.territories[command.targetTerritoryId];
      localStorage.setItem('__western-test-target-id',command.targetTerritoryId);
      const defender=Object.values(session.world.forces).find(f=>f.factionId===target.ownerFactionId&&f.territoryId===target.id)??Object.values(session.world.forces).find(f=>f.factionId===target.ownerFactionId);
      defender.territoryId=target.id;defender.strength=1739;if(target.controlPoints.length===1)target.controlPoints.push({id:target.id+'_inner',name:'주 방어선',kind:'castle'});
      api.validateRegionalWorldState(session.world);
    }
    if(kind==='capture'){
      const command=api.listHumanLegalCommands(session).find(c=>c.kind==='ATTACK'&&c.forceId==='cardora_vanguard');if(!command)throw Error('capture fixture has no legal attack');
      const target=session.world.territories[command.targetTerritoryId];if(target.controlPoints.length!==1)throw Error('capture fixture expects a one-point target');
      localStorage.setItem('__western-test-target-id',target.id);api.executeHumanCommand(session,command);
    }
    if(kind!=='battle'&&kind!=='capture')localStorage.removeItem('__western-test-target-id');localStorage.removeItem('regional-control-graphics-v1-battle-commitment');localStorage.setItem('regional-control-graphics-v1',api.encodeHumanSessionSave(session,[]));
  },kind);await page.reload();await page.click('#load-button');
}
try{
  await page.goto(url);
  await check('WB00_ZOOM_PORTRAIT_AND_LABEL_CONTRACT',async()=>{
    await page.selectOption('#faction-select','cardora');await page.click('#start-button');await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();
    assert.equal(await page.locator('.commander-context h2').innerText(),'헬가');
    assert.match(await page.locator('.commander-context').innerText(),/임시 시안 · 정본 미확정/);
    assert.match(await page.locator('.commander-context').innerText(),/광산조합의 말을 끝까지 듣고/);
    assert.match(await page.locator('.force-card[data-force-id="cardora_vanguard"]').innerText(),/광산조합의 말을 끝까지 듣고/);
    assert.match(await page.locator('.force-card[data-force-id="cardora_vanguard"]').innerText(),/인물 시안/);
    assert.match(await page.locator('#western-territory-select option[value="cardora_sector_02"]').innerText(),/^2\./);
    assert.equal(await page.locator('.commander-hero .prototype-portrait-image').evaluate(img=>getComputedStyle(img).transform),'none');
    await page.selectOption('#western-territory-select','cardora_sector_02');await page.locator('.western-territory-details summary').click();
    const territoryDetail=await page.locator('.territory-detail').innerText();assert.match(territoryDetail,/동부 산록 접경/);assert.match(territoryDetail,/지역 시안 · 정본 미확정/);assert.match(territoryDetail,/동쪽의 바르켄 접경/);
    await page.locator('.territory-detail').screenshot({path:`${folder}/territory-content-prototype.png`});
    await page.locator('.western-territory-details summary').click();
    const before=(await page.locator('.map-board').boundingBox()).width;await page.selectOption('#western-map-zoom','2');assert.ok((await page.locator('.map-board').boundingBox()).width>before*1.9);await page.click('#new-button');
  });
  await check('WB01_FIFTEEN_STARTS',async()=>{
    const ids=await page.locator('#faction-select option').evaluateAll(options=>options.map(o=>o.value));assert.equal(ids.length,15);
    for(const id of ids){await page.selectOption('#faction-select',id);await page.click('#start-button');await dismiss();assert.equal(await page.locator('.western-node').count(),49);assert.equal(await page.locator('.command-roster-item').count(),2);await page.click('#new-button');}
  });
  await check('WB02_REST_SAVE_ATOMIC',async()=>{
    await fixture('rest');await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();
    await page.getByRole('button',{name:/재정비/}).first().click();await page.click('#save-button');
    const wrapper=await page.evaluate(()=>JSON.parse(localStorage.getItem('regional-control-graphics-v1')));const world=JSON.parse(wrapper.world);
    assert.equal(world.forces.cardora_vanguard.strength,2500);assert.equal(world.forces.cardora_vanguard.actedThisRound,true);assert.equal(world.factions.cardora.commandBudget,1);
    await page.evaluate(()=>localStorage.setItem('regional-control-graphics-v1','{"format":"broken"}'));await page.click('#load-button');assert.match(await page.locator('.message-banner').innerText(),/불러오기 실패/);assert.match(await page.locator('.command-roster').innerText(),/2,500/);
  });
  await check('WB03_PC_MOBILE_AND_TERRITORIES',async()=>{
    await fixture('plain');await page.selectOption('#western-map-zoom','1');for(const id of await page.locator('#western-territory-select option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean))){await page.selectOption('#western-territory-select',id);assert.equal(await page.locator('.western-node.selected').getAttribute('data-territory-id'),id);}
    await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();await page.screenshot({path:`${folder}/desktop.png`,fullPage:true});
    await page.setViewportSize({width:375,height:812});await page.screenshot({path:`${folder}/mobile.png`,fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.setViewportSize({width:1440,height:900});
  });
  await check('WB04_HUMAN_DEFEAT_LOCK',async()=>{await fixture('defeat');assert.match(await page.locator('.western-defeat').innerText(),/캠페인 종료/);assert.equal(await page.locator('#end-turn-button').isDisabled(),true);});
  await check('WB05_ACTUAL_BATTLE_PENDING_RELOAD_AND_WITHDRAW',async()=>{
    await fixture('battle');await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();
    await page.locator('.western-action-list button').filter({hasText:'공격'}).first().click();assert.match(await page.locator('.prebattle-screen').innerText(),/지역 시안 · 정본 미확정/);await page.click('#prebattle-confirm-button');
    assert.equal(await page.locator('#end-turn-button').isDisabled(),true);await page.click('[data-grand-strategy="frontal_pressure"]');
    await page.reload();assert.equal(await page.locator('[data-grand-strategy]').count(),0);
    for(const tactic of ['assault','formation','maneuver']){if(await page.locator('#encounter-continue-button').count())await page.click('#encounter-continue-button');await page.locator(`[data-clash-tactic="${tactic}"]`).waitFor();await page.click(`[data-clash-tactic="${tactic}"]`);await page.waitForSelector('.clash-playback-overlay',{state:'detached',timeout:15000});}
    if(await page.locator('#encounter-continue-button').count())await page.click('#encounter-continue-button');if(await page.locator('#tactical-resolve-button').count())await page.click('#tactical-resolve-button');await page.locator('#battle-return-button').waitFor();await dismiss();
    const targetId=await page.evaluate(()=>localStorage.getItem('__western-test-target-id'));const expectedFrontLine=await page.evaluate(async id=>(await import('/src/regional/campaign-content.ts')).CAMPAIGN_TERRITORY_CONTENT[id].frontAdvanceLine,targetId);
    await page.locator('.western-public-chronicle summary').click();const chronicleText=await page.locator('.western-public-chronicle').innerText();assert.ok(chronicleText.includes(expectedFrontLine),'public front advancement should use the target territory copy');await page.click('#save-button');
    const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('regional-control-graphics-v1')));const w=JSON.parse(before.world),force=w.forces.cardora_vanguard,target=w.territories[force.territoryId];assert.ok(target.activeFront);const entry=target.activeFront.entryTerritoryId,strength=force.strength;
    // A legal next-phase fixture preserves the resolved front; it does not alter battle rules.
    w.round++;for(const f of Object.values(w.forces))f.actedThisRound=false;for(const f of Object.values(w.factions))f.commandBudget=f.maxCommandBudget;
    await page.evaluate(wrapper=>localStorage.setItem('regional-control-graphics-v1',JSON.stringify(wrapper)),{...before,world:JSON.stringify(w)});await page.click('#load-button');await page.locator('.command-roster-item[data-force-id="cardora_vanguard"]').click();await page.selectOption('#western-territory-select',entry);await page.getByRole('button',{name:/철수 ·/}).click();await page.click('#save-button');
    const after=await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('regional-control-graphics-v1')).world));assert.equal(after.forces.cardora_vanguard.territoryId,entry);assert.equal(after.forces.cardora_vanguard.strength,strength);assert.equal(after.territories[target.id].activeFront,null);assert.equal(after.forces.cardora_vanguard.actedThisRound,true);
  });
  await check('WB06_RAW_SELECTION_AND_HUMAN_PENDING_WRAPPER',async()=>{
    await page.evaluate(async()=>{const api=await import('/src/regional/index.ts');localStorage.setItem('regional-control-graphics-v1',api.serializeRegionalWorldState(api.createHumanScenarioWorld('three_banners_border_war',42)));});
    await page.click('#load-button');await page.locator('#raw-player-select').waitFor();await page.click('#raw-load-cancel');assert.equal(await page.locator('.western-node').count(),49);
    await page.click('#load-button');await page.selectOption('#raw-player-select','empire');await page.click('#raw-load-confirm');assert.match(await page.locator('.topbar').innerText(),/제국/);
    await fixture('battle');await page.evaluate(async()=>{
      const api=await import('/src/regional/index.ts'),decoded=api.decodeHumanSessionSave(localStorage.getItem('regional-control-graphics-v1'));if('selectionRequired'in decoded)throw Error('unexpected selection');
      const command=api.listHumanLegalCommands(decoded.session).find(c=>c.kind==='ATTACK'&&c.forceId==='cardora_vanguard');api.beginHumanBattleContact(decoded.session,command);localStorage.setItem('regional-control-graphics-v1',api.encodeHumanSessionSave(decoded.session,[]));
    });await page.click('#load-button');await page.locator('[data-grand-strategy="frontal_pressure"]').waitFor();assert.equal(await page.locator('#end-turn-button').isDisabled(),true);assert.doesNotMatch(await page.locator('body').innerText(),/1,739|1739|rawBattleRecord/);
  });
  await check('WB07_COUNTERATTACK_PUBLIC_BOUNDARY_AND_TERMINAL',async()=>{
    await fixture('counterattack');await page.locator('.command-roster-item[data-force-id="cardora_guard"]').click();
    const text=await page.locator('body').innerText();assert.match(text,/수비고정/);assert.doesNotMatch(text,/1,739|1739|rawBattleRecord|entryTerritoryId/);
    assert.ok(await page.locator('.western-action-list button').filter({hasText:'공격'}).count());assert.equal(await page.locator('.western-action-list button').filter({hasText:'재배치'}).count(),0);
    await page.locator('.western-action-list button').filter({hasText:'공격'}).first().click();await page.click('#prebattle-confirm-button');await page.locator('[data-grand-strategy]').first().click();
    for(let i=0;i<3;i++){if(await page.locator('#encounter-continue-button').count())await page.click('#encounter-continue-button');await page.locator('[data-clash-tactic="formation"]').waitFor();await page.click('[data-clash-tactic="formation"]');await page.waitForSelector('.clash-playback-overlay',{state:'detached',timeout:15000});}
    if(await page.locator('#encounter-continue-button').count())await page.click('#encounter-continue-button');if(await page.locator('#tactical-resolve-button').count())await page.click('#tactical-resolve-button');await page.locator('#battle-return-button').waitFor();await dismiss();
    await page.click('#save-button');const world=await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('regional-control-graphics-v1')).world));assert.equal(world.territories.cardora_sector_02.activeFront,null);
    await fixture('winner');assert.ok(await page.locator('.winner-overlay').count());assert.equal(await page.locator('#end-turn-button').isDisabled(),true);assert.equal(await page.locator('[data-map-command-index]').count(),0);
  });
  await check('WB08_REAL_CAPTURE_USES_TERRITORY_COPY',async()=>{
    await fixture('capture');const targetId=await page.evaluate(()=>localStorage.getItem('__western-test-target-id'));
    const expected=await page.evaluate(async id=>(await import('/src/regional/campaign-content.ts')).CAMPAIGN_TERRITORY_CONTENT[id].captureLine,targetId);
    await page.locator('.western-public-chronicle summary').click();assert.ok((await page.locator('.western-public-chronicle').innerText()).includes(expected),'actual unopposed capture should use the captured territory copy');
  });
  await check('WB09_MOBILE_FACTION_OVERVIEW_IS_DISCOVERABLE_AND_KEYBOARD_ACCESSIBLE',async()=>{
    await fixture('plain');await page.setViewportSize({width:375,height:812});
    const scorebar=page.locator('.scorebar');
    const initial=await scorebar.evaluate(el=>{const hint=document.querySelector('.scorebar-scroll-hint');return{count:el.querySelectorAll('.score').length,clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,tabIndex:el.tabIndex,role:el.getAttribute('role'),label:el.getAttribute('aria-label'),hint:hint?.textContent?.trim(),hintOutsideScroller:hint?.parentElement?.classList.contains('scorebar-shell'),hintVisible:hint?.getBoundingClientRect().width>0};});
    assert.equal(initial.count,15);assert.ok(initial.scrollWidth>initial.clientWidth,'all 15 countries should require horizontal access on a phone-width viewport');
    assert.equal(initial.tabIndex,0);assert.equal(initial.role,'region');assert.match(initial.label,/15개국.*좌우/);assert.match(initial.hint,/좌우.*15국/);assert.equal(initial.hintOutsideScroller,true);assert.equal(initial.hintVisible,true);
    await scorebar.focus();await page.keyboard.press('ArrowRight');
    const scrolled=await scorebar.evaluate(el=>({scrollLeft:el.scrollLeft}));
    assert.ok(scrolled.scrollLeft>0,'focused faction overview should move with the keyboard');
    await scorebar.evaluate(el=>el.scrollLeft=el.scrollWidth);
    const last=await scorebar.evaluate(el=>{const scores=el.querySelectorAll('.score'),item=scores[scores.length-1].getBoundingClientRect(),bar=el.getBoundingClientRect();return{left:item.left,right:item.right,barLeft:bar.left,barRight:bar.right,scrollLeft:el.scrollLeft};});
    assert.ok(last.scrollLeft>0&&last.left>=last.barLeft&&last.right<=last.barRight,'the last country should be reachable inside the scroll viewport');
  });
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);console.log(`Western browser: ${passed}/${passed} PASS, console errors0, failed requests0`);
}finally{fs.writeFileSync(`${folder}/result.json`,JSON.stringify({passed,errors,failed},null,2));await browser.close();ownedServer?.kill();}
