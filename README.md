# Regional Control Strategy

## 화면(UI) 구조 — 2026-10-16 새로 작성

화면은 모두 같은 틀을 쓴다. 위쪽은 **무대**(지도, 전투), 아래쪽은 **지휘창**(왼쪽·가운데·오른쪽 세 칸)이다.

| 바꾸고 싶은 것 | 고칠 곳 |
|---|---|
| 지휘창 높이, 좌우 칸 너비, 색 | `src/ui/style.css` 맨 위 `:root` 변수 (`--panel-h`, `--panel-left-w`, `--panel-right-w`) |
| 틀 자체(상단바·무대·지휘창 배치) | `src/ui/layout.ts` |
| 어떤 상황에 어떤 화면을 보여 줄지 | `src/ui/main.ts`의 `currentFrame` |
| 버튼이 하는 일 | `src/ui/main.ts`의 `ACTIONS` 표 (버튼에는 `data-act`만 붙인다) |
| 각 화면의 내용 | `src/ui/screens/` (setup, strategy, battle, events, common) |
| 지도 그리기·확대·이동, 보기(피아·세력·전선), 전선 화살표, 나라 이름, 전황판 | `src/ui/map.ts` (관계 판정 `stancesOf`, 최근 교전 `recentWar`) |
| 화면 문장, 이름 | `src/ui/text.ts` (`이(가)`, `을(를)` 표기는 자동으로 고쳐진다) |
| 게임 진행(선택, 명령, 전투 순서, 저장) | `src/ui/game.ts` — DOM을 만지지 않는다 |
| 첫 위임 (장군에게 맡기고 보고를 받는 판) | 규칙 `src/delegation/`, 화면 `src/ui/delegation.ts` · `src/ui/screens/delegation.ts`, 기획 `docs/DESIGN.md` |
| 실시간 전투 (시험장·캠페인 야전) | 규칙 `src/arena/`, 캠페인 정산 `src/regional/field-battle.ts`, 화면 `src/ui/arena*.ts` · `src/ui/screens/arena.ts`, 계획과 현재 상태 `docs/BATTLE.md` |
| 국정 (금·식량·세율·민심·개발·보충·용병·잔치·나라 소식) · 외교 (선물·휴전·동맹·조공) | 규칙과 숫자 `src/regional/economy.ts`, 사건 문구 `src/regional/economy-text.ts`, 국정 창 `src/ui/screens/common.ts`, 전장의 안개 `knownTerritories` (`src/ui/text.ts`) |
| 장군에게 맡기기 (숨은 인생·인물 기록·장군 보고) | 규칙 `src/regional/officer-lives.ts` (보고서 작성은 `src/delegation/campaign.ts`의 `writeReport`를 같이 쓴다), 맡기기 버튼 `src/ui/screens/arena.ts`, 보고 창 `src/ui/screens/common.ts` |

새 화면은 `Frame`(`top`, `stage`, `panel.left/center/right`, `overlay`)을 돌려주는 함수 하나로 만든다.
게임 규칙은 `src/regional/`에 있고 UI는 `buildHumanPlayView`가 주는 정보(플레이어가 아는 것)만 쓴다.
예전 UI(`src/graphics/main.ts`와 CSS)와 그것을 문자열·브라우저로 검사하던 스크립트는 지웠다. 원본은 `C:\doc\code\regional-control-strategy`에 남아 있다.

지역제압형 전략 시뮬레이션의 독립 기획/검증 프로젝트.

## 이어서 작업할 때 먼저 읽기

- [최신 전체 완료 게이트](docs/STRATEGY_COMPLETION_GATE_2026_10_11.md) — 현재 완료/미완료 상태와 증거.
- [다른 AI를 위한 프로젝트 안내](docs/AI_PROJECT_START_HERE_2026_10_05.md) — 최신 상태, 규칙, 검증 명령, 안전한 작업 경계.
- [프로젝트 작업물 카탈로그](docs/PROJECT_WORK_CATALOG_2026_10_05.md) — 보고서·로그·미적용 자산·미완료 항목 위치.
- [전략시뮬 전체 완료 게이트](docs/STRATEGY_COMPLETION_GATE_2026_10_05.md) — 최신 완료/미완료 증거.

## 게임 실행과 자동 검증

- 실제 그래픽 게임: 프로젝트 루트에서 `PLAY_GRAPHICS.cmd`를 실행한다. 빠른 코드 점검 뒤 그래픽 화면을 연다. 시작 화면에서 **전쟁 시작** → 첫 판에는 도움말이 열린다. 기본 포트 5173에 다른 앱이 있으면 그 앱 화면을 대신 띄우지 않고 오류로 멈춘다.
- 실제 텍스트 플레이: `PLAY_HUMAN.cmd`를 실행한다.
- 자동 테스트만 실행: `RUN_TESTS.cmd`를 실행한다. 게임 세션을 시작하지 않고 Core와 Western 검증을 수행한다.

자동 검증은 로컬 프로세스에서 실행되며 게임 플레이와 별개다. Codex가 검증을 호출해도 테스트 프로세스 자체는 AI 모델을 호출하지 않는다.

## Windows Native 테스트 실행

저장소 루트에서 `RUN_TESTS.cmd`를 실행하면 Core와 Western 전체 검증을 순서대로 실행한다. 범위를 선택하려면 `RUN_TESTS.cmd core`, `RUN_TESTS.cmd western`, `RUN_TESTS.cmd sunken`, `RUN_TESTS.cmd pending`을 사용한다. 기존 `VERIFY_COMBAT_SLICE.cmd`, `VERIFY_SUNKEN_GATES.cmd`, `VERIFY_PENDING_BASELINES.cmd`도 호환 별칭으로 유지한다.

상세 기록은 `artifacts/test-runs/` 아래 실행별 폴더의 `combined.log`와 `summary.json`에 저장된다. 이전 자동화와 플레이 실행기가 쓰는 `artifacts/*-validation.log`는 최신 실행의 편의용 별칭이다. 검증 범위를 바꾸지 않은 채 단계별 실제 종료 코드, 누락된 필수 Gate 표식, 실행 시간을 요약한다.

실제 Windows Native 점검 결과와 알려진 수정 사항은 [Native 테스트 실행기 보고서](docs/NATIVE_TEST_RUNNER_V0_1_REPORT.md)를 참고한다.

## 현재 방향

- 주요 상업 게임 참고축: **《스펙트럴 포스: 아이라 강림》**, **《전국란스》**
- 목표 감각:
  - 여러 세력이 동시에 판도를 바꾸는 세계
  - 이해하기 쉬운 지역/거점 제압
  - 제한된 행동 자원의 투자 판단
  - 이름 있는 지휘관/인물이 세력의 성격과 전쟁 결과에 영향을 줌
  - 플레이어가 개입하지 않아도 다른 세력이 독립적으로 행동
- 기존 텍스트 기반 전략게임과 소스/문서를 섞지 않는다.
- 기존 프로젝트에서는 이미 검증된 상태/시간/지식/권한/저장/결정론 원칙만 선택적으로 참고한다.

## 현재 단계

Core Strategy Engine과 First Graphical Playable의 기술 Gate를 완료했고 **Phase 3 — Human Validation**에 있다. Session 03은 `NOT YET EVALUABLE — ACTION CHOICE BREADTH FAIL`로 닫혔고, 후속 Command Budget 1 A/B는 correctness Gate까지 통과했지만 실제 Human A/B는 사용자 결정으로 보류 중이다. 보류는 Fun PASS를 의미하지 않는다.

2026-10-04 최신 Windows Native 기준 Codex UI overhaul 통합본에서 `pnpm verify:combat-slice` 전체 체인이 끝까지 PASS했다. 최종 근거 로그는 `artifacts/codex-ui-overhaul-20261004/final-gate.log`다.

Gate 0 correctness 3건과 `Strategic World Presence Slice v0.1`에 이어 Session 02의 과도하게 짧은 종료를 근거로 `Campaign Depth Rework v0.1`을 추가 구현했다. 표준전 승리 조건은 두 경쟁국 본거지 장악으로 변경했고, AI objective/승리 압박, 중요 판도 Reaction, 목표 진행 UI, Playtest 기록 프레이밍을 함께 수정했다. 2026-10-03 최신 Windows native `pnpm verify:combat-slice`에서 Graphics 250/250, Strategic Reaction 11/11, Graphics behavior 5/5, Scenario 16/16, Codex native 3/3, Negative Information 13/13 및 production build까지 **전체 PASS**를 확인했다.

그 다음 큰 플레이 가능 묶음으로 `Nine Territory Campaign Block v0.1`을 구현했다. Core 6영지 fixture와 `무너진 균형`은 유지하고, 대표 그래픽 시나리오 《세 깃발의 변경전》만 **9영지 / 세력당 3영지 / 2부대 유지**로 확장했다. 각 세력은 두 국경에 부대 하나씩을 두고 본거지를 비운 채 시작한다. 목적은 부대를 늘리지 않고 영지를 늘려 `어느 국경을 비울지`라는 기회비용을 만드는 것이다. **2026-10-03 최신 Native Runtime 전체 회귀 PASS를 확인했다.**

9영지 Gate 보강으로 시작 시 양 국경 부대의 본거지 재배치 선택과 출발 국경 공백을 `SCENARIO_22` 회귀로 고정했고, 그래픽 세션 기록/`DIAGNOSTIC CAMPAIGN_DEPTH`에는 `공격 영지 수`, `본거지 복귀 횟수`, `내 영지 상실`, `교전한 경쟁 세력 수`를 추가했다. 이는 재미 점수가 아니라 양면전/후방 재배치/실제 판도 손실이 행동으로 발생했는지 확인하기 위한 사실 지표다. 최신 Codex UI overhaul Native에서는 Battle Presentation 88 checks, Graphics Contract 372 checks, Visual Assets 27 files, Graphics Behavior 7/7, Strategic Reaction 11/11, Core Boundary 30/30, Knowledge Provenance 8/8, Battle Observation 6/6, Slice 0~8 135/135, Scenario 24/24, Codex native 3/3, Negative Information 13/13 및 production build가 모두 PASS했다.

또한 `DIAGNOSTIC OPENING_BRANCH`로 왕국이 제국측/연맹측 중 어느 국경을 비우는지 두 opening을 동일 seed에서 각각 실행하고, AI 한 사이클 뒤 영지·전선·부대·공개 전황을 기록하도록 했다. 동일 opening exact replay와 플레이어 배치 보존만 회귀 계약으로 고정하고, 비플레이어 부대/영지/activeFront가 실제로 갈라졌는지는 `externalDivergence=true/false` 진단값으로만 남긴다. 이를 재미 PASS로 해석하지 않는다.

`VERIFY_COMBAT_SLICE.cmd`가 PASS하면 `SCENARIO_22`, `OPENING_BRANCH externalDivergence`, 최신 `CAMPAIGN_DEPTH`를 추린 `artifacts/nine-territory-gate-summary.log`와 함께 Budget 1 A/B 증거를 추린 `artifacts/budget-one-gate-summary.log`도 만든다. Budget 1 요약에는 현재 실행의 Graphics Behavior 통과 수, SCENARIO_23/24, Scenario 24/24, 세 세력의 `DIAGNOSTIC BUDGET_ONE_PACING`이 들어가며 필수 증거가 빠지면 실행기는 실패로 종료한다. 전체 회귀 상세는 `artifacts/test-runs/` 실행별 로그, 각 Human Gate 판단은 축약 로그를 보면 된다.

Session 03 첫 실제 기록은 왕국/Seed 42로 Round 7 패배(연맹 승리), 공격 6회/4개 영지, 정찰 1회, 재배치 0, 철수 0, 내 영지 상실 6회, 두 경쟁 세력 모두와 교전, AI-vs-AI 전투 2회/점령 3회였다. 캠페인 길이와 판도 변화 밀도는 개선됐지만 Human decision evidence에서 실제 선택이 공격/수비로 수렴하고 행동 종류가 전략적으로 경쟁하지 않는다는 문제가 확인됐다. 따라서 Session 03은 `NOT YET EVALUABLE — ACTION CHOICE BREADTH FAIL`로 닫았고, 첫 A/B로 기본전은 유지한 채 세 세력 모두 Command Budget 1을 쓰는 `세 깃발의 변경전 — 지휘력 1 실험`을 별도 시나리오로 추가했다.

`세 깃발의 변경전 — 지휘력 1 실험`은 최신 통합 Native Gate까지 PASS했다. 자동 pacing 진단에서는 세 세력 모두 80 player phases 안에 승자가 나오지 않아 템포 위험이 남아 있다. 실제 Human A/B는 사용자 결정으로 보류하며, 그 결과 없이 Budget 1을 기본 규칙으로 승격하지 않는다.

현재 CLI는 개발자 수동 검증 도구로 유지한다. Human Fun은 이제 그래픽 버전에서 평가하며 아직 재미 PASS는 선언하지 않는다.

Session 03 실제 Human Play는 완료됐으며 `NOT YET EVALUABLE — ACTION CHOICE BREADTH FAIL`로 판정했다. 이는 Human Fun FAIL이 아니라, 공격/수비 외 행동이 실제 전략 대안으로 충분히 경쟁하지 않았다는 평가 가능성 Gate 결과다. 이후 Command Budget 1 실험은 전체 Native Gate까지 PASS했으나 Human A/B는 보류 중이다. 기존 Cautious AI Intel Lifecycle Fix v0.1, Save History Boundary Fix v0.1, Battle Commitment Refresh Guard v0.1, AI Public Defense Awareness v0.1의 PASS 기준선은 유지한다.
첫 그래픽 수직 슬라이스는 기존 core 규칙을 그대로 사용해 6영지 지도, 부대 선택, 지도 직접 명령, 전선/방어/거점 정보, AI 진행, Save/Load, 승패, 3접전 전투 표현을 브라우저에서 직접 조작하도록 연결한다.
현재 대표 표준 캠페인은 이 첫 6영지 proof를 보존한 채 9영지 그래픽 맵으로 확장 완료됐으며, 기술 Gate 기준으로 처음부터 끝까지 플레이 가능한 상태다.
Phase 3에서는 캠페인 종료 시 기존 History만으로 공격/정찰/재배치/철수/반복 정찰/2행동 사용/AI-vs-AI 충돌을 자동 요약하고, `세션 기록 복사`로 Human tester가 수치를 손으로 적지 않도록 한다. 자동 요약은 재미 점수나 PASS/FAIL 판정을 만들지 않는다.

## 공개 프로젝트 조사 문서

- `docs/WESTERN_COMMANDER_PORTRAIT_PRODUCTION_V0_1_REPORT.md` — 서부 30개 역할 초상의 768×768 WebP runtime 연결과 Native/browser 검증.
- `docs/STRATEGY_COMPLETION_GATE_2026_10_11.md` — 현재 완료/미완료 판정. 기술 PASS, Human 전략 평가, Canon 선택을 구분한다.

- `docs/VISUAL_ASSET_INVENTORY_AND_READINESS_V0_1.md` — 현재 runtime 적용 자산 28개/예비 3개와 Codex 보관 도트·인물·배경 시안의 적용 준비도를 분리한 최신 자산 기준선
- `docs/ART_PRODUCTIONIZATION_GATE_V0_1.md` — 저장 시안을 현재 768×768 초상 / 3행×6포즈 병사 atlas / owner-neutral 배경 계약으로 승격할 때의 최소 제작·검증 Gate
- `docs/ART_SOURCE_VISUAL_AUDIT_V0_1.md` — 저장된 병사/6지휘관/서부권 시안을 실제 이미지로 검수해 production source 가치와 첫 승격 우선순위를 판정

- `docs/CANON_STATUS_V0_1.md` — 현재 왕국/제국/연맹, 9영지, 6지휘관, 시나리오를 Prototype으로 고정하고 Candidate/Canon 승격 기준을 정의
- `docs/CANON_MIGRATION_READINESS_AUDIT_V0_1.md` — 표시 이름과 runtime ID 결합도를 감사하고 Canon 전환 시 안전한 교체 순서를 정의
- `docs/FIRST_CANON_CAMPAIGN_PREMISE_CANDIDATES_V0_1.md` — 세계관을 실제 지역제압 목표에 연결하는 첫 Canon 캠페인 후보 3개 비교와 Leading Candidate
- `docs/SUNKEN_THREE_GATES_SMALL_CAMPAIGN_V0_1.md` — Leading Candidate를 9영지/3세력/6지휘관 관계망으로 구체화한 소형 캠페인 설계. 구현 전 3 opening paper simulation 대기
- `docs/SUNKEN_THREE_GATES_PAPER_SIM_V0_1.md` — 중앙 삼각 관문 topology를 종이 시뮬레이션으로 기각하고 Split-Gate Ring을 선택한 근거
- `docs/SUNKEN_THREE_GATES_SMALL_CAMPAIGN_V0_2.md` — 현재 Leading Candidate. 세 관문을 세 국경의 pair로 표현해 기존 두 전선 scarcity와 세계관 의미를 함께 유지
- `docs/SUNKEN_THREE_GATES_SPLIT_RING_PAPER_GATE_V0_1.md` — 현재 병력/전투식을 재사용한 Split-Gate Ring 종이 검증. 순환 압력과 제3세력 연동을 확인했으나 Human Fun PASS로 해석하지 않음
- `docs/SUNKEN_THREE_GATES_REACTION_REUSE_AUDIT_V0_1.md` — Gate 장악과 6인 관계 반응을 기존 public development/StrategicReaction으로 재사용 가능한지 감사. Story Engine·관계 수치·hidden AI 조우 노출 불필요
- `docs/SUNKEN_THREE_GATES_IMPLEMENTATION_SURFACE_AUDIT_V0_1.md` — scenario별 presentation package/resolver 최소 추상화를 실제 구현. 기존 그래픽 caller는 아직 전역 상수를 사용해 UI 변화 없음
- `docs/SUNKEN_THREE_GATES_VICTORY_ALIGNMENT_AUDIT_V0_1.md` — rival Home 정복이 세 관문 전쟁 목적과 어긋남을 감사. Leading victory 후보를 각 세력의 양 인접 Gate 완전 확보로 좁힘
- `docs/SUNKEN_THREE_GATES_VICTORY_PACING_PAPER_GATE_V0_1.md` — 1 CP Gate half에서는 Budget 2 한 phase 즉시승리가 가능함을 구조적으로 기각. 2 CP Gate half를 최소 pacing 보정으로 선택
- `docs/SUNKEN_THREE_GATES_SMALL_CAMPAIGN_V0_3.md` — 현재 leading paper design. Split-Gate Ring + Gate half 2 CP + 양 인접 Gate 완전 장악 승리
- `docs/SUNKEN_THREE_GATES_DECISION_BREADTH_PAPER_AUDIT_V0_1.md` — 2 CP activeFront가 단순 공격 반복으로 수렴하는지 legal command 기준 감사. 구조적 선택 폭은 PASS, Human Fun은 미판정
- `docs/SUNKEN_THREE_GATES_HEADLESS_RUNTIME_PROOF_V0_1.md` — Codex UI와 격리한 Split-Gate headless candidate. 독립 Native 15/15 + lint PASS 후 전체 combat-slice에 정식 편입

침강지 headless 전용 Native Gate는 `VERIFY_SUNKEN_GATES.cmd`로 실행한다. 이 runner는 그래픽을 실행하거나 수정하지 않으며 독립 headless 회귀와 TypeScript lint만 검사한다.

presentation package 공존 회귀는 `pnpm verify:presentation-content`로 실행한다. 기존 3개 HumanScenario의 Three Banners 표시 보존, 침강지 package 격리, 3세력/9영지/6지휘관 coverage, unknown ID fail-closed를 7개 블록으로 검사한다.

새 기준선 묶음은 `RUN_TESTS.cmd pending` 또는 호환 별칭 `VERIFY_PENDING_BASELINES.cmd`로 실행한다. `verify:visual-assets`, `verify:sunken-gates`, `verify:presentation-content`, TypeScript lint를 순서대로 실행하고 현재 테스트 출력의 Visual Assets 파일 수 및 필수 Gate evidence가 확인돼야 PASS한다. 2026-10-10 Native 실행에서 Visual Assets 40개와 Sunken 15/15, Presentation 7/7이 확인됐다. 침강지 headless는 별도로 `verify:combat-slice`에도 포함된다.
- `docs/REFERENCE_SURVEY.md`
- `docs/DISSECTION_01_CAMPAIGN_CORE.md`
- `docs/ATTACK_STRUCTURE_OPTIONS.md`
- `docs/CORE_REUSE_AUDIT.md`
- `docs/AP_ROUND_MODEL_AUDIT.md`
- `docs/MICRO_LORD_AI_INPUT_AUDIT.md`
- `docs/KNOWLEDGE_SCOUTING_AUDIT.md`
- `docs/FACTION_ARBITRATION_OPERATION_AUDIT.md`
- `docs/BATTLE_RESOLUTION_AUDIT.md`
- `docs/VERTICAL_SLICE_V0_1_CONTRACT.md` — 구 정본, 비교용 보존
- `docs/VERTICAL_SLICE_V0_1_CONTRACT_V2.md` — 잠정 초안, 정본 아님
- `docs/REFERENCE_SYNTHESIS_V0_1.md` — 스펙트럴 포스 직접 검증 전 비교 가설
- `docs/MICRO_LORD_SCENARIO_REUSE_BASELINE.md`
- `docs/TERRITORY_LOCATION_MAP_MODEL.md`
- `docs/TERRITORY_CONTROL_POINT_MODEL.md`
- `docs/SENGOKU_RANCE_STRATEGIC_LAYER_TEARDOWN.md`
- `docs/SENGOKU_RANCE_VERIFIED_DESIGN_IMPLICATIONS.md`
- `docs/SENGOKU_RANCE_VALIDATION_MATRIX.md`
- `docs/SENGOKU_RANCE_AIN_REVERSE_ANALYSIS_PHASE1.md` — AIN 함수/전역/전투·전국판 AI 역분석 Phase 1
- `docs/SENGOKU_RANCE_AI_EVENT_ANALYSIS_PHASE2.md` — 전국판 AI/이벤트 책임 경계 및 원본 dump 체크리스트
- `docs/SENGOKU_RANCE_UNCERTAINTY_ANATOMY_PHASE3.md` — 랜덤 순서/조건부 이벤트/우선순위/연속공격을 분리한 불확실성 분석
- `docs/SENGOKU_RANCE_RANDOMNESS_CONFIDENCE_MATRIX_PHASE4.md` — 랜덤/침공/이벤트 요소별 확정도 표
- `docs/RANCE_TO_PROJECT_DECISION_GATE_V0_1.md` — 전국란스 검증 요소별 우리 게임 채택/보류/제외 판정
- `docs/REGIONAL_FORCE_PLACEMENT_HYPOTHESIS.md`
- `docs/REGIONAL_CONTROL_WORKING_BASELINE_V0_1.md` — 현재 우리 프로젝트 작업 기준
- `docs/CONDITIONAL_RANDOMNESS_MODEL_V0_1.md` — AI/이벤트 랜덤성 보조 계약
- `docs/FIRST_SCENARIO_FIXTURE_V0_1.md` — 3세력/6영지 첫 human-play 지도 및 초기 배치
- `docs/PAPER_SIMULATION_V0_1.md` — 구현 전 종이 시뮬레이션과 6영지 ring 교정 근거
- `docs/IMPLEMENTATION_SEQUENCE_V0_1.md` — Slice 0~8 구현/PASS 순서
- `docs/BATTLE_CALIBRATION_MATRIX_V0_1.md` — strength/casualty 후보 수치 실험 및 counterattack 검증
- `docs/RETREAT_OCCUPANCY_STRESS_TEST_V0_1.md` — 2영지/2Force 환경의 후퇴 불가·전멸 문제와 Routed 후보
- `docs/ROUTED_FORCE_CONTRACT_V0_1.md` — 패배 생존 Force의 최소 패주/회복 계약
- `docs/CASUALTY_FAMILY_COMPARISON_V0_1.md` — Routed 전제 손실 모델 비교와 Offense-costly band 후보
- `docs/BATTLE_HEADLESS_ACCEPTANCE_MATRIX_V0_1.md` — Slice 2 전투 공식 구조/수치 자동 합격 매트릭스
- `docs/PRE_IMPLEMENTATION_CONSISTENCY_AUDIT_V0_1.md` — Routed/ActiveFront/Knowledge 구현 직전 계약 일관성 감사
- `docs/PRE_HUMAN_CALIBRATION_GATE_V0_1.md` — Slice 8 전 calibration 기준
- `docs/PRE_HUMAN_CALIBRATION_RESULTS_V0_1.md` — doctrine/initiative/battle grid 진단과 첫 Human 후보
- `docs/HUMAN_PLAYTEST_PROTOCOL_V0_1.md` — 구 CLI Human Fun 절차. 현재는 그래픽 이후 전략 관찰 체크리스트로만 보존
- `docs/HUMAN_PLAY_REFERENCE_SYNTHESIS_V0_1.md` — 전국란스/스펙트럴 포스 공개 플레이 자료에서 Human Play 관찰 포인트만 추린 참고 합성
- `docs/HUMAN_INFORMATION_HIERARCHY_V0_1.md` — 첫 Human Play에서 전략적 불확실성과 UI 혼란을 구분하기 위한 정보 표시 우선순위
- `docs/HUMAN_PLAYTEST_SESSION_TEMPLATE.md` — 첫 수동 세션 기록용 간단 템플릿
- `docs/INITIATIVE_VICTORY_STRUCTURE_AUDIT_V0_1.md` — 4/6 즉시 승리와 cyclic initiative가 만드는 phase 간격/tempo 위험 감사
- `docs/THREE_FACTION_INTERFERENCE_AUDIT_V0_1.md` — 3세력 ring이 실제 제3세력 개입을 만드는지, 독립 1v1 두 개로 퇴화하는지에 대한 구조 감사
- `docs/OPENING_DECISION_AUDIT_V0_1.md` — 현재 Human 후보의 첫 Round 수치와 Vanguard 돌파 뒤 Guard 배치/제3세력 노출 분석
- `docs/CODEX_NATIVE_VALIDATION_REPORT.md` — 실제 Windows 프로젝트에서 Slice 0~8/Calibration/Smoke를 실행한 native 검증 정본
- `docs/CODEX_SMOKE_INTERPRETATION_V0_1.md` — 9개 scripted smoke 결과를 Human Fun 관점의 위험 신호로 해석한 문서
- `docs/ACTION_ECONOMY_REDUNDANCY_AUDIT_V0_1.md` — 2 Force + Budget 2가 실제 faction-level 행동 제약인지, Force별 1회 루틴인지에 대한 구조 감사
- `docs/CASUALTY_ROUTED_COMEBACK_AUDIT_V0_1.md` — 영구 casualty와 Routed가 실제 역전 구조인지, 단순 병력 용해/죽음 지연인지에 대한 감사
- `docs/HUMAN_AI_DECISION_PARITY_AUDIT_V0_1.md` — Human/AI의 정보 공정성과 AI의 전역 전략 해석 부족이 첫 플레이에서 납득 가능한지에 대한 감사
- `docs/FACTION_IDENTITY_AUDIT_V0_1.md` — calibration 대칭화 이후 세력 개성이 얼마나 남았는지와 Human Fun PASS 후 저부채 차별화 순서 감사
- `docs/SCOUT_INFORMATION_VALUE_AUDIT_V0_1.md` — 실질 정찰과 freshness-only 반복을 분리하고 empty Territory observation gap / cyclic freshness 위험을 분석한 감사
- `docs/CONTROL_POINT_COMMITMENT_AUDIT_V0_1.md` — 2CP Home이 실제 전선 commitment인지 double-click인지, voluntary retreat 부재와 표시 위험을 분석한 감사
- `docs/NEGATIVE_INFORMATION_NATIVE_REGRESSION_REPORT_V0_1.md` — empty Territory 관측 보존을 위한 최소 TerritoryObservation 계약, native red/green 회귀, Save 호환 및 CLI 표시 검증
- `docs/HUMAN_PLAY_DECISION_MATRIX_V0_1.md` — 실제 Human 세션에서 증상별 원인/최소 A-B/금지 대응을 빠르게 결정하기 위한 통합 판정표
- `docs/HUMAN_CLI_PRESENTATION_V0_2.md` — 행동순서/전선/다음 거점/아군 배치/적 정보/legal 명령을 실제 플레이 우선순위로 재구성한 CLI 표현 구현
- `docs/PHASE_2_GRAPHICS_ENTRY_DECISION_V0_1.md` — Core Strategy Engine에서 First Graphical Playable로 이동한 Gate 판정
- `docs/FIRST_GRAPHICAL_PLAYABLE_V0_1.md` — 첫 클릭형 6영지 그래픽 수직 슬라이스 범위와 규칙 소유권
- `docs/PHASE_3_HUMAN_FUN_ENTRY_DECISION_V0_1.md` — 최신 그래픽 Runtime Gate PASS 후 Human Fun Validation 진입 판정과 첫 재미 가설
- `docs/PHASE_3_SESSION_01_BASELINE.md` — 첫 Human Fun 기준 세션. 세 깃발의 변경전 / 왕국 / seed 42, 사전 가설 노출 없이 자연 플레이
- `docs/PHASE_3_SESSION_01_DECISION_MATRIX.md` — 첫 세션 결과가 들어왔을 때 SCOUT/행동경제/3세력/오프닝/전투 체감 중 하나만 선택해 최소 A/B로 연결하는 판정표
- `docs/PRE_HUMAN_STRATEGY_DIVERGENCE_AUDIT_V0_1.md` — seed 42/77/5150의 scripted 정책 3종을 비교해 선택 차이가 실제 판도 차이로 이어지는지 확인한 사전 구조 감사
- `docs/PRE_HUMAN_TACTICAL_DIVERGENCE_AUDIT_V0_1.md` — 초기 6개 공격 matchup의 3 grand strategy × 27 tactic path를 열거해 전술이 Core 결과를 바꾸는지, universal dominant tactic이 있는지 확인한 사전 전투 감사
- `docs/PHASE_3_HUMAN_EVIDENCE_FREEZE.md` — 자동 검증 종료선. Session 01 Human evidence 전까지 gameplay 변경을 금지하고, 결과 수신 후 단일 최소 A/B만 선택하는 최종 동결 규칙
- `docs/PHASE_3_SESSION_01_RESULT.md` — 첫 Human 세션 실제 기록과 사용자 피드백. UI/정보 문제 3건을 즉시 FIX 대상으로 판정하고 밸런스 변경은 보류
- `docs/STRATEGIC_WORLD_PRESENCE_SLICE_V0_1.md` — 판도 변화가 세력·지휘관 반응으로 이어지게 만드는 다음 뼈대 Slice. Story Engine 없이 기존 HumanPublicDevelopment를 presentation-only reaction으로 연결
- `docs/CAMPAIGN_DEPTH_REWORK_V0_1.md` — Round 3 조기 종료 이후 시나리오별 승리 조건/AI 목표/Reaction/목표 UI를 재구성한 캠페인 깊이 묶음
- `docs/MEANINGFUL_PLAYTEST_GATE_V0_1.md` — 재미를 묻기 전에 캠페인이 평가 가능한 전략 상황을 누적하는지 보는 Gate
- `docs/NINE_TERRITORY_CAMPAIGN_BLOCK_V0_1.md` — 대표 표준전을 9영지·2부대로 확장해 국경 방어 공백의 기회비용을 검증하는 현재 묶음

Human Play CLI v0.2 제작 반영:

- 번호 입력으로 legal command 실행
- cyclic initiative의 `END 후 다음 내 차례 전` AI phase 미리보기
- 판도/activeFront/다음 ControlPoint/아군 ready 공백 표시
- 적 마지막 보고 + 최근 empty Territory 관측 유지 표시
- `status` / `map` / `intel` / `log` / `help` 분리
- 시나리오 크기에 맞는 6/9영지 ring ASCII 판도
- CLI `save` / `load`
- 명령 직후 전체 status 반복 제거
- 승리 즉시 캠페인 종료 요약
- Kingdom / Empire / League 플레이 세력 선택 및 첫 Human turn 이전 AI 공개 변화 브리핑
- activeFront attacker의 유료 자발적 `WITHDRAW` — Budget 1 + 행동 1회, 원래 entry Territory로만 철수
- 세력별 시작 브리핑과 presentation-only 지휘관 이름 (`brief` 명령)
- 영지 역할/지리/거점/보유 정보 상세 `inspect TERRITORY_ID`
- 전선 진전/점령의 장소별 전황 문구
- first breakthrough / capture / WITHDRAW의 지휘관 한 줄 반응
- 자기 Force 패주/재편/전멸의 지휘관 반응
- `BORDER_INTEL` / `FRONT_OPPORTUNITY`의 player-facing 이름
- 3/6, Home breach/loss, 양면 침공, 마지막 영지 one-shot campaign moments
- 첫 6영지 시나리오 후보 표시명 **《세 깃발의 변경전》**
- 두 번째 authored scenario **《무너진 균형》** — Round 3, Kingdom 3 / Empire 1 / League 2 + 왕도령 League depth1 activeFront 중반 시작
- 자기 전투 병력 변화를 `전 → 후 / 손실 / 손실률`로 표시
- 캠페인 종료 시 공개 이력 기반 전쟁 기록과 첫/마지막 주요 점령 요약

실행 예:

    PLAY_GRAPHICS.cmd
    pnpm dev:graphics
    pnpm build:graphics
    pnpm verify:graphics

개발자 검증용 CLI:

    PLAY_HUMAN.cmd
    pnpm play:human
    pnpm play:human 42 kingdom
    pnpm play:human 42 empire
    pnpm play:human 42 league
    pnpm play:human 42 kingdom broken
    pnpm play:human 42 empire broken
    pnpm play:human 42 league broken
    pnpm preview:content
    pnpm verify:scenarios

Windows에서는 프로젝트 루트의 `PLAY_GRAPHICS.cmd`를 더블클릭해 첫 그래픽 프로토타입을 실행한다.
Vite가 아직 설치되지 않았으면 실행기가 `pnpm install`을 먼저 호출하고, 로컬 서버와 브라우저를 연다.

`PLAY_HUMAN.cmd` / `pnpm play:human`은 엔진 상태를 직접 확인하기 위한 개발용 CLI이며 Human Fun Test용 인터페이스가 아니다.

faction 인자를 생략하면 실행 후 1/2/3 선택 화면이 열린다.
faction과 scenario를 모두 생략하면 먼저 시나리오 1/2를 고른 뒤 faction을 선택한다.
`pnpm play 42 kingdom`은 기존 호환을 위해 항상 기본 《세 깃발의 변경전》을 사용한다.

전선 철수는 legal 목록에서 번호로 선택하거나 직접:

    withdraw FORCE_ID TERRITORY_ID

로 실행할 수 있다.

상세: `docs/WITHDRAW_ACTION_V0_1.md`

세력 표현 상세: `docs/FACTION_PRESENTATION_V0_1.md`

캠페인 콘텐츠 foundation: `docs/CAMPAIGN_CONTENT_FOUNDATION_V0_1.md`

이번 제작 묶음 요약: `docs/HUMAN_PLAY_PRODUCTION_V0_2_REPORT.md`

121/121 기준선 이후 콘텐츠 제작 묶음: `docs/HUMAN_PLAY_CONTENT_V0_3_REPORT.md`

최신 gameplay 변경: `docs/GAMEPLAY_V0_4_VICTORY_RACE_REPORT.md`

최신 source gameplay 변경: `docs/GAMEPLAY_V0_5_AI_WITHDRAW_REPORT.md`

authored scenario 확장: `docs/HUMAN_SCENARIOS_V0_1.md`

activeFront defender commitment: `docs/ACTIVE_FRONT_DEFENDER_COMMITMENT_V0_1.md`

Scenario + defender commitment 제작 묶음: `docs/GAMEPLAY_V0_6_BROKEN_BALANCE_REPORT.md`

> **최신 native 기준:**
> lint PASS, Slice 0~8 128/128 PASS, Slice 4 19/19, Slice 5 9/9, Slice 8 14/14,
> 기존 추가 regression 3/3 + negative-information 13/13 PASS.
>
> Content v0.3의 `human-content.ts`, `inspect`, 장소별 전황, 지휘관 반응,
> one-shot moment/`seenMomentIds`, casualty presentation과 Gameplay v0.4의
> AI victory-race pressure까지 Windows native 확인 완료.

Gameplay v0.5의 AI WITHDRAW까지 Windows native 확인 완료.
CURRENT doctrine HOLD 또는 RECENT severe disadvantage에서만 own activeFront를 철수하며,
activeFront attacker의 일반 REDEPLOY 후보도 차단한다.

그 뒤 두 번째 authored scenario 《무너진 균형》과 scenario selection/save metadata를 제작했다.
새 mechanic은 없으며 왕도령에 League depth1 activeFront를 가진 중반 상태다.
`verify:scenarios` source상 10 case가 추가되어 있다. 이 scenario 제작분은 native 재실행 전이다.

이 시나리오 제작 중 activeFront defender가 전선을 무시하고 외부 ATTACK/REDEPLOY할 수 있는 구조 누수를 발견해
defender commitment 규칙을 추가했다. source상 Slice 0~8 예상 총합은 132 case다.

전투 수치/SCOUT 비용/initiative는 변경하지 않았다.
AI에는 v0.4 victory-race priority rule만 최소 추가했다.
v0.5에서는 기존 WITHDRAW transition을 AI가 제한적으로 사용하도록 연결했다.

2026-10-01 Gameplay v0.5 native validation:

    TypeScript lint PASS
    Slice 0~8 = 128/128 PASS
    Slice 4 = 19/19 PASS
    Slice 5 = 9/9 PASS
    추가 regression = 3/3 + 13/13 PASS
    seeded AI WITHDRAW proposal/execution exact repeat PASS
    own/public activeFront 정보 경계 PASS

상세는 `docs/AI_WITHDRAW_V0_5_NATIVE_VALIDATION.md`를 따른다.
- `docs/SPECTRAL_FORCE_STRATEGIC_LAYER_TEARDOWN.md` — 공개자료 참고 메모, 직접 해체 아님

현재 구현 확정 정본은 **아직 확정하지 않는다**.
다만 현재 우리 프로젝트의 첫 재미 검증 작업 기준은 `docs/REGIONAL_CONTROL_WORKING_BASELINE_V0_1.md`다.
직접 검증된 참고작 자료는 현재 전국란스뿐이다.
`docs/VERTICAL_SLICE_V0_1_CONTRACT_V2.md`는 스펙트럴 포스 직접 자료 검증 전까지 잠정 초안으로만 본다.

## 현재 코드 상태

Slice 0 최소 코어가 `src/regional`에 작성되어 있다.

    RegionalWorldState
    6 Territory ring fixture
    Force / Commander
    ActiveFront.attackerForceId
    ready / routed
    validator
    canonical Save / Restore

검증 스크립트:

    pnpm verify:slice0
    pnpm verify:slice1
    pnpm verify:slice2
    pnpm verify:slice3
    pnpm verify:slice4
    pnpm verify:slice5
    pnpm verify:slice6
    pnpm verify:slice7
    pnpm verify:slice8

Pre-Human calibration:

    pnpm calibrate:pre-human

첫 Human Play CLI:

    pnpm play:human

2026-10-01 초기 Codex native validation 결과:

    TypeScript PASS
    Slice 0~8 = 119/119 PASS
    추가 native regression = 3/3 PASS
    Pre-Human calibration PASS
    scripted smoke 9/9 exact replay PASS
    crash / 비정상 dead-end / 확인된 hidden-information leak 없음

2026-10-01 Negative Information 보강 후:

    Slice 0~8 = 119/119 PASS
    기존 추가 regression = 3/3 PASS
    신규 negative-information regression = 13/13 PASS
    smoke 9/9 exact replay PASS
    최근 empty Territory 관측 Save/Restore PASS
    확인된 hidden-information leak 없음

Native 검증 중 발견된 구현 버그 3건은 설계/상수 변경 없이 최소 수정했다.
상세는 `docs/CODEX_NATIVE_VALIDATION_REPORT.md`를 따른다.

2026-10-01 Content v0.3 + Victory-Race v0.4 native validation:

    TypeScript lint PASS
    Slice 0~8 = 124/124 PASS
    Slice 4 = 15/15 PASS
    Slice 5 = 9/9 PASS
    추가 regression = 3/3 + 13/13 PASS
    Kingdom CLI content smoke PASS
    seenMomentIds save/load + legacy/raw save compatibility PASS
    near_winner_pressure / own_win_pressure 실제 proposal 확인
    cautious overmatch HOLD 유지

상세는 `docs/CONTENT_V0_3_VICTORY_RACE_V0_4_NATIVE_VALIDATION.md`를 따른다.

Slice 8 CLI도 Native PTY smoke 실행을 완료했다.
다만 실제 15~30분 Human Fun PASS는 아직 pending이다.
세부 상태는 `docs/SLICE0_IMPLEMENTATION_REPORT.md`부터 `docs/SLICE8_IMPLEMENTATION_REPORT.md`까지를 따른다.
기존 Micro Lord에서는 설정/시나리오 구조보다 검증된 엔진 원칙과 회귀 테스트 아이디어를 재사용한다.
기존 소지명은 필요하면 Territory 내부 ControlPoint 이름으로만 재활용한다.

외부 저장소의 소스는 현재 프로젝트에 복사하지 않는다. 라이선스 오염과 성급한 구조 종속을 피하기 위해,
우선 저장소 URL/라이선스/참고 파일 경로와 해체 분석만 기록한다.


기존 텍스트 기반 전략게임의 소스 역시 통째로 의존하거나 공유 라이브러리화하지 않는다.
이미 검증된 계약과 테스트 아이디어를 먼저 추출한 뒤, 이 프로젝트의 작은 상태 모델로 다시 작성한다.
