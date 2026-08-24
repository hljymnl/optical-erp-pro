/**
 * ai/test-runner.cjs —— 最小化 Node.js 运行器（模拟 window 全局，加载 6 个 AI 模块后跑 smoke）
 * 执行：node optical-erp/js/ai/test-runner.cjs
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const AI_DIR = __dirname;

// 构造模拟 window
const globalAny = global;
const fakeWindow = {};
globalAny.window = fakeWindow;
globalAny.document = {
  createElement(tag) { return { value: '', setAttribute(){}, style:{}, select(){}, setSelectionRange(){} }; },
  body: { appendChild(){}, removeChild(){} },
  execCommand() { return true; }
};
globalAny.navigator = {
  clipboard: {
    writeText(text) {
      fakeWindow.__clipboard = text;
      return Promise.resolve(true);
    }
  }
};
globalAny.localStorage = {
  _d: {},
  getItem(k) { return this._d[k] != null ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); }
};
globalAny.crypto = { getRandomValues(arr) { for (let i=0;i<arr.length;i++) arr[i] = (Math.random()*256)|0; return arr; } };
globalAny.fetch = () => Promise.reject(new Error('no fetch'));

const files = [
  'adapter.js',
  'frame-selector.js',
  'prescription-review.js',
  'myopia-forecast.js',
  'scripts-helper.js',
  'restock-advisor.js',
  'smoke.js'
];

for (const f of files) {
  const fp = path.join(AI_DIR, f);
  const src = fs.readFileSync(fp, 'utf8');
  const ctx = {
    window: fakeWindow,
    global: fakeWindow,
    this: fakeWindow,
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    Promise: Promise,
    Date: Date,
    Math: Math,
    JSON: JSON,
    Object: Object,
    Array: Array,
    Number: Number,
    String: String,
    Boolean: Boolean,
    isNaN: isNaN,
    isFinite: isFinite,
    parseInt: parseInt,
    parseFloat: parseFloat,
    Infinity: Infinity,
    document: globalAny.document,
    navigator: globalAny.navigator,
    localStorage: globalAny.localStorage,
    StorageAdapter: undefined,
    crypto: globalAny.crypto,
    module: undefined,
    exports: undefined,
    require: undefined
  };
  // IIFE uses either (window) or (this) context; we run as a script bound to window
  try {
    const script = new vm.Script(src, { filename: f });
    const sandbox = vm.createContext(ctx);
    // Bind 'this' to fakeWindow by wrapping
    const wrapper = new vm.Script('(function(){' + src + '\n}).call(window)', { filename: f });
    wrapper.runInContext(sandbox);
    // Merge things written to sandbox.window into fakeWindow
    for (const k of Object.keys(sandbox.window || {})) {
      if (!(k in fakeWindow)) fakeWindow[k] = sandbox.window[k];
    }
    // Also AI may be on sandbox
    if (sandbox.AI && !fakeWindow.AI) fakeWindow.AI = sandbox.AI;
    if (sandbox.AIAdapter && !fakeWindow.AIAdapter) fakeWindow.AIAdapter = sandbox.AIAdapter;
  } catch (e) {
    console.error('[runner] 运行失败：', f, e.message);
    console.error(e.stack);
    process.exit(1);
  }
}

(async () => {
  console.log('[runner] window.AI 模块清单：', Object.keys(fakeWindow.AI || {}));
  console.log('[runner] AIAdapter.impl 方法：', Object.keys((fakeWindow.AIAdapter||{}).impl||{}));
  console.log('[runner] AIAdapter.interface 方法：', Object.keys((fakeWindow.AIAdapter||{}).interface||{}));
  console.log('[runner] AIAdapter.swap 类型：', typeof (fakeWindow.AIAdapter||{}).swap);
  try {
    const report = await fakeWindow.AI.smoke();
    console.log('\n========== AI.smoke() REPORT ==========');
    console.log('最终通过：', report.pass ? '✅' : '❌', report.passCount + ' / ' + report.total);
    console.log('\n--- 各模块 rule 报告 ---');
    for (const [k, v] of Object.entries(report.ruleReports)) {
      console.log('  - ' + k + ':', v.pass ? '✅' : '❌', JSON.stringify(v).slice(0, 400));
    }
    console.log('\n--- TR14.2 rubric (AIAdapter 独立性 0-2 分) ---');
    console.log('  score:', report.rubric.score + '/' + report.rubric.max, report.rubric.verdict, report.rubric.pass ? '✅' : '❌');
    console.log('  independence:', report.rubric.independence);
    console.log('  reasons:');
    for (const r of report.rubric.reasons) console.log('    ·', r);
    console.log('\n--- AIAdapter.swap 替换说明（共 ' + report.swapGuide.length + ' 步）---');
    for (let i = 0; i < report.swapGuide.length; i++) console.log('  ' + report.swapGuide[i]);
    console.log('\n--- 部分 evidence 摘要 ---');
    const e = report.evidences;
    if (e.frameSelector) {
      console.log('  frameSelector 前 2 款：');
      for (const it of e.frameSelector.result.slice(0,2)) {
        console.log('    ·', it.name, '¥' + it.price, '折射率', it.refractionIndex);
        console.log('      reason:', it.reason);
      }
    }
    if (e.prescriptionReview) {
      console.log('  prescriptionReview warnings 类别命中：', Array.from(new Set(e.prescriptionReview.warnings.map(w=>w.category))));
    }
    if (e.myopiaForecast) {
      console.log('  myopiaForecast: 预测 1 年后 SE =', e.myopiaForecast.prediction.oneYearLaterSE, '，置信度', e.myopiaForecast.confidence);
    }
    if (e.scriptsHelper) {
      console.log('  scriptsHelper: 共', e.scriptsHelper.result.length, '条话术');
    }
    if (e.restockAdvisor) {
      console.log('  restockAdvisor: 补货', e.restockAdvisor.restock.length, '条；异常', e.restockAdvisor.anomalies.length, '条');
      for (const a of e.restockAdvisor.anomalies) console.log('    · SKU', a.sku, a.type, '-', a.message.slice(0,80));
    }
    process.exit(report.pass && report.rubric.pass ? 0 : 1);
  } catch (e) {
    console.error('[runner] smoke 异常：', e);
    process.exit(2);
  }
})();
