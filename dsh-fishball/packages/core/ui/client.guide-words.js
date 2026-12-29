/**
 * The first-run guide's words (docs/design/first-run-guide.md), in both languages, and the names it uses in the
 * page. A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-words.js',
  factory() {
    const WORDS = Object.freeze({
      zh: Object.freeze({
        guide: '鱼丸引导', skipAll: '跳过引导', back: '上一步', next: '下一步', later: '跳过', steps: ['模型', '编程助手', '插件', '第一句话'],
        stepOf: (n, all, name) => `第 ${n} 步，共 ${all} 步：${name}`,
        model: {
          title: '给鱼丸选一个模型', lead: '鱼丸用它思考和回复。先添加供应商，再选默认模型。', chosen: '默认模型', about: '鱼丸思考、回复和处理任务都用它。编程助手用它们自己的模型。', effort: '思考强度', none: '请选择模型', empty: '先添加一个供应商',
          standard: '默认', failed: '没有保存，请再选一次', missing: '先选一个默认模型，或者点「跳过」',
        },
        agents: {
          title: '接入编程助手', lead: '鱼丸把写代码的活交给它们。', row: '已经装好 DSH 的话，把它接进来', join: '接入现有的', another: '再接入一个',
          state: { connected: '已接入', connecting: '正在连接', failed: '连不上', 'not-set': '还没有接入' }, here: '这台 DSH', loading: '正在查看', unread: '读不到连接状态', retry: '重试',
          engine: {
            use: '开启', looking: '正在这台电脑上查找编程助手', unread: '没能查到这台电脑上有哪些编程助手', found: '这台电脑上已经装好并登录，鱼丸可以直接用', on: '已开启，用的是它自己的登录和额度', unsaved: '没有保存，请再试一次',
            reason: { 'not-installed': '这台电脑上没有找到', 'too-old': '版本太旧，更新它以后就能用', untested: '鱼丸还没有在这个系统上测过它，这里暂时不能用', newer: '鱼丸还没有测过这个版本，在设置的「连接」里给它开了完全访问才能用', 'not-signed-in': '已经装好，还没有登录。先在它自己里面登录', failed: '已经装好，但没有回应' },
          },
          local: {
            name: '本地 DSH', install: '安装', start: '启动', retry: '重试', cancel: '取消', move: '更改启动端口', lost: '正在运行，等鱼丸连上',
            state: { absent: '还没有 DSH？点一下就装好，会把刚才选的模型复制一份过去，占约 350 MB 内存', working: '正在安装', running: '已接入', stopping: '正在停止', stopped: '已经装好，现在停着', failed: '没有运行' },
            step: { prepare: '正在准备文件夹', start: '正在启动', pair: '正在和鱼丸配对', connect: '正在连接' },
            model: { none: '已接入，但它还没有能用的模型。打开它的页面，在「设置 > 模型」里设一个', login: '已接入，但复制过去的模型要用账号登录，登录不会一起复制。打开它的页面，在「设置 > 模型」里登录或换一个' }, open: '打开它的页面',
            problem: { disk: '硬盘快满了，腾出一些空间再试', port: '它的端口被别的程序占用了', start: '没有启动起来', ended: '它自己退出了，会话都还在', connect: '它启动了，但鱼丸连不上', token: '在它自己的页面里，鱼丸的连接被关掉了。在「插件 > MCP connector」里重新打开，再点重试', save: '已经停止，但没能保存，下次打开鱼丸时它又会启动', remove: '上次没有删干净' },
          },
        },
        join: {
          title: '接入现有的 DSH', lead: '在那台 DSH 上装连接器，拿到 token，再贴到这里。', one: '退出那台 DSH，在它的电脑上运行', two: '重新打开它，进入「插件 → MCP connector」，点「新建 token」，然后复制',
          three: '把 token 和那台 DSH 的网页地址贴过来', url: '网页地址', token: 'token', copy: '复制', copied: '已复制', go: '连接', stop: '取消', back: '返回', waiting: '正在连接', empty: 'token 和地址都要填',
          refused: 'token 不对，回到那台 DSH 新建一个再贴过来', unreachable: '连不上这个地址。确认那台 DSH 开着，连接器也装好了', incompatible: '那台 DSH 上的连接器版本太旧，更新后再连', unproven: '没法确认这是你的 DSH，令牌没有发出去。把那台 DSH 的连接器更新到 1.5.0 以上，再连一次',
          'target-duplicate': '这个地址已经接入了', 'target-invalid': '这不是能用的网页地址', 'target-insecure': '别的电脑上的 DSH 要用 https 开头的地址', failed: '没有保存，请再试一次',
        },
        plugins: {
          title: '给鱼丸装插件', lead: '装不装都行，以后在「插件」里也能装。', install: '安装', doing: '正在安装', done: '已装好', retry: '重试',
          about: { 'dsh-mnemon': '跨会话记住你的偏好和约定，存在本机，任务会话也能用。装上就能用；它会在后台多调用几次模型，可以在它的插件页里关掉「空闲审查」。' },
          placeholder: 'npm 包名，或文件夹的完整路径', restart: '已装好，重启 Fishball 后生效', unread: '读不到推荐列表', allow: '允许并继续', refuse: '不装了',
          build: (names) => `要运行 ${names} 的安装脚本才能装完`, failed: (why) => `没装上：${why}`,
          why: { network: '暂时无法连接 npm', 'not-found': 'npm 上没有这个包', 'not-bundle': '这不是 DSH 插件', incompatible: '和现在的 DSH 版本不合', folder: '这个文件夹里没有能装的 DSH 插件', busy: '正在装别的插件，等它装完再试', unknown: '安装出错了' },
        },
        say: { title: '跟鱼丸说第一句话', lead: '说你想做的事就行。', placeholder: '发消息或创建任务', send: '发送', tips: ['你能帮我做什么？', '看看我的项目，告诉我下一步做什么'], noModel: '还没有选模型，鱼丸现在回复不了。', choose: '去选模型', notReady: '主会话还没准备好，请稍等再发', unsent: '这句还没有发：主会话里有一条没发出的消息，先发出或清空它', show: '跳转到消息' },
        prompt: { text: '还没有选模型，鱼丸现在回复不了。', open: '打开引导' },
        note: '以后你可以在这里找到我！',
      }),
      en: Object.freeze({
        guide: 'Fishball guide', skipAll: 'Skip guide', back: 'Back', next: 'Next', later: 'Skip', steps: ['Model', 'Coding agents', 'Plugins', 'First message'],
        stepOf: (n, all, name) => `Step ${n} of ${all}: ${name}`,
        model: {
          title: 'Choose a model for Fishball', lead: 'Fishball thinks and replies with it. Add a provider, then choose the default model.', chosen: 'Default model', about: 'Fishball thinks, replies and handles tasks with it. Coding agents use their own models.', effort: 'Reasoning effort', none: 'Choose a model', empty: 'Add a provider first',
          standard: 'Default', failed: 'Not saved. Choose again.', missing: 'Choose a default model first, or press Skip.',
        },
        agents: {
          title: 'Connect coding agents', lead: 'Fishball hands coding work to them.', row: 'If you already have a DSH, connect it here', join: 'Connect Existing', another: 'Connect Another',
          state: { connected: 'Connected', connecting: 'Connecting', failed: 'Not reachable', 'not-set': 'Not connected yet' }, here: 'This DSH', loading: 'Checking', unread: 'The connection state could not be read', retry: 'Try Again',
          engine: {
            use: 'Turn On', looking: 'Looking for coding agents on this computer', unread: 'The coding agents on this computer could not be read', found: 'Installed and signed in on this computer. Fishball can use it as it is.', on: 'On. It uses its own sign-in and quota.', unsaved: 'Not saved. Try again.',
            reason: { 'not-installed': 'Not found on this computer', 'too-old': 'This version is too old. It can be used once it is updated.', untested: 'Fishball has not been tested with it on this system yet, so it cannot be used here.', newer: 'Fishball has not been tested with this version yet. It can be used only with full access, which you switch on in Settings, under Connections.', 'not-signed-in': 'Installed, but not signed in. Sign in inside the agent itself first.', failed: 'Installed, but it did not answer.' },
          },
          local: {
            name: 'Local DSH', install: 'Install', start: 'Start', retry: 'Try Again', cancel: 'Cancel', move: 'Change Port', lost: 'Running, waiting for Fishball to connect',
            state: { absent: 'No DSH yet? One click sets one up. It gets a copy of the model you just chose, and takes about 350 MB of memory.', working: 'Installing', running: 'Connected', stopping: 'Stopping', stopped: 'Installed, but stopped', failed: 'Not running' },
            step: { prepare: 'Preparing its folder', start: 'Starting', pair: 'Pairing with Fishball', connect: 'Connecting' },
            model: { none: 'Connected, but it has no model that it can use yet. Open its page and set one up in Settings > Models.', login: 'Connected, but the copied model signs in with an account, and a sign-in is not copied. Open its page, then sign in or choose another model in Settings > Models.' }, open: 'Open Its Page',
            problem: { disk: 'The disk is too full. Free some space, then try again.', port: 'Another program uses its port.', start: 'It did not start.', ended: 'It ended by itself. Its sessions are kept.', connect: 'It runs, but Fishball cannot connect to it.', token: 'Fishball’s access is switched off on its own page. Switch it on again there, in Plugins > MCP connector, then try again.', save: 'It has stopped, but that could not be saved, so it will start with Fishball again.', remove: 'It was not removed completely.' },
          },
        },
        join: {
          title: 'Connect an existing DSH', lead: 'Install the connector on that DSH, get a token, and paste it here.', one: 'Quit that DSH, then run this on its computer', two: 'Open it again, go to Plugins → MCP connector, click New token, then copy it',
          three: 'Paste the token and the web address of that DSH', url: 'Web address', token: 'Token', copy: 'Copy', copied: 'Copied', go: 'Connect', stop: 'Cancel', back: 'Back', waiting: 'Connecting', empty: 'Fill in both the token and the address.',
          refused: 'The token is not valid. Create a new one on that DSH and paste it.', unreachable: 'This address cannot be reached. Check that the DSH is running and has the connector.', incompatible: 'The connector on that DSH is too old. Update it, then connect again.', unproven: 'This may not be your DSH, so the token was not sent. Update the connector there to 1.5.0 or later, then connect again.',
          'target-duplicate': 'This address is already connected.', 'target-invalid': 'This is not a web address that can be used.', 'target-insecure': 'A DSH on another computer needs an address that starts with https.', failed: 'Not saved. Try again.',
        },
        plugins: {
          title: 'Add plugins to Fishball', lead: 'This is optional. You can install it later under Plugins.', install: 'Install', doing: 'Installing', done: 'Installed', retry: 'Try Again',
          about: { 'dsh-mnemon': 'Remembers your preferences and rules across sessions, on your computer, and tasks can use them too. Works once installed; it makes a few extra model calls in the background. To stop them, switch off Idle review on its page under Plugins.' },
          placeholder: 'npm package, or full path of a folder', restart: 'Installed. It starts working after Fishball restarts.', unread: 'The recommended list could not be read', allow: 'Allow and Continue', refuse: 'Do Not Install',
          build: (names) => `It has to run the install scripts of ${names}`, failed: (why) => `Not installed: ${why}`,
          why: { network: 'npm cannot be reached right now', 'not-found': 'npm has no such package', 'not-bundle': 'this is not a DSH plugin', incompatible: 'it does not fit this DSH version', folder: 'this folder has no DSH plugin that can be installed', busy: 'another plugin is being installed, try again after it', unknown: 'the installation failed' },
        },
        say: { title: 'Say something to Fishball', lead: 'Just say what you want to do.', placeholder: 'Send a message or create a task', send: 'Send', tips: ['What can you do for me?', 'Look at my project and tell me what to do next'], noModel: 'No model is chosen yet, so Fishball cannot reply.', choose: 'Choose a Model', notReady: 'The main session is not ready yet. Wait a moment, then send.', unsent: 'Not sent: the main session has an unsent message. Send or clear that one first.', show: 'Jump to Message' },
        prompt: { text: 'No model is chosen yet, so Fishball cannot reply.', open: 'Open the Guide' },
        note: 'You can find me here from now on!',
      }),
    })
    return { part: () => Object.freeze({ WORDS }) }
  },
})
