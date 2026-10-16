import assert from 'node:assert/strict';import fs from 'node:fs';
import {spawn} from 'node:child_process';
const url=process.env.WESTERN_PLAY_URL??'http://127.0.0.1:5186';let ownedServer;
try{await fetch(url);}catch{
 ownedServer=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5186','--strictPort'],{stdio:'ignore'});
 let ready=false;for(let i=0;i<40;i++){try{await fetch(url);ready=true;break;}catch{await new Promise(resolve=>setTimeout(resolve,250));}}
 if(!ready){ownedServer.kill();throw Error('Western graphics server did not start');}
}
const {chromium}=await import('file:///C:/Users/a/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],failed=[],folder='artifacts/western-map-overview-v0.1';let passed=0;
fs.mkdirSync(folder,{recursive:true});
page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});page.on('response',r=>{if(r.status()>=400)failed.push(r.url());});
async function check(id,fn){await fn();passed++;console.log(id+': PASS');}
async function geometry(){return page.evaluate(()=>{const frame=document.querySelector('.western-map-viewport').getBoundingClientRect(),map=document.querySelector('.map-board').getBoundingClientRect();return {frame:{width:frame.width,height:frame.height},map:{width:map.width,height:map.height},visible:[...document.querySelectorAll('.western-node')].filter(n=>{const r=n.getBoundingClientRect();return r.left>=frame.left-1&&r.right<=frame.right+1&&r.top>=frame.top-1&&r.bottom<=frame.bottom+1;}).length,overflow:document.documentElement.scrollWidth>innerWidth+1};});}
async function saved(){await page.click('#save-button');return page.evaluate(()=>JSON.parse(localStorage.getItem('regional-control-graphics-v1')).world);}
async function selectedVisible(){return page.locator('.western-node.selected').evaluate(n=>{const r=n.getBoundingClientRect(),v=n.closest('.western-map-viewport').getBoundingClientRect();return r.left>=v.left-1&&r.right<=v.right+1&&r.top>=v.top-1&&r.bottom<=v.bottom+1;});}
try{
 await page.goto(url);await page.evaluate(async()=>{const a=await import('/src/regional/index.ts');localStorage.setItem('regional-control-graphics-v1',a.encodeHumanSessionSave(a.createWesternHumanPlaySession(42,'cardora'),[]));});await page.reload();await page.click('#load-button');
 const before=await saved();
 await check('WMAP01_PC_DEFAULT_ALL_49_WITH_PROPORTIONS',async()=>{assert.equal(await page.inputValue('#western-map-zoom'),'fit');const g=await geometry();assert.equal(g.visible,49);assert.ok(Math.abs(g.map.width/g.map.height-915/975)<.005);assert.equal(g.overflow,false);await page.screenshot({path:`${folder}/pc-overview.png`,fullPage:true});});
 await check('WMAP02_OVERVIEW_SELECTION_REVEALS_SOUTH_WITHOUT_COMMAND',async()=>{
  const node=page.locator('.western-node').last(),id=await node.getAttribute('data-territory-id');await node.click();assert.equal(await page.inputValue('#western-map-zoom'),'1');assert.equal(await page.locator('.western-node.selected').getAttribute('data-territory-id'),id);
  assert.ok(await selectedVisible());assert.equal(await saved(),before);await page.screenshot({path:`${folder}/pc-selected-detail.png`,fullPage:true});
 });
 await check('WMAP03_DETAIL_ZOOMS_AND_LIST_PRESERVED',async()=>{for(const scale of ['1','1.5','2']){await page.selectOption('#western-map-zoom',scale);const g=await geometry();assert.ok(Math.abs(g.map.width/g.frame.width-Number(scale))<.02);assert.equal(g.overflow,false);}await page.selectOption('#western-map-zoom','fit');await page.selectOption('#western-territory-select','cardora_sector_02');assert.equal(await page.inputValue('#western-map-zoom'),'1');assert.equal(await saved(),before);});
 await check('WMAP04_MOBILE_FIT_RESIZE_AND_SAVE_LOAD',async()=>{await page.setViewportSize({width:390,height:844});await page.selectOption('#western-map-zoom','fit');let g=await geometry();assert.equal(g.visible,49);assert.equal(g.overflow,false);await page.screenshot({path:`${folder}/mobile-overview.png`,fullPage:true});await page.locator('.western-node').last().focus();await page.locator('.western-node').last().press('Enter');assert.equal(await page.inputValue('#western-map-zoom'),'1');assert.ok(await selectedVisible());assert.equal(await saved(),before);await page.selectOption('#western-map-zoom','fit');await page.setViewportSize({width:1024,height:768});g=await geometry();assert.equal(g.visible,49);assert.equal(g.overflow,false);await page.click('#load-button');assert.equal(await saved(),before);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);});
 await check('WMAP05_NEW_CAMPAIGN_RESETS_OVERVIEW',async()=>{await page.selectOption('#western-map-zoom','2');await page.click('#new-button');await page.selectOption('#faction-select','cardora');await page.click('#start-button');assert.equal(await page.inputValue('#western-map-zoom'),'fit');assert.equal((await geometry()).visible,49);});
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(`Western map overview: ${passed}/5 PASS`);
}finally{fs.writeFileSync(`${folder}/browser-result.json`,JSON.stringify({passed,errors,failed},null,2));await browser.close();ownedServer?.kill();}
