import { getKundli, matchKundli, Observer } from '@prisri/jyotish';

export function calculateKundaliMatch(groomBirthDateTime, brideBirthDateTime) {
  const observer = new Observer(0, 0, 0);
  const config = { ayanamsa: 'lahiri', houseSystem: 'whole_sign' };
  const groom = getKundli(groomBirthDateTime, observer, config);
  const bride = getKundli(brideBirthDateTime, observer, config);
  const match = matchKundli(groom, bride);

  return {
    system: 'Ashtakoota Guna Milan',
    ayanamsa: 'Lahiri',
    score: match.ashtakoot.totalScore,
    maxScore: 36,
    groomMoon: {
      rashi: groom.planets.Moon.rashiName,
      nakshatra: groom.planets.Moon.nakshatra,
    },
    brideMoon: {
      rashi: bride.planets.Moon.rashiName,
      nakshatra: bride.planets.Moon.nakshatra,
    },
    kootas: match.ashtakoot.kootas.map((koota) => ({
      name: koota.name,
      score: koota.score,
      maxScore: koota.maxScore,
      groom: koota.boy,
      bride: koota.girl,
      details: koota.description,
      area: koota.area,
    })),
  };
}
