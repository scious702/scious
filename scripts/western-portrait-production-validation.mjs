import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
const folder='artifacts/western-portrait-production-v0.1';fs.mkdirSync(folder,{recursive:true});
const url=process.env.WESTERN_PLAY_URL??'http://127.0.0.1:5186';let ownedServer;
try{await fetch(url);}catch{
 ownedServer=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',new URL(url).port,'--strictPort'],{stdio:'ignore',windowsHide:true});
 let ready=false;for(let i=0;i<40;i++){try{await fetch(url);ready=true;break;}catch{await new Promise(r=>setTimeout(r,250));}}
 if(!ready){ownedServer.kill();throw Error('Graphics server did not start');}
}
const {chromium}=await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[],failed=[];let passed=0;
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)failed.push(r.url());});
async function check(id,run){await run();passed++;console.log(id+': PASS');}
try{
 await page.goto(url);
 const data=await page.evaluate(async()=>{const v=await import('/src/graphics/campaign-presentation.ts');const s=await import('/src/regional/western-space.ts');return {portraits:v.WESTERN_PORTRAITS,countries:s.WESTERN_SPACE.countries.map(c=>({id:c.id,name:c.name}))};});
 await check('WPP01_THIRTY_UNIQUE_ROLE_PORTRAITS',async()=>{
  const expected=data.countries.flatMap(c=>['vanguard','guard'].map(role=>`${c.id}_${role}_commander`));
  assert.deepEqual(Object.keys(data.portraits).sort(),expected.sort());assert.equal(new Set(Object.values(data.portraits)).size,30);
  const hashes=Object.values(data.portraits).map(src=>createHash('sha256').update(fs.readFileSync('public'+src)).digest('hex'));assert.equal(new Set(hashes).size,30);
 });
 await check('WPP02_EXISTING_ASSETS_BYTE_PRESERVED',async()=>{
  const before=JSON.parse(fs.readFileSync(folder+'/delivery-before.json','utf8')).results;assert.equal(before.length,40);
  for(const row of before)assert.equal(createHash('sha256').update(fs.readFileSync('public'+row.path)).digest('hex'),row.sha256,row.path);
 });
 await check('WPP03_UNKNOWN_AND_CLASSIC_PRESENTATION_PRESERVED',async()=>{
  const result=await page.evaluate(async()=>{const v=await import('/src/graphics/campaign-presentation.ts');const p=await import('/src/graphics/prototype-visual-assets.ts');return {unknown:v.renderCampaignPortrait('missing_commander','cardora','미상 <인물> "확인"'),classic:['kingdom','empire','league'].flatMap(id=>['vanguard','guard'].map(role=>({actual:v.renderCampaignPortrait(`${id}_${role}_commander`,id,'기존'),expected:p.renderPrototypeCommanderPortrait(`${id}_${role}_commander`,id,'기존')})))};});
  assert.match(result.unknown,/role-silhouette/);assert.doesNotMatch(result.unknown,/<img|<인물>/);assert.match(result.unknown,/&lt;인물&gt; &quot;확인&quot;/);
  for(const r of result.classic)assert.equal(r.actual,r.expected);
 });
 await check('WPP04_ALL_FACTIONS_ACTUAL_ROSTER_HERO_SAVE',async()=>{
  const observations=[];
  for(const c of data.countries){
   await page.selectOption('#faction-select',c.id);await page.click('#start-button');
   for(let i=0;i<12;i++){const next=page.locator('#battle-return-button, #strategic-reaction-continue-button').first();if(!await next.count())break;await next.click();}
   await page.click('#save-button');const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('regional-control-graphics-v1')).world);
   const own=['vanguard','guard'].map(role=>data.portraits[`${c.id}_${role}_commander`]);
   for(const role of ['vanguard','guard']){
    await page.locator(`.command-roster-item[data-force-id="${c.id}_${role}"]`).click();
    const hero=page.locator('.commander-hero .prototype-portrait-image');await hero.evaluate(async i=>{await i.decode();});
    assert.equal(await hero.getAttribute('src'),data.portraits[`${c.id}_${role}_commander`]);
    const visible=await page.locator('img[src*="/assets/western/portraits/"]').evaluateAll(images=>images.map(i=>i.getAttribute('src')));
    assert.ok(visible.every(src=>own.includes(src)),`${c.id}: unobserved enemies have no face slots`);
    observations.push({faction:c.id,role,src:await hero.getAttribute('src')});
   }
   await page.click('#save-button');const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('regional-control-graphics-v1')).world);assert.equal(after,before);
   if(['cardora','arkel_holy_city','velasie'].includes(c.id))await page.screenshot({path:`${folder}/${c.id}-actual-desktop.png`,fullPage:true});
   await page.click('#new-button');
  }
  fs.writeFileSync(folder+'/roster-observations.json',JSON.stringify(observations,null,2));assert.equal(observations.length,30);
 });
 await check('WPP05_THIRTY_ACTUAL_CANVAS_CUTINS_54PX',async()=>{
  await page.evaluate(async()=>{
   const state={images:[],draws:[],queued:null};window.portraitAudit=state;
   const NativeImage=window.Image;window.Image=class extends NativeImage{constructor(){super();state.images.push(this);}};
   const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(source,...args){if(source instanceof HTMLImageElement&&source.src.includes('/western/portraits/'))state.draws.push({src:new URL(source.src).pathname,width:args[2],height:args[3]});return draw.call(this,source,...args);};
   state.api=await import('/src/graphics/battle-canvas-renderer.ts?portrait-production-audit=1');
   document.querySelector('#app').style.display='none';const canvas=document.createElement('canvas');canvas.id='portrait-audit-canvas';canvas.style.cssText='width:960px;height:430px;display:block;margin:auto';document.body.append(canvas);
   state.oldRAF=window.requestAnimationFrame;state.oldCancel=window.cancelAnimationFrame;window.requestAnimationFrame=cb=>{state.queued=cb;return 1;};window.cancelAnimationFrame=()=>{};
  });
  await page.waitForFunction(()=>window.portraitAudit.images.length>=3&&window.portraitAudit.images.every(i=>i.complete&&i.naturalWidth>0));
  const draws=[];
  for(let i=0;i<data.countries.length;i++){
   const a=data.countries[i].id,d=data.countries[(i+1)%data.countries.length].id;
   await page.evaluate(({a,d})=>{const s=window.portraitAudit;s.draws=[];s.start=performance.now();s.handle=s.api.startBattleCanvasPlayback({canvas:document.querySelector('#portrait-audit-canvas'),attackerFactionId:a,defenderFactionId:d,attackerCommanderId:`${a}_vanguard_commander`,defenderCommanderId:`${d}_guard_commander`,attackerCommanderName:'선봉장',defenderCommanderName:'수비장',attackerTacticName:'진형',defenderTacticName:'진형',attackerSignatureSkill:'',defenderSignatureSkill:'',attackerSignatureEffect:'royal_guard',defenderSignatureEffect:'royal_guard',battlefieldTheme:'stone_crossroads',record:{clash:1,attackerTactic:'formation',defenderTactic:'formation',matchupEdge:0,attackerScore:5,defenderScore:5,momentumDelta:0,momentumAfter:0,result:'even',narrationKey:'contested'}});}, {a,d});
   await page.waitForFunction(()=>window.portraitAudit.images.every(i=>i.complete&&i.naturalWidth>0));
   const actual=await page.evaluate(()=>{const s=window.portraitAudit;s.draws=[];s.queued(s.start+1500);s.handle.stop();return s.draws;});
   assert.deepEqual(actual.map(r=>r.src).sort(),[data.portraits[`${a}_vanguard_commander`],data.portraits[`${d}_guard_commander`]].sort());assert.ok(actual.every(r=>r.width===54&&r.height===54));draws.push(...actual);
   if(i===0||i===14)await page.locator('#portrait-audit-canvas').screenshot({path:`${folder}/cutin-${a}-${d}.png`});
  }
  assert.equal(new Set(draws.map(r=>r.src)).size,30);fs.writeFileSync(folder+'/canvas-observations.json',JSON.stringify(draws,null,2));
  await page.evaluate(()=>{const s=window.portraitAudit;window.requestAnimationFrame=s.oldRAF;window.cancelAnimationFrame=s.oldCancel;});
 });
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);console.log(`Western portrait production: ${passed}/5 PASS`);
}finally{fs.writeFileSync(folder+'/result.json',JSON.stringify({passed,errors,failed},null,2));await browser.close();ownedServer?.kill();}
