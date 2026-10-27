// Round event lines (first drafted by DeepSeek, then checked against docs/LORE.md).
// {territory} is replaced with the territory's short name; josa() fixes particles.
export const EVENT_TEXT: Record<string, string[]> = {
  harvest: [
    '{territory}에서 풍작이 들어 식량 비축이 넉넉해졌다.',
    '{territory}의 들판이 풍년을 맞아 곳간이 가득 찼다.',
    '{territory}이(가) 풍작을 알리며 식량 수확을 크게 늘렸다.'
  ],
  caravan: [
    '먼 동쪽에서 온 상단이 {territory}에 도착해 금화를 쏟아냈다.',
    '{territory}에서 상단이 도착해 교역으로 금고가 두둑해졌다.',
    '{territory}의 시장에 대상단이 들어와 금화 주머니가 불어났다.'
  ],
  ertum_find: [
    '{territory}에서 에르툼이 발견되어 은물 거래로 금이 크게 늘었다.',
    '{territory}의 땅속에서 은물 에르툼이 맺힌 것이 드러나 금고가 두둑해졌다.',
    '{territory}이(가) 에르툼 매장지를 공표해 금 수입이 치솟았다.'
  ],
  plague: [
    '{territory}에서 역병이 돌아 식량이 줄고 민심이 흉흉해졌다.',
    '{territory}의 거리에 역병이 퍼져 곳간이 비고 주민들이 불안해했다.',
    '{territory}은(는) 역병으로 식량이 바닥나고 민심이 악화되었다.'
  ],
  bandits: [
    '{territory}에서 도적이 출몰해 금을 약탈하고 민심이 나빠졌다.',
    '{territory}의 길목에 도적떼가 나타나 금고가 털리고 주민들이 두려워했다.',
    '{territory}은(는) 도적 출몰로 금을 잃고 민심이 흉흉해졌다.'
  ],
  festival: [
    '{territory}에서 축제가 열려 금을 쓰고 민심이 진정되었다.',
    '{territory}의 광장에 축제 불빛이 밝혀져 금은 줄고 민심은 편안해졌다.',
    '{territory}이(가) 축제를 열어 금을 소모했지만 주민들의 불만이 가라앉았다.'
  ],
  hunger: [
    '군량이 바닥나 병사들이 흩어지기 시작했다.',
    '식량 보급이 끊겨 병사들이 대열을 버리고 떠났다.',
    '군량고가 비자 굶주린 병사들이 진영을 떠났다.'
  ],
  tribute_paid: ['조공 수레가 금을 싣고 국경을 넘어갔다.', '약속한 조공을 보냈다. 금고가 그만큼 가벼워졌다.'],
  tribute_received: ['조공 수레가 도착해 금고에 금이 들어왔다.', '약속대로 조공이 들어왔다.'],
  coalition: ['{partner}과(와) 손을 잡았다. {against}의 팽창을 함께 막기로 했다.'],
  tribute_demanded: ['{partner}의 사신이 와서 조공을 요구했다.'],
  became_tributary: ['{partner}의 위세에 눌려 조공을 바치기로 했다.'],
  prosperity_rumor: ['금고가 넘치고 영지마다 개발이 끝났다는 소문이 서부 전역에 퍼졌다. 이웃 나라들이 경계하기 시작했다.'],
  revolt: [
    '{territory}에서 반란이 일어나 세금이 불타고 수비대가 손실을 입었다.',
    '{territory}에서 주민들이 봉기해 세금이 불타고 수비병이 쓰러졌다.',
    '{territory}은(는) 반란으로 세금이 불타고 수비대가 큰 손실을 봤다.'
  ]
};
/** One line for an economy event, picked by a stable index so replays read the same. */
export const eventLine = (kind: string, territory: string, pick: number, names: { partner?: string; against?: string } = {}): string => {
  const lines = EVENT_TEXT[kind];
  if (!lines?.length) return kind;
  return lines[Math.abs(pick) % lines.length].replace('{territory}', territory)
    .replace('{partner}', names.partner ?? '').replace('{against}', names.against ?? '');
};
