const zh = {
  licence: 'VLCKit 和 libVLC 采用 GNU LGPL 2.1 或更高版本。其他依赖组件的版权归各自的权利人所有，分别适用各自的许可证。',
  rights: 'Harbor 自有代码单独授权。Harbor 的使用条款不限制开源许可证授予的权利。',
  fullText: '阅读 GNU LGPL 2.1 全文',
  projects: '上游项目',
  contact: '如有开源许可或版权问题，请联系 Harbor 团队。',
};

const en: typeof zh = {
  licence: 'VLCKit and libVLC are licensed under GNU LGPL 2.1 or later. Other dependencies retain their respective copyrights and licences.',
  rights: 'Harbor’s own code is licensed separately. Its terms of use do not limit the rights granted by the open-source licences.',
  fullText: 'Read the full GNU LGPL 2.1',
  projects: 'Upstream projects',
  contact: 'Contact the Harbor team with questions about open-source licences or copyright.',
};

export const harborOpenSourceCopy = (language: string) => language === 'zh-Hans' ? zh : en;
