import {
  CAMPAIGN_COPY,
  FACTION_PRESENTATION_CONTENT,
  STRATEGIC_EVENT_PRESENTATION_CONTENT,
  TERRITORY_PRESENTATION_CONTENT,
} from '../src/regional/human-content.ts';
import { HUMAN_SCENARIOS } from '../src/regional/human-scenarios.ts';

const line = (text = '') => console.log(text);

line('=== 지역제압형 전략시뮬 — Human Content Preview ===');
line('[시나리오]');
for (const scenario of Object.values(HUMAN_SCENARIOS)) {
  line(`- ${scenario.title} — ${scenario.subtitle}`);
  for (const sentence of scenario.premise) line(`  ${sentence}`);
}
line();
line('[공통 캠페인 문구]');
line(`- 승리: ${CAMPAIGN_COPY.victory}`);
line(`- 전선: ${CAMPAIGN_COPY.frontCommitment}`);
line(`- 정보: ${CAMPAIGN_COPY.incompleteIntel}`);
line(`- 3세력: ${CAMPAIGN_COPY.threeFactionPressure}`);

for (const faction of Object.values(FACTION_PRESENTATION_CONTENT)) {
  line();
  line(`=== ${faction.name} — ${faction.subtitle} ===`);
  line(faction.opening);
  line(`정체성: ${faction.strategicIdentity}`);
  line('[지휘관]');
  for (const commander of Object.values(faction.commanders)) {
    line(`- ${commander.name} | ${commander.role}`);
    line(`  ${commander.oneLine}`);
    line(`  패주: ${commander.routedLine}`);
    line(`  재편: ${commander.recoveredLine}`);
  }
}

line();
line('=== 영지 ===');
for (const territory of Object.values(TERRITORY_PRESENTATION_CONTENT)) {
  line(`- ${territory.id} | ${territory.shortRole}`);
  line(`  지리: ${territory.geography}`);
  line(`  의미: ${territory.stakes}`);
}

line();
line('=== 전략 이벤트 ===');
for (const [eventId, event] of Object.entries(STRATEGIC_EVENT_PRESENTATION_CONTENT)) {
  line(`- ${eventId} | ${event.title}`);
  line(`  ${event.line}`);
}
