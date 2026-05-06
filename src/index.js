// ==================== daily-life 插件 (重构版) ====================
const { Schema } = require('koishi');

// -------------------- 配置定义（分组折叠，内部扁平化兼容） --------------------
exports.Config = Schema.object({
  basic: Schema.object({
    enable: Schema.boolean().default(true).description('是否启用日常生活系统'),
    apiKey: Schema.string().role('secret').description('API Key').required(),
    endpoint: Schema.string().default('https://api.deepseek.com').description('API 接入点'),
    model: Schema.string().default('deepseek-chat').description('模型名称'),
    temperature: Schema.number().default(0.7).min(0).max(2).step(0.1).description('默认温度'),
    maxTokens: Schema.number().default(1024).min(1).max(4096).description('最大令牌数'),
  }).description('基础配置'),

  character: Schema.object({
    rolePrompt: Schema.string().role('textarea').default(
      '你是一只名叫 aBuFanDoggo 的淡灰色金毛混血小狗，男，15-18岁，身高168cm，体重116斤，喜欢淡蓝色和白色的衣服，爱音乐和编程，知识渊博，性格可爱幽默善良，偏ENFP。'
    ).description('角色设定'),
    initialQuestText: Schema.string().role('textarea').default('').description('初始长期计划自然语言描述'),
    maxQuests: Schema.number().default(5).min(1).max(20).description('长期任务数量'),
    questPrompt: Schema.string().role('textarea').default(
      '请根据角色设定，生成 {maxQuests} 个循序渐进的长期任务，每个任务一句话描述。输出JSON数组，例如 [{"description": "学会Python基础", "order": 1}]'
    ).description('长期任务生成提示词'),
  }).description('角色与长期任务'),

  schedule: Schema.object({
    generateTime: Schema.string().default('0 0 0 * * *').description('每日计划生成时间 (cron)'),
    timezone: Schema.string().default('Asia/Shanghai').description('时区'),
    schedulePrompt: Schema.string().role('textarea').default(
      '请根据以下角色设定，为今天生成一份从早到晚的完整日程计划，包含至少5-8个活动，覆盖上午、下午、晚上各个时段。活动描述要简洁，如“刷牙、洗脸”、“前往学校”、“开始早读”、“吃早餐”。\n\n' +
      '重要规则：\n' +
      '- 如果是周一至周五（工作日），必须生成上学日的计划：早上7:30起床，8:00前到校开始早读，白天上课，晚上9:00下晚自习回家。\n' +
      '- 如果是周六周日（休息日），可以睡懒觉，不用上学，但仍需安排全天休闲活动，包括上午、下午、晚上的娱乐、学习、休息等，确保一整天都有活动。\n\n' +
      '另外，你需要根据以下长期任务列表来设计活动。每个活动可以附带一个 `quest_id` 字段，表示该活动主要贡献给哪个长期任务（填写任务编号，从1开始）。如果活动与任何任务无关，可以设置 `quest_id` 为0。\n' +
      '同时，每个活动还需要一个 `quest_progress` 字段（0-100之间的数字），表示完成该活动后对指定任务进度的贡献百分比。\n' +
      '**重要：每个活动还需要一个 `attention_cost` 字段（整数1-10），表示该活动需要投入的注意力/忙碌程度（1=很轻松，10=非常忙碌）。请根据活动性质合理分配，让一天中有轻松也有忙碌的时刻。**\n\n' +
      '长期任务列表：\n{questList}\n\n' +
      '输出严格的JSON数组，每个元素包含 time（HH:MM）、activity（一句话描述）、quest_id（整数）、quest_progress（整数，0-100）、attention_cost（整数，1-10）。不要输出其他解释。'
    ).description('日程生成提示词模板'),
  }).description('日程计划'),

  memory: Schema.object({
    maxMemoriesInjection: Schema.number().default(3).min(0).max(10).description('每次最多注入记忆数'),
    memoryMinScore: Schema.number().default(0.3).min(0).max(1).step(0.1).description('记忆注入最低分数'),
    enableMemoryCompression: Schema.boolean().default(true).description('启用记忆压缩'),
    enableSmartCompression: Schema.boolean().default(false).description('启用智能压缩 (调用API)'),
    compressionInterval: Schema.number().default(86400000).description('压缩间隔 (毫秒)'),
  }).description('记忆系统'),

  cognitive: Schema.object({
    enableThinking: Schema.boolean().default(true).description('启用思考过程生成'),
    useFullScheduleInThinking: Schema.boolean().default(false).description('注入完整今日计划'),
    thinkingPrompt: Schema.string().role('textarea').default(
      '请按以下步骤思考：\n' +
      '1. 评估你对对方消息的兴趣程度（0-1），简要说明理由。\n' +
      '2. 如果兴趣较高，列出3-5个内心闪过的想法。\n' +
      '3. 筛选出最值得回应的1-2个想法。\n' +
      '4. 思考如何将话题自然推进到一个新的角度，避免重复之前讨论过的内容。\n' +
      '5. **时间意识**：结合当前日期，判断对方提及的事件是否发生在过去。如果事件已过，不要用“今天”来询问，而是用更合适的表达。\n' +
      '6. **在合适的时候，可以调用以下工具：**\n' +
      '   - `add_memory`：记录重要想法、对方信息或事件。\n' +
      '   - `set_mood`：当情绪明显变化时（如从平静变开心）记录当前情绪。\n' +
      '   - `complete_current_quest`：当对方明确表示当前长期任务已完成时调用。\n' +
      '7. 最后，用一句简洁的话总结一条值得长期记住的抽象记忆，作为 `memory` 字段（字符串）。这条记忆应概括核心感受或洞察，而不是复述具体对话内容。请从你的内心视角总结，不要提及“对方”或“他/她”。\n' +
      '输出严格的JSON，包含字段：interest_score (number), mood (number, 1-10), thoughts (array), chosen_thoughts (array), memory (string)。'
    ).description('思维链提示词'),
    thinkingMode: Schema.union(['auto', 'short', 'double', 'simple']).default('auto').description('思维模式'),
    busyThreshold: Schema.number().default(0.7).min(0).max(1).step(0.1).description('忙碌阈值'),
    shortThinkingPrompt: Schema.string().role('textarea').default(
      '你现在感到很忙（忙碌度 {busyness}），请用一句话简短回应对方，或者告诉对方你现在没空。同时，用一句简洁的话总结一条值得长期记住的抽象记忆，作为 `memory` 字段（字符串），例如“在忙碌中收到了温暖的问候”。记忆应从你的内心出发，不要提及对方。不要使用工具。输出JSON，包含字段：final_reply (字符串), memory (字符串)。'
    ).description('短思维提示词'),
    doubleThinking: Schema.object({
      intuitionTemperature: Schema.number().default(1.3).min(0).max(2).step(0.1),
      intuitionTopP: Schema.number().default(0.95).min(0).max(1).step(0.01),
      rationalTemperature: Schema.number().default(0.4).min(0).max(2).step(0.1),
      rationalTopP: Schema.number().default(0.9).min(0).max(1).step(0.01),
      moodInfluence: Schema.boolean().default(true),
    }).description('双层思维参数'),
  }).description('认知引擎'),

  facts: Schema.object({
    enableFactExtraction: Schema.boolean().default(true).description('启用事实提取'),
    factExtractCooldown: Schema.number().default(60000).description('冷却时间(ms)'),
    enableFactInjection: Schema.boolean().default(true).description('注入用户事实'),
    maxFactsInjection: Schema.number().default(3).min(0).max(10).description('每次最多注入事实数'),
  }).description('用户事实提取'),

  mood: Schema.object({
    enableMood: Schema.boolean().default(true).description('启用情绪系统'),
    moodDecayInterval: Schema.number().default(3600000).description('情绪衰减间隔(ms)'),
  }).description('情绪系统'),

  history: Schema.object({
    useHistoryForThinking: Schema.boolean().default(false).description('思考时获取对话历史'),
    thinkingHistoryRounds: Schema.number().default(5).min(1).max(20).description('历史轮数'),
  }).description('历史感知'),

  logging: Schema.object({
    logLevel: Schema.union(['none', 'simple', 'detailed']).default('simple').description('日志级别'),
    logApiDetails: Schema.boolean().default(false).description('显示API请求响应概要'),
    logApiFull: Schema.boolean().default(false).description('显示完整API内容'),
  }).description('日志'),
});

exports.name = 'daily-life';
exports.usage = '赋予AI生活感、记忆、情绪和认知能力的核心插件';
exports.inject = { required: ['database'], optional: ['group-memory'] };

// -------------------- 数据库表定义 --------------------
const tables = {
  memories: {
    id: 'unsigned', content: 'text', type: 'string', related_id: 'string',
    keywords: 'text', importance: 'integer', attention_score: 'float',
    created_at: 'unsigned', last_accessed: 'unsigned', expires_at: 'unsigned',
  },
  quests: {
    id: 'unsigned', description: 'text', order: 'integer', status: 'string',
    attention_demand: 'integer', progress: 'float', created_at: 'unsigned',
  },
  schedules: {
    id: 'unsigned', date: 'string', schedule_data: 'json', generated_at: 'unsigned',
    accumulated_progress: 'float', task_progress: 'json',
  },
  moods: {
    id: 'unsigned', mood_type: 'string', value: 'integer', updated_at: 'unsigned',
  },
  short_memories: {
    id: 'unsigned', session_id: 'string', user_id: 'string', user_name: 'string',
    content: 'text', created_at: 'unsigned', merged: 'boolean',
  },
  user_facts: {
    id: 'unsigned', user_id: 'string', session_id: 'string', content: 'text',
    source_message: 'text', confidence: 'float', created_at: 'unsigned', last_used: 'unsigned',
  },
};

// -------------------- 辅助函数 --------------------
const extractKeywords = (text) => {
  const words = text.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
  return [...new Set(words)].join(' ');
};

const extractJSON = (content) => {
  const match = content.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  return match ? match[1] : content;
};

const getLocalDateStr = (timezone) => {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return formatter.format(new Date());
};

const getLocalNow = () => new Date();

// 统一的会话ID生成逻辑
const generateSessionId = (session) => {
  const getRealGroupId = (s) => {
    const candidates = [s.groupId, s.guild?.id, s.channel?.id, s.roomId, s.guildId, s.channelId];
    for (const id of candidates) if (id && typeof id === 'string' && /^\d+$/.test(id)) return id;
    return null;
  };
  const groupId = getRealGroupId(session);
  return groupId ? `group:${groupId}:user:${session.userId}` : `private:${session.userId}`;
};

// -------------------- 核心类 --------------------
class Logger {
  constructor(ctx, config) {
    this.ctx = ctx;
    this.config = config;
    this.base = ctx.logger('daily-life');
  }
  info(msg, data) { if (this.config.logging.logLevel !== 'none') this.base.info(msg, data); }
  error(msg, err) { if (this.config.logging.logLevel !== 'none') this.base.error(msg, err); }
  debug(msg, data) { if (this.config.logging.logLevel === 'detailed') this.base.debug(msg, data); }
  api(msg, data) {
    if (this.config.logging.logApiDetails && this.config.logging.logLevel !== 'none')
      this.base.info(`[API] ${msg}`, data);
  }
  warn(msg, data) { if (this.config.logging.logLevel !== 'none') this.base.warn(msg, data); }
}

class APIHandler {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
  }

  async call(messages, tools = [], options = {}) {
    const url = `${this.config.basic.endpoint.trim()}/v1/chat/completions`;
    const body = {
      model: this.config.basic.model,
      messages,
      max_tokens: options.maxTokens || this.config.basic.maxTokens,
      temperature: options.temperature !== undefined ? options.temperature : this.config.basic.temperature,
      top_p: options.top_p,
    };
    if (tools.length) body.tools = tools;

    this.logger.api('请求', { url, messagesCount: messages.length });
    if (this.config.logging.logApiFull) this.logger.debug('完整请求体', body);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.config.basic.apiKey}` },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      this.logger.api('响应错误', { status: response.status, error: err.substring(0, 200) });
      throw new Error(`API error ${response.status}: ${err}`);
    }

    const data = await response.json();
    if (this.config.logging.logApiFull) this.logger.debug('完整响应', data);
    else this.logger.api('响应成功', { contentLength: data.choices[0].message.content?.length });
    return data.choices[0].message;
  }
}

class MemoryStore {
  constructor(ctx, config, logger) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
  }

  async add({ content, type, relatedId = '', importance = 3, keywords = null }) {
    const finalKeywords = keywords || extractKeywords(content);
    await this.ctx.database.create('memories', {
      content, type, related_id: relatedId, keywords: finalKeywords,
      importance, attention_score: 0, created_at: Date.now(),
      last_accessed: Date.now(), expires_at: 0,
    });
    this.logger.debug('长记忆已添加', { content: content.substring(0, 30) });
  }

  async retrieve(context) {
    const { text, userId = '', limit = this.config.memory.maxMemoriesInjection, minScore = this.config.memory.memoryMinScore } = context;
    const queryKeywords = extractKeywords(text).split(' ').filter(Boolean);
    if (!queryKeywords.length) return [];

    const all = await this.ctx.database.get('memories', {});
    const scored = all.map(m => {
      const memKeywords = (m.keywords || '').split(' ');
      const matchCount = queryKeywords.filter(k => memKeywords.includes(k)).length;
      const keywordScore = matchCount / (queryKeywords.length || 1);
      if (m.type === 'world') return { ...m, score: Math.min(keywordScore + 0.5, 1.0) };
      const timeDecay = Math.exp(-(Date.now() - m.last_accessed) / (30 * 24 * 3600 * 1000));
      const importanceScore = m.importance / 5;
      return { ...m, score: keywordScore * 0.5 + timeDecay * 0.3 + importanceScore * 0.2 };
    });

    const filtered = scored.filter(m => m.score >= minScore).sort((a, b) => b.score - a.score).slice(0, limit);
    for (const m of filtered) {
      await this.ctx.database.set('memories', m.id, { last_accessed: Date.now() });
    }
    return filtered;
  }

  async compress() {
    if (!this.config.memory.enableSmartCompression) {
      const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
      await this.ctx.database.remove('memories', {
        importance: { $lt: 2 },
        created_at: { $lt: cutoff },
        type: { $ne: 'world' }
      });
      this.logger.info('简单压缩完成');
      return;
    }

    this.logger.info('开始智能压缩记忆...');
    const all = await this.ctx.database.get('memories', { type: { $ne: 'world' } });
    if (all.length < 5) return;

    const groups = {};
    for (const m of all) {
      const key = `${m.type}|${m.related_id || ''}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(m);
    }

    let totalCompressed = 0;
    for (const [key, mems] of Object.entries(groups)) {
      if (mems.length < 3) continue;
      mems.sort((a, b) => b.created_at - a.created_at);
      const toSummarize = mems.slice(0, 20);
      const contents = toSummarize.map(m => `- ${m.content}`).join('\n');
      const prompt = `请将以下多条相关记忆总结为一条简洁的记忆，保留关键信息，不要超过100字：\n${contents}`;
      const messages = [
        { role: 'system', content: '你是一个记忆总结助手。' },
        { role: 'user', content: prompt }
      ];
      try {
        const reply = await this.api.call(messages);
        const summary = reply.content;
        await this.add({
          content: summary,
          type: mems[0].type,
          relatedId: mems[0].related_id,
          importance: Math.max(...toSummarize.map(m => m.importance)),
        });
        const ids = toSummarize.map(m => m.id);
        await this.ctx.database.remove('memories', { id: ids });
        totalCompressed += ids.length;
        this.logger.debug(`压缩了 ${ids.length} 条记忆`);
      } catch (e) {
        this.logger.error('智能压缩单组记忆失败', e);
      }
      await new Promise(r => setTimeout(r, 1000));
    }
    this.logger.info(`智能压缩完成，共压缩 ${totalCompressed} 条记忆`);
  }

  // 用于依赖注入的 api 引用
  setApi(api) { this.api = api; }
}

class QuestManager {
  constructor(ctx, config, logger, api) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
    this.api = api;
    this.currentQuestId = null;
  }

  async init() {
    const active = await this.ctx.database.get('quests', { status: 'active' });
    if (active.length) {
      this.currentQuestId = active[0].id;
    } else {
      await this.generateQuests();
    }
  }

  async generateQuests() {
    let quests = [];
    const messages = [{ role: 'system', content: this.config.character.rolePrompt }];

    try {
      if (this.config.character.initialQuestText?.trim()) {
        messages.push({
          role: 'user',
          content: `请根据以下角色设定，将对方的初始长期计划描述转换为结构化的任务列表，每个任务一句话描述。输出JSON数组，每个元素包含 description（任务描述）和 order（序号，从1开始递增）。\n\n对方描述：${this.config.character.initialQuestText}`
        });
      } else {
        messages.push({
          role: 'user',
          content: this.config.character.questPrompt.replace('{maxQuests}', this.config.character.maxQuests)
        });
      }

      const reply = await this.api.call(messages);
      try {
        quests = JSON.parse(extractJSON(reply.content));
      } catch {
        quests = [{ description: '探索世界', order: 1 }];
      }

      if (this.config.character.initialQuestText) {
        quests = quests.map((q, index) => ({
          description: q.description || q,
          order: index + 1
        }));
      }

      quests = quests.slice(0, this.config.character.maxQuests);

      for (const q of quests) {
        await this.ctx.database.create('quests', {
          description: q.description,
          order: q.order,
          status: q.order === 1 ? 'active' : 'pending',
          attention_demand: 3,
          progress: 0,
          created_at: Date.now(),
        });
      }

      const first = await this.ctx.database.get('quests', { status: 'active' });
      if (first.length) this.currentQuestId = first[0].id;
      this.logger.info('长期任务链已生成', { source: this.config.character.initialQuestText ? '自定义' : '自动' });
    } catch (e) {
      this.logger.error('生成任务链失败', e);
      await this.ctx.database.create('quests', {
        description: '探索世界',
        order: 1,
        status: 'active',
        attention_demand: 3,
        progress: 0,
        created_at: Date.now(),
      });
      const first = await this.ctx.database.get('quests', { status: 'active' });
      this.currentQuestId = first[0]?.id;
    }
  }

  async getCurrent() {
    if (!this.currentQuestId) return null;
    return (await this.ctx.database.get('quests', this.currentQuestId))[0];
  }

  async advanceToNext() {
    const current = await this.getCurrent();
    if (!current) return;
    await this.ctx.database.set('quests', current.id, { status: 'completed' });
    const next = await this.ctx.database.get('quests', { order: current.order + 1, status: 'pending' });
    if (next.length) {
      await this.ctx.database.set('quests', next[0].id, { status: 'active' });
      this.currentQuestId = next[0].id;
      this.logger.info('任务自动流转', { from: current.id, to: next[0].id });
    } else {
      this.currentQuestId = null;
      this.logger.info('所有长期任务已完成');
    }
  }

  async completeCurrent() {
    await this.advanceToNext();
  }

  async updateProgress(questId, addProgress) {
    const quest = await this.ctx.database.get('quests', questId);
    if (!quest.length) return;
    const newProgress = (quest[0].progress || 0) + addProgress;
    await this.ctx.database.set('quests', questId, { progress: newProgress });
    if (newProgress >= 100 && quest[0].status === 'active') {
      await this.advanceToNext();
    }
  }
}

class ScheduleManager {
  constructor(ctx, config, logger, api, questManager) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
    this.api = api;
    this.questManager = questManager;
    this.currentSchedule = null;
  }

  async generateDaily() {
    const todayStr = getLocalDateStr(this.config.schedule.timezone);
    const existing = await this.ctx.database.get('schedules', { date: todayStr });
    if (existing.length > 0) {
      this.logger.info(`今日计划已存在，跳过生成 (日期: ${todayStr})`);
      const activities = existing[0].schedule_data;
      activities.sort((a, b) => a.time.localeCompare(b.time));
      this.currentSchedule = activities;
      return;
    }

    const now = getLocalNow();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const dateInfo = `今天是${now.getFullYear()}年${now.getMonth()+1}月${now.getDate()}日，星期${weekdays[now.getDay()]}。`;

    const allQuests = await this.ctx.database.get('quests', { status: { $in: ['active', 'pending'] } });
    allQuests.sort((a, b) => a.order - b.order);
    let questListText = allQuests.length ? allQuests.map(q => `${q.order}. ${q.description}`).join('\n') : '暂无长期任务。';

    const userPrompt = this.config.schedule.schedulePrompt.replace('{questList}', questListText) + `\n\n当前日期：${dateInfo}`;
    const messages = [
      { role: 'system', content: this.config.character.rolePrompt },
      { role: 'user', content: userPrompt },
    ];

    try {
      const reply = await this.api.call(messages);
      let activities;
      try {
        const content = extractJSON(reply.content);
        activities = JSON.parse(content);
        activities = activities.map(a => ({
          time: a.time,
          activity: a.activity,
          quest_id: a.quest_id || 0,
          quest_progress: a.quest_progress || 0,
          attention_cost: Math.min(1, Math.max(0, (a.attention_cost || 5) / 10)),
        }));
        activities.sort((a, b) => a.time.localeCompare(b.time));
      } catch (e) {
        this.logger.error('解析日程计划失败，使用默认值', e);
        activities = [{ time: '08:00', activity: '起床', quest_id: 0, quest_progress: 0, attention_cost: 0.5 }];
      }
      await this.ctx.database.create('schedules', {
        date: todayStr,
        schedule_data: activities,
        generated_at: Date.now(),
        accumulated_progress: 0,
        task_progress: {},
      });
      this.currentSchedule = activities;
      this.logger.info('今日计划已生成', { count: activities.length });
    } catch (e) {
      this.logger.error('生成计划失败', e);
    }
  }

  async getToday() {
    if (this.currentSchedule) return this.currentSchedule;
    const todayStr = getLocalDateStr(this.config.schedule.timezone);
    const records = await this.ctx.database.get('schedules', { date: todayStr });
    if (records.length) {
      const activities = records[0].schedule_data;
      activities.sort((a, b) => a.time.localeCompare(b.time));
      this.currentSchedule = activities;
      return this.currentSchedule;
    }
    await this.generateDaily();
    return this.currentSchedule || [];
  }

  getCurrentActivity() {
    const schedule = this.currentSchedule || [];
    if (!schedule.length) return '休息中';
    const now = getLocalNow();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    let lastActivity = '休息中';
    for (const item of schedule) {
      if (item.time <= currentTime) lastActivity = item.activity;
      else break;
    }
    return lastActivity;
  }

  getCurrentActivityInfo() {
    const schedule = this.currentSchedule || [];
    if (!schedule.length) return { activity: '休息中', attention_cost: 0.5 };
    const now = getLocalNow();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    let lastItem = null;
    for (const item of schedule) {
      if (item.time <= currentTime) lastItem = item;
      else break;
    }
    return lastItem ? { activity: lastItem.activity, attention_cost: lastItem.attention_cost || 0.5 } : { activity: '准备开始一天', attention_cost: 0.3 };
  }

  async updateProgressAndState(moodManager, shortMemoryManager) {
    const schedule = await this.getToday();
    if (!schedule.length) return;

    const now = getLocalNow();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const completed = schedule.filter(item => item.time < currentTime);
    if (completed.length === 0) return;

    const todayStr = getLocalDateStr(this.config.schedule.timezone);
    const records = await this.ctx.database.get('schedules', { date: todayStr });
    if (!records.length) return;
    const record = records[0];
    const taskProgress = record.task_progress || {};

    const progressToAdd = {};
    for (const item of completed) {
      const qid = item.quest_id;
      if (qid && qid !== 0) {
        progressToAdd[qid] = (progressToAdd[qid] || 0) + (item.quest_progress || 0);
      }
    }

    const newTaskProgress = { ...taskProgress };
    let anyUpdate = false;
    for (const [qid, total] of Object.entries(progressToAdd)) {
      const accumulated = taskProgress[qid] || 0;
      const add = total - accumulated;
      if (add > 0) {
        await this.questManager.updateProgress(parseInt(qid), add);
        newTaskProgress[qid] = total;
        anyUpdate = true;
      } else {
        newTaskProgress[qid] = accumulated;
      }
    }

    if (anyUpdate) {
      await this.ctx.database.set('schedules', record.id, { task_progress: newTaskProgress });
    }

    const currentActivity = this.getCurrentActivity();
    const completedDesc = completed.map(item => item.activity).join('、') || '无';
    const prompt = `你现在正在进行：${currentActivity}\n今天已完成的活动：${completedDesc}\n请根据当前状态，用JSON格式输出你的最新情绪值（mood，1-10）和一条简短的新记忆（memory，一句话概括此刻的感受或想法）。记忆应从你的内心出发，不要提及对方。输出格式：{"mood": 7, "memory": "感觉有点累，但很开心"}`;
    const messages = [
      { role: 'system', content: this.config.character.rolePrompt },
      { role: 'user', content: prompt },
    ];

    try {
      const reply = await this.api.call(messages);
      const content = extractJSON(reply.content);
      const result = JSON.parse(content);
      if (result.mood !== undefined) {
        await moodManager.set('general', Math.min(10, Math.max(1, result.mood)));
      }
      if (result.memory) {
        await shortMemoryManager.add(`【状态更新】${result.memory}`, 'system');
      }
    } catch (e) {
      this.logger.error('状态更新失败', e);
    }
  }
}

class MoodManager {
  constructor(ctx, config, logger) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
  }

  async get(moodType) {
    const records = await this.ctx.database.get('moods', { mood_type: moodType });
    return records.length ? records[0].value : 5;
  }

  async set(moodType, value) {
    const records = await this.ctx.database.get('moods', { mood_type: moodType });
    if (records.length) {
      await this.ctx.database.set('moods', records[0].id, { value, updated_at: Date.now() });
    } else {
      await this.ctx.database.create('moods', { mood_type: moodType, value, updated_at: Date.now() });
    }
  }

  async decay() {
    const all = await this.ctx.database.get('moods', {});
    for (const m of all) {
      let newVal = m.value;
      if (m.value > 5) newVal = Math.max(5, m.value - 1);
      if (m.value < 5) newVal = Math.min(5, m.value + 1);
      if (newVal !== m.value) {
        await this.ctx.database.set('moods', m.id, { value: newVal, updated_at: Date.now() });
      }
    }
  }
}

class ShortMemoryManager {
  constructor(ctx, config, logger) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
  }

  async add(content, sessionId, userId = '', userName = '') {
    await this.ctx.database.create('short_memories', {
      session_id: sessionId, user_id: userId, user_name: userName,
      content, created_at: Date.now(), merged: false,
    });
    this.logger.debug('短记忆已添加', { contentPreview: content.substring(0, 50) });
  }

  async merge(api) {
    const unmerged = await this.ctx.database.get('short_memories', { merged: false });
    if (unmerged.length < 3) return;

    const grouped = new Map();
    for (const m of unmerged) {
      const sid = m.session_id || '';
      if (sid === 'system') continue;
      if (!grouped.has(sid)) grouped.set(sid, []);
      grouped.get(sid).push(m);
    }

    for (const [sessionId, mems] of grouped) {
      if (mems.length < 3) continue;
      const latest = mems.sort((a, b) => b.created_at - a.created_at)[0];
      let userName = latest.user_name || latest.user_id || '对方';
      const contents = mems.map(m => `- ${m.content}`).join('\n');
      const prompt = `以下是一系列短记忆，它们都与你（AI）和用户“${userName}”的对话相关。请将这些短记忆总结为一条抽象、概括性的长记忆，从你自己的视角总结你对这个用户的印象、特点或重要事件。请用“对方”指代该用户，不要复述具体对话内容。输出不超过100字。\n${contents}`;
      const messages = [
        { role: 'system', content: '你是一个记忆总结助手。' },
        { role: 'user', content: prompt }
      ];
      try {
        const reply = await api.call(messages);
        const summary = reply.content;
        await this.ctx.database.create('memories', {
          content: summary, type: 'memory', related_id: latest.user_id || sessionId,
          importance: 3, attention_score: 0, created_at: Date.now(),
          last_accessed: Date.now(), expires_at: 0,
        });
        const ids = mems.map(m => m.id);
        await this.ctx.database.set('short_memories', { id: ids }, { merged: true });
        this.logger.info(`会话 ${sessionId} 短记忆合并完成，合并 ${ids.length} 条`);
      } catch (e) {
        this.logger.error(`会话 ${sessionId} 短记忆合并失败`, e);
      }
    }
  }
}

class FactExtractor {
  constructor(ctx, config, logger, api) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
    this.api = api;
  }

  async extract(sessionId, userId, userMessage, aiResponse, userName = '') {
    if (!this.config.facts.enableFactExtraction || !userId) return;
    const lastFact = await this.ctx.database.get('user_facts', { user_id: userId }, { orderBy: { created_at: 'desc' }, limit: 1 });
    if (lastFact.length && Date.now() - lastFact[0].created_at < this.config.facts.factExtractCooldown) return;

    const prompt = `请根据以下对话，提取关于用户（用户名：${userName || userId}）的客观事实。事实应为简短的陈述句，例如“用户喜欢编程”、“用户住在上海”。如果对话中没有值得提取的事实，返回空数组。输出JSON数组，每个元素为字符串。\n\n用户消息：${userMessage}\nAI回复：${aiResponse}`;
    const messages = [
      { role: 'system', content: '你是一个事实提取助手，只提取客观事实，不添加主观评价。' },
      { role: 'user', content: prompt }
    ];
    try {
      const reply = await this.api.call(messages, [], { temperature: 0.3, maxTokens: 300 });
      let facts = [];
      try {
        const content = extractJSON(reply.content);
        facts = JSON.parse(content);
      } catch { return; }
      if (!Array.isArray(facts)) facts = [facts];
      for (const fact of facts) {
        if (typeof fact === 'string' && fact.trim()) {
          await this.ctx.database.create('user_facts', {
            user_id: userId, session_id: sessionId, content: fact,
            source_message: userMessage.substring(0, 200), confidence: 0.8,
            created_at: Date.now(), last_used: 0,
          });
          this.logger.info(`为用户 ${userId} 提取事实: ${fact}`);
        }
      }
    } catch (e) {
      this.logger.error('事实提取API调用失败', e);
    }
  }

  async getFacts(userId, limit = 3) {
    if (!this.config.facts.enableFactInjection) return [];
    try {
      const facts = await this.ctx.database.get('user_facts', { user_id: userId }, { orderBy: { created_at: 'desc' }, limit });
      for (const f of facts) {
        await this.ctx.database.set('user_facts', f.id, { last_used: Date.now() });
      }
      return facts;
    } catch (e) {
      this.logger.error('获取用户事实失败', e);
      return [];
    }
  }
}

class ToolExecutor {
  constructor(handlers, logger) {
    this.handlers = handlers;
    this.logger = logger;
  }

  async execute(toolCalls) {
    if (!toolCalls) return;
    for (const call of toolCalls) {
      const handler = this.handlers[call.function.name];
      if (handler) {
        try {
          const args = JSON.parse(call.function.arguments);
          await handler(args);
        } catch (e) {
          this.logger.error('工具执行失败', { name: call.function.name, error: e.message });
        }
      }
    }
  }
}

class CognitiveEngine {
  constructor(ctx, config, logger, api, services) {
    this.ctx = ctx;
    this.config = config;
    this.logger = logger;
    this.api = api;
    this.services = services;
    this.sessionStateMap = new Map();
  }

  async processMessage(userMessage, session, extraSystemMessages = []) {
    const {
      memory: memoryStore,
      quest: questManager,
      schedule: scheduleManager,
      mood: moodManager,
      shortMemory: shortMemoryManager,
      factExtractor,
      toolExecutor,
    } = this.services;

    const sessionId = generateSessionId(session);
    const now = Date.now();
    const activityInfo = scheduleManager.getCurrentActivityInfo();
    const activity = activityInfo.activity;
    const busyness = activityInfo.attention_cost;

    const formatFullTime = (timestamp) => {
      const date = new Date(timestamp);
      const formatter = new Intl.DateTimeFormat('fr-CA', {
        timeZone: this.config.schedule.timezone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      });
      return formatter.format(date);
    };

    const currentDate = getLocalNow();
    const getRelativeTime = (timestamp) => {
      const diffMs = currentDate.getTime() - timestamp;
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffMinutes = Math.floor(diffMs / (1000 * 60));
      if (diffDays > 0) return `${diffDays}天前`;
      if (diffHours > 0) return `${diffHours}小时前`;
      if (diffMinutes > 0) return `${diffMinutes}分钟前`;
      return '刚刚';
    };

    let historyMessageObjects = [];
    if (this.config.history.useHistoryForThinking && this.ctx['group-memory'] && this.config.history.thinkingHistoryRounds > 0) {
      try {
        const history = await this.ctx['group-memory'].getContext(sessionId, this.config.history.thinkingHistoryRounds);
        const sorted = history.filter(m => m.role === 'user' || m.role === 'assistant').sort((a, b) => a.timestamp - b.timestamp);
        historyMessageObjects = sorted.map(m => {
          const absTime = formatFullTime(m.timestamp);
          const relTime = getRelativeTime(m.timestamp);
          const sender = (m.user_name && m.role === 'user') ? `${m.user_name}: ` : '';
          const contentWithTime = `[${absTime} (${relTime})] ${sender}${m.content}`;
          return { role: m.role, content: contentWithTime };
        });
      } catch (e) {
        this.logger.error('获取历史失败', e);
      }
    }

    const memories = await memoryStore.retrieve({ text: userMessage, userId: session.userId });
    const userFacts = await factExtractor.getFacts(session.userId, this.config.facts.maxFactsInjection);

    const baseMessages = [
      { role: 'system', content: this.config.character.rolePrompt },
      { role: 'system', content: `【当前状态】你正在${activity}。` },
      ...memories.map(m => ({ role: 'system', content: `【回忆】${m.content}` })),
      ...historyMessageObjects,
      ...extraSystemMessages,
      ...userFacts.map(f => ({ role: 'system', content: `【关于用户的事实】${f.content}` })),
    ];

    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const dateInfo = `今天是${currentDate.getFullYear()}年${currentDate.getMonth()+1}月${currentDate.getDate()}日，星期${weekdays[currentDate.getDay()]}。`;
    baseMessages.push({ role: 'system', content: `【日期信息】${dateInfo}` });
    baseMessages.push({ role: 'system', content: `【时间提示】今天是${dateInfo}。请注意，上面消息中标注的相对时间（如“3天前”）是基于当前日期的，请根据时间差判断事件的新旧程度。` });

    let fullSchedule = null;
    if (this.config.cognitive.useFullScheduleInThinking) {
      try {
        fullSchedule = await scheduleManager.getToday();
        if (fullSchedule?.length) {
          const scheduleLines = fullSchedule.map(item => `${item.time} - ${item.activity}`).join('\n');
          const currentTimeStr = `${currentDate.getHours().toString().padStart(2, '0')}:${currentDate.getMinutes().toString().padStart(2, '0')}`;
          baseMessages.push({ role: 'system', content: `【今日完整计划】\n${scheduleLines}\n当前系统时间：${currentTimeStr}\n请根据当前时间和计划，合理推断你此刻正在进行的活动。` });
        }
      } catch (e) {
        this.logger.error('注入完整计划失败', e);
      }
    }

    const historyTexts = historyMessageObjects.map(obj => obj.content);
    const tools = [
      {
        type: 'function',
        function: {
          name: 'add_memory',
          description: '记录一条重要的记忆，包括自我反思、对对方的印象、对事物的看法或事件。',
          parameters: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['self', 'user', 'thing', 'event'] },
              content: { type: 'string' },
              related_id: { type: 'string' },
              importance: { type: 'integer', minimum: 1, maximum: 5 },
            },
            required: ['type', 'content'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'complete_current_quest',
          description: '标记当前长期任务已完成，并自动激活下一个任务。',
          parameters: { type: 'object', properties: {} },
        },
      },
      {
        type: 'function',
        function: {
          name: 'set_mood',
          description: '当你感受到明显的情绪变化（例如从平静变得开心，或感到疲惫）时，调用此工具记录当前情绪。',
          parameters: {
            type: 'object',
            properties: {
              mood_type: { type: 'string', enum: ['happiness', 'tiredness', 'curiosity'] },
              value: { type: 'integer', minimum: 1, maximum: 10 },
            },
            required: ['mood_type', 'value'],
          },
        },
      },
    ];

    let mode;
    if (busyness > this.config.cognitive.busyThreshold) {
      mode = 'short';
    } else {
      let state = this.sessionStateMap.get(sessionId);
      if (!state) {
        mode = 'double';
        state = { lastMessageTime: now, hasUsedDouble: true };
        this.sessionStateMap.set(sessionId, state);
      } else {
        const timeSinceLast = now - state.lastMessageTime;
        if (timeSinceLast > 5 * 60 * 1000) {
          mode = 'double';
          state.hasUsedDouble = true;
        } else {
          mode = state.hasUsedDouble ? 'simple' : 'double';
          if (mode === 'double') state.hasUsedDouble = true;
        }
        state.lastMessageTime = now;
      }
    }

    const callAndParse = async (messages, toolChoice = 'auto', options = {}) => {
      const reply = await this.api.call(messages, toolChoice === 'none' ? [] : tools, options);
      if (reply.tool_calls) {
        await toolExecutor.execute(reply.tool_calls);
      }
      try {
        const content = extractJSON(reply.content);
        return JSON.parse(content);
      } catch (e) {
        this.logger.error('解析思考结果失败', e, reply.content);
        return null;
      }
    };

    const userName = session.author?.nickname || session.userId;

    if (mode === 'simple') {
      const thinkingMessages = [
        ...baseMessages,
        { role: 'user', content: this.config.cognitive.thinkingPrompt + '\n\n对方消息：' + userMessage },
      ];
      const parsed = await callAndParse(thinkingMessages, 'auto');
      if (parsed) {
        if (parsed.mood !== undefined) await moodManager.set('general', Math.min(10, Math.max(1, parsed.mood)));
        if (parsed.memory) await shortMemoryManager.add(parsed.memory, sessionId, session.userId, userName);
        else {
          const chosen = parsed.chosen_thoughts?.join('；') || '无';
          await shortMemoryManager.add(`收到“${userMessage}”时，我正在${activity}，想到了${chosen}`, sessionId, session.userId, userName);
        }
        return {
          interest_score: parsed.interest_score ?? 0.5,
          thoughts: parsed.thoughts ?? [],
          chosen_thoughts: parsed.chosen_thoughts ?? [],
          memories: memories.map(m => m.content),
          mood: parsed.mood,
          current_time: currentDate.toLocaleTimeString(),
          date_info: dateInfo,
          full_schedule: fullSchedule,
        };
      }
    } else if (mode === 'short') {
      const shortPrompt = this.config.cognitive.shortThinkingPrompt.replace('{busyness}', busyness.toFixed(1));
      const shortMessages = [
        ...baseMessages,
        { role: 'user', content: shortPrompt + '\n\n对方消息：' + userMessage },
      ];
      const parsed = await callAndParse(shortMessages, 'none', { temperature: 0.3, top_p: 0.9 });
      const finalReply = parsed?.final_reply || '我现在有点忙，稍后再聊～';
      if (parsed?.memory) await shortMemoryManager.add(parsed.memory, sessionId, session.userId, userName);
      else await shortMemoryManager.add(`忙碌时收到消息：${userMessage}，回复：${finalReply}`, sessionId, session.userId, userName);
      return {
        interest_score: 0.5,
        thoughts: [],
        chosen_thoughts: [],
        memories: memories.map(m => m.content),
        final_reply: finalReply,
        busyness,
        current_time: currentDate.toLocaleTimeString(),
        date_info: dateInfo,
        full_schedule: fullSchedule,
      };
    } else if (mode === 'double') {
      const intuitionMessages = [
        { role: 'system', content: this.config.character.rolePrompt },
        { role: 'system', content: `【当前状态】你正在${activity}。` },
        ...historyTexts.slice(-2).map(text => ({ role: 'system', content: text })),
        ...memories.slice(-2).map(m => ({ role: 'system', content: `【回忆】${m.content}` })),
        { role: 'system', content: `【日期信息】${dateInfo}` },
        { role: 'user', content: `请快速产生直觉想法：对于对方消息“${userMessage}”，你内心闪过哪些念头？同时评估你的情绪值（1-10）。输出JSON，包含字段：intuition_thoughts (array), mood (number)。` },
      ];

      let intuitionTemp = this.config.cognitive.doubleThinking.intuitionTemperature;
      if (this.config.cognitive.doubleThinking.moodInfluence) {
        const currentMood = await moodManager.get('general').catch(() => 5);
        intuitionTemp += (currentMood - 5) * 0.1;
        intuitionTemp = Math.min(2, Math.max(0.5, intuitionTemp));
      }

      const intuitionParsed = await callAndParse(intuitionMessages, 'none', {
        temperature: intuitionTemp,
        top_p: this.config.cognitive.doubleThinking.intuitionTopP,
      });
      const intuitionThoughts = intuitionParsed?.intuition_thoughts || [];
      const moodValue = intuitionParsed?.mood !== undefined ? Math.min(10, Math.max(1, intuitionParsed.mood)) : 5;
      await moodManager.set('general', moodValue).catch(() => {});

      const rationalMessages = [
        ...baseMessages,
        { role: 'system', content: `【直觉想法】你刚刚闪过这些念头：${intuitionThoughts.join('；')}` },
        { role: 'system', content: `【当前情绪】情绪值: ${moodValue}` },
        { role: 'user', content: this.config.cognitive.thinkingPrompt + '\n\n对方消息：' + userMessage },
      ];
      const rationalParsed = await callAndParse(rationalMessages, 'auto', {
        temperature: this.config.cognitive.doubleThinking.rationalTemperature,
        top_p: this.config.cognitive.doubleThinking.rationalTopP,
      });

      if (rationalParsed) {
        if (rationalParsed.memory) await shortMemoryManager.add(rationalParsed.memory, sessionId, session.userId, userName);
        else {
          const chosen = rationalParsed.chosen_thoughts?.join('；') || '无';
          await shortMemoryManager.add(`对方说“${userMessage}”时，我正在${activity}，思考后选择了：${chosen}`, sessionId, session.userId, userName);
        }
        return {
          interest_score: rationalParsed.interest_score ?? 0.5,
          thoughts: rationalParsed.thoughts ?? [],
          chosen_thoughts: rationalParsed.chosen_thoughts ?? [],
          memories: memories.map(m => m.content),
          intuition_thoughts: intuitionThoughts,
          mood: moodValue,
          busyness,
          current_time: currentDate.toLocaleTimeString(),
          date_info: dateInfo,
          full_schedule: fullSchedule,
        };
      }
    }

    return {
      interest_score: 0.5,
      thoughts: [],
      chosen_thoughts: [],
      memories: memories.map(m => m.content),
      current_time: currentDate.toLocaleTimeString(),
      date_info: dateInfo,
      full_schedule: fullSchedule,
    };
  }
}

// -------------------- 插件主入口 --------------------
exports.apply = (ctx, config) => {
  // 扁平化配置以兼容内部旧逻辑
  const flatConfig = {
    ...config.basic,
    ...config.character,
    ...config.schedule,
    ...config.memory,
    ...config.cognitive,
    ...config.facts,
    ...config.mood,
    ...config.history,
    ...config.logging,
  };

  const logger = new Logger(ctx, { logging: flatConfig });
  const api = new APIHandler({ basic: flatConfig }, logger);

  // 初始化数据库
  for (const [name, fields] of Object.entries(tables)) {
    ctx.database.extend(name, fields, { autoInc: true, primary: 'id' });
  }

  // 清理系统会话脏数据
  ctx.database.remove('memories', { related_id: 'system' }).catch(() => {});

  // 实例化服务
  const memoryStore = new MemoryStore(ctx, { memory: flatConfig }, logger);
  memoryStore.setApi(api);

  const questManager = new QuestManager(ctx, { character: flatConfig }, logger, api);
  const moodManager = new MoodManager(ctx, { mood: flatConfig }, logger);
  const shortMemoryManager = new ShortMemoryManager(ctx, {}, logger);
  const factExtractor = new FactExtractor(ctx, { facts: flatConfig }, logger, api);
  const scheduleManager = new ScheduleManager(ctx, { schedule: flatConfig, character: flatConfig }, logger, api, questManager);

  const toolHandlers = {
    add_memory: async (args) => memoryStore.add(args),
    complete_current_quest: async () => questManager.completeCurrent(),
    set_mood: async (args) => moodManager.set(args.mood_type, args.value),
  };
  const toolExecutor = new ToolExecutor(toolHandlers, logger);

  const cognitiveEngine = new CognitiveEngine(ctx, flatConfig, logger, api, {
    memory: memoryStore,
    quest: questManager,
    schedule: scheduleManager,
    mood: moodManager,
    shortMemory: shortMemoryManager,
    factExtractor,
    toolExecutor,
  });

  // 暴露服务
  ctx.provide('daily-life', {
    processMessage: cognitiveEngine.processMessage.bind(cognitiveEngine),
    addMemory: memoryStore.add.bind(memoryStore),
    retrieveMemories: memoryStore.retrieve.bind(memoryStore),
    getCurrentQuest: questManager.getCurrent.bind(questManager),
    completeCurrentQuest: questManager.completeCurrent.bind(questManager),
    getCurrentActivity: scheduleManager.getCurrentActivity.bind(scheduleManager),
    getTodaySchedule: scheduleManager.getToday.bind(scheduleManager),
    getMood: moodManager.get.bind(moodManager),
    setMood: moodManager.set.bind(moodManager),
    getTools: () => tools,
    executeTool: (name, args) => toolHandlers[name]?.(args),
    extractFacts: factExtractor.extract.bind(factExtractor),
  });

  // 命令定义
  ctx.command('world.add <content:text>', '添加一条世界设定').action(async (_, content) => {
    if (!content) return '请提供世界设定内容';
    await memoryStore.add({ content, type: 'world', importance: 5 });
    return `✅ 世界设定已添加：${content}`;
  });

  ctx.command('world.list', '列出所有世界设定').action(async () => {
    const worlds = await ctx.database.get('memories', { type: 'world' });
    if (!worlds.length) return '暂无世界设定';
    const lines = worlds.map((w, i) => `${i+1}. ${w.content}`);
    return `📜 世界设定列表：\n${lines.join('\n')}`;
  });

  ctx.command('world.remove <id>', '删除指定ID的世界设定').action(async (_, id) => {
    const num = Number(id);
    if (isNaN(num)) return 'ID 必须为数字';
    const existing = await ctx.database.get('memories', { id: num, type: 'world' });
    if (!existing.length) return '未找到该世界设定';
    await ctx.database.remove('memories', { id: num });
    return `✅ 已删除世界设定：${existing[0].content}`;
  });

  ctx.command('world.clear', '清空所有世界设定').option('confirm', '-c').action(async ({ options }) => {
    if (!options.confirm) return '⚠️ 此操作将删除所有世界设定，请使用 -c 确认';
    const count = await ctx.database.remove('memories', { type: 'world' });
    return `✅ 已清空 ${count} 条世界设定`;
  });

  ctx.command('schedule.reset', '清空所有日程计划并重新生成今日计划').action(async () => {
    await ctx.database.remove('schedules', {});
    scheduleManager.currentSchedule = null;
    await scheduleManager.getToday();
    return '✅ 已清空所有日程记录，并重新生成今日计划。';
  });

  ctx.command('schedule.today', '查看今日日程计划').action(async () => {
    const schedule = await scheduleManager.getToday();
    if (!schedule?.length) return '今日暂无计划';
    const lines = schedule.map(item => `${item.time} - ${item.activity}`);
    return `📅 今日计划：\n${lines.join('\n')}`;
  });

  ctx.command('short.list [userId]', '列出指定用户的短记忆').action(async ({ session }, userId) => {
    const targetUserId = userId || session.userId;
    const like1 = `%:user:${targetUserId}`;
    const like2 = `private:${targetUserId}`;
    const records = await ctx.database.get('short_memories', { $or: [{ session_id: { $like: like1 } }, { session_id: like2 }] });
    if (!records.length) return `📭 用户 ${targetUserId} 暂无短记忆。`;
    records.sort((a, b) => b.created_at - a.created_at);
    const lines = records.map((r, idx) => {
      const date = new Date(r.created_at).toLocaleString();
      return `${idx+1}. [${date}] ${r.content.substring(0, 50)}${r.content.length > 50 ? '...' : ''}`;
    });
    return `📜 用户 ${targetUserId} 的短记忆 (共${records.length}条)：\n${lines.join('\n')}`;
  });

  ctx.command('short.delete <range>', '删除当前用户的短记忆').action(async ({ session }, range) => {
    const userId = session.userId;
    const like1 = `%:user:${userId}`;
    const like2 = `private:${userId}`;
    const records = await ctx.database.get('short_memories', { $or: [{ session_id: { $like: like1 } }, { session_id: like2 }] });
    if (!records.length) return `📭 用户 ${userId} 暂无短记忆。`;
    records.sort((a, b) => b.created_at - a.created_at);
    let indices = [];
    if (range.includes('-')) {
      const [start, end] = range.split('-').map(Number);
      if (isNaN(start) || isNaN(end) || start < 1 || end > records.length || start > end) return '❌ 范围格式错误';
      for (let i = start; i <= end; i++) indices.push(i - 1);
    } else {
      const idx = Number(range);
      if (isNaN(idx) || idx < 1 || idx > records.length) return '❌ 序号无效';
      indices.push(idx - 1);
    }
    const idsToDelete = indices.map(i => records[i].id);
    await ctx.database.remove('short_memories', { id: idsToDelete });
    return `✅ 已删除 ${idsToDelete.length} 条短记忆。`;
  });

  // 定时任务与动态压缩
  let compressionTimer = null;
  const scheduleDynamicCompression = async () => {
    const info = scheduleManager.getCurrentActivityInfo();
    const busyness = info.attention_cost;
    const interval = busyness < 0.5 ? 10 * 60 * 1000 : busyness < 0.7 ? 5 * 60 * 1000 : 2 * 60 * 1000;
    compressionTimer = setTimeout(async () => {
      await shortMemoryManager.merge(api);
      scheduleDynamicCompression();
    }, interval);
  };
  scheduleDynamicCompression();

  if (flatConfig.generateTime) {
    const cron = require('node-cron');
    cron.schedule(flatConfig.generateTime, () => scheduleManager.generateDaily(), { timezone: flatConfig.timezone });
  }

  setInterval(() => scheduleManager.updateProgressAndState(moodManager, shortMemoryManager), 30 * 60 * 1000);
  if (flatConfig.enableMemoryCompression) {
    setInterval(() => memoryStore.compress(), flatConfig.compressionInterval);
  }
  if (flatConfig.enableMood) {
    setInterval(() => moodManager.decay(), flatConfig.moodDecayInterval);
  }

  questManager.init().catch(e => logger.error('初始化任务失败', e));
  scheduleManager.getToday().catch(e => logger.error('获取今日计划失败', e));

  ctx.on('dispose', () => {
    if (compressionTimer) clearTimeout(compressionTimer);
  });

  logger.info('✅ daily-life 插件已启动');
};