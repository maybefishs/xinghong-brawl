// 同一個伺服器時間在居民策略和對話得到相同作息，不依玩家裝置時區。
(function (G) {
  const Q = G.Q = G.Q || {};
  const life = Q.LIFE = Q.LIFE || {};
  life.schedule = function schedule(now) {
    if (!Number.isSafeInteger(now)) throw new TypeError('Invalid world time');
    const hour = new Date(now + 8 * 3600000).getUTCHours();
    if (!Number.isFinite(hour)) throw new RangeError('Invalid world time');
    if (hour >= 6 && hour < 12) return {
      period: 'morning', need: 'survey',
      dialogue: '早安！趁太陽還不大，我要去找修工作檯的木料。'
    };
    if (hour >= 12 && hour < 18) return {
      period: 'afternoon', need: 'visit',
      dialogue: '我想把鹿港老街畫進手帳，今天就從找路開始。'
    };
    return {
      period: 'evening', need: 'both',
      dialogue: '我在整理明天的路線，想順道找材料，也想看看沿途的地標。'
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
