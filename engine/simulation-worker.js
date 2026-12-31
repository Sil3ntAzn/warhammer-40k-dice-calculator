const engineUrl = new URL('./dice-engine.js', self.location.href);
engineUrl.search = self.location.search;
importScripts(engineUrl.href);

self.onmessage = ({ data }) => {
  const engine = self.W40K_ENGINE;
  engine.setCoreRuleOverrides(data.ruleOverrides);
  const volley = engine.simulateCombat(data.volley);
  // The UI uses the effective profiles for display. Damage resolution stays in the engine.
  const displayProfile = ({ resolveSingleDamageValue, ...profile }) => profile;
  volley.shootEffList = volley.shootEffList.map(displayProfile);
  volley.fightEffList = volley.fightEffList.map(displayProfile);
  self.postMessage({
    volley,
    duel: data.duel ? engine.simulateDuel(data.duel) : null
  });
};
