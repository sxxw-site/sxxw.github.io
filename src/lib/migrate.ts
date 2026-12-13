import { utilityLanguage } from '../i18n/config';
import migrateI18n from '../content/migrate.i18n.json';

// 「数据迁移」引导页文案（出行轨迹 → 足迹/TimeTrails）。App 通过 query 传入 lang，无则跟随中文站。
export interface MigrateStrings {
  title: string; intro: string;
  s1t: string; s1d: string; s2t: string; s2d: string; s3t: string; s3d: string;
  notesTitle: string; noteMerge: string; noteLocal: string; getApp: string;
}

export const MIGRATE_I18N: Record<string, MigrateStrings> = migrateI18n as Record<string, MigrateStrings>;
export const MIGRATE_FALLBACK: MigrateStrings = MIGRATE_I18N['zh-hans'];

// 足迹-时光轨迹 的 App Store 地址
export const TIMETRAILS_APPSTORE_URL = 'https://apps.apple.com/app/id6752662508';

export function resolveMigrateStrings(language = ''): MigrateStrings {
  return MIGRATE_I18N[utilityLanguage(language)] ?? MIGRATE_I18N.en;
}
