const engineUrl = new URL('./dice-engine.js', self.location.href);
engineUrl.search = self.location.search;
importScripts(engineUrl.href);

self.onmessage = ({ data }) => {
  const engine = self.W40K_ENGINE;
  engine.setCoreRuleOverrides(data.ruleOverrides);
  if (data.sweep) {
    const compact = (request) => {
      const sim = engine.simulateCombat(request);
      return {
        maxTotalHp: sim.maxTotalHp,
        distributions: {
          slain: { cdfAtLeast: sim.distributions.slain.cdfAtLeast },
          damage: { cdfAtLeast: sim.distributions.damage.cdfAtLeast }
        }
      };
    };
    for (const [index, job] of data.sweep.entries()) {
      const pinned = compact(job.volley);
      self.postMessage({ sweepRow: { index, pinned, current: job.comparisonVolley ? compact(job.comparisonVolley) : pinned } });
    }
    self.postMessage({ sweepDone: true });
    return;
  }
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
