import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const root='artifacts/seed-search';
const d=JSON.parse(readFileSync(`${root}/search-results.json`,'utf8'));
const profile=(g:any)=>JSON.stringify(g.policies.map((r:any)=>[r.policy,r.playedRounds,r.captures,r.reversals,r.finalCounts]));
const p=(g:any,name:string)=>g.policies.find((r:any)=>r.policy===name);
const specs=[
 {primary:'B/A/C',reason:'정찰의 같은-phase 공격 활용과 점령/반전 병행',match:(g:any)=>p(g,'breakthrough').playedRounds===4&&p(g,'intel').captures===2&&p(g,'intel').reversals===2&&p(g,'rear').captures===2},
 {primary:'G',reason:'8개 player Round에 걸친 반복 전선 반전',match:(g:any)=>p(g,'intel').captures===1&&p(g,'intel').reversals===4&&p(g,'breakthrough').playedRounds===4},
 {primary:'F/E',reason:'플레이어를 포함한 3:3 경쟁과 END 사이의 복수 점령',match:(g:any)=>g.best.F?.details.counts.kingdom===3&&p(g,'breakthrough').captures===5&&p(g,'breakthrough').reversals===1&&p(g,'intel').captures===1&&p(g,'intel').reversals===2},
 {primary:'D/A',reason:'소모된 부대의 지속 행동과 세 세력 잔존',match:(g:any)=>p(g,'breakthrough').captures===4&&p(g,'breakthrough').reversals===1&&Object.values(p(g,'breakthrough').finalCounts).every((n:any)=>n>0)},
 {primary:'B 비교군',reason:'정보 우선 경로와 공격 우선 경로의 판도 차이',match:(g:any)=>p(g,'intel').captures===0&&p(g,'intel').reversals===4&&g.best.F?.details.counts.kingdom===3},
];
const baseline=d.grouped.find((g:any)=>g.seed===42);const selected=specs.map(spec=>{const eligible=d.grouped.filter((g:any)=>g.seed!==42&&spec.match(g)).sort((a:any,b:any)=>a.seed-b.seed);assert.ok(eligible.length);const chosen=eligible[0];return {seed:chosen.seed,primary:spec.primary,reason:spec.reason,signature:chosen.signature,coarseProfile:profile(chosen),matchingCandidates:eligible.length,normalizedDuplicates:d.grouped.filter((g:any)=>g.seed!==chosen.seed&&g.signature===chosen.signature).map((g:any)=>g.seed),coarseDuplicates:d.grouped.filter((g:any)=>g.seed!==chosen.seed&&profile(g)===profile(chosen)).map((g:any)=>g.seed),policies:chosen.policies};});
assert.equal(new Set(selected.map((s:any)=>s.seed)).size,5);assert.equal(new Set([baseline.signature,...selected.map((s:any)=>s.signature)]).size,6);assert.equal(new Set([profile(baseline),...selected.map((s:any)=>s.coarseProfile)]).size,6);
const summary={seeds:d.seeds,sessions:d.sessions,elapsedSeconds:d.elapsedSeconds,errors:d.errors,uniqueSignatures:d.uniqueSignatures,coarseProfiles:new Set(d.grouped.map(profile)).size,categoryCounts:d.categoryCounts,baseline:42,quickSet:[42,selected[0].seed,selected[2].seed],fullSet:[42,...selected.map((s:any)=>s.seed)],selected};writeFileSync(`${root}/selection.json`,JSON.stringify(summary,null,2));console.log(JSON.stringify({...summary,selected:selected.map(({seed,primary,normalizedDuplicates,coarseDuplicates,matchingCandidates}:any)=>({seed,primary,matchingCandidates,normalizedDuplicates:normalizedDuplicates.slice(0,6),coarseDuplicates:coarseDuplicates.slice(0,6)}))}));

