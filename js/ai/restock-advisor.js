/**
 * ai/restock-advisor.js —— AI 智能补货与异常预警
 * 入参：{skus:[{skuId, sku, stock, warnLine, overLine, expireAt, sales30d, avgCost, category, lastIn?}]}
 * 输出：restock 清单 + anomalies 清单
 *   restock formula: suggestedQty = max(0, max(warnLine*2 - stock, sales30d*2 - stock))
 *   anomalies: shortage / slow_sale / expire_soon / over_stock
 * 额外提供：window.AI.RestockAdvisor.toPurchaseDraft(items) → 采购草稿结构
 * 自动装配到 AIAdapter.impl.restockAdvisor
 * 导出：window.AI.RestockAdvisor = AIAdapter.impl.restockAdvisor（并挂载 toPurchaseDraft）
 */
(function (global) {
  'use strict';

  if (!global.AIAdapter) {
    throw new Error('restock-advisor.js 依赖 adapter.js，请先加载');
  }
  var AIAdapter = global.AIAdapter;
  global.AI = global.AI || Object.create(null);

  // ========================================================
  // 工具：天数差（expireAt 到今天）
  // ========================================================
  function _daysUntil(dateLike) {
    if (dateLike == null) return Infinity;
    var t = new Date(dateLike).getTime();
    if (isNaN(t)) return Infinity;
    var now = Date.now();
    return Math.ceil((t - now) / (1000 * 60 * 60 * 24));
  }
  function _daysSince(dateLike) {
    if (dateLike == null) return Infinity;
    var t = new Date(dateLike).getTime();
    if (isNaN(t)) return Infinity;
    var now = Date.now();
    return Math.floor((now - t) / (1000 * 60 * 60 * 24));
  }

  // ========================================================
  // 同步实现
  // ========================================================
  function _restockSync(params) {
    params = params || {};
    var skus = Array.isArray(params.skus) ? params.skus : [];

    var restock   = [];
    var anomalies = [];
    var totalScore = 0;
    var scored = 0;

    for (var i = 0; i < skus.length; i++) {
      var s = skus[i] || {};
      var skuId   = s.skuId   != null ? s.skuId  : (s.id   || null);
      var skuCode = s.sku     != null ? s.sku    : '';
      var stock   = typeof s.stock    === 'number' ? s.stock    : 0;
      var warnLine= typeof s.warnLine === 'number' ? s.warnLine : 0;
      var overLine= typeof s.overLine === 'number' ? s.overLine : 0;
      var sales30d= typeof s.sales30d === 'number' ? s.sales30d : 0;
      var avgCost = typeof s.avgCost  === 'number' ? s.avgCost  : (typeof s.cost === 'number' ? s.cost : 0);
      var expireAt= s.expireAt || null;
      var category= s.category || '';
      var lastIn  = s.lastIn   || null;

      var score = 0.85;
      var reasons = [];

      // ---- 补货建议 ----
      var suggestedQty = 0;
      if (warnLine > 0 || sales30d > 0) {
        var q1 = warnLine * 2 - stock;
        var q2 = sales30d * 2 - stock;
        suggestedQty = Math.max(0, Math.max(q1, q2));
      }
      if (suggestedQty > 0) {
        var reasonParts = [];
        if (stock <= warnLine) reasonParts.push('库存(' + stock + ')≤预警线(' + warnLine + ')');
        if (sales30d > 0)      reasonParts.push('近30天销量 ' + sales30d + '，备 2 个月量');
        if (q1 > q2)           reasonParts.push('按双预警线策略');
        else                   reasonParts.push('按销售速率策略');
        var estCost = +(suggestedQty * avgCost).toFixed(2);
        restock.push({
          skuId: skuId,
          sku: skuCode,
          name: s.name || skuCode,
          category: category,
          stock: stock,
          warnLine: warnLine,
          sales30d: sales30d,
          suggestedQty: suggestedQty,
          reason: reasonParts.join('；') + '，建议补货 ' + suggestedQty + ' 件。',
          estCost: estCost,
          avgCost: avgCost,
          score: score
        });
        reasons.push('补货建议 ' + suggestedQty);
      }

      // ---- 异常检测 ----
      // 1. shortage: stock = 0
      if (stock === 0) {
        anomalies.push({
          skuId: skuId, sku: skuCode, name: s.name || skuCode,
          type: 'shortage',
          message: '库存已为 0，存在缺货风险。建议立即补货 ' + (suggestedQty || Math.max(warnLine, sales30d) || 1) + ' 件。',
          score: 0.95
        });
        score = 0.95;
        reasons.push('缺货');
      }
      // 2. slow_sale: stock>0 且 sales30d=0 且 (lastIn>=90d 或 lastIn 缺失)
      if (stock > 0 && sales30d === 0) {
        var daysHeld = isFinite(_daysSince(lastIn)) ? _daysSince(lastIn) : 999;
        if (daysHeld >= 90 || lastIn == null) {
          anomalies.push({
            skuId: skuId, sku: skuCode, name: s.name || skuCode,
            type: 'slow_sale',
            message: (lastIn == null ? '无 lastIn 记录且近 30 天销量为 0，疑似滞销' : '近 30 天销量为 0 且已持有 ' + daysHeld + ' 天 ≥ 90 天阈值') + '，当前库存 ' + stock + '。建议促销/调拨或降价出清。',
            score: 0.82
          });
          if (score < 0.82) score = 0.82;
          reasons.push('滞销');
        }
      }
      // 3. expire_soon: expireAt 距今天 < 60d
      var expireDays = _daysUntil(expireAt);
      if (expireDays < 60 && isFinite(expireDays)) {
        anomalies.push({
          skuId: skuId, sku: skuCode, name: s.name || skuCode,
          type: 'expire_soon',
          message: expireDays > 0
            ? ('剩余 ' + expireDays + ' 天到期（距 < 60 天阈值），当前库存 ' + stock + '。建议做买赠或员工内购出清。')
            : ('已过期 ' + Math.abs(expireDays) + ' 天，库存 ' + stock + '，请立即下架并做销毁/退回处理。'),
          score: 0.9
        });
        if (score < 0.9) score = 0.9;
        reasons.push(expireDays > 0 ? '临期' : '过期');
      }
      // 4. over_stock: stock > overLine (且 overLine > 0)
      if (overLine > 0 && stock > overLine) {
        anomalies.push({
          skuId: skuId, sku: skuCode, name: s.name || skuCode,
          type: 'over_stock',
          message: '库存(' + stock + ')超上限(' + overLine + ')，超 ' + (stock - overLine) + ' 件。建议暂停采购、门店间调拨或活动出清。',
          score: 0.8
        });
        if (score < 0.8) score = 0.8;
        reasons.push('库存超限');
      }

      totalScore += score;
      scored++;
    }

    var overall = scored ? +(totalScore / scored).toFixed(3) : 0.9;

    return {
      ok: true,
      result: { restock: restock, anomalies: anomalies },
      restock:   restock,
      anomalies: anomalies,
      score: overall,
      warnings: [],
      debug: {
        skuCount: skus.length,
        restockCount: restock.length,
        anomalyCount: anomalies.length,
        anomalyBreakdown: _countAnomalyTypes(anomalies)
      }
    };
  }

  function _countAnomalyTypes(anomalies) {
    var map = { shortage: 0, slow_sale: 0, expire_soon: 0, over_stock: 0 };
    for (var i = 0; i < anomalies.length; i++) {
      var t = anomalies[i].type;
      if (map[t] != null) map[t]++; else map[t] = 1;
    }
    return map;
  }

  // ========================================================
  // toPurchaseDraft：补货清单 → 采购草稿结构
  // ========================================================
  function toPurchaseDraft(items, opts) {
    opts = opts || {};
    items = Array.isArray(items) ? items : [];
    var lineItems = [];
    var total = 0;
    for (var i = 0; i < items.length; i++) {
      var r = items[i] || {};
      if (!r || typeof r.suggestedQty !== 'number' || r.suggestedQty <= 0) continue;
      var qty   = r.suggestedQty;
      var cost  = typeof r.avgCost === 'number' ? r.avgCost : 0;
      var est   = +(qty * cost).toFixed(2);
      total += est;
      lineItems.push({
        skuId:      r.skuId,
        name:       r.name || r.sku || '',
        sku:        r.sku || '',
        qty:        qty,
        unitCost:   cost,
        estTotal:   est
      });
    }
    return {
      supplierId:   opts.supplierId   || null,
      supplierName: opts.supplierName || '',
      items:        lineItems,
      totalAmount:  +total.toFixed(2),
      status:       'draft',
      remark:       opts.remark || ('AI 智能补货建议，' + lineItems.length + ' 项，生成于 ' + new Date().toISOString())
    };
  }

  // 注册：AIAdapter.impl.restockAdvisor + window.AI.RestockAdvisor（含 toPurchaseDraft）
  var asyncImpl = AIAdapter._wrapAsync(_restockSync);
  AIAdapter._register('restockAdvisor', asyncImpl);

  // 把 toPurchaseDraft 挂载到函数对象属性上
  asyncImpl.toPurchaseDraft = toPurchaseDraft;
  global.AI.RestockAdvisor = asyncImpl;

})(typeof window !== 'undefined' ? window : this);
