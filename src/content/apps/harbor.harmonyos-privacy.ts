import { HARBOR_CONTACT } from './harbor';

export const HARBOR_HARMONYOS_PRIVACY_DATE = '2026-12-15';

const zh = {
  title: '港湾播放器（鸿蒙版）隐私政策',
  appleTitle: 'Harbor（Apple 版）隐私政策',
  company: '上海树下小屋网络科技有限公司',
  intro: '港湾播放器（Harbor 鸿蒙版，下称「本应用」）由上海树下小屋网络科技有限公司提供。本政策说明鸿蒙版处理哪些信息、如何使用这些信息，以及您如何管理信息和行使权利。使用内置演示和本地媒体功能无需注册应用账号。',
  sections: [
    { title: '连接服务器和发现局域网设备', body: [
      '添加 WebDAV 服务器时，本应用使用您填写的地址、名称、用户名及可选密码测试连接，并按您的操作保存连接。浏览、播放、匹配字幕和下载时，本应用向您选定的媒体服务器发送所需请求。HTTPS 使用系统证书验证。HTTP 通信不加密，请只在您信任的网络中使用。',
      '您主动开启局域网发现时，本应用使用鸿蒙 mDNS 服务查找设备广播的服务名称、地址、端口及可用路径，并探测 WebDAV。发现过程不会使用已保存的密码。您选择的服务器运营者可能记录网络地址、访问时间和请求路径，具体处理方式以其规则为准。',
    ] },
    { title: '本机播放、文件和资料库', body: [
      '本应用在设备的应用数据目录保存连接资料、待播、播放列表、喜欢、观看记录、播放进度、书签及备注和播放设置，用于继续观看和管理资料库。最近观看记录最多保留 100 条。您提供的媒体链接可能含有访问令牌，并随相关列表或任务保存在本机。',
      '本应用可访问您通过系统文件选择器选定的文件和目录，以及您从其他应用分享的媒体。导入的媒体和字幕可在本机保存，以便后续播放。系统文件选择器决定本应用可访问的范围。',
    ] },
    { title: '下载、后台播放与系统播控', body: [
      '主动下载的媒体保存为本机副本，任务可记录来源、名称、服务器、保存位置、状态和进度。符合条件的无需服务器认证的媒体直链交给鸿蒙系统下载服务，由系统处理媒体链接与任务配置以执行或恢复下载。应用用于接回系统任务的令牌存入系统安全资产。NAS 下载由应用在前台执行。',
      '本应用向鸿蒙系统媒体控制提供媒体标题、时长、播放进度和状态，用于通知栏、锁屏和耳机控制等系统入口。音频后台播放及视频画中画取决于设备和系统能力。',
    ] },
    { title: '系统权限', body: [
      '网络权限（ohos.permission.INTERNET）用于发现和连接媒体源。您同意使用统计后，应用还会使用网络向 IPinfo 查询国家或地区代码，并向我们发送使用统计。移动版使用网络状态权限（ohos.permission.GET_NETWORK_INFO）检测下载时的网络中断和恢复。持久化数据权限（ohos.permission.STORE_PERSISTENT_DATA）用于将可恢复的 NAS 连接资料保存到系统安全资产。在支持的手机和平板上，您同意统计后，应用还会使用此权限保存第 8 节所述的安装信息。后台运行权限（ohos.permission.KEEP_BACKGROUND_RUNNING）用于播放时申请系统媒体连续任务，支持音频后台播放和视频画中画。文件与字幕访问由系统文件选择器、分享和系统授权控制。',
    ] },
    { title: '存储、保留和对外提供', body: [
      '服务器密码保存在鸿蒙系统安全资产（Asset Store），不会写入本地资料库文件。连接资料和凭据可能在卸载后由系统保留，并在同一设备重新安装时恢复。本应用不使用这些资料进行跨设备同步。应用数据和本机媒体的系统备份与恢复遵循设备设置。',
      '本应用不集成广告 SDK，也不主动向开发者服务器上传您的资料库、私人媒体、NAS 登录信息或观看记录。播放和下载所需请求发送给您选定的服务器。系统提供文件、网络、播控和后台任务服务，并按其规则处理相关信息。',
      '您主动发送支持邮件时，我们会接收您提供的邮箱、正文和附件，用于处理您的联系事项。请勿发送服务器密码、含访问令牌的完整链接或不必要的私人媒体。',
    ] },
    { title: '管理数据和行使权利', body: [
      '在「资源库」可编辑或移除服务器。移除时会删除已保存的连接、对应凭据和相关在线记录，并取消相关未完成下载。已完成的副本可在「本地媒体」单独删除，原服务器文件仍由您在服务器上管理。若不希望卸载后恢复连接，请先在应用内移除相应服务器。',
      '您可在应用中管理观看记录、待播、喜欢、播放列表、书签及本地文件。同一个链接若出现在多个列表中，请分别管理。您可以取消文件选择、停止下载，或移除不再使用的连接。',
      `您可发邮件至 ${HARBOR_CONTACT}，请求访问、复制、更正、删除个人信息或撤回同意。请注明「港湾播放器鸿蒙版」和请求内容，我们会核实必要信息并依法处理。`,
    ] },
    { title: '未成年人保护与政策更新', body: [
      '未满十四周岁的用户请在监护人指导下阅读本政策，并在获得监护人同意后使用。监护人可以通过本页联系方式咨询或提出个人信息权利请求。',
      '我们会在本页公布政策更新及生效日期。依法需要重新取得同意时，我们会在开展相关信息处理前告知并征求同意。您可以在移动版的「更多」→「隐私设置」或智慧屏的「关于 Harbor」→「隐私设置」中选择「阅读完整隐私政策」，随时查阅本政策。',
    ] },
    { title: '移动版和电视版的使用统计', body: [
      '使用统计默认关闭。首次启动时，您可以在隐私提示中选择「同意」或「不同意」。只有在您同意后，Harbor 才会收集和发送使用统计。移动版和电视版分别保存您的选择，分别统计。我们仅用这些信息了解使用情况和改进应用，不与您的个人身份关联。拒绝或撤回同意均不影响播放。',
      '启用统计后，我们自研的 TapTrail SDK（0.3.0 版）在前台开始统计时记录一次打开，之后每次回到前台时再记录一次，用于统计新增、日活和打开次数。应用退到后台时，TapTrail 停止联网，将本次前台使用时长暂存在本机，下次进入前台再尝试发送。前台使用时长不包括后台播放时间。应用不发送周期性心跳包。TapTrail 通过 HTTPS 发送随机客户端标识、随机事件编号、事件类型、事件发生时间、平台、应用版本和包名。统计不包含媒体内容、文件名、服务器地址、登录信息或观看记录。',
      '在支持的手机和平板上，TapTrail 将本应用的随机客户端标识、安装标记和累计重装次数保存在本机的系统安全资产（Asset Store）中，不跨设备同步。卸载后，这些信息可能仍保留在本机。在同一设备上重装后，如果您重新同意统计且能读到原有记录，TapTrail 会沿用原标识，记录重装事件（app_reinstall）并发送累计重装次数。电视和二合一设备仅在应用沙箱内保存随机标识，不统计重装。',
      '为了解使用情况的地区分布，您同意统计后，应用在前台时会直接向 IPinfo（https://ipinfo.io/json）查询国家或地区。IPinfo 可看到请求的公网 IP 地址。TapTrail 仅读取返回的两位字母代码，并在可用时随事件发送给我们。查询最多等待 2 秒。查询失败时仍会发送事件，我们的服务也可根据请求的来源 IP 地址补全代码。此过程不使用定位权限或 GPS 坐标。',
      'TapTrail 在本机暂存待发送的事件，队列上限为 1,000 条或 2 MiB，以先达到的限制为准。入队或发送时会丢弃超过 7 天的事件，收到服务器完整回执后清理对应记录。网络故障或回执不完整时，TapTrail 会在前台重试。服务器滚动保留最近 90 个自然日的事件明细。为避免重复计算新增，服务器保留随机客户端标识和首次上报时间，直至相应数据或应用从统计服务中移除。',
      '您可以随时在「隐私设置」中选择「关闭使用统计」来撤回同意。TapTrail 随即停止收集、发送和重试，清理本机待发送的事件、随机客户端标识、安装标记和重装次数。若清理中断，应用会在下次启动或重新启用统计前重试清理。清理完成前，统计保持关闭。',
    ] },
  ],
};

const en = {
  title: 'Harbor for HarmonyOS Privacy Policy',
  appleTitle: 'Harbor for Apple Platforms Privacy Policy',
  company: 'Shanghai Shuxia Xiaowu Network Technology Co., Ltd.',
  intro: 'Harbor for HarmonyOS is provided by Shanghai Shuxia Xiaowu Network Technology Co., Ltd. This policy explains what the HarmonyOS app processes, how it is used, and how you can manage your information and exercise your rights. You can use the built-in demos and local media without a Harbor account.',
  sections: [
    { title: 'Server connections and local discovery', body: [
      'When you add a WebDAV server, Harbor uses the address, name, username and optional password you enter to test the connection and save it if you choose. Browsing, playing, matching subtitles and downloading send requests to your selected media server. HTTPS uses system certificate validation. HTTP is unencrypted and should only be used on a network you trust.',
      'When you start local discovery, Harbor uses HarmonyOS mDNS to read advertised service names, addresses, ports and available paths and checks for WebDAV. Discovery does not use saved passwords. The server you select may log your network address, request time and requested paths under its own policies.',
    ] },
    { title: 'Playback, files and your local library', body: [
      'Harbor keeps connection details, the queue, playlists, favorites, watch history, progress, bookmarks and notes, and playback preferences in the app data directory. This helps you manage the library and resume playback. Recent history holds up to 100 entries. A media URL you provide may contain an access token and be stored locally with relevant lists or tasks.',
      'Harbor can access files and folders you select with the system picker and media you share to Harbor. Imported media and subtitles can be retained locally for later playback. The system picker controls the scope of file access.',
    ] },
    { title: 'Downloads, background playback and media controls', body: [
      'Harbor stores downloaded media as local copies. Tasks can record a source, title, server, destination, status and progress. For eligible direct media links that do not require server authentication, the HarmonyOS download service receives the URL and task settings to run or resume the download. Harbor saves its task-recovery token in the system Asset Store. NAS downloads run while the app is in the foreground.',
      'Harbor sends media titles, duration, position and playback state to system media controls used by notifications, the lock screen and headsets. Background audio and video picture-in-picture depend on your device and system capabilities.',
    ] },
    { title: 'System permissions', body: [
      'Network access (ohos.permission.INTERNET) lets Harbor discover and connect to media sources. If you agree to usage statistics, Harbor also uses network access to request a country or region code from IPinfo and send usage statistics to us. The mobile app uses network status access (ohos.permission.GET_NETWORK_INFO) to detect connection loss and recovery during downloads. Harbor uses persistent storage access (ohos.permission.STORE_PERSISTENT_DATA) to keep recoverable NAS connection details in the system Asset Store. On supported phones and tablets, it also uses this permission to retain the installation information described in section 8 if you agree to usage statistics. Background operation (ohos.permission.KEEP_BACKGROUND_RUNNING) allows the app to request a system continuous task while media is playing and supports background audio and picture-in-picture. Access to files and subtitles is controlled by the system picker, sharing and system authorization.',
    ] },
    { title: 'Storage, retention and sharing', body: [
      'Harbor stores server passwords in the HarmonyOS Asset Store, outside the local library file. The system may keep connection details and credentials after uninstalling and restore them when Harbor is reinstalled on the same device. Harbor does not use these details for cross-device sync. The device settings govern backups and restore of app data and local media.',
      'Harbor does not integrate advertising SDKs or proactively upload your library, private media, NAS credentials or watch history to the developer. Play and download requests go to the servers you choose. HarmonyOS provides the file, network, media-control and background task services and processes associated information under its own rules.',
      'If you email support, we receive the address, message and attachments you provide and use them to respond to your request. Please do not send server passwords, complete URLs that contain access tokens or unnecessary private media.',
    ] },
    { title: 'Managing data and exercising your rights', body: [
      'You can edit or remove servers in Library. Removing a server clears its saved connection, password and related online records and cancels related unfinished downloads. You can delete completed copies in Local Media. Original server files remain under your control on the server. Remove a saved connection in Harbor before uninstalling if you do not want it restored on the same device.',
      'You can manage history, queues, favorites, playlists, bookmarks and local files in the app. If a URL appears in several lists, manage each copy separately. You can cancel a file selection, stop a download or remove a connection you no longer use.',
      `You can email ${HARBOR_CONTACT} to request access, a copy, correction or deletion of personal information, or to withdraw consent. Identify Harbor for HarmonyOS and describe your request. We will verify the necessary information and handle the request as required by applicable law.`,
    ] },
    { title: 'Children and policy updates', body: [
      'Users under 14 should read this policy with a parent or guardian and use Harbor with their consent. Parents and guardians can use the contact on this page to ask questions or exercise personal information rights.',
      'We publish policy updates and their effective date on this page. Where the law requires renewed consent, we will inform you and ask for it before the relevant processing. To read this policy at any time, open More → Privacy Settings on mobile or About Harbor → Privacy Settings on TV and select Read the full Privacy Policy.',
    ] },
    { title: 'Usage statistics on mobile devices and TVs', body: [
      'Usage statistics are off by default. On first launch, you can choose “Agree” or “Decline” in the privacy notice. Harbor collects and sends usage statistics only if you agree. The mobile and TV apps save your choices and measure usage separately. We use this information only to understand usage and improve Harbor. We do not link it to your personal identity. You can still play media if you decline or withdraw consent.',
      'Once you agree, our TapTrail SDK (version 0.3.0) records an app open when it first starts collecting statistics in the foreground and each time Harbor returns to the foreground. We use these events to count new installations, daily active installations and app opens. When Harbor moves to the background, TapTrail stops network requests and saves the time spent in the foreground on your device. It tries to send that record when you next return. This excludes background playback time. Harbor sends no periodic heartbeats. TapTrail sends random client and event IDs, event type and time, platform, app version and bundle name over HTTPS. These statistics exclude media, file names, server addresses, credentials and watch history.',
      'On supported phones and tablets, TapTrail stores a random client ID specific to Harbor, an installation marker and a running reinstall count in the HarmonyOS Asset Store on your device. These records do not sync across devices and may remain after uninstalling Harbor. After you reinstall Harbor on the same device, TapTrail reuses the original ID only if you agree again and it can read the saved records. It then records a reinstall event (app_reinstall) and sends the updated count. TVs and 2-in-1 devices keep the random ID only in the app sandbox and do not count reinstalls.',
      'If you agree to usage statistics, Harbor requests a country or region code directly from IPinfo (https://ipinfo.io/json) while the app is in the foreground. IPinfo sees the public IP address of the request. TapTrail reads only the two-letter code and includes it with events when available. The lookup takes up to two seconds. If it fails, TapTrail still sends the events. Our service may infer the code from the source IP address. This process uses no location permissions or GPS coordinates.',
      'TapTrail stores up to 1,000 pending events or 2 MiB on your device, whichever comes first. It discards records older than seven days when adding or sending events and removes records once the server sends a complete receipt. If the network fails or the receipt is incomplete, TapTrail retries while the app is in the foreground. Our service keeps a rolling 90 calendar days of event details. To avoid double counting, it retains the random client ID and first receipt time until the corresponding data or app is removed from the service.',
      'To withdraw your consent at any time, choose Turn Off Usage Statistics in Privacy Settings. TapTrail stops collecting and sending events, cancels retries and clears pending events, the random client ID, the installation marker and the reinstall count from your device. If cleanup is interrupted, Harbor retries at the next launch or before you turn statistics back on. Statistics stay off until cleanup is complete.',
    ] },
  ],
};

export function harborHarmonyosPrivacy(language: string) {
  return language === 'zh-Hans' ? zh : en;
}
