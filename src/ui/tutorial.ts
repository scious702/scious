// Interactive 5-Step NPC Commander Guided Tutorial for the campaign strategy screen.
// Renders a compact, non-blocking floating NPC dialogue card with real commander portraits
// so new players learn the map, domestic economy, partial frontlines, and 3-way combat naturally.
import { factionTraitOf, ownedTerritories } from '../regional/index.ts';
import { portrait } from './art.ts';
import type { Game } from './game.ts';
import { commanderName, esc, factionName } from './text.ts';

export const TUTORIAL_STORAGE_KEY = 'gp2-tutorial-v2-done';

export interface TutorialStep {
  title: string;
  speakerRole: string;
  useGuard?: boolean;
  line: string;
  tip: string;
  nextLabel: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: '01. 내부 반란 진압 완료 · 서부 개전',
    speakerRole: '선봉장',
    line: '내부 반란을 멋지게 평정했습니다! 초반 3라운드 동안은 이웃 세력이 먼저 쳐들어오지 않으니, 그동안 국력을 다지고 전황을 살피십시오.',
    tip: '상단에서 현재 계절(봄·여름·가을·겨울)과 금·식량·명령력을 확인할 수 있습니다. 봄에는 영지 투자 비용이 15% 할인됩니다.',
    nextLabel: '내정과 점령지 통치',
  },
  {
    title: '02. 영지 내정과 점령지 반란 관리',
    speakerRole: '수비장',
    useGuard: true,
    line: '지도의 아군 영지나 부대 카드를 눌러 보십시오. 특히 새로 점령한 땅은 방치하면 매 라운드 민심이 +10씩 치솟아 반란이 터집니다!',
    tip: '점령지는 부대 주둔 · 잔치 · 식량 구호로 민심을 25 이하로 낮추면 통치가 완전히 안정됩니다. 반란이 터지면 직접 토벌하거나 회유해야 합니다.',
    nextLabel: '진격과 전선 보기',
  },
  {
    title: '03. 정찰 · 첩보 공작 · 부분 점령',
    speakerRole: '선봉장',
    line: '무작정 들이받기보다 먼저 정찰이나 접경 첩보 공작(방어 -12%)으로 적을 흔든 뒤, 두 부대로 협공(+12%)하면 압도적으로 유리합니다.',
    tip: '적 영지 거점을 절반(1/2) 돌파하면 지도 위에서 그 땅의 절반이 아군 색과 전선으로 넘어오며, 다음 공세로 완전히 점령할 수 있습니다.',
    nextLabel: '야전 상성 복습',
  },
  {
    title: '04. 야전 3각 상성과 지휘 기세',
    speakerRole: '선봉장',
    line: '방금 반란 진압에서 익힌 대로 지휘 기세(0~100)를 보며 상성을 받아치는 것이 핵심입니다. 필요하면 모의 반란 진압을 다시 연습할 수 있습니다.',
    tip: '🛡 보병(방패벽) > 🐎 기병(돌격 격퇴) > 🏹 궁병(후열 유린) > 🛡 보병(관통 사격). 결단 시 전선 유지로 기세 +14를 아낄 수 있습니다.',
    nextLabel: '궁정 사건과 승리',
  },
  {
    title: '05. 궁정 사건 · 외교 · 승리 목표',
    speakerRole: '수비장',
    useGuard: true,
    line: '2라운드마다 장수·사신·상단·대마궁 탐사대가 찾아와 선택을 청합니다. 포로 등용과 동맹·휴전까지 활용해 서부의 패자가 되십시오!',
    tip: '패권(영지 25곳), 번영, 맹주, 연대기 최고 점수 중 하나를 달성하면 승리합니다. 상단 ? 버튼에서 언제든 다시 볼 수 있습니다.',
    nextLabel: '출진 시작!',
  },
];

export const isTutorialDone = (): boolean => {
  try { return localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1'; } catch { return false; }
};

export const markTutorialDone = (): void => {
  try { localStorage.setItem(TUTORIAL_STORAGE_KEY, '1'); } catch { /* ignore */ }
};

/** Renders the floating NPC guided tutorial card on the strategy map when active. */
export const tutorialOverlayHtml = (game: Game): string => {
  if (game.tutorialStep === null || !game.session) return '';
  if (game.modal) return ''; // Don't stack over modals (like Court Event or Statecraft)
  const step = TUTORIAL_STEPS[game.tutorialStep];
  if (!step) return '';

  const view = game.view;
  const me = view.playerFactionId;
  const forces = view.ownForces;
  const vanguard = forces.find(f => f.id.endsWith('_vanguard')) ?? forces[0];
  const guard = forces.find(f => f.id.endsWith('_guard')) ?? vanguard;
  const speakerForce = step.useGuard ? guard : vanguard;
  const speakerId = speakerForce?.commanderId ?? `${me}_vanguard_commander`;
  const speakerName = commanderName(me, speakerId);
  const trait = factionTraitOf(me);
  const landCount = ownedTerritories(game.session.world, me).length;

  const extraLine = game.tutorialStep === 0 && trait
    ? ` 우리 ${factionName(me)}(영지 ${landCount}곳)의 특성 「${trait.name}」(${trait.summary})을(를) 잘 살려 보십시오.`
    : '';

  const total = TUTORIAL_STEPS.length;
  const current = game.tutorialStep + 1;

  return `<aside class="tut-guide" role="region" aria-label="전술 브리핑 튜토리얼">
    <div class="tut-portrait">
      ${portrait(me, speakerId, speakerName, 'sm')}
    </div>
    <div class="tut-body">
      <div class="tut-head">
        <span class="tut-kicker">${esc(step.title)}</span>
        <span class="tut-step-count">${current} / ${total}</span>
      </div>
      <p class="tut-speaker"><b>${esc(speakerName)}</b> · <span>${esc(step.speakerRole)}</span></p>
      <p class="tut-line">“${esc(step.line + extraLine)}”</p>
      <p class="tut-tip">${esc(step.tip)}</p>
      <div class="tut-actions">
        <button class="ghost" data-act="tutorial-skip">건너뛰기</button>
        ${game.tutorialStep > 0 ? '<button class="ghost" data-act="tutorial-prev">이전</button>' : ''}
        ${game.tutorialStep === 3
          ? '<button class="primary" data-act="combat-tutorial-open">⚔ 모의 전투 직접 해보기</button><button class="ghost" data-act="tutorial-next">설명만 넘기기</button>'
          : `<button class="primary" data-act="tutorial-next">${esc(step.nextLabel)}</button>`}
      </div>
    </div>
  </aside>`;
};
