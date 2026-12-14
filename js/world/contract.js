// Versioned town-only wire vocabulary. No user-provided code or paths.
(function (G) {
  const Q = G.Q = G.Q || {};
  Q.WORLD_V1 = Object.freeze({
    version: 1,
    intents: Object.freeze(['survey', 'visit', 'both', 'timber']),
    actions: Object.freeze(['sync', 'design', 'register', 'craft', 'use', 'barter', 'page']),
    components: Object.freeze({ survey: '尋找採集點', visit: '尋訪地標', timber: '定位樹木' }),
    materials: Object.freeze(['wood', 'stone']),
    materialTraits: Object.freeze({
      wood: Object.freeze({ hardness: 2, density: 1, color: '#b67949' }),
      stone: Object.freeze({ hardness: 4, density: 3, color: '#718098' })
    }),
    pageSize: 24, maxCatalog: 2048, maxPerCreator: 12,
    maxSeconds: 180, maxBudget: 6, maxName: 16,
    zones: Object.freeze(['protected', 'public', 'free', 'nature']),
    discovery: Object.freeze(['closed', 'unseen', 'seen'])
  });
})(typeof window !== 'undefined' ? window : globalThis);
