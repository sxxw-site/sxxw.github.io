// Keep localized display names separate from legal names and on-device folder paths.
const simplified = {
  memoria: '纪念日', memoriaHarmony: '纪念日·Memoria', timetrails: '足迹-时光轨迹', traceapp: '出行轨迹 TraceApp',
  harbor: 'Harbor', appGallery: '华为应用市场', studio: '树下小屋',
};
const traditional = {
  memoria: '紀念日', memoriaHarmony: '紀念日·Memoria', timetrails: '足跡-時光軌跡', traceapp: '出行軌跡 TraceApp',
  harbor: 'Harbor', appGallery: '華為應用程式市場', studio: '樹下小屋',
};
const international = {
  memoria: 'Memoria', memoriaHarmony: 'Memoria', timetrails: 'TimeTrails', traceapp: 'TraceApp',
  harbor: 'Harbor', appGallery: 'Huawei AppGallery', studio: 'TreeHouse Tech',
};

export function productNames(language: string) {
  if (language === 'zh-hans') return simplified;
  return language === 'yue' || language.startsWith('zh-') ? traditional : international;
}
