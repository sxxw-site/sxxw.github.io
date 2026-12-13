import { harborDiscoveryCopy } from './harbor.discovery';
import discoveryLanguages from './harbor.discovery-languages.json';
import { harborMacCopy, harborMacRelease } from './harbor.mac';

export const HARBOR_BASE = '/apps/harbor/';
export const HARBOR_DISCOVERY_LANGUAGES = discoveryLanguages;
export const HARBOR_BETA = 'https://testflight.apple.com/join/pmT8CR8S';
export const HARBOR_APP_STORE = 'https://apps.apple.com/app/id6830230481';
export const HARBOR_CONTACT = 'neverfall@foxmail.com';
export const HARBOR_COMPANY = 'Shanghai Shuxia Xiaowu Network Technology Co., Ltd.';
export const HARBOR_DATE = '2026-12-13';
export const HARBOR_TERMS_DATE = '2026-12-06';
export const APPLE_TESTFLIGHT_TERMS = 'https://www.apple.com/legal/internet-services/itunes/testflight/sren/terms.html';
export type HarborSection = 'overview' | 'privacy' | 'terms' | 'support' | 'open-source';
type Document = { intro: string; sections: Array<{ title: string; body: string[] }> };
type Copy = {
  lang: string; tabs: Record<HarborSection, string>; title: string; lead: string; appStore: string; beta: string; betaNote: string;
  directoryDescription: string; category: string; featuresTitle: string; features: string[];
  privacyTitle: string; privacyNote: string; readPrivacy: string; setupTitle: string; setup: Array<{ title: string; body: string }>;
  faqTitle: string; faq: Array<{ question: string; answer: string }>; contactTitle: string; contactNote: string;
  meta: Record<HarborSection, { title: string; description: string }>;
  privacy: Document; terms: Document; effective: string; appleTerms: string;
  galleryTitle: string; breadcrumbLabel: string; englishDocumentsNote: string; searchKeywords: string;
  screenshotAlt: Record<'hero' | 'queue' | 'downloads', string>;
};
export type HarborOverviewTranslation = Pick<Copy, 'lang' | 'tabs' | 'title' | 'lead' | 'appStore' | 'beta' | 'betaNote' |
  'directoryDescription' | 'category' | 'featuresTitle' | 'features' | 'privacyTitle' | 'privacyNote' |
  'readPrivacy' | 'contactTitle' | 'contactNote' | 'galleryTitle' | 'breadcrumbLabel' | 'englishDocumentsNote' |
  'searchKeywords' | 'screenshotAlt'> & { metaOverview: Copy['meta']['overview'] };

const zhDownloadBehavior = 'iPhone 和 iPad 版 Harbor 0.0.2 可在系统后台下载无需账号且未关联 NAS 的 HTTP(S) 直链。系统决定下载时机，强制退出 Harbor 会停止后台下载。NAS 下载和 Mac 下载需要保持 Harbor 打开。';
const enDownloadBehavior = 'Harbor 0.0.2 on iPhone and iPad can download direct HTTP(S) links in the background if they need no account and are not associated with a NAS. The system schedules transfers. Force-quitting Harbor stops background downloads. Keep Harbor open for NAS downloads and downloads on Mac.';

const zh: Copy = {
  lang: 'zh-Hans', tabs: { overview: '产品介绍', privacy: '隐私政策', terms: '使用条款', support: '使用帮助', 'open-source': '开源组件' },
  galleryTitle: '待播放与本地视频', breadcrumbLabel: '页面位置', englishDocumentsNote: '',
  searchKeywords: 'Harbor NAS WebDAV HTTP 视频播放器 离线播放 下载 视频 待播 续播',
  screenshotAlt: { hero: 'Harbor 原创演示资料库', queue: 'Harbor 待播放列表', downloads: 'Harbor 已下载的本地演示视频' },
  title: '家中 NAS 的视频播放器',
  lead: '在 iPhone、iPad 和 Mac 上连接 WebDAV，浏览视频、整理待播列表，或下载到本机离线观看。',
  appStore: '在 App Store 下载',
  beta: '加入 TestFlight 测试',
  betaNote: 'iPhone / iPad 正式版 0.0.1 已在 App Store 上架，地区、价格与设备要求以商店显示为准。TestFlight 测试版的资格、有效期与功能以实际可用构建为准。',
  directoryDescription: '连接家中 WebDAV 服务器，浏览文件夹、整理待播列表，下载视频到本机离线观看。iPhone / iPad 可从 App Store 下载，Mac 提供官网安装包；商店地区可用性以实际显示为准。',
  category: 'NAS 视频播放器', featuresTitle: '从文件夹到离线观看',
  features: [
    '浏览 WebDAV 文件夹，搜索当前目录，查看视频格式与文件大小。',
    '将视频或包含子文件夹的目录加入待播，调整顺序并连续播放。',
    '自动选择系统或 VLC 兼容播放，支持 MKV 等格式、全屏上一项与下一项，以及本机观看记录和续播。',
    '下载支持的独立音视频文件，也可多选或下载整个 WebDAV 文件夹；自动跳过已有任务。',
    '查看下载进度、取消与重试；已完成的视频可在重启后离线播放。',
  ],
  privacyTitle: '连接和观看记录留在本机',
  privacyNote: 'Harbor 无需注册专用账号，无广告。接入自研 TapTrail 的版本会统计打开次数和前台使用时长，不采集媒体内容或观看记录。服务器密码保存在系统钥匙串。播放和下载直接连接你配置的服务器；TestFlight 的测试数据处理另有说明。',
  readPrivacy: '阅读隐私政策', setupTitle: '连接家中的 WebDAV',
  setup: [
    { title: '开启 NAS 的 WebDAV 服务', body: '让设备与 NAS 连接同一可互通的家庭网络。群晖可在套件中心启用 WebDAV Server，并给使用的账号视频文件夹读取权限。' },
    { title: '添加服务器并测试连接', body: '在 Harbor 中添加服务器，可先查找局域网 NAS，也可手动输入 WebDAV 地址。填写服务端口、共享文件夹和账号，测试成功后保存。DSM 管理后台地址不能代替 WebDAV 地址。' },
    { title: '播放或下载自己的视频', body: '打开文件夹选择视频，或从菜单加入待播。视频菜单和播放器提供“下载到本地”，完成后可在“本地视频”离线观看。没有 NAS 时，可先打开演示资料库体验原创无声视频。' },
  ],
  faqTitle: '连接、播放与下载问题',
  faq: [
    { question: '为什么自动发现没有找到 NAS？', answer: '确认 Harbor 有本地网络权限，设备与 NAS 处于可互通的网络，NAS 支持并开启 Bonjour 服务广播。访客 Wi-Fi 或 AP 隔离可能阻止连接。自动发现失败时仍可手动输入地址；发现设备不代表已登录。' },
    { question: 'WebDAV 地址该怎么填？', answer: '填写 NAS 的 WebDAV 服务地址、端口和共享文件夹。群晖默认 HTTP 端口为 5005、HTTPS 为 5006，以 NAS 实际设置为准。HTTP 会明文传输，只适合可信家庭网络；HTTPS 使用系统证书验证，不支持绕过无效证书。' },
    { question: '为什么某个视频无法播放？', answer: '容器格式不等于编码支持，实际播放能力取决于所安装的构建、系统、设备、视频编码、内嵌字幕和音轨。提供 VLC 兼容播放的构建可播放 MKV 等常见容器，并可在支持时切换系统或兼容引擎；请以应用内“支持的格式”为准。兼容播放暂不提供画中画、AirPlay 或 Teletext 字幕。当前不提供 SMB 接入或 NAS 转码。可以先用内置演示视频检查播放器。' },
    { question: '下载后在哪里看？下载会在后台继续吗？', answer: `打开“本地视频”可查看进度、存储空间并播放已完成下载。${zhDownloadBehavior}重开后可重试未完成任务。离线下载支持 MP4、MKV 等受支持的独立音视频文件，暂不支持 HLS / DASH 播放列表。` },
    { question: '已有下载为什么只提示跳过？', answer: '同一来源的已有任务会跳过，包括已完成、排队、下载中、失败和取消的任务。需要重新传输失败或取消的任务时，请进入“本地视频”选择重试。' },
    { question: '可以多选视频或下载整个文件夹吗？', answer: '0.0.1 的最新构建支持多选视频和文件夹，确认数量后批量下载，也可递归下载 WebDAV 文件夹。已有任务会跳过并汇总提示。实际可用功能请以安装的构建为准。' },
    { question: '删除下载和移除服务器有什么区别？', answer: '删除下载会移除本机副本、该下载记录以及对应的本地待播和观看记录，不影响 NAS 原文件。移除服务器会移除保存的连接、密码及关联在线待播和观看记录，并取消未完成下载；已完成视频和下载来源记录仍保留，需要在“本地视频”单独删除。' },
    { question: '正式版、TestFlight 和 Mac 版如何获取？', answer: 'iPhone / iPad 正式版 0.0.1 可从 App Store 下载，地区、价格与设备要求以商店显示为准。Mac 原生版通过官网 DMG 安装包提供，支持 macOS 14 及以上的 Apple 芯片与 Intel Mac。TestFlight 是独立测试渠道，可用构建、资格、有效期和功能以实际显示为准。' },
  ],
  contactTitle: '联系 Harbor 支持',
  contactNote: '反馈时请附应用版本、设备与系统版本、复现步骤，以及已遮盖敏感信息的截图。请勿发送 NAS 密码、完整带令牌链接或私人视频。邮件由你主动发送。',
  effective: '生效日期', appleTerms: '查看 Apple TestFlight 条款',
  meta: {
    'open-source': { title: 'Harbor 开源组件｜VLC 对应源码、许可与重链接材料', description: '下载与 Harbor 指定版本对应的 VLCKit／libVLC 源码、修改、构建材料和许可，查阅替换及重链接步骤。Harbor 自有业务源码保持闭源。' },
    overview: { title: 'Harbor 官网｜NAS 视频播放、待播与离线下载', description: 'Harbor 是 iPhone、iPad 和 Mac 上的 WebDAV / HTTP 视频播放器，支持文件夹浏览、待播、续播与批量离线下载。查看 App Store、Mac 安装包、TestFlight 与使用帮助。' },
    privacy: { title: 'Harbor 隐私政策｜本机数据、NAS 连接与下载', description: '查看 Harbor Apple 版及港湾播放器鸿蒙版的隐私政策，了解 NAS 连接、观看记录、下载、使用统计和系统权限如何处理。' },
    terms: { title: 'Harbor 使用条款｜应用与测试版使用说明', description: 'Harbor 的使用范围、用户媒体与服务器责任、测试版说明、功能限制及官方联系渠道。' },
    support: { title: 'Harbor 使用帮助｜连接 NAS、播放与离线下载', description: '设置 WebDAV 连接，排查局域网发现与播放问题，了解单文件与批量下载、重复提示、离线播放和本地删除。' },
  },
  privacy: {
    intro: `本政策适用于 Apple 平台的 Harbor 应用，由 ${HARBOR_COMPANY} 提供。Harbor 是用户自行配置视频服务的播放器，无需注册 Harbor 账号，不展示广告。接入我们自研 TapTrail 的版本会统计应用使用情况。`,
    sections: [
      { title: '本机保存的资料', body: ['服务器地址、显示名称、用户名、待播列表、连续播放设置和观看记录保存在设备的应用数据目录；服务器密码保存在系统钥匙串。当前版本不提供跨设备云同步。', '带临时令牌的视频链接可能作为待播、观看记录或下载记录的一部分保存在本机。Harbor 本身没有将资料库或私人视频上传给开发者的功能。设备系统的备份、诊断与恢复按系统设置处理。'] },
      { title: '局域网发现和服务器连接', body: ['经系统允许后，局域网发现使用 Bonjour 服务信息查找兼容设备，读取其名称、地址和服务端口，并检查 WebDAV 服务。发现阶段不使用保存的密码，不会替你登录 NAS。', '浏览、播放或下载时，Harbor 会直接请求你指定的服务器；启用认证时，会向该服务器提供所需登录信息。HTTP 不加密传输，适用于可信网络；HTTPS 使用系统证书验证，不提供无效证书绕过。', '服务器运营者可能记录 IP 地址、请求时间和访问文件等信息，其处理方式取决于该服务器。请仅配置你信任并有权访问的服务。'] },
      { title: 'Apple TV 投送', body: ['在支持投送的 iPhone 和 iPad 版本中，Harbor 使用局域网发现支持接收投送的 Apple TV。选择扫描电视上的配对二维码时，Harbor 会使用相机读取配对码。配对凭据保存在系统钥匙串，可以在应用中移除配对。', '当你主动投送时，Harbor 通过局域网 TLS 加密连接向已配对的电视临时发送媒体地址、标题和起播位置。若媒体需要 NAS 认证，也会临时发送所需的服务器地址和认证信息。电视直接从来源服务器读取媒体。'] },
      { title: '下载和存储', body: ['主动下载的视频保存在本设备应用数据目录。下载记录包含来源地址、标题、服务器标识、状态、进度与文件大小，来源链接可能包含临时令牌。下载目录标记为不参与云备份。', `完成的下载可离线播放。${zhDownloadBehavior}暂不支持 HLS / DASH 离线下载或设备间下载同步。`] },
      { title: '查看和删除数据', body: ['你可在应用中编辑或移除服务器、管理待播和清空观看记录。移除服务器会移除保存的连接和密码、关联的在线待播及观看记录，并取消相关未完成下载。', '已完成视频及下载来源记录不会随服务器移除而删除，需要在“本地视频”中单独删除。删除本地下载会移除副本、该下载记录及对应本地待播和观看记录，不会删除 NAS 原文件；已有在线记录需另行管理。', '不同列表可能各自保存同一带令牌链接。若希望完整移除，请分别检查待播、观看记录与下载。系统钥匙串可能按系统规则保留项目；建议在卸载应用前先移除保存的服务器连接。'] },
      { title: '应用打开、重装和前台使用时长', body: [
        '在接入 TapTrail 的 iPhone、iPad、Mac 和 Apple TV 版本中，应用首次在前台激活时默认启动统计，每次进入前台记录一次打开。我们自行开发和运营 TapTrail，仅用这些信息了解使用情况、改进产品体验。我们不会将统计记录与姓名、手机号、账号等个人身份信息关联，也不会跨应用或网站追踪你。',
        '应用退到后台时，TapTrail 在本机保存本次前台使用时长，下次进入前台时再尝试发送。计时包括应用在前台但没有操作的时间，不包含后台时间，也不需要定时发送心跳包。',
        '设备通过 HTTPS 发送应用标识、随机客户端标识、随机事件编号、事件类型、发生时间、设备平台和应用版本。随机标识用于关联同一设备上本应用的事件。统计不包含服务器地址、登录凭据、媒体链接、文件名、播放内容或观看记录。',
        'iPhone 和 iPad 版本在本机钥匙串中保存随机标识、安装标记和重装次数。删除应用后这些记录可能仍在。重装时若能读到原记录，应用会沿用标识并上报重装事件和累计重装次数。Mac 原生版和 Apple TV 版不记录重装。',
        '为了解地区分布，设备会向 IPinfo 请求公网 IP 所属的国家或地区。IPinfo 会看到请求的公网 IP。TapTrail 只读取国家或地区代码，并在可用时随事件发送。我们的统计服务也可能根据请求来源 IP 补全该代码。此过程不使用定位权限或 GPS 坐标。',
      ] },
      { title: '统计记录的保存和删除', body: [
        '上传失败的事件暂存在本机，网络恢复后会重试。服务端确认接收或确认重复后，设备会移除对应事件。处理队列时会清理超过 7 天的待发事件。长时间未打开应用时，过期事件可能保留至下次处理。',
        '我们的服务以保留最近 90 个自然日的事件明细为目标，滚动清理较早记录。为避免重复计算新增设备，应用标识、随机客户端标识和首次接收时间单独保留，直至相应记录或该应用从统计服务中移除。',
        `应用内没有单独的统计开关或手动清除统计缓存的入口。删除应用不会删除已发送的记录。如要提出异议、撤回此前给予的同意或申请删除统计数据，请写信至 ${HARBOR_CONTACT}，说明应用名称、平台及请求内容。请勿发送服务器密码或私人媒体。`,
      ] },
      { title: 'TestFlight 测试和主动反馈', body: ['通过 TestFlight 使用测试版时，Apple 根据其 TestFlight 条款处理测试数据，包括自动向 Apple 和应用提供者提供崩溃日志与测试使用数据。这部分测试数据与 TapTrail 统计分开处理。', '你在 TestFlight 提交的文字、截图等反馈可能由 Apple 和开发者接收。你主动发送支持邮件时，我们会接收该邮件及附件，并将其用于处理反馈。请勿在反馈中包含服务器密码、完整带令牌链接或私人视频。'] },
      { title: '政策更新与联系', body: [`本政策随当前功能提供，更新时会调整本页日期。有关隐私、设备数据管理或反馈的疑问，可联系 ${HARBOR_CONTACT}。`] },
    ],
  },
  terms: {
    intro: `Harbor 由 ${HARBOR_COMPANY} 提供。本页说明当前播放器及测试版的使用范围，并与适用的 Apple 分发、TestFlight 条款一并适用。`,
    sections: [
      { title: '应用与媒体', body: ['Harbor 用于连接你自行配置的 WebDAV 或 HTTP / HTTPS 视频服务、播放和管理本地副本。除明确标注的原创演示视频外，Harbor 不提供影视目录、内容订阅或第三方视频授权。', '请仅访问、播放、下载你拥有或获得授权的文件，并遵守服务器的使用规则和适用法律。媒体内容的权利归其各自权利人所有。'] },
      { title: '设备、连接与账号', body: ['你负责配置可访问的服务器、维护访问权限，并妥善保管设备和服务器凭据。请使用可信网络；HTTP 不加密传输。Harbor 无法控制服务器运营者、家庭网络或系统权限设置。', '本机待播、观看记录和下载由你管理。删除本地副本不删除服务器文件，移除服务器也不会自动删除完成的下载。重要文件请在原服务器或其他适当位置保留备份。'] },
      { title: '测试版与功能范围', body: ['通过 TestFlight 获取测试版时，测试资格、可用设备、构建有效期及测试数据处理以 Apple TestFlight 显示和条款为准；测试版可能中断、变更或出现错误。App Store 正式版的地区可用性、价格和设备要求以商店显示为准。', '播放能力取决于所安装的构建、系统、设备、编码和文件。采用 VLC 兼容播放的构建支持 MKV 等常见容器；具体格式与编码范围请查看应用内“支持的格式”。兼容播放暂不提供 Teletext 字幕、画中画或 AirPlay；当前不包含 SMB 接入、NAS 转码或跨设备进度同步。应用不保证所有 NAS、媒体文件或网络环境均兼容。', `${zhDownloadBehavior}暂不支持 HLS / DASH 离线保存。`] },
      { title: '应用使用和权利', body: ['请按适用的 Apple 条款，在你拥有或控制的兼容设备上使用 Harbor。除适用法律、相关开源许可或授权另有允许外，不得擅自分发应用、冒用开发者身份或利用应用侵犯他人的权利。', 'Harbor 的应用软件、品牌及原创演示内容的相关权利由其权利人保留。本条款不限制法律规定不能排除的消费者权利。', '第三方开源组件遵循其各自许可证。版本对应的组件源码、修改、许可及替换或重链接材料见“开源组件”页；本条款不限制这些许可证赋予的权利。'] },
      { title: '反馈、更新与联系', body: [`你可以停止使用应用或退出测试。功能、政策或条款更新会在相应页面说明。有关使用、版权或支持问题，请联系 ${HARBOR_CONTACT}；请勿发送不必要的私人媒体或登录凭据。`] },
    ],
  },
};

const en: Copy = {
  lang: 'en', tabs: { overview: 'Overview', privacy: 'Privacy', terms: 'Terms', support: 'Support', 'open-source': 'Open-source libraries' },
  galleryTitle: 'Your queue and local videos', breadcrumbLabel: 'Breadcrumbs', englishDocumentsNote: '',
  searchKeywords: 'Harbor NAS WebDAV HTTP video player offline downloads queue resume',
  screenshotAlt: { hero: 'Harbor original Demo Library', queue: 'Harbor playback queue', downloads: 'Harbor original demo video downloaded for offline playback' },
  title: 'A video player for your home NAS',
  lead: 'Connect to WebDAV on iPhone, iPad and Mac. Browse your videos, build a playback queue, or download them for offline viewing.',
  appStore: 'Download on the App Store',
  beta: 'Join the TestFlight beta',
  betaNote: 'Version 0.0.1 for iPhone and iPad is released on the App Store. Regional availability, pricing and device requirements are shown in the store. TestFlight eligibility, expiry and features depend on the available build.',
  directoryDescription: 'Browse your home WebDAV server, queue your videos, and download them for offline viewing. Get the iPhone / iPad app on the App Store or the Mac installer from this website; regional store availability may vary.',
  category: 'NAS video player', featuresTitle: 'From folders to offline playback',
  features: [
    'Browse WebDAV folders, search the current directory, and check file types and sizes.',
    'Add videos or folders with subfolders to your queue, reorder them, and play continuously.',
    'Use system or VLC compatibility playback for formats including MKV, full-screen previous and next, local history and resume.',
    'Download supported standalone audio/video files, select multiple items or download a WebDAV folder; existing tasks are skipped.',
    'Track downloads, cancel or retry. Play completed files offline after restarting Harbor.',
  ],
  privacyTitle: 'Connections and history stay on your device',
  privacyNote: 'Harbor does not require a separate account and shows no ads. Versions with our TapTrail SDK measure app opens and time in the foreground without collecting media or viewing history. Server passwords use the system Keychain. Playback and downloads connect directly to your server; TestFlight testing data is covered separately.',
  readPrivacy: 'Read the privacy policy', setupTitle: 'Connect your home WebDAV server',
  setup: [
    { title: 'Enable WebDAV on your NAS', body: 'Connect your device and NAS to the same reachable home network. On Synology, enable WebDAV Server in Package Center and give your account read access to the video folder.' },
    { title: 'Add and test the connection', body: 'Add a server in Harbor. Discover a local NAS or enter its WebDAV address manually, including the service port and shared folder. Enter your credentials, test and save. A DSM administration address is not a WebDAV address.' },
    { title: 'Play or download your videos', body: 'Open a video or add it to the queue from its menu. Choose Download to device from the video menu or player, then watch completed downloads in Local Videos. The Demo Library lets you try original silent clips before connecting a NAS.' },
  ],
  faqTitle: 'Connections, playback and downloads',
  faq: [
    { question: 'Why does discovery not find my NAS?', answer: 'Allow local network access for Harbor. Check that both devices are on a reachable network and your NAS advertises compatible services with Bonjour. Guest Wi-Fi or access-point isolation may prevent connections. You can always enter an address manually. Finding a device does not sign you in.' },
    { question: 'Which WebDAV address should I enter?', answer: 'Use the NAS WebDAV service address, port and shared folder. Synology defaults are port 5005 for HTTP and 5006 for HTTPS; use your actual server settings. HTTP is unencrypted and intended for trusted networks. HTTPS uses system certificate validation; invalid certificates cannot be bypassed.' },
    { question: 'Why will a particular video not play?', answer: 'A container extension does not guarantee codec support. Playback depends on the installed build, system, device, encoding, embedded subtitles and audio tracks. Builds with VLC compatibility playback support MKV and other common containers, with system or compatibility engine selection where available; check Supported Formats in the app. Compatibility playback has no Picture in Picture, AirPlay or Teletext subtitles. SMB access and NAS transcoding are not provided. Try the bundled demo to check the player.' },
    { question: 'Where are downloads? Do they run in the background?', answer: `Open Local Videos to see progress, storage use and completed files. ${enDownloadBehavior} You can retry unfinished tasks after reopening Harbor. Offline downloads support compatible standalone audio/video files such as MP4 and MKV. Offline downloads are unavailable for HLS and DASH playlists.` },
    { question: 'Why are existing downloads skipped?', answer: 'Harbor skips an existing task for the same source, including completed, queued, active, failed or cancelled tasks. To transfer a failed or cancelled task again, choose Retry in Local Videos.' },
    { question: 'Can I download multiple videos or a whole folder?', answer: 'The latest 0.0.1 builds let you select videos and folders, review the count and download in batches, including WebDAV subfolders. Existing tasks are skipped with a summary. Available features depend on the build you have installed.' },
    { question: 'How does deleting a download differ from removing a server?', answer: 'Deleting a download removes its local copy, download record, and matching local queue and history entries. It leaves the NAS original untouched. Removing a server clears the connection, password, related online queue and history, and cancels unfinished transfers. Completed videos and download-source records remain until separately deleted in Local Videos.' },
    { question: 'How do I get the release, TestFlight beta or Mac app?', answer: 'Version 0.0.1 for iPhone and iPad is available on the App Store, where regional availability, pricing and device requirements are shown. The native Mac app is provided as a website DMG for Apple silicon and Intel Macs running macOS 14 or later. TestFlight is a separate testing channel; available builds, eligibility, expiry and features are shown there.' },
  ],
  contactTitle: 'Contact Harbor support',
  contactNote: 'Include your app version, device, system version, steps to reproduce, and a redacted screenshot. Do not send NAS passwords, full token-bearing links or private videos. Email is sent only when you choose to send it.',
  effective: 'Effective date', appleTerms: 'Read Apple’s TestFlight terms',
  meta: {
    'open-source': { title: 'Harbor open-source libraries | VLC sources, licences and relinking', description: 'Download version-matched VLC sources, patches, licences and Harbor relinking materials. Harbor application source remains proprietary.' },
    overview: { title: 'Harbor | NAS video playback, queues and offline downloads', description: 'Harbor plays WebDAV and HTTP video on iPhone, iPad and Mac, with queues, resume and batch offline downloads. Find the App Store app, Mac installer and TestFlight beta.' },
    privacy: { title: 'Harbor privacy policy | Device data, servers and downloads', description: 'Read the Harbor privacy policies for Apple platforms and HarmonyOS, including NAS connections, watch history, downloads, usage statistics and system permissions.' },
    terms: { title: 'Harbor terms | App use and beta information', description: 'Harbor’s purpose, your media and server responsibilities, beta availability, feature limits and official contact information.' },
    support: { title: 'Harbor support | WebDAV, playback and offline downloads', description: 'Set up your NAS connection and troubleshoot discovery, playback, downloads, duplicate notices, offline viewing and local deletion, including single-file and batch downloads.' },
  },
  privacy: {
    intro: `This policy applies to Harbor on Apple platforms, provided by ${HARBOR_COMPANY} Harbor plays video from services you configure. You do not need a Harbor account. Harbor shows no ads. Versions that include our own TapTrail SDK collect usage statistics.`,
    sections: [
      { title: 'Data stored on your device', body: ['Server addresses, display names, usernames, queues, continuous-playback preferences and watch history are stored in the app’s data directory. Server passwords are stored in the system Keychain. Harbor currently provides no cloud sync between devices.', 'Links containing temporary tokens may be saved in queue, history or download records. Harbor itself has no feature that uploads your library or private videos to the developer. System backups, diagnostics and restoration are governed by your device settings.'] },
      { title: 'Local discovery and server requests', body: ['With system permission, discovery uses Bonjour service information to find compatible devices, read names, addresses and ports, and check WebDAV availability. Discovery does not use saved passwords or sign in to your NAS.', 'Browsing, playing and downloading send requests directly to the server you choose. Authentication provides the login information that server requires. HTTP traffic is unencrypted and intended for trusted networks. HTTPS uses system certificate validation; Harbor does not bypass invalid certificates.', 'Your server operator may log IP addresses, request times and accessed files. That operator controls its own data practices. Configure only services you trust and are authorised to access.'] },
      { title: 'Casting to Apple TV', body: ['On iPhone and iPad builds that support casting, Harbor uses the local network to find compatible Apple TV receivers. If you choose to scan the pairing QR code on your TV, Harbor uses the camera to read it. Pairing credentials are stored in the system Keychain. You can remove the pairing in the app.', 'When you choose to cast, Harbor temporarily sends the media address, title and starting playback position to the paired TV over an encrypted TLS connection on your local network. If the media requires NAS authentication, Harbor also temporarily sends the server address and the required credentials. The TV retrieves the media directly from the source server.'] },
      { title: 'Downloads and storage', body: ['Videos you download are stored in the app’s data directory on this device. Download records include the source address, title, server identifier, state, progress and file size. Source addresses may contain temporary tokens. The downloads directory is marked as excluded from cloud backup.', `Completed downloads can play offline. ${enDownloadBehavior} Offline HLS / DASH downloads and download sync between devices are unavailable.`] },
      { title: 'Viewing and deleting data', body: ['You can edit or remove servers, manage the queue and clear watch history. Removing a server removes its saved connection, password, related online queue and history entries, and cancels its unfinished downloads.', 'Completed videos and their download-source records remain after a server is removed. Delete them separately in Local Videos. Deleting a download removes its local copy, download record and matching local queue and history entries; it does not delete the NAS original. Existing online history is managed separately.', 'The same token-bearing link may be stored in several lists. To remove it fully, check the queue, history and downloads. Keychain items may persist according to system rules; remove saved server connections before uninstalling if you want those passwords cleared.'] },
      { title: 'App opens, reinstalls and time in the foreground', body: [
        'On iPhone, iPad, Mac and Apple TV, versions with TapTrail start usage statistics by default on first foreground activation and count each foreground entry. We develop and operate TapTrail to understand usage and improve Harbor. We do not associate these records with names, phone numbers or personal accounts, or track you across apps or websites.',
        'When Harbor moves to the background, TapTrail saves the time in the foreground on your device and tries to send it the next time you bring Harbor to the foreground. This includes idle time in the foreground and excludes time in the background. TapTrail measures this without sending periodic heartbeats.',
        'The app uses HTTPS to send an app identifier, a random client identifier, a random event ID, event type, time, platform and app version. The client identifier connects events for this app on the same device. These events exclude server addresses, credentials, media URLs, filenames, media content and viewing history.',
        'On iPhone and iPad, a random identifier, installation marker and reinstall count may remain in the device Keychain after deletion. When those records are available after a reinstall, the app reuses the identifier and reports the reinstall and cumulative count. The native Mac and Apple TV apps do not report reinstalls.',
        'To understand regional usage, the app requests a country or region code from IPinfo, which sees the public IP address of the request. TapTrail reads only that code and includes it with events when available. Our service may also infer it from the source IP. This does not use location permissions or GPS coordinates.',
      ] },
      { title: 'Retention and deletion of statistics', body: [
        'The app queues unsent events locally and retries failed deliveries. It removes each event when the service confirms receipt or a duplicate. It discards events older than seven days when processing the queue. If you stop opening the app, expired events may remain until the next such check.',
        'We aim to keep detailed events for the most recent 90 calendar days and routinely remove older events. To avoid counting a device as new again, we keep the app ID, random client ID and first receipt time separately until the record or the app is removed from our service.',
        `There is no separate analytics switch or manual queue clearing control. Deleting the app does not erase records already sent. To object, withdraw previously given consent or request deletion, email ${HARBOR_CONTACT} with the app name, platform and request. Do not include passwords or private media.`,
      ] },
      { title: 'TestFlight and feedback you send', body: ['When you use a beta through TestFlight, Apple handles testing data under its TestFlight terms, including automatically providing crash logs and beta usage data to Apple and the application provider. This is separate from TapTrail statistics.', 'Feedback you submit in TestFlight, including text or screenshots, may reach Apple and the developer. If you email support, we receive your message and attachments and use them to handle your request. Please omit server passwords, complete token-bearing links and private videos.'] },
      { title: 'Updates and contact', body: [`This policy describes the current app. The date on this page is updated when the policy changes. For privacy, device-data management or feedback enquiries, contact ${HARBOR_CONTACT}.`] },
    ],
  },
  terms: {
    intro: `Harbor is provided by ${HARBOR_COMPANY} These terms describe the current player and beta and apply alongside the Apple distribution and TestFlight terms applicable to your use.`,
    sections: [
      { title: 'The app and your media', body: ['Harbor connects to WebDAV or HTTP / HTTPS video services you configure and plays or manages local copies. Apart from its clearly labelled original demo clips, Harbor does not supply a film catalogue, content subscription or rights to third-party videos.', 'Access, play and download only files you own or are authorised to use. Follow your server’s rules and applicable law. Rights to media remain with their respective owners.'] },
      { title: 'Devices, connections and credentials', body: ['You are responsible for configuring a reachable server, maintaining your permissions, and securing your device and server credentials. Use trusted networks; HTTP is unencrypted. Harbor does not control server operators, home networks or system permissions.', 'You manage local queues, history and downloads. Deleting a local copy does not delete a server file; removing a server does not delete completed downloads. Keep important files backed up on the original server or another suitable location.'] },
      { title: 'Beta status and feature limits', body: ['When you obtain a beta through TestFlight, eligibility, compatible devices, build expiry and testing-data processing are governed by TestFlight’s displayed information and Apple’s terms. Beta software can change, stop working or contain errors. Regional availability, pricing and device requirements for the App Store release are shown in the store.', 'Playback depends on the installed build, system, device, codecs and files. Builds with VLC compatibility playback support MKV and other common containers; see Supported Formats in the app for the actual format and codec scope. Compatibility playback currently has no Teletext subtitles, Picture in Picture or AirPlay. SMB access, NAS transcoding and cross-device progress sync are not provided. Compatibility with every NAS, file or network is not guaranteed.', `${enDownloadBehavior} Offline HLS / DASH downloads are unavailable.`] },
      { title: 'App use and rights', body: ['Use Harbor on compatible devices you own or control, in accordance with applicable Apple terms. Unless permitted by applicable law, relevant open-source licences or authorisation, do not redistribute the app, impersonate its developer or use it to infringe others’ rights.', 'Rights in Harbor’s software, brand and original demo content are reserved by their respective owners. These terms do not limit consumer rights that applicable law does not allow to be excluded.', 'Third-party open-source libraries are governed by their own licences. The Open-source libraries page provides version-matched component sources, changes, licences and replacement or relinking materials. These terms do not restrict rights granted by those licences.'] },
      { title: 'Feedback, updates and contact', body: [`You may stop using Harbor or leave the beta. Updates to features, policies or terms will be described on the relevant pages. For use, copyright or support questions, contact ${HARBOR_CONTACT}. Do not send unnecessary private media or login credentials.`] },
    ],
  },
};

// Six authored product pages support discovery. Full support and legal documents
// remain Chinese/English, with their real content language and canonical URL.
export function harborCopy(language: string, section: HarborSection = 'overview'): Copy {
  const code = language.trim().replace(/_/g, '-').toLowerCase();
  const translation = section === 'overview' ? harborDiscoveryCopy[code] : undefined;
  let result = code.startsWith('zh') || code === 'yue' ? zh : en;
  if (translation && result !== zh) {
    const { metaOverview, ...overview } = translation;
    result = { ...en, ...overview, meta: { ...en.meta, overview: metaOverview } };
  }
  if (!harborMacRelease) return result;
  const mac = harborMacCopy(result.lang);
  return {
    ...result,
    meta: { ...result.meta, overview: { ...result.meta.overview, description: mac.description } },
    faq: result.faq.map((item, index) => index === result.faq.length - 1
      ? { question: mac.faqQuestion, answer: mac.faqAnswer } : item),
  };
}
export function harborSection(path: string): HarborSection {
  return path.includes('/open-source/') ? 'open-source' : path.includes('/privacy/') ? 'privacy' : path.includes('/terms/') ? 'terms' : path.includes('/support/') ? 'support' : 'overview';
}
