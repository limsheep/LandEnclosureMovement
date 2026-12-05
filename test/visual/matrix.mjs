/**
 * 2.2 视觉基线矩阵：12 页 × 3 主题 × 2 明暗 = 72。
 *
 * 页面清单是 PRD §15 固定的 12 个，不随实现增减；主题只允许三套。
 */
export const PAGES = [
  { id: 'map', label: '地图' },
  { id: 'workout', label: '运动中' },
  { id: 'settlement', label: '结算' },
  { id: 'records', label: '记录' },
  { id: 'season', label: '赛季' },
  { id: 'mine', label: '我的' },
  { id: 'settings', label: '设置' },
  { id: 'leaderboard', label: '排行榜' },
  { id: 'passport', label: '印章护照' },
  { id: 'territory', label: '领地名片' },
  { id: 'login', label: '登录' },
  { id: 'onboarding', label: '开场手册' }
];

export const THEMES = ['system', 'liquid_glass', 'clay'];
export const MODES = ['light', 'dark'];

export function matrix() {
  const result = [];
  for (const page of PAGES) {
    for (const theme of THEMES) {
      for (const mode of MODES) {
        result.push({
          page: page.id,
          label: page.label,
          theme,
          mode,
          name: `${page.id}-${theme}-${mode}.jpg`
        });
      }
    }
  }
  return result;
}
