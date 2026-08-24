/**
 * ai/scripts-helper.js —— AI 话术助手（5 场景 × 3 语气 = 15 条）
 * 场景：first_visit / recommend_lens / persuade_recharge / followup_call / complaint
 * 语气：亲切 / 专业 / 简洁
 * 还提供：window.AI.copyText(text) —— 复制到剪贴板（navigator.clipboard + textarea 降级）
 * 自动装配到 AIAdapter.impl.scriptsHelper
 * 导出：window.AI.ScriptsHelper = AIAdapter.impl.scriptsHelper；window.AI.copyText
 */
(function (global) {
  'use strict';

  if (!global.AIAdapter) {
    throw new Error('scripts-helper.js 依赖 adapter.js，请先加载');
  }
  var AIAdapter = global.AIAdapter;
  global.AI = global.AI || Object.create(null);

  // ========================================================
  // 话术库（5 场景 × 3 语气）
  // ========================================================
  var SCRIPTS_DB = {
    first_visit: [
      {
        id: 'fv_friendly',
        scene: 'first_visit',
        tone: '亲切',
        text: '您好呀~欢迎来到爱眼城！今天第一次过来吗？您先喝水休息一下，我带您熟悉一下我们的门店。请问是想先验光看看度数，还是想先逛逛眼镜款式呢？',
        score: 0.92
      },
      {
        id: 'fv_professional',
        scene: 'first_visit',
        tone: '专业',
        text: '您好，欢迎光临爱眼城。作为首次到店顾客，我们将为您建立完整视光档案：包括基础视力检查、电脑验光、生物测量（眼轴/角膜曲率）与主观验光四步，全程约 25 分钟。请问您方便现在开始吗？',
        score: 0.95
      },
      {
        id: 'fv_concise',
        scene: 'first_visit',
        tone: '简洁',
        text: '您好，首次到店请先登记姓名+手机号，我们将建档并安排免费验光。请这边坐。',
        score: 0.9
      }
    ],
    recommend_lens: [
      {
        id: 'rl_friendly',
        scene: 'recommend_lens',
        tone: '亲切',
        text: '姐/哥~根据您这个度数呀，我推荐您选蔡司钻立方的防蓝光镜片。它比普通片更耐磨，而且长时间看电脑手机眼睛真的不会那么酸，很多老顾客都回头选它呢！我给您对比两款您看看效果？',
        score: 0.9
      },
      {
        id: 'rl_professional',
        scene: 'recommend_lens',
        tone: '专业',
        text: '根据您的处方（右眼 S-4.50 C-1.25、左眼 S-4.25 C-1.00），结合每天 6h+ 屏幕使用，推荐「蔡司钻立方 A4 1.60 防蓝光」：1) 反射率降低 20%；2) 420-455nm 有害蓝光过滤 ≥ 90%；3) 1.60 折射率较 1.50 边缘薄 18%。对比表我已列出，可当场对比阿贝数与透光率。',
        score: 0.97
      },
      {
        id: 'rl_concise',
        scene: 'recommend_lens',
        tone: '简洁',
        text: '推荐 1.60 防蓝光镜片：薄、清晰、护眼。2 片总价 ¥2180，3-5 天取件。',
        score: 0.88
      }
    ],
    persuade_recharge: [
      {
        id: 'pr_friendly',
        scene: 'persuade_recharge',
        tone: '亲切',
        text: '亲爱的，您这次配镜总共 ¥2880，如果今天充 ¥3000 送 ¥400，相当于多了两盒护理液还白捡一次复查~而且会员价还能再打 9 折，下次复查直接扣余额超方便的，我帮您办一下嘛？',
        score: 0.91
      },
      {
        id: 'pr_professional',
        scene: 'persuade_recharge',
        tone: '专业',
        text: '我为您计算了过去 12 个月的消费：配镜 2 次 + 护理液 6 次，合计 ¥6840。若开通 3000 档储值，叠加 400 赠送+会员 9 折，年化节省约 ¥926，同时享优先预约、免费复查、免费换鼻托/螺丝 4 项权益。我建议从 3000 档开始。',
        score: 0.95
      },
      {
        id: 'pr_concise',
        scene: 'persuade_recharge',
        tone: '简洁',
        text: '今日充 3000 送 400，全单再 9 折；一年省 ¥900+。是否开通？',
        score: 0.86
      }
    ],
    followup_call: [
      {
        id: 'fc_friendly',
        scene: 'followup_call',
        tone: '亲切',
        text: '喂~张姐/李哥您好呀！我是爱眼城的小X~ 上次您配的新眼镜戴着还舒服吗？我看系统提示您这两天刚好满一个月啦，方便的话过来免费调校一下镜腿、再复查下视力呀，我给您留明天下午 3 点方便吗？',
        score: 0.9
      },
      {
        id: 'fc_professional',
        scene: 'followup_call',
        tone: '专业',
        text: '您好，我是爱眼城视光中心的客服 X 号。您于 X 月 X 日在我院配镜（单号 XXX），现满 4 周复查窗口，我们建议：1) 确认远用视力达到 1.0；2) 检查镜架是否位移松动；3) 评估镜片适应情况。已为您预留本周三下午 2 点的验光师时段，是否确认？',
        score: 0.94
      },
      {
        id: 'fc_concise',
        scene: 'followup_call',
        tone: '简洁',
        text: '您好，爱眼城提醒您配镜 4 周，请来店免费复查视力与调校镜架。请回复方便时间。',
        score: 0.85
      }
    ],
    complaint: [
      {
        id: 'cp_friendly',
        scene: 'complaint',
        tone: '亲切',
        text: '非常抱歉让您有这么不好的体验！您放心，这件事我一定亲自跟进处理好。您先喝杯水慢慢说——具体是哪里不舒服、从什么时候开始的？我立刻联系验光师和加工师一起给您方案，今天一定给您一个满意的答复。',
        score: 0.93
      },
      {
        id: 'cp_professional',
        scene: 'complaint',
        tone: '专业',
        text: '我代表门店向您致歉。我们将按以下 4 步流程处理您的投诉：1) 20 分钟内完成情况登记与原单复核；2) 验光师免费重做视力与瞳距检查；3) 如确认是配镜参数误差或加工问题，72 小时内免费重做；4) 如为镜架质量问题，按三包 3 月包换。我是本案对接人 X，工号 X，全程负责到底。',
        score: 0.96
      },
      {
        id: 'cp_concise',
        scene: 'complaint',
        tone: '简洁',
        text: '抱歉给您带来不便。请告知订单号与问题，我们今天出方案、3 天内解决。',
        score: 0.88
      }
    ]
  };

  var SCENES = ['first_visit', 'recommend_lens', 'persuade_recharge', 'followup_call', 'complaint'];
  var SCENE_NAMES = {
    first_visit:        '首次到店',
    recommend_lens:     '推荐镜片',
    persuade_recharge:  '劝储值',
    followup_call:      '复查催到店',
    complaint:          '客诉安抚'
  };

  // ========================================================
  // 同步实现
  // ========================================================
  function _scriptsHelperSync(scene) {
    var selected;
    if (scene == null || scene === 'all' || scene === '') {
      selected = [];
      for (var i = 0; i < SCENES.length; i++) {
        selected = selected.concat(SCRIPTS_DB[SCENES[i]] || []);
      }
    } else if (SCRIPTS_DB[scene]) {
      selected = SCRIPTS_DB[scene].slice();
    } else {
      return {
        ok: false,
        result: [],
        score: 0,
        warnings: [{ level: 'warn', message: '未知场景：' + scene + '，可选：' + SCENES.join(' / ') }]
      };
    }
    // 附加 sceneName
    var result = selected.map(function (s) {
      return {
        id: s.id, scene: s.scene, sceneName: SCENE_NAMES[s.scene] || s.scene,
        tone: s.tone, text: s.text, score: s.score
      };
    });
    var sum = 0;
    for (var j = 0; j < result.length; j++) sum += result[j].score;
    var overall = result.length ? +(sum / result.length).toFixed(3) : 0;

    return {
      ok: true,
      result: result,
      score: overall,
      warnings: [],
      debug: {
        requestedScene: scene || 'all',
        returnedScenes: SCENES.filter(function (s) { return !scene || scene === 'all' || scene === s || scene === ''; }),
        totalCount: result.length
      }
    };
  }

  // ========================================================
  // copyText：复制到剪贴板（带降级）
  // 返回 Promise<boolean>
  // ========================================================
  function copyText(text) {
    return new Promise(function (resolve) {
      if (typeof text !== 'string') text = (text == null ? '' : String(text));
      // 优先：navigator.clipboard（HTTPS / localhost 下可用）
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        global.navigator.clipboard.writeText(text).then(
          function ()  { resolve(true); },
          function ()  { fallback(); }
        );
        return;
      }
      fallback();

      function fallback() {
        try {
          var ta = global.document && global.document.createElement('textarea');
          if (!ta) { resolve(false); return; }
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          ta.style.top = '-9999px';
          ta.style.opacity = '0';
          global.document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          var ok = false;
          try {
            if (global.document.execCommand) {
              ok = !!global.document.execCommand('copy');
            }
          } catch (e) { ok = false; }
          global.document.body.removeChild(ta);
          resolve(ok);
        } catch (e2) {
          resolve(false);
        }
      }
    });
  }

  var asyncImpl = AIAdapter._wrapAsync(_scriptsHelperSync);
  AIAdapter._register('scriptsHelper', asyncImpl);
  global.AI.ScriptsHelper = asyncImpl;
  global.AI.copyText = copyText;

})(typeof window !== 'undefined' ? window : this);
