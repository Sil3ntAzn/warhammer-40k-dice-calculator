const engineUrl = new URL('./dice-engine.js', self.location.href);
engineUrl.search = self.location.search;
importScripts(engineUrl.href);

self.onmessage = ({ data }) => {
  const engine = self.W40K_ENGINE;
  engine.setCoreRuleOverrides(data.ruleOverrides);
  // The UI uses the effective profiles for display. Damage resolution stays in the engine.
  const displayProfile = ({ resolveSingleDamageValue, ...profile }) => profile;
  const simulateVolley = (request) => {
    const volley = engine.simulateCombat(request);
    volley.shootEffList = volley.shootEffList.map(displayProfile);
    volley.fightEffList = volley.fightEffList.map(displayProfile);
    return volley;
  };
  self.postMessage({
    volley: simulateVolley(data.volley),
    comparison: data.comparisonVolley ? simulateVolley(data.comparisonVolley) : null,
    duel: data.duel ? engine.simulateDuel(data.duel) : null
  });
};
