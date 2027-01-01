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
        guide: '鱼丸引导', skipAll: '跳过引导', back: '上一步', next: '下一步', later: '跳过', steps: ['模型', '外部智能体', '第一句话'],
        stepOf: (n, all, name) => `第 ${n} 步，共 ${all} 步：${name}`,
        model: {
          title: '给鱼丸选模型', lead: '先添加供应商，再选模型。', chosen: '默认模型', about: '和你沟通，统筹一切任务，但不负责具体的执行。', effort: '推理强度',
          tasks: '任务会话模型', tasksAbout: '具体工作的执行者，主要和鱼丸沟通。', follow: '跟随默认模型',
          problem: { gone: '该模型不可用。在你另选模型或改回跟随之前，任务会话会失败。', effort: '该模型不支持已保存的推理强度。在你另选强度或模型之前，任务会话会失败。' }, none: '请选择模型', empty: '先添加一个供应商',
          standard: '默认', failed: '没有保存，请再选一次', missing: '先选一个默认模型，或者点「跳过」',
        },
        agents: {
          title: '接入外部智能体', lead: '用于实际执行工作的外部工具', row: '接入现有 DSH', join: '接入', another: '再接入一个',
          state: { connected: '已连接', connecting: '连接中', failed: '失败', 'not-set': '未设置' }, here: '当前 DSH', loading: '加载中……', unread: '连接状态不可读', retry: '重试',
          engine: {
            use: '开启', looking: '正在这台电脑上查找编程助手', unread: '没能查到这台电脑上有哪些编程助手', found: '这台电脑上已经装好并登录，鱼丸可以直接用', on: '已开启，用的是它自己的登录和额度', unsaved: '没有保存，请再试一次',
            reason: { 'not-installed': '这台电脑上没有找到', 'too-old': '版本太旧，更新它以后就能用', untested: '鱼丸还没有在这个系统上测过它，这里暂时不能用', newer: '鱼丸还没有测过这个版本，在设置的「连接」里给它开了完全访问才能用', 'not-signed-in': '已经装好，还没有登录。先在它自己里面登录', failed: '已经装好，但没有回应' },
          },
          local: {
            name: '本地 DSH', install: '安装', start: '启动', retry: '重试', cancel: '取消', move: '更改端口', lost: '等待连接',
            state: { absent: '启动嵌入式子实例', working: '安装中', running: '已连接', stopping: '停止中', stopped: '已停止', failed: '未运行' },
            step: { prepare: '准备中', start: '启动中', pair: '配对中', connect: '连接中' },
            model: { none: '无可用模型，前往子实例「设置 > 模型」添加', login: '模型未登录，前往子实例「设置 > 模型」登录' }, open: '打开子实例',
            problem: { disk: '硬盘空间不足', port: '端口被占用', start: '启动失败', ended: '意外退出', connect: '连接失败', token: '连接被禁用，前往子实例「插件 > MCP connector」启用', save: '保存失败，下次仍会启动', remove: '删除失败' },
          },
        },
        join: {
          title: '接入现有 DSH', lead: '安装连接器并填入 token', one: '退出该 DSH，在其电脑上运行', two: '重新打开，前往「插件 > MCP connector」新建并复制 token',
          three: '粘贴 token 和网页地址', url: '网页地址', token: 'token', copy: '复制', copied: '已复制', go: '连接', stop: '取消', back: '返回', waiting: '连接中', empty: 'token 和地址不能为空',
          refused: 'token 无效', unreachable: '连接失败，检查该 DSH 和连接器是否运行', incompatible: '连接器版本过时', unproven: '无法验证该 DSH，token 未发送，更新连接器至 1.5.0 以上',
          'target-duplicate': '地址已接入', 'target-invalid': '地址无效', 'target-insecure': '其他电脑上的 DSH 需使用 https 地址', failed: '保存失败',
        },
        say: { title: '都准备好了', lead: '想做什么，跟我说一声就行。', field: '跟鱼丸说第一句话', enter: '直接进入鱼丸', unready: '还差一个模型', placeholder: '发消息或创建任务', send: '发送', tips: ['你能帮我做什么？', '看看我的项目，告诉我下一步做什么'], noModel: '还没有选模型，鱼丸现在回复不了。', choose: '去选模型', notReady: '主会话还没准备好，请稍等再发', unsent: '这句还没有发：主会话里有一条没发出的消息，先发出或清空它', show: '跳转到消息' },
        prompt: { text: '还没有选模型，鱼丸现在回复不了。', open: '打开引导', drawUnsent: '输入框里还有没发的内容，所以没有填入 /fishball-icon' },
        note: '以后你可以在这里找到我！',
      }),
      en: Object.freeze({
        guide: 'Fishball guide', skipAll: 'Skip guide', back: 'Back', next: 'Next', later: 'Skip', steps: ['Model', 'External agents', 'First message'],
        stepOf: (n, all, name) => `Step ${n} of ${all}: ${name}`,
        model: {
          title: 'Choose models for Fishball', lead: 'Add a provider, then choose the models.', chosen: 'Default model', about: 'Talks with you and coordinates every task, but does none of the work itself.', effort: 'Reasoning effort',
          tasks: 'Task session model', tasksAbout: 'Does the actual work, and mostly talks with Fishball.', follow: 'Follow default model',
          problem: { gone: 'This model is not available. Task sessions fail until you choose another or follow the default model.', effort: 'This model does not support the saved reasoning effort. Task sessions fail until you choose another effort or model.' }, none: 'Choose a model', empty: 'Add a provider first',
          standard: 'Default', failed: 'Not saved. Choose again.', missing: 'Choose a default model first, or press Skip.',
        },
        agents: {
          title: 'Connect External Agents', lead: 'External tools that do the actual work', row: 'Connect an existing DSH', join: 'Connect', another: 'Connect Another',
          state: { connected: 'Connected', connecting: 'Connecting', failed: 'Failed', 'not-set': 'Not Set' }, here: 'This DSH', loading: 'Loading…', unread: 'Connection Status Unreadable', retry: 'Retry',
          engine: {
            use: 'Turn On', looking: 'Looking for coding agents on this computer', unread: 'The coding agents on this computer could not be read', found: 'Installed and signed in on this computer. Fishball can use it as it is.', on: 'On. It uses its own sign-in and quota.', unsaved: 'Not saved. Try again.',
            reason: { 'not-installed': 'Not found on this computer', 'too-old': 'This version is too old. It can be used once it is updated.', untested: 'Fishball has not been tested with it on this system yet, so it cannot be used here.', newer: 'Fishball has not been tested with this version yet. It can be used only with full access, which you switch on in Settings, under Connections.', 'not-signed-in': 'Installed, but not signed in. Sign in inside the agent itself first.', failed: 'Installed, but it did not answer.' },
          },
          local: {
            name: 'Local DSH', install: 'Install', start: 'Start', retry: 'Retry', cancel: 'Cancel', move: 'Change Port', lost: 'Waiting to Connect',
            state: { absent: 'Start an embedded child instance', working: 'Installing', running: 'Connected', stopping: 'Stopping', stopped: 'Stopped', failed: 'Not Running' },
            step: { prepare: 'Preparing', start: 'Starting', pair: 'Pairing', connect: 'Connecting' },
            model: { none: 'No available model, add one in the child instance: Settings > Models', login: 'Model not signed in, sign in in the child instance: Settings > Models' }, open: 'Open Child Instance',
            problem: { disk: 'Not Enough Disk Space', port: 'Port in Use', start: 'Start Failed', ended: 'Quit Unexpectedly', connect: 'Connection Failed', token: 'Connection disabled, enable it in the child instance: Plugins > MCP connector', save: 'Save failed, will start again next time', remove: 'Remove Failed' },
          },
        },
        join: {
          title: 'Connect an Existing DSH', lead: 'Install the connector and enter its token', one: 'Quit that DSH, then run on its computer', two: 'Reopen it, then create and copy a token in Plugins > MCP connector',
          three: 'Paste the token and web address', url: 'Web Address', token: 'Token', copy: 'Copy', copied: 'Copied', go: 'Connect', stop: 'Cancel', back: 'Back', waiting: 'Connecting', empty: 'Token and address are required',
          refused: 'Invalid Token', unreachable: 'Connection failed, check that the DSH and its connector are running', incompatible: 'Connector Outdated', unproven: 'DSH not verified, token not sent, update its connector to 1.5.0 or later',
          'target-duplicate': 'Already Connected', 'target-invalid': 'Invalid Address', 'target-insecure': 'A DSH on another computer needs an https address', failed: 'Save Failed',
        },
        say: { title: 'You are all set', lead: 'Just tell me what you want to do.', field: 'Say something to Fishball', enter: 'Open Fishball', unready: 'One model to go', placeholder: 'Send a message or create a task', send: 'Send', tips: ['What can you do for me?', 'Look at my project and tell me what to do next'], noModel: 'No model is chosen yet, so Fishball cannot reply.', choose: 'Choose a Model', notReady: 'The main session is not ready yet. Wait a moment, then send.', unsent: 'Not sent: the main session has an unsent message. Send or clear that one first.', show: 'Jump to Message' },
        prompt: { text: 'No model is chosen yet, so Fishball cannot reply.', open: 'Open the Guide', drawUnsent: 'The composer still holds something unsent, so /fishball-icon was not filled in.' },
        note: 'You can find me here from now on!',
      }),
    })
    return { part: () => Object.freeze({ WORDS }) }
  },
})
