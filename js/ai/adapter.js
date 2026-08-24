/**
 * ai/adapter.js —— AI 能力适配器层（纯本地规则 + 可一键替换为真实 API）
 * 暴露 window.AIAdapter
 *   - AIAdapter.interface：5 个模块的抽象方法签名
 *   - AIAdapter.impl：默认本地规则引擎实现（各子模块自动装配）
 *   - AIAdapter.swap(nextImpl)：替换为真实 API 实现
 *   - AIAdapter.mockDelay：模拟异步延迟 ms（默认 400）
 *   - 每个方法均返回：{ok, result:[{..., reason, score}], warnings?} 或对应规范结构 + score/debug
 */
(function (global) {
  'use strict';

  // ========================================================
  // 通用工具
  // ========================================================
  function _sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function _isFunction(fn) { return typeof fn === 'function'; }

  /** 规范化返回：包装 {ok, result, score?, warnings?, debug?} */
  function _wrap(result, extras) {
    extras = extras || {};
    return Object.assign({
      ok: true,
      result: result || [],
      score: typeof extras.score === 'number' ? extras.score : 1.0,
      warnings: extras.warnings || [],
      debug: extras.debug || null
    }, extras);
  }

  // ========================================================
  // AIAdapter 接口签名
  // ========================================================
  var AIAdapter = function () {};

  AIAdapter.interface = {
    frameSelector:      'frameSelector({faceShape, gender, budgetMin, budgetMax, leftSE, rightSE}) => {ok, result:[{name, brand, category, price, reason, refractionIndex, score}], warnings?}',
    prescriptionReview: 'prescriptionReview({current, history:[{age, left, right, type, createdAt}]}) => {ok, warnings:[{level, category, eye, message, suggestion, score}]}',
    myopiaForecast:     'myopiaForecast({age, records:[{ageAt, SE, AL?}]}) => {ok, prediction:{oneYearLaterSE, oneYearLaterAL?, slope, r2?}, suggestions:[{tag, detail}], confidence}',
    scriptsHelper:      'scriptsHelper(scene?) => {ok, result:[{id, scene, tone, text, score}]}',
    restockAdvisor:     'restockAdvisor({skus:[{skuId, sku, stock, warnLine, overLine, expireAt, sales30d, avgCost, category, lastIn?}]}) => {ok, restock:[{skuId, sku, stock, warnLine, suggestedQty, reason, estCost, score}], anomalies:[{skuId, sku, type, message, score}]}'
  };

  // ========================================================
  // 默认 impl（空占位，由各子模块自动装配）
  // ========================================================
  AIAdapter.impl = {
    frameSelector: function () {
      return Promise.resolve(_wrap([], {
        warnings: [{ level: 'warn', message: 'frameSelector 未装配' }],
        score: 0
      }));
    },
    prescriptionReview: function () {
      return Promise.resolve(_wrap([], {
        warnings: [{ level: 'warn', message: 'prescriptionReview 未装配' }],
        score: 0
      }));
    },
    myopiaForecast: function () {
      return Promise.resolve(_wrap({ prediction: {}, suggestions: [], confidence: 0 }, { score: 0 }));
    },
    scriptsHelper: function () {
      return Promise.resolve(_wrap([], {
        warnings: [{ level: 'warn', message: 'scriptsHelper 未装配' }],
        score: 0
      }));
    },
    restockAdvisor: function () {
      return Promise.resolve(_wrap({ restock: [], anomalies: [] }, { score: 0 }));
    }
  };

  AIAdapter.mockDelay = 400;

  /**
   * 一键替换为真实 API 实现
   * nextImpl 需要实现：frameSelector / prescriptionReview / myopiaForecast / scriptsHelper / restockAdvisor
   * 每个方法签名与 AIAdapter.interface 对齐，async 返回规范化结构
   */
  AIAdapter.swap = function (nextImpl) {
    if (!nextImpl || typeof nextImpl !== 'object') {
      throw new Error('AIAdapter.swap: 参数必须是实现 5 方法的对象');
    }
    var required = ['frameSelector', 'prescriptionReview', 'myopiaForecast', 'scriptsHelper', 'restockAdvisor'];
    for (var i = 0; i < required.length; i++) {
      var key = required[i];
      if (!_isFunction(nextImpl[key])) {
        throw new Error('AIAdapter.swap: 缺失方法 ' + key);
      }
    }
    AIAdapter.impl = nextImpl;
    // 同步更新 window.AI 下各快捷引用（若存在）
    if (global.AI) {
      if (global.AI.FrameSelector)   global.AI.FrameSelector   = AIAdapter.impl.frameSelector;
      if (global.AI.PrescriptionReview) global.AI.PrescriptionReview = AIAdapter.impl.prescriptionReview;
      if (global.AI.MyopiaForecast)  global.AI.MyopiaForecast  = AIAdapter.impl.myopiaForecast;
      if (global.AI.ScriptsHelper)   global.AI.ScriptsHelper   = AIAdapter.impl.scriptsHelper;
      if (global.AI.RestockAdvisor)  global.AI.RestockAdvisor  = AIAdapter.impl.restockAdvisor;
    }
    return true;
  };

  /** 供各子模块调用：注册某方法到默认 impl */
  AIAdapter._register = function (name, fn) {
    if (!_isFunction(fn)) throw new Error('AIAdapter._register: fn 必须是函数');
    AIAdapter.impl[name] = fn;
  };

  /** 包装本地同步实现：加 mockDelay，再包一层 Promise */
  AIAdapter._wrapAsync = function (syncFn) {
    return function () {
      var args = arguments;
      var me = this;
      var delay = (typeof AIAdapter.mockDelay === 'number') ? AIAdapter.mockDelay : 0;
      return _sleep(delay).then(function () {
        try {
          var r = syncFn.apply(me, args);
          return r;
        } catch (e) {
          return {
            ok: false,
            error: e.message || String(e),
            result: [],
            score: 0,
            warnings: [{ level: 'danger', message: '执行异常: ' + (e.message || String(e)) }]
          };
        }
      });
    };
  };

  // 便捷：window.AI 命名空间
  global.AI = global.AI || Object.create(null);

  global.AIAdapter = AIAdapter;
})(typeof window !== 'undefined' ? window : this);
