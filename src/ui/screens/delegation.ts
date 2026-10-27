// "첫 위임" screens. Text first: the stage is a sheet of paper (a report, a
// dispatch, a verdict); the panel holds the people and the decision.
import {
  AUTONOMY_DETAIL, AUTONOMY_NAME, MISSIONS, OBJECTIVE_DETAIL, OBJECTIVE_NAME, SOURCE_NAME, currentMission, playerView, reveal,
  type Autonomy, type Mission, type Objective,
} from '../../delegation/campaign.ts';
import type { Dossier } from '../../delegation/people.ts';
import { time } from '../../arena/sim.ts';
import type { Delegation, ReportDepth } from '../delegation.ts';
import type { Frame, Stage } from '../layout.ts';
import { esc, num } from '../text.ts';

const paper = (key: string, html: string): Stage => ({ key, html: `<div class="paper-stage"><article class="paper">${html}</article></div>` });

const KIND_LABEL: Record<Dossier['items'][number]['kind'], string> = {
  record: '기록', reputation: '평판', rumor: '소문', observed: '직접 확인',
};

/** How much to trust a report, in words (never a percentage). */
const RELIABILITY: Record<Mission['source'], string> = {
  rumor: '단순한 소문. 출처가 약하다.',
  courier: '기마 전령의 보고. 대체로 믿을 만하다.',
  scouts: '정찰대가 직접 확인했다.',
  beacon: '봉화 신호. 빠르지만 규모는 대략적이다.',
};

const top = (d: Delegation, step: string): string => {
  const done = d.state.reports.length;
  return `<div class="top-faction"><b>첫 위임</b></div>
    <div class="top-stat"><small>단계</small><b>${step}</b></div>
    <div class="top-stat"><small>임무</small><b>${Math.min(done + (step === '보고함' ? 1 : 0), MISSIONS.length)} / ${MISSIONS.length}</b></div>
    <div class="top-spacer"></div><button class="ghost" data-act="del-close">처음 화면으로</button>`;
};

const generalCards = (d: Delegation): string => playerView(d.state).dossiers.map(g => `
  <button class="roster-item ${d.selected === g.id ? 'selected' : ''} ${g.wounded ? 'routed' : ''}" data-act="del-select" data-id="${g.id}">
    <span class="portrait portrait-sm portrait-unknown">${esc(g.name.slice(0, 1))}</span>
    <span class="roster-copy"><b>${esc(g.name)}</b><small>${esc(g.title)} · ${g.age}세</small></span>
    <span class="roster-num"><small>${g.wounded ? '부상 중' : `기록 ${g.items.length}`}</small></span>
  </button>`).join('');

const dossierHtml = (g: Dossier | undefined): string => {
  if (!g) return '<p class="muted">왼쪽에서 장군을 골라 기록을 읽으세요. 능력은 숫자로 나오지 않습니다. 기록·평판·소문, 그리고 직접 맡겨 본 결과로 판단합니다.</p>';
  const groups = (['observed', 'record', 'reputation', 'rumor'] as const).map(kind => {
    const items = g.items.filter(i => i.kind === kind);
    if (!items.length) return '';
    return `<h3 class="slot-title">${KIND_LABEL[kind]}</h3><ul class="dossier">${items.map(i => `<li class="kind-${kind}">${esc(i.text)}${i.learnedAt ? ` <small>· ${i.learnedAt}번째 임무</small>` : ''}</li>`).join('')}</ul>`;
  }).join('');
  return `<div class="detail-head"><div><h2>${esc(g.name)}</h2><small>${esc(g.title)} · ${g.age}세${g.wounded ? ' · 부상 중' : ''}</small></div></div>${groups}`;
};

// ---- intel: the report arrives, pick someone ----

const intelFrame = (d: Delegation): Frame => {
  const m = currentMission(d.state)!;
  const view = playerView(d.state);
  const g = view.dossiers.find(x => x.id === d.selected);
  const objectives: Objective[] = ['destroy', 'hold', 'delay'];
  const autonomies: Autonomy[] = ['strict', 'limited', 'full'];
  return {
    screen: 'del-intel',
    top: top(d, '보고함'),
    stage: paper(`intel:${m.id}`, `
      <p class="paper-kicker">${esc(SOURCE_NAME[m.source])} · ${m.ageDays}일 전 정보</p>
      <h1>${esc(m.title)}</h1>
      <p class="paper-lead">${esc(m.place)}</p>
      <p>${esc(m.brief)}</p>
      <p class="paper-claim">${esc(m.enemyName)}, 약 ${num(m.claim[0])} ~ ${num(m.claim[1])}(으)로 추정.</p>
      <p class="paper-note">${esc(RELIABILITY[m.source])} 마지막 확인 ${m.ageDays}일 전.</p>
      <p class="paper-note">우리가 보낼 수 있는 병력: ${num(m.ownMen)}. 적과 맞닥뜨리기까지 약 ${m.daysToContact}일.</p>`),
    panel: {
      left: `<h3 class="slot-title">맡길 사람</h3><div class="roster">${generalCards(d)}</div>`,
      center: dossierHtml(g),
      right: `<h3 class="slot-title">작전 목표</h3>
        <div class="choice-row">${objectives.map(o => `<button class="${d.objective === o ? 'selected' : ''}" data-act="del-objective" data-id="${o}" title="${esc(OBJECTIVE_DETAIL[o])}">${OBJECTIVE_NAME[o]}</button>`).join('')}</div>
        <p class="muted">${esc(OBJECTIVE_DETAIL[d.objective])}</p>
        <h3 class="slot-title">자율권</h3>
        <div class="choice-row">${autonomies.map(a => `<button class="${d.autonomy === a ? 'selected' : ''}" data-act="del-autonomy" data-id="${a}">${AUTONOMY_NAME[a]}</button>`).join('')}</div>
        <p class="muted">${esc(AUTONOMY_DETAIL[d.autonomy])}</p>
        <div class="orders">
          <button class="primary big" data-act="del-assign" ${d.canAssign ? '' : 'disabled'}>${g && !g.wounded ? `${esc(g.name)}에게 맡긴다` : '장군을 고르세요'}</button>
          <button data-act="del-direct" ${d.canAssign ? '' : 'disabled'}>함께 출전해 직접 지휘한다</button>
        </div>`,
    },
  };
};

// ---- wait: days pass ----

const waitFrame = (d: Delegation): Frame => {
  const r = d.report!;
  const m = MISSIONS.find(x => x.id === r.missionId)!;
  const g = d.state.generals.find(x => x.id === r.generalId)!;
  return {
    screen: 'del-wait',
    top: top(d, '기다림'),
    stage: paper(`wait:${m.id}`, `
      <p class="paper-kicker">${m.daysToContact + 1}일 뒤</p>
      <h1>전령이 도착했다</h1>
      <p>${esc(g.name)}에게 ${esc(OBJECTIVE_NAME[r.objective])} 임무를 맡기고 ${esc(AUTONOMY_NAME[r.autonomy])}을(를) 주었다. 그 뒤로 소식이 없었다.</p>
      <p>${m.daysToContact}일째 되던 날 ${esc(m.place)}에서 두 군대가 맞닥뜨렸다고 한다. 땀에 젖은 전령이 봉인된 보고서를 내민다.</p>`),
    panel: {
      center: `<p>무슨 일이 있었는지는 보고서를 열어야 알 수 있다.</p>`,
      right: `<div class="orders"><button class="primary big" data-act="del-read">보고서를 연다</button></div>`,
    },
  };
};

// ---- report: read as deep as you like ----

const depthHtml = (d: Delegation, depth: ReportDepth): string => {
  const r = d.report!;
  const g = d.state.generals.find(x => x.id === r.generalId)!;
  if (depth === 'summary') {
    return `<h2>${esc(r.summary)}</h2><p class="muted">전투 ${Math.floor(r.seconds / 60)}분 ${r.seconds % 60}초 · ${esc(g.name)} · ${esc(AUTONOMY_NAME[r.autonomy])}${r.direct ? ' · 직접 지휘' : ''}</p>`;
  }
  if (depth === 'official') return `<h2>공식 보고</h2>${r.official.map(l => `<p>${esc(l)}</p>`).join('')}`;
  if (depth === 'witness') return `<h2>증언</h2>${r.testimonies.map(t => `<p><b>${esc(t.who)}</b> — "${esc(t.text)}"</p>`).join('')}`;
  const log = (d.battle?.log ?? []).filter(l => l.tick > 0);
  return `<h2>상세 기록</h2><p class="muted">현장에서 아군이 보고 겪은 것들. 적이 무엇을 노렸는지는 끝내 알 수 없는 것도 있다.</p>
    <ol class="battle-log">${log.map(l => `<li class="${l.tone ?? ''}"><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('')}</ol>`;
};

const reportFrame = (d: Delegation): Frame => {
  const r = d.report!;
  const m = MISSIONS.find(x => x.id === r.missionId)!;
  const depths: [ReportDepth, string][] = [['summary', '요약'], ['official', '공식 보고'], ['witness', '증언'], ['log', '상세 기록']];
  const g = playerView(d.state).dossiers.find(x => x.id === r.generalId);
  return {
    screen: 'del-report',
    top: top(d, '보고서'),
    stage: paper(`report:${m.id}:${d.depth}`, `<p class="paper-kicker">${esc(m.title)} · 보고서</p>${depthHtml(d, d.depth)}`),
    panel: {
      left: `<h3 class="slot-title">더 읽기</h3><div class="orders">${depths.map(([k, label]) => `<button class="${d.depth === k ? 'selected' : ''}" data-act="del-depth" data-id="${k}">${label}</button>`).join('')}</div>`,
      center: `<h3 class="slot-title">${esc(g?.name ?? '')}에 대해 새로 알게 된 것</h3><ul class="dossier">${r.observed.map(o => `<li class="kind-observed">${esc(o)}</li>`).join('')}</ul>
        ${r.wounded ? `<p class="bad-text">${esc(g?.name ?? '')}이(가) 다쳤다. 다음 임무에는 나서지 못한다.</p>` : ''}
        <p class="muted">공식 보고와 증언이 다르다면, 누구의 말을 믿을지는 당신이 정한다.</p>`,
      right: `<div class="orders"><button class="primary big" data-act="del-next">${d.state.next >= MISSIONS.length ? '그들은 어떤 사람이었나' : '다음 보고로'}</button></div>`,
    },
  };
};

// ---- end: who they really were ----

const endFrame = (d: Delegation): Frame => {
  const truths = reveal(d.state);
  const view = playerView(d.state);
  const met = d.state.reports.filter(r => r.objectiveMet).length;
  return {
    screen: 'del-end',
    top: top(d, '회고'),
    stage: paper('end', `<p class="paper-kicker">네 번의 임무가 끝났다</p><h1>그들은 어떤 사람이었나</h1>
      <p>임무 ${met} / ${MISSIONS.length} 달성. 아래는 당신이 끝내 직접 알 수 없었던 그들의 실제 모습이다.</p>
      ${truths.map(t => `<section class="reveal"><h2>${esc(t.name)}</h2>${t.lines.map(l => `<p>${esc(l)}</p>`).join('')}
        ${t.rumors.length ? `<p class="muted">소문 — ${t.rumors.map(r => `"${esc(r.text)}" ${r.true ? '(사실이었다)' : '(사실이 아니었다)'}`).join(' ')}</p>` : ''}</section>`).join('')}`),
    panel: {
      left: `<h3 class="slot-title">당신이 맡긴 일</h3><ol class="battle-log">${d.state.reports.map(r => `<li>${esc(view.dossiers.find(g => g.id === r.generalId)?.name ?? '')} — ${esc(r.summary)}</li>`).join('')}</ol>`,
      center: `<p>"이 장군은 내가 생각했던 사람이 아닌데?" — 그런 순간이 있었다면 이 판은 제 몫을 한 것이다.</p><p class="muted">다시 시작하면 같은 세 사람이 다른 인생을 산 채로 나온다.</p>`,
      right: `<div class="orders"><button class="primary big" data-act="del-restart">새 인생으로 다시</button><button data-act="del-close">처음 화면으로</button></div>`,
    },
  };
};

export const delegationFrame = (d: Delegation): Frame =>
  d.screen === 'end' ? endFrame(d)
    : d.screen === 'report' && d.report ? reportFrame(d)
      : d.screen === 'wait' && d.report ? waitFrame(d)
        : intelFrame(d);
