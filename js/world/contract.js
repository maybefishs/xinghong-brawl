// Versioned town-only wire vocabulary. No user-provided code or paths.
(function (G) {
  const Q = G.Q = G.Q || {};
  Q.WORLD_V1 = Object.freeze({
    version: 1,
    intents: Object.freeze(['survey', 'visit', 'both']),
    actions: Object.freeze(['sync', 'design', 'register', 'craft', 'use', 'barter']),
    components: Object.freeze({ survey: '尋找採集點', visit: '尋訪地標' }),
    materials: Object.freeze(['wood', 'stone']),
    maxSeconds: 180, maxBudget: 6, maxName: 16,
    zones: Object.freeze(['protected', 'public', 'free', 'nature']),
    discovery: Object.freeze(['closed', 'unseen', 'seen'])
  });
})(typeof window !== 'undefined' ? window : globalThis);
