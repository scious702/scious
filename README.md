# 대륙 군상극 (Regional Control Strategy)

결정론적 지역제압형 전략 시뮬레이션 + 3병종 유지력 SD 실시간 야전 프로젝트입니다.

## 실행 방법
- **그래픽 실행**: 프로젝트 루트에서 `PLAY_GRAPHICS.cmd` 실행 (또는 `pnpm dev:graphics`)
- **프로덕션 빌드**: `pnpm build:graphics`
- **타입 검사**: `pnpm lint`
- **핵심 검증**:
  - `pnpm verify:arena` — 실시간 전투 결정론 검증 (11/11)
  - `pnpm verify:economy` — 경제·내정·외교 검증 (19/19)
  - `pnpm verify:field-battle` — 캠페인 야전 정산 검증 (12/12)
  - `pnpm verify:officers` — 인물 숨은 성향·전선 사령관 위임 검증

## 주요 기능 구성

| 영역 | 설명 | 주요 파일 |
|---|---|---|
| **서부 전역 시뮬레이션** | 15개국·28영지·전장의 안개·전선 돌파·승리 조건(정복/번영/패권/연대기) | `src/regional/human-play.ts`, `src/regional/western-campaign.ts` |
| **3병종 유지력 SD 야전** | 보병(유지·방패벽)·궁병(화살 소진 시 이탈)·기병(막히면 패퇴) 선제/대응 투입 전투 + SD 도트·컷인 연출 | `src/arena/grand-battle.ts`, `src/ui/grand-stage.ts`, `src/ui/grand-controller.ts`, `src/ui/screens/grand.ts` |
| **정찰 ↔ 사전조사 연동** | 전략 맵 `정찰` 완료 시 전투에서 적 장군 성향 공개 및 참모 조언 정확도 상승 | `src/ui/screens/battle.ts`, `src/arena/grand-battle.ts` |
| **경제 · 내정 · 식량 활용** | 금(개발·용병·선물·휴전·조공)과 식량(군량 유지·민심 구호·부대 특식 +10%·잉여 판매) 분리 운영 | `src/regional/economy.ts`, `src/ui/screens/common.ts`, `src/ui/screens/strategy.ts` |
| **군상극 · 위임 · 고유 참모** | 세력별 고유 참모/부관 로스터, 성향별 조언 말투(통찰/맹공/신중), 전선 사령관 위임 및 전령 지연 보고 | `src/regional/faction-officers.ts`, `src/regional/officer-lives.ts` |
| **화면 틀 · 라우팅** | 상단 바·무대·하단 지휘창(영지 바로 내정·목표 영지 집중 명령) | `src/ui/main.ts`, `src/ui/game.ts`, `src/ui/layout.ts`, `src/ui/style.css` |

## 핵심 문서
- [현재 상태 요약](PROJECT_STATUS.md)
- [기획 및 시뮬레이션 설계](docs/DESIGN.md)
- [전투 설계 기록](docs/BATTLE.md)
