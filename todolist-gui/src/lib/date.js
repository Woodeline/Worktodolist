// 日期契约的唯一实现（R-04 / R-37）。
//
// 过去「什么算合法日期」有三套口径：todoParser 查形状 + 闰年、dateField 用
// Date 探测进位、todoTools 直接交给 dayjs（2026-02-30 会变成 03-02）。三套语义
// 不一致，同一个脏值在列表、编辑浮窗、批量工具里会显示成三个日期。
//
// 这里定死两条：
//   1. 形状必须是 YYYY-MM-DD / YYYY-MM-DDTHH:mm；
//   2. 必须真实存在于日历上 —— **不接受进位归一化**。
// 纯函数、不读时钟；调用方传什么就按什么判。
import dayjs from 'dayjs';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REMIND_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function isIsoDate(s) {
  if (typeof s !== 'string' || !ISO_DATE_RE.test(s)) return false;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  // 界面按四位年输出；0000-0999 会被写成三位年，0-99 还会被 JS Date 映射到 1900+。
  if (y < 1000) return false;
  if (m < 1 || m > 12) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d >= 1 && d <= days;
}

/** 语义别名：读起来更直白的调用点用 isValidDate。 */
export const isValidDate = isIsoDate;

export function isValidRemind(s) {
  if (typeof s !== 'string') return false;
  const m = REMIND_RE.exec(s);
  if (!m || !isIsoDate(s.slice(0, 10))) return false;
  return Number(m[4]) <= 23 && Number(m[5]) <= 59;
}

/**
 * 按天平移一个 ISO 日期。
 * @param {string} value   待平移的日期（非法时回落到 fallback）
 * @param {number} days    天数，可负
 * @param {string} [fallback] 非法 / 空值时的锚点（例如批量工具的「今天」）
 * @returns {string|null} 平移后的 YYYY-MM-DD；没有可用锚点时返回 null
 */
export function shiftDate(value, days, fallback = null) {
  const base = isIsoDate(value) ? value : isIsoDate(fallback) ? fallback : null;
  if (!base) return null;
  const n = Number(days);
  if (!Number.isFinite(n)) return base;
  return dayjs(base).add(Math.trunc(n), 'day').format('YYYY-MM-DD');
}
