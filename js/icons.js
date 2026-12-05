// icons.js — 手機按鈕圖示（48×48 向量，粗黑框 Q 版風）。Q.icon('xin', 'atk')；共通鍵用 Q.icon(null, 'jump'|'dodge'|'block')
window.Q = window.Q || {};
(function (Q) {
  const Y = '#ffd23c', R = '#e53935', B = '#2f7fe0', LB = '#9ad8ff', W = '#fff', P = '#ec407a', GR = '#b0bec5', BR = '#8d6e63', SK = '#ffcc80';
  const star = (cx, cy, o, n, fill) => {   // 五角星
    let d = '';
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? n : o; d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1); }
    return `<path d="${d}Z" fill="${fill}"/>`;
  };
  const SHIELD = 'M24 4l16 6v12c0 10-7 17-16 22C15 39 8 32 8 22V10z';
  const I = {
    xin: {
      atk: `<rect x="10" y="22" width="18" height="20" rx="4" fill="${LB}"/><rect x="14" y="14" width="10" height="8" fill="${W}"/><path d="M12 14h16l4 4h-4" fill="${W}"/><path d="M36 12l6-3M36 18h8M36 24l6 3" stroke="${B}"/>`,
      s1: `<circle cx="24" cy="24" r="14" fill="${W}"/><circle cx="24" cy="24" r="5" fill="${R}"/><path d="M24 4v10M24 34v10M4 24h10M34 24h10"/>`,
      s2: `<rect x="8" y="8" width="32" height="32" rx="6" fill="${Y}"/>${star(22, 22, 10, 4.5, R)}<path d="M28 40l12-12H28z" fill="${W}"/>`,
      sp: `<circle cx="24" cy="13" r="7" fill="${SK}"/><rect x="14" y="21" width="20" height="22" rx="8" fill="#e3f2fd"/><path d="M14 28l20-4M14 34l20-4M16 40l18-3" stroke="#64b5f6"/>`,
    },
    niu: {
      atk: `<rect x="19" y="2" width="12" height="34" rx="6" fill="${W}" transform="rotate(35 24 24)"/><rect x="22" y="34" width="6" height="10" rx="2" fill="${BR}" transform="rotate(35 24 24)"/><path d="M6 34a20 20 0 0 1 4-16" stroke="${GR}"/>`,
      s1: `<path d="M14 32c-4-4-5-11-2-16a10 10 0 0 1 18 4c0 6-6 6-6 12a5 5 0 0 1-10 0z" fill="${SK}"/><path d="M18 20a4 4 0 0 1 7 2"/><path d="M32 30l10 10M42 30L32 40" stroke="${R}" stroke-width="4"/>`,
      s2: `<circle cx="24" cy="24" r="16" fill="${Y}"/><path d="M14 20q4-3 8 0M26 20q4-3 8 0"/><ellipse cx="24" cy="31" rx="6" ry="4" fill="${R}"/><path d="M10 24q-4 6 0 9q4-3 0-9zM38 24q-4 6 0 9q4-3 0-9z" fill="${LB}"/>`,
      sp: `<g transform="rotate(30 24 24)"><path d="M20 4h8v8l4 6v24a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V18l4-6z" fill="#66bb6a"/><rect x="16" y="24" width="16" height="10" fill="${W}"/></g><path d="M40 34q-3 4 0 6q3-2 0-6z" fill="${Y}"/>`,
    },
    geng: {
      atk: `<rect x="8" y="10" width="18" height="26" rx="3" fill="#ce93d8" transform="rotate(-12 17 23)"/><rect x="22" y="12" width="18" height="26" rx="3" fill="${W}" transform="rotate(12 31 25)"/>${star(31, 25, 6, 2.6, '#8e24aa')}`,
      s1: `<circle cx="8" cy="22" r="5" fill="${P}"/><circle cx="14" cy="10" r="5" fill="${P}"/><circle cx="24" cy="6" r="5" fill="${P}"/><circle cx="34" cy="10" r="5" fill="${P}"/><circle cx="40" cy="22" r="5" fill="${P}"/><circle cx="24" cy="28" r="9" fill="${SK}"/><path d="M12 44a12 10 0 0 1 24 0z" fill="#23222e"/>`,
      s2: `<circle cx="24" cy="24" r="19" fill="#ede7f6"/><circle cx="24" cy="24" r="13"/><path d="M24 11L31.6 34.5L11.6 20H36.4L16.4 34.5Z" stroke="#8e24aa"/>`,
      sp: `<path d="M8 32c0-6 6-8 12-8h8c6 0 12 3 12 8s-4 6-10 6H14c-4 0-6-2-6-6z" fill="#f8bbd0"/><path d="M20 24c-2-8 2-14 8-18M26 24c2-6 8-9 14-7" stroke="${P}"/>${star(10, 12, 5, 2.2, Y)}`,
    },
    jing: {
      atk: `<path d="M4 26c8-12 32-12 40 0c-8 12-32 12-40 0z" fill="${W}"/><circle cx="24" cy="26" r="7" fill="${B}"/><circle cx="24" cy="26" r="3" fill="#23222e"/><path d="M10 10l14 6M38 10l-14 6"/>`,
      s1: `<rect x="4" y="30" width="40" height="12" rx="6" fill="${W}"/><circle cx="18" cy="26" r="9" fill="${SK}"/><path d="M13 26q2 2 4 0M20 26q2 2 4 0"/><path d="M28 6h8l-8 8h8M38 14h6l-6 6h6" stroke="${B}"/>`,
      s2: `<circle cx="24" cy="9" r="6" fill="${BR}"/><rect x="20" y="14" width="8" height="10" fill="${BR}"/><rect x="10" y="24" width="28" height="8" rx="2" fill="#6d4c41"/><rect x="12" y="35" width="24" height="7" rx="2" fill="${R}"/>`,
      sp: `<path d="M10 4h20l8 8v32H10z" fill="${W}"/><path d="M30 4v8h8M15 16h14M15 22h10" stroke="${GR}"/><path d="M20 28l16 13M36 28L20 41" stroke="${R}" stroke-width="4"/>`,
    },
    ami: {
      atk: `<circle cx="24" cy="24" r="18" fill="#26a69a"/><path d="M18 18a6 6 0 1 1 9 5c-2 1-3 2-3 5" stroke="${W}" stroke-width="5"/><circle cx="24" cy="36" r="3" fill="${W}" stroke="none"/>`,
      s1: `<path d="M16 6c8 0 12 6 12 16s2 20-6 20-10-8-10-18S8 6 16 6z" fill="#42a5f5"/><path d="M11 19c4 3 12 3 16-1" stroke-width="5"/><path d="M34 10l6-4M36 18h8M34 26l6 4" stroke="${R}"/>`,
      s2: `<path d="M12 38a7 7 0 0 1 1-14a9 9 0 0 1 17-4a7 7 0 0 1 7 12a5 5 0 0 1-4 6z" fill="#cfd8dc"/><path d="M18 14c-2-3 2-5 0-8M28 14c-2-3 2-5 0-8" stroke="${GR}"/>`,
      sp: `<g transform="rotate(20 24 24)"><path d="M6 22h32c0 10-7 14-16 14S6 32 6 22z" fill="#ffb300"/><path d="M12 35l-2 6M32 35l2 6M16 22V8M22 22V6M28 22V8" /><circle cx="16" cy="7" r="2" fill="${R}"/><circle cx="22" cy="5" r="2" fill="${R}"/><circle cx="28" cy="7" r="2" fill="${R}"/></g><circle cx="42" cy="34" r="2" fill="${GR}"/><circle cx="38" cy="42" r="2" fill="${GR}"/>`,
    },
    xian: {
      atk: `<path d="M6 24h36c0 11-8 18-18 18S6 35 6 24z" fill="${W}"/><path d="M10 31h28" stroke="#90caf9"/><circle cx="15" cy="20" r="5" fill="#c62828"/><circle cx="24" cy="17" r="5" fill="#fff3e0"/><circle cx="33" cy="20" r="5" fill="#7cb342"/>`,
      s1: `<path d="M24 42C10 32 6 24 6 17a9 9 0 0 1 18-3a9 9 0 0 1 18 3c0 7-4 15-18 25z" fill="${P}"/><path d="M14 18a5 5 0 0 1 5-5" stroke="${W}"/>`,
      s2: `<circle cx="11" cy="10" r="5" fill="${Y}"/><circle cx="37" cy="10" r="5" fill="${Y}"/><circle cx="24" cy="26" r="16" fill="${W}"/><path d="M24 26V16M24 26l6 4"/><path d="M12 43l4-4M36 43l-4-4"/>`,
      sp: `<circle cx="24" cy="24" r="19" fill="#fff3e0"/><path d="M13 15h22M13 24h8M27 24h8M13 33h22" stroke-width="5"/>`,
    },
    wen: {
      atk: `<path d="M8 8h32a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H22l-8 8v-8H8a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" fill="${W}"/><path d="M12 20q3-5 6 0t6 0t6 0t6 0" stroke="${P}"/>`,
      s1: `<rect x="4" y="6" width="36" height="26" rx="2" fill="#2e7d32"/><path d="M10 14h16M10 21h10" stroke="${W}"/><path d="M14 32l-4 10M30 32l4 10"/><path d="M30 26l14-16" stroke="${BR}"/>`,
      s2: `<path d="M10 4v38"/><path d="M10 6h26l-6 8 6 8H10" fill="${R}"/><path d="M44 36H22M27 31l-5 5 5 5" stroke="${B}"/>`,
      sp: `<path d="M6 18h8l18-10v30L14 28H6z" fill="${Y}"/><path d="M12 28l2 12h6l-2-12"/><path d="M37 16q5 7 0 14M42 11q8 12 0 24" stroke="${R}"/>`,
    },
    qi: {
      atk: `<g transform="rotate(35 24 24)"><rect x="18" y="24" width="12" height="18" rx="2" fill="${Y}"/><rect x="19" y="10" width="10" height="15" fill="${P}"/><path d="M19 10l10-6v6z" fill="${R}"/></g><path d="M38 10l4-4M40 18h6" stroke="${P}"/>`,
      s1: `<rect x="10" y="4" width="22" height="40" rx="4" fill="#37474f"/><rect x="13" y="9" width="16" height="28" fill="${LB}"/><circle cx="21" cy="20" r="4" fill="${SK}"/><path d="M15 33q6-8 12 0" fill="${SK}"/>${star(38, 12, 8, 3.5, Y)}`,
      s2: `<path d="M24 42C11 33 6 25 6 18a9 9 0 0 1 18-3a9 9 0 0 1 18 3c0 7-5 15-18 24z" fill="${P}"/><path d="M24 16v14M17 23h14" stroke="${W}" stroke-width="4"/>`,
      sp: `<path d="M8 14l8-6h16l8 6-5 7-4-3v24H17V18l-4 3z" fill="#f48fb1" transform="rotate(-15 24 24)"/><path d="M38 34l6 6M40 28h6M6 36l4 4" stroke="${Y}"/>`,
    },
    kai: {   // 凱哥：彈指、沙發震波、自我感動（金色愛心光圈）、戰勝自己（黑白雙影）
      atk: `<path d="M14 30c0-8 4-14 10-14 4 0 6 3 6 6v8c0 6-4 10-9 10s-7-4-7-10z" fill="${SK}"/><path d="M30 22l10-10" stroke="${SK}" stroke-width="5"/><path d="M38 6l4-2M42 12l4 0M40 18l4 2" stroke="${Y}"/>`,
      s1: `<rect x="6" y="22" width="36" height="12" rx="3" fill="#6a1b9a"/><rect x="10" y="12" width="28" height="12" rx="3" fill="#8e24aa"/><path d="M6 40h36" stroke="#ce93d8" stroke-width="4"/><path d="M2 30a22 22 0 0 0 44 0" stroke="#ce93d8"/>`,
      s2: `<circle cx="24" cy="24" r="18" fill="${Y}"/><circle cx="24" cy="24" r="12" fill="#ffb300"/>${star(24, 24, 8, 3.5, W)}`,
      sp: `<circle cx="17" cy="16" r="7" fill="#23222e"/><path d="M7 42c0-10 4-16 10-16s10 6 10 16z" fill="#23222e"/><circle cx="31" cy="16" r="7" fill="${W}"/><path d="M21 42c0-10 4-16 10-16s10 6 10 16z" fill="${W}"/>`,
    },
  };
  const COMMON = {
    jump: '<path d="M10 26l14-12 14 12M10 40l14-12 14 12" stroke-width="5"/>',
    dodge: `<path d="M18 24h22M31 15l9 9-9 9" stroke-width="5"/><path d="M4 16h10M2 24h10M4 32h10" stroke="${GR}"/>`,
    block: `<path d="${SHIELD}" fill="#90a4ae"/><path d="M24 10v28M14 22h20" stroke="${W}"/>`,
  };
  Q.icon = (id, k) => `<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="#23222e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${(id ? I[id] : COMMON)[k]}</g></svg>`;
})(window.Q);
