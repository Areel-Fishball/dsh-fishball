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
        guide: '鱼丸引导', scene: '鱼丸和你的智能体', skipAll: '跳过引导', back: '上一步', next: '下一步', later: '跳过', steps: ['智能体', '模型', 'DSH', '第一句话'],
        stepOf: (n, all, name) => `第 ${n} 步，共 ${all} 步：${name}`,
        agents: {
          intro: { title: '带上你已有的智能体', lead: 'DSH-NTR 是一个第三方插件，让你电脑上的 AI 智能体来驱动鱼丸。想用订阅而不是 API，就需要安装它。' },
          installing: { title: '正在接上它们', lead: '正在安装 DSH-NTR。' },
          choose: { title: '点一下，让它加入', lead: '按一下就能接入，接入后由它们来驱动鱼丸。' },
          all: { title: '都跟上了', lead: '接下来选一个默认模型。' }, none: '未找到智能体',
          install: '安装 DSH-NTR', busy: '正在安装…', api: 'API 接入', press: '接入', retry: '重试',
          other: { tile: '其他', title: '接入其他智能体', lead: '选一个，或者自行配置。', who: '智能体', missing: '未安装，先在电脑上安装它', own: '自行配置', name: '名称', command: '启动命令', go: '接入' },
          connected: '已接入', state: { missing: '未安装', connecting: '接入中……', 'signed-out': '未登录', silent: '未响应', unsupported: '不支持' },
        },
        model: {
          title: '喂它一个默认模型', lead: '它和你沟通，统筹一切任务，但不负责具体的执行。', label: '默认模型', none: '请选择模型', empty: '还没有模型，先添加一个供应商。',
          tasks: { title: '再喂一个干活的模型', lead: '任务会话用它完成实际工作，最好选强模型。', label: '任务会话模型', follow: '跟随默认模型' },
          effort: '推理强度', standard: '默认', add: '添加供应商', manage: '管理供应商', failed: '保存失败', unfit: '不支持已选的推理强度，请另选',
          form: { lead: '保存后，它的模型会游过来。', done: '返回模型' },
          test: {
            testing: '测试中……', ok: '配置成功', again: '重新测试',
            problem: { 'sign-in': '未登录，或 API Key 无效', model: '该模型不可用，请另选一个', quota: '额度已用完，请另选一个', busy: '请求过多，稍后重新测试', unreachable: '连接失败，检查网络和 API 地址', silent: '未响应，检查供应商或智能体', failed: '测试失败，检查供应商或智能体的配置' },
          },
        },
        dsh: {
          title: '再拼一条干活的小鱼', lead: '工作会话在本地 DSH 里运行，鱼丸这边的设置会复制过去一份。', loading: '加载中……', unread: '读取失败', retry: '重试', ok: '已连接',
          install: '安装本地 DSH', start: '启动本地 DSH', cancel: '取消', move: '更改端口', open: '打开子实例', other: '接入现有 DSH', model: '子实例的默认模型', none: '请选择模型',
          step: { prepare: '准备中', start: '启动中', pair: '配对中', connect: '连接中' }, working: '安装中', stopping: '停止中', stopped: '已停止', failed: '未运行', waiting: '等待连接', copying: '正在复制设置', unsaved: '保存失败',
          needs: { none: '无可用模型，前往子实例「设置 > 模型」添加', login: '模型未登录，前往子实例「设置 > 模型」登录', plugins: '部分插件安装失败，前往子实例「插件」安装' },
          problem: { disk: '硬盘空间不足', port: '端口被占用', start: '启动失败', ended: '意外退出', connect: '连接失败', token: '连接被禁用，前往子实例「插件 > MCP connector」启用', save: '保存失败，下次仍会启动', remove: '删除失败' },
          join: {
            title: '接入现有 DSH', lead: '安装连接器并填入 token', one: '退出该 DSH，在其电脑上运行', two: '重新打开，前往「插件 > MCP connector」新建并复制 token',
            three: '粘贴 token 和网页地址', url: '网页地址', token: 'token', copy: '复制', copied: '已复制', go: '连接', cancel: '取消', waiting: '连接中', apart: '未连接', empty: 'token 和地址不能为空',
            refused: 'token 无效', unreachable: '连接失败，检查该 DSH 和连接器是否运行', incompatible: '连接器版本过时', unproven: '无法验证该 DSH，token 未发送，更新连接器至 1.5.0 以上',
            'target-duplicate': '地址已接入', 'target-invalid': '地址无效', 'target-insecure': '其他电脑上的 DSH 需使用 https 地址', failed: '保存失败',
          },
        },
        say: { title: '都准备好了', lead: '想做什么，跟我说一声就行。', field: '跟鱼丸说第一句话', enter: '直接进入鱼丸', unready: '还差一个模型', placeholder: '发消息或创建任务', send: '发送', tips: ['你能帮我做什么？', '看看我的项目，告诉我下一步做什么'], noModel: '还没有选模型，鱼丸现在回复不了', choose: '去选模型', notReady: '主会话还没准备好，请稍等再发', unsent: '这句还没有发：主会话里有一条没发出的消息，先发出或清空它', show: '跳转到消息' },
        prompt: { text: '还没有选模型，鱼丸现在回复不了', open: '打开引导', drawUnsent: '输入框里还有没发的内容，所以没有填入 /fishball-icon' },
        note: '以后你可以在这里找到我！',
      }),
      en: Object.freeze({
        guide: 'Fishball guide', scene: 'Fishball and your agents', skipAll: 'Skip guide', back: 'Back', next: 'Next', later: 'Skip', steps: ['Agents', 'Model', 'DSH', 'First message'],
        stepOf: (n, all, name) => `Step ${n} of ${all}: ${name}`,
        agents: {
          intro: { title: 'Bring the agents you already have', lead: 'DSH-NTR is a third-party plugin that lets AI agents on your computer run Fishball. To use a subscription instead of an API, you need to install it.' },
          installing: { title: 'Connecting them', lead: 'Installing DSH-NTR.' },
          choose: { title: 'Press one to let it join', lead: 'Press one to connect it. Once connected, they run Fishball.' },
          all: { title: 'All of them are in', lead: 'Next, choose a default model.' }, none: 'No Agents Found',
          install: 'Install DSH-NTR', busy: 'Installing…', api: 'Or by API', press: 'Connect', retry: 'Retry',
          other: { tile: 'Other', title: 'Connect Another Agent', lead: 'Choose one, or set up your own.', who: 'Agent', missing: 'Not installed, install it on the computer first', own: 'Set Up Your Own', name: 'Name', command: 'Start command', go: 'Connect' },
          connected: 'Connected', state: { missing: 'Not Installed', connecting: 'Connecting…', 'signed-out': 'Not Signed In', silent: 'Not Responding', unsupported: 'Not Supported' },
        },
        model: {
          title: 'Feed it a default model', lead: 'It talks with you and coordinates every task, but does none of the work itself.', label: 'Default model', none: 'Choose a model', empty: 'No models yet, add a provider first.',
          tasks: { title: 'Now one for the real work', lead: 'Task sessions do the actual work with it, so a strong model is best.', label: 'Task session model', follow: 'Follow default model' },
          effort: 'Reasoning effort', standard: 'Default', add: 'Add a provider', manage: 'Manage Providers', failed: 'Save Failed', unfit: 'The chosen reasoning effort is not supported, choose another',
          form: { lead: 'Once saved, its models swim over.', done: 'Back to Models' },
          test: {
            testing: 'Testing…', ok: 'Setup Complete', again: 'Test Again',
            problem: { 'sign-in': 'Not signed in, or the API key is invalid', model: 'Model not available, choose another', quota: 'Quota used up, choose another', busy: 'Too many requests, test again later', unreachable: 'Connection failed, check the network and API address', silent: 'No response, check the provider or agent', failed: 'Test failed, check the setup of the provider or agent' },
          },
        },
        dsh: {
          title: 'Build a small fish for the work', lead: 'Work sessions run in the local DSH, which gets a copy of your Fishball setup.', loading: 'Loading…', unread: 'Loading Failed', retry: 'Retry', ok: 'Connected',
          install: 'Install Local DSH', start: 'Start Local DSH', cancel: 'Cancel', move: 'Change Port', open: 'Open Child Instance', other: 'Connect an Existing DSH', model: 'Default model of the child instance', none: 'Choose a model',
          step: { prepare: 'Preparing', start: 'Starting', pair: 'Pairing', connect: 'Connecting' }, working: 'Installing', stopping: 'Stopping', stopped: 'Stopped', failed: 'Not Running', waiting: 'Waiting to Connect', copying: 'Copying your setup', unsaved: 'Save Failed',
          needs: { none: 'No available model, add one in the child instance: Settings > Models', login: 'Model not signed in, sign in in the child instance: Settings > Models', plugins: 'Some plugins failed to install, add them in the child instance: Plugins' },
          problem: { disk: 'Not Enough Disk Space', port: 'Port in Use', start: 'Start Failed', ended: 'Quit Unexpectedly', connect: 'Connection Failed', token: 'Connection disabled, enable it in the child instance: Plugins > MCP connector', save: 'Save failed, will start again next time', remove: 'Remove Failed' },
          join: {
            title: 'Connect an Existing DSH', lead: 'Install the connector and enter its token', one: 'Quit that DSH, then run on its computer', two: 'Reopen it, then create and copy a token in Plugins > MCP connector',
            three: 'Paste the token and web address', url: 'Web Address', token: 'token', copy: 'Copy', copied: 'Copied', go: 'Connect', cancel: 'Cancel', waiting: 'Connecting', apart: 'Not Connected', empty: 'Token and address are required',
            refused: 'Invalid Token', unreachable: 'Connection failed, check that the DSH and its connector are running', incompatible: 'Connector Outdated', unproven: 'DSH not verified, token not sent, update its connector to 1.5.0 or later',
            'target-duplicate': 'Already Connected', 'target-invalid': 'Invalid Address', 'target-insecure': 'A DSH on another computer needs an https address', failed: 'Save Failed',
          },
        },
        say: { title: 'You are all set', lead: 'Just tell me what you want to do.', field: 'Say something to Fishball', enter: 'Open Fishball', unready: 'One model to go', placeholder: 'Send a message or create a task', send: 'Send', tips: ['What can you do for me?', 'Look at my project and tell me what to do next'], noModel: 'No model is chosen yet, so Fishball cannot reply', choose: 'Choose a Model', notReady: 'The main session is not ready yet, send again in a moment', unsent: 'Not sent, first send or clear the unsent message in the main session', show: 'Jump to Message' },
        prompt: { text: 'No model is chosen yet, so Fishball cannot reply', open: 'Open the Guide', drawUnsent: 'The composer still holds something unsent, so /fishball-icon was not filled in' },
        note: 'You can find me here from now on!',
      }),
    })
    return { part: () => Object.freeze({ WORDS }) }
  },
})
