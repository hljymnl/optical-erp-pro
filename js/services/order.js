/**
 * services/order.js —— 订单服务
 * 暴露 window.Order
 * 状态机：draft → opened → processing → ready → picked
 *                   ↘ refunded（从任一已支付状态可回退）
 */
(function (global) {
  'use strict';

  var STATUS_FLOW = {
    draft: ['opened', 'refunded'],
    opened: ['processing', 'refunded'],
    processing: ['ready', 'refunded'],
    ready: ['picked', 'refunded'],
    picked: ['refunded'],
    refunded: []
  };

  var STATUS_LABEL = {
    draft: '草稿', opened: '已开单', processing: '制作中',
    ready: '待取镜', picked: '已取镜', refunded: '已退款'
  };

  var PAYMENT_METHODS = ['cash', 'wechat', 'alipay', 'card', 'stored'];
  var PAYMENT_LABEL = {
    cash: '现金', wechat: '微信', alipay: '支付宝',
    card: '银行卡', stored: '会员余额'
  };

  var ITEM_TYPES = ['frame', 'lens', 'contact', 'solution', 'accessory', 'service'];

  // ===== 工具 =====
  function adapter() {
    return global.StorageAdapter && global.StorageAdapter.getInstance();
  }

  function deepClone(obj) {
    if (obj == null) return obj;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(deepClone);
    var out = {};
    for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = deepClone(obj[k]);
    return out;
  }

  function round2(n) { return Math.round(Number(n || 0) * 100) / 100; }

  function currentStoreId() {
    // 默认用第一个门店；如果 Auth 已登录则取 user.storeId
    var a = global.Auth;
    if (a) {
      var u = a.currentUser && a.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    var sa = adapter();
    if (sa) {
      var r = sa.list('stores', { limit: 1 });
      if (r && r.items && r.items[0]) return r.items[0].id;
    }
    return 'store_main';
  }

  function nowTs() { return Date.now(); }

  // 写入库存事务 + 变更 sku.stock
  function _stockTxn(skuId, qtyDelta, opts) {
    opts = opts || {};
    var sa = adapter();
    if (!sa) return null;
    var sku = sa.get('skus', skuId);
    if (!sku) return null;
    var beforeQty = Number(sku.stock || 0);
    var afterQty = beforeQty + Number(qtyDelta || 0);
    sku.stock = afterQty;
    sa.put('skus', sku);
    var txn = sa.put('stock_txn', {
      skuId: skuId,
      type: opts.type || (qtyDelta > 0 ? 'in' : 'out'),
      qty: qtyDelta,
      beforeQty: beforeQty,
      afterQty: afterQty,
      refId: opts.refId || null,
      refType: opts.refType || null,
      remark: opts.remark || '',
      storeId: sku.storeId || opts.storeId || currentStoreId(),
      operator: opts.operator || null
    });
    return txn;
  }

  // 校验并计算合计（写入 order.totalAmount/payable/paidAmount/deposit/finalPayment）
  function _recompute(order) {
    order = order || {};
    if (!Array.isArray(order.items)) order.items = [];
    var subTotal = 0;
    var discountTotal = 0;
    var costTotal = 0;
    for (var i = 0; i < order.items.length; i++) {
      var it = order.items[i];
      it.qty = Number(it.qty) || 0;
      it.price = Number(it.price) || 0;
      it.unitCost = Number(it.unitCost) || 0;
      it.discount = Number(it.discount) || 0;
      var line = round2(it.qty * it.price - it.discount);
      it.lineTotal = line;
      subTotal = round2(subTotal + it.qty * it.price);
      discountTotal = round2(discountTotal + it.discount);
      costTotal = round2(costTotal + it.qty * it.unitCost);
    }
    var total = round2(subTotal - discountTotal);
    order.totalAmount = total;
    order.payable = total;
    var payments = Array.isArray(order.payments) ? order.payments : [];
    var payedSum = 0;
    for (var j = 0; j < payments.length; j++) {
      payedSum = round2(payedSum + Number(payments[j].amount || 0));
    }
    order.paidAmount = payedSum;
    order.deposit = payments.length > 0 ? Number(payments[0].amount || 0) : 0;
    order.finalPayment = round2(Math.max(0, payedSum - order.deposit));
    order._grossProfit = round2(total - costTotal);
    return order;
  }

  // ===== Order API =====
  var Order = {};

  Order.STATUS_FLOW = STATUS_FLOW;
  Order.STATUS_LABEL = STATUS_LABEL;
  Order.PAYMENT_METHODS = PAYMENT_METHODS;
  Order.PAYMENT_LABEL = PAYMENT_LABEL;

  /**
   * 订单列表
   * @param {Object} opts {customerId?, status?, storeId?, dateRange?([startTs,endTs]), page?}
   */
  Order.list = function (opts) {
    opts = opts || {};
    var sa = adapter();
    if (!sa) return { items: [], total: 0 };
    var storeId = opts.storeId || currentStoreId();
    var page = Math.max(1, Number(opts.page) || 1);
    var pageSize = Number(opts.pageSize) || 20;
    var filter = null;
    if (opts.customerId || opts.status || opts.dateRange) {
      filter = function (r) {
        if (opts.customerId && r.customerId !== opts.customerId) return false;
        if (opts.status && r.status !== opts.status) return false;
        if (opts.dateRange && Array.isArray(opts.dateRange)) {
          var s = opts.dateRange[0], e = opts.dateRange[1];
          var ct = r.createdAt || 0;
          if (s && ct < s) return false;
          if (e && ct > e) return false;
        }
        return true;
      };
    }
    return sa.list('orders', {
      storeId: storeId,
      filter: filter,
      sort: { key: 'createdAt', dir: 'desc' },
      offset: (page - 1) * pageSize,
      limit: pageSize
    });
  };

  Order.get = function (id) {
    var sa = adapter();
    if (!sa || !id) return null;
    return sa.get('orders', id);
  };

  /**
   * 创建空草稿单（含空明细）
   */
  Order.createDraft = function (opts) {
    opts = opts || {};
    var sa = adapter();
    if (!sa) return null;
    var storeId = opts.storeId || currentStoreId();
    var order = {
      customerId: opts.customerId || null,
      items: [],
      status: 'draft',
      totalAmount: 0,
      payable: 0,
      paidAmount: 0,
      deposit: 0,
      finalPayment: 0,
      payments: [],
      optometrist: null,
      receptionist: null,
      storeId: storeId,
      remark: '',
      refunded: false,
      refundFromOrderId: null,
      pickedAt: null,
      refundedAt: null
    };
    return sa.put('orders', order);
  };

  /**
   * 追加明细
   * item: {type, skuId, name, qty, unitCost, price, discount?, leftEye?, rightEye?}
   * 对镜片需要带 leftEye/rightEye 的 S/C/AX/ADD
   * 返回 {order, warning?}
   */
  Order.addItem = function (id, item) {
    var sa = adapter();
    if (!sa || !id || !item) throw new Error('addItem: 参数缺失');
    if (ITEM_TYPES.indexOf(item.type) < 0) throw new Error('addItem: 未知 item.type = ' + item.type);
    if (!item.skuId) throw new Error('addItem: 缺少 skuId');
    var order = sa.get('orders', id);
    if (!order) throw new Error('addItem: 订单不存在');
    if (order.status === 'refunded' || order.status === 'picked') {
      throw new Error('addItem: 状态 ' + order.status + ' 不可追加明细');
    }
    // 镜片必须有左右眼
    if (item.type === 'lens') {
      var hasEye = (item.leftEye && typeof item.leftEye === 'object') ||
                   (item.rightEye && typeof item.rightEye === 'object');
      if (!hasEye) {
        throw new Error('addItem: 镜片需带 leftEye/rightEye 度数');
      }
    }
    var sku = sa.get('skus', item.skuId);
    if (!sku) throw new Error('addItem: SKU 不存在: ' + item.skuId);

    var qty = Number(item.qty) || 1;
    var unitCost = Number(item.unitCost != null ? item.unitCost : (sku ? sku.cost : 0));
    var price = Number(item.price != null ? item.price : (sku ? sku.price : 0));
    var discount = Number(item.discount) || 0;

    var line = {
      skuId: item.skuId,
      sku: sku ? sku.sku : '',
      name: item.name || (sku ? sku.name : ''),
      type: item.type,
      category: sku ? sku.category : item.type,
      unit: sku ? sku.unit : '',
      qty: qty,
      unitCost: unitCost,
      price: price,
      discount: discount,
      lineTotal: round2(qty * price - discount)
    };
    if (item.leftEye) line.leftEye = deepClone(item.leftEye);
    if (item.rightEye) line.rightEye = deepClone(item.rightEye);

    order.items = order.items || [];
    order.items.push(line);

    // 自动校验库存，不足则 warn 但允许超额开单（扣减到 0 以下）
    var warning = null;
    var curStock = Number(sku.stock || 0);
    if (curStock < qty) {
      warning = 'SKU[' + sku.sku + ']库存不足：当前 ' + curStock + '，需要 ' + qty;
    }
    // 扣减库存（开单时扣减）——仅非 draft 状态或草稿也扣？这里草稿也扣，退款时回补
    if (order.status === 'draft') {
      _stockTxn(item.skuId, -qty, {
        type: 'out', refId: order.id, refType: 'order_draft_add',
        remark: '开单扣减:' + (line.name || item.skuId)
      });
    }

    _recompute(order);
    var saved = sa.put('orders', order);
    return { order: saved, warning: warning };
  };

  Order.removeItem = function (id, idx) {
    var sa = adapter();
    if (!sa || !id) throw new Error('removeItem: 参数缺失');
    var order = sa.get('orders', id);
    if (!order) throw new Error('removeItem: 订单不存在');
    if (order.status === 'refunded' || order.status === 'picked') {
      throw new Error('removeItem: 状态 ' + order.status + ' 不可删除明细');
    }
    if (!order.items || idx < 0 || idx >= order.items.length) {
      throw new Error('removeItem: idx 越界');
    }
    var removed = order.items.splice(idx, 1)[0];
    // 草稿状态回补库存
    if (removed && order.status === 'draft') {
      _stockTxn(removed.skuId, Number(removed.qty || 0), {
        type: 'in', refId: order.id, refType: 'order_draft_remove',
        remark: '移除明细回补:' + (removed.name || removed.skuId)
      });
    }
    _recompute(order);
    return sa.put('orders', order);
  };

  /**
   * 更新支付：[{method, amount, ref?}]
   * payedSum ≥ total 则状态从 draft→opened（若非手动指定 processing/ready/picked）
   */
  Order.updatePayments = function (id, payments) {
    var sa = adapter();
    if (!sa || !id) throw new Error('updatePayments: 参数缺失');
    if (!Array.isArray(payments)) throw new Error('updatePayments: payments 必须是数组');
    var order = sa.get('orders', id);
    if (!order) throw new Error('updatePayments: 订单不存在');
    if (order.status === 'refunded') throw new Error('updatePayments: 已退款订单不可更新支付');
    // 校验 payment 方法
    for (var i = 0; i < payments.length; i++) {
      var p = payments[i];
      if (!p || PAYMENT_METHODS.indexOf(p.method) < 0) {
        throw new Error('updatePayments: 未知支付方式 method=' + (p && p.method));
      }
      p.amount = Number(p.amount) || 0;
    }
    order.payments = deepClone(payments);
    _recompute(order);
    // 状态提升
    var autoAdvance = ['draft'].indexOf(order.status) >= 0;
    if (autoAdvance && order.paidAmount > 0 && order.paidAmount >= order.totalAmount) {
      order.status = 'opened';
    }
    return sa.put('orders', order);
  };

  /**
   * 状态机流转
   * 到 picked 时写入 pickedAt
   * 到 refunded 时：① 生成库存回补事务 stock_txn（每明细 +qty）② 回滚业绩标记：refunded=true refundFromOrderId
   */
  Order.setStatus = function (id, nextStatus) {
    var sa = adapter();
    if (!sa || !id) throw new Error('setStatus: 参数缺失');
    var order = sa.get('orders', id);
    if (!order) throw new Error('setStatus: 订单不存在');
    var cur = order.status || 'draft';
    var allowed = STATUS_FLOW[cur] || [];
    if (allowed.indexOf(nextStatus) < 0) {
      throw new Error('setStatus: 非法流转 ' + cur + ' → ' + nextStatus);
    }
    order.status = nextStatus;
    var now = nowTs();
    if (nextStatus === 'picked') {
      order.pickedAt = now;
    }
    if (nextStatus === 'refunded') {
      order.refundedAt = now;
      order.refunded = true;
      // ① 回补库存
      var items = order.items || [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var q = Number(it.qty || 0);
        if (q > 0) {
          _stockTxn(it.skuId, q, {
            type: 'in', refId: order.id, refType: 'order_refund',
            remark: '退款回库:' + (it.name || it.skuId)
          });
        }
      }
      // ② 业绩冲减：refundFromOrderId 标记（反向关联）
      // 注意：这里我们把本订单的业绩视为 0（由 computeTotals 结合 refunded 标志处理）
      order.refundFromOrderId = null;
    }
    return sa.put('orders', order);
  };

  /**
   * 退款：调 setStatus→refunded，自动回库 + 冲减业绩
   */
  Order.refund = function (id, reason) {
    var sa = adapter();
    if (!sa || !id) throw new Error('refund: 参数缺失');
    var order = sa.get('orders', id);
    if (!order) throw new Error('refund: 订单不存在');
    if (order.status === 'refunded') throw new Error('refund: 订单已退款');
    if (reason) {
      order.remark = (order.remark ? order.remark + ' | ' : '') + '退款原因:' + reason;
    }
    order.refundReason = reason || '';
    sa.put('orders', order);
    return Order.setStatus(id, 'refunded');
  };

  /**
   * 换货：对原单 refund，然后复制其明细（保持 qty ≥ 1 的明细）到新草稿。
   * 新单库存扣减：先不扣（明细上标记待扣），当新单通过 addItem 真正加入时会正常扣。
   * 这里创建带明细的 draft 不做库存扣减（库存保持状态记在 items._hold）。
   * 返回新订单 draft id
   */
  Order.exchange = function (id) {
    var sa = adapter();
    if (!sa || !id) throw new Error('exchange: 参数缺失');
    var src = sa.get('orders', id);
    if (!src) throw new Error('exchange: 原单不存在');
    // ① 原单退款
    Order.refund(id, '换货');
    // ② 创建新草稿，复制明细
    var draft = Order.createDraft({ customerId: src.customerId, storeId: src.storeId });
    var draftOrder = sa.get('orders', draft.id);
    var srcItems = src.items || [];
    for (var i = 0; i < srcItems.length; i++) {
      var orig = srcItems[i];
      if (Number(orig.qty || 0) < 1) continue;
      var copy = deepClone(orig);
      copy._hold = true; // 库存保持标记（不扣减）
      draftOrder.items.push(copy);
    }
    _recompute(draftOrder);
    var saved = sa.put('orders', draftOrder);
    saved._exchangedFrom = id;
    // 关联原单
    var src2 = sa.get('orders', id);
    src2.exchangeToOrderId = saved.id;
    sa.put('orders', src2);
    return saved.id;
  };

  /**
   * 返回 {subTotal, discountTotal, total, deposit, payedSum, rest, grossProfit}
   */
  Order.computeTotals = function (id) {
    var sa = adapter();
    if (!sa || !id) throw new Error('computeTotals: 参数缺失');
    var order = sa.get('orders', id);
    if (!order) throw new Error('computeTotals: 订单不存在');
    _recompute(order);
    var refunded = !!order.refunded;
    var grossProfit = refunded ? 0 : Number(order._grossProfit || 0);
    return {
      subTotal: round2(order.totalAmount + (order.payments ? 0 : 0) + round2(order.discountTotal || 0)),
      // 重新精确算 subTotal/discountTotal
      _: null,
      subTotal: (function () {
        var s = 0; var d = 0;
        for (var i = 0; i < (order.items || []).length; i++) {
          var it = order.items[i];
          s += (Number(it.qty) || 0) * (Number(it.price) || 0);
          d += Number(it.discount) || 0;
        }
        order._sub = round2(s);
        order._disc = round2(d);
        return round2(s);
      })(),
      discountTotal: order._disc,
      total: round2(order.totalAmount),
      deposit: Number(order.deposit || 0),
      payedSum: round2(order.paidAmount || 0),
      rest: round2(Math.max(0, (order.totalAmount || 0) - (order.paidAmount || 0))),
      grossProfit: round2(grossProfit)
    };
  };

  /**
   * 打印小票：返回一段可打印的 HTML 字符串
   */
  Order.receiptHTML = function (id) {
    var sa = adapter();
    if (!sa || !id) return '';
    var order = sa.get('orders', id);
    if (!order) return '';
    var store = order.storeId ? sa.get('stores', order.storeId) : null;
    var customer = order.customerId ? sa.get('customers', order.customerId) : null;
    var totals = Order.computeTotals(id);
    var status = order.status || 'draft';

    function esc(s) {
      s = s == null ? '' : String(s);
      return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function fmtMoney(n) { return '¥' + (Number(n || 0)).toFixed(2); }
    function fmtDate(ts) {
      if (!ts) return '-';
      var d = new Date(ts);
      function p(n) { return n < 10 ? '0' + n : '' + n; }
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }

    var storeHtml = store ?
      ('<div style="font-size:16px;font-weight:700;">' + esc(store.name) + '</div>' +
        '<div style="font-size:12px;color:#666;">' +
        (store.code ? '门店编号:' + esc(store.code) + ' · ' : '') +
        (store.phone ? '电话:' + esc(store.phone) : '') + '</div>' +
        (store.address ? '<div style="font-size:12px;color:#666;">' + esc(store.address) + '</div>' : ''))
      : '<div style="font-size:14px;font-weight:700;">眼视光中心 ERP</div>';

    var customerHtml = customer ?
      ('客户: <b>' + esc(customer.name) + '</b>' +
        (customer.phone ? ' · ' + esc(customer.phone) : '') +
        (customer.gender ? ' · ' + esc(customer.gender) : ''))
      : '客户: 散客';

    var rows = '';
    var items = order.items || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var eye = '';
      if (it.leftEye || it.rightEye) {
        var L = it.leftEye || {};
        var R = it.rightEye || {};
        eye = '<div style="font-size:10px;color:#888;">' +
          'L: S' + (L.S || 0) + ' C' + (L.C || 0) + ' AX' + (L.AX || '-') +
          (L.ADD ? ' ADD' + L.ADD : '') + ' | ' +
          'R: S' + (R.S || 0) + ' C' + (R.C || 0) + ' AX' + (R.AX || '-') +
          (R.ADD ? ' ADD' + R.ADD : '') + '</div>';
      }
      rows += '<tr>' +
        '<td style="padding:4px 2px;border-bottom:1px dashed #ccc;vertical-align:top;">' + (i + 1) + '</td>' +
        '<td style="padding:4px 2px;border-bottom:1px dashed #ccc;vertical-align:top;">' +
        '<div>' + esc(it.name || it.skuId) + '</div>' +
        '<div style="font-size:10px;color:#888;">' + esc(it.sku || '') + ' × ' + (it.qty || 1) +
        ' @ ' + fmtMoney(it.price) +
        (it.discount ? ' -' + fmtMoney(it.discount) : '') +
        '</div>' + eye +
        '</td>' +
        '<td style="padding:4px 2px;border-bottom:1px dashed #ccc;text-align:right;vertical-align:top;">' +
        fmtMoney(it.lineTotal) + '</td></tr>';
    }

    var pays = '';
    var payments = order.payments || [];
    for (var j = 0; j < payments.length; j++) {
      var p = payments[j];
      pays += '<div style="display:flex;justify-content:space-between;font-size:12px;">' +
        '<span>' + esc(PAYMENT_LABEL[p.method] || p.method) +
        (p.ref ? '(' + esc(p.ref) + ')' : '') + '</span>' +
        '<span>' + fmtMoney(p.amount) + '</span></div>';
    }

    var pickupHtml = '';
    if (order.pickedAt) {
      pickupHtml = '<div style="font-size:12px;color:#079;">取件时间: ' + fmtDate(order.pickedAt) + '</div>';
    } else if (status === 'ready') {
      pickupHtml = '<div style="font-size:12px;color:#c60;">🔔 已到货，待取镜</div>';
    } else if (status === 'processing') {
      pickupHtml = '<div style="font-size:12px;color:#456;">制作中，预计 3-7 个工作日</div>';
    }

    var totalHtml =
      '<div style="display:flex;justify-content:space-between;font-size:13px;">' +
      '<span>小计:</span><span>' + fmtMoney(totals.subTotal) + '</span></div>' +
      (totals.discountTotal ? '<div style="display:flex;justify-content:space-between;font-size:13px;color:#c00;">' +
        '<span>优惠:</span><span>-' + fmtMoney(totals.discountTotal) + '</span></div>' : '') +
      '<div style="display:flex;justify-content:space-between;font-size:15px;font-weight:700;margin-top:4px;">' +
      '<span>合计:</span><span>' + fmtMoney(totals.total) + '</span></div>' +
      (totals.deposit ? '<div style="display:flex;justify-content:space-between;font-size:12px;color:#36c;">' +
        '<span>定金:</span><span>' + fmtMoney(totals.deposit) + '</span></div>' : '') +
      '<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;">' +
      '<span>已付:</span><span>' + fmtMoney(totals.payedSum) + '</span></div>' +
      (totals.rest > 0 ? '<div style="display:flex;justify-content:space-between;font-size:13px;color:#e60;">' +
        '<span>尾款:</span><span>' + fmtMoney(totals.rest) + '</span></div>' : '');

    if (order.refunded) {
      totalHtml += '<div style="margin-top:6px;padding:6px;background:#fff2f2;color:#c00;' +
        'font-size:13px;text-align:center;border:1px dashed #e88;">⚠ 本单已退款</div>';
    }

    var html =
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/>' +
      '<title>销售小票 · ' + esc(order.id) + '</title>' +
      '<style>' +
      'body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;' +
      'color:#111;margin:0;padding:12px 16px;background:#fff;}' +
      '.wrap{max-width:360px;margin:0 auto;}' +
      '.divider{border-top:1px dashed #999;margin:8px 0;}' +
      'table{width:100%;border-collapse:collapse;font-size:12px;}' +
      'th{text-align:left;padding:4px 2px;border-bottom:1px solid #333;font-size:12px;}' +
      '.center{text-align:center;}' +
      '</style></head><body>' +
      '<div class="wrap">' +
      '<div class="center" style="margin-bottom:6px;">' + storeHtml + '</div>' +
      '<div class="divider"></div>' +
      '<div style="font-size:12px;">单号: <b>' + esc(order.id) + '</b></div>' +
      '<div style="font-size:12px;">状态: ' + esc(STATUS_LABEL[status] || status) +
      ' · 开单: ' + fmtDate(order.createdAt) + '</div>' +
      '<div style="font-size:12px;">' + customerHtml + '</div>' +
      (order.optometrist || order.receptionist ?
        '<div style="font-size:12px;color:#555;">' +
        (order.optometrist ? '验光师:' + esc(order.optometrist) + ' ' : '') +
        (order.receptionist ? '前台:' + esc(order.receptionist) : '') +
        '</div>' : '') +
      '<div class="divider"></div>' +
      '<table><thead><tr>' +
      '<th style="width:24px;">#</th>' +
      '<th>商品</th>' +
      '<th style="width:72px;text-align:right;">金额</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="divider"></div>' +
      totalHtml +
      (pays ? '<div class="divider"></div><div style="font-weight:600;font-size:13px;margin-bottom:4px;">支付明细</div>' + pays : '') +
      (pickupHtml ? '<div class="divider"></div>' + pickupHtml : '') +
      '<div class="divider"></div>' +
      '<div class="center" style="font-size:11px;color:#666;">' +
      '感谢惠顾 · 请妥善保管本单 · 取件请出示<br/>' +
      '打印时间: ' + fmtDate(Date.now()) + '</div>' +
      '</div></body></html>';

    return html;
  };

  // ============================================================
  // 自验：Order.smoke() => 控制台输出 + 返回 Promise<{pass:[], fail:[]}>
  // ============================================================
  Order.smoke = async function () {
    var pass = [], fail = [];
    function log(label, ok, info) {
      var msg = '[TR7 ' + (ok ? '✓' : '✗') + '] ' + label + (info ? ' — ' + info : '');
      if (typeof console !== 'undefined') {
        if (ok) console.log('%c' + msg, 'color:#090;');
        else console.error('%c' + msg, 'color:#c00;');
      }
      (ok ? pass : fail).push(msg);
    }
    function assert(label, cond, info) {
      log(label, !!cond, info || (cond ? '' : '断言失败'));
      return !!cond;
    }

    var sa = adapter();
    if (!sa) {
      log('StorageAdapter', false, '不可用');
      return { pass: pass, fail: fail, ok: fail.length === 0 };
    }

    // —— 准备：用一个独立 storeId 隔离测试数据 ——
    var testStoreId = 'store_smoke_tr7';
    var testStore = sa.put('stores', {
      id: testStoreId, name: 'TR7 烟雾测试门店',
      code: 'T7', phone: '13800000000'
    });
    // 造 1 个镜架 SKU（stock=10）
    var frameSku = sa.put('skus', {
      sku: 'TR7-F01', name: 'TR7 测试镜架', category: 'frame', brand: 'TR7',
      unit: '副', cost: 200, price: 500, stock: 10,
      storeId: testStoreId
    });
    // 造 2 个镜片 SKU（左右各 1 个独立 SKU，各 stock=10，这里普通 SKU 不加 matrix）
    var lensLSku = sa.put('skus', {
      sku: 'TR7-L-L', name: 'TR7 测试镜片 L', category: 'lens', brand: 'TR7',
      unit: '片', cost: 300, price: 800, stock: 10,
      storeId: testStoreId
    });
    var lensRSku = sa.put('skus', {
      sku: 'TR7-L-R', name: 'TR7 测试镜片 R', category: 'lens', brand: 'TR7',
      unit: '片', cost: 300, price: 800, stock: 10,
      storeId: testStoreId
    });
    var frameStockBefore = Number(frameSku.stock);
    var lensLStockBefore = Number(lensLSku.stock);
    var lensRStockBefore = Number(lensRSku.stock);

    // ———————— TR7.1 开镜架 + 左右镜片 → 库存扣；随后 refund → 库存回原值 + 业绩 0 ————————
    try {
      var draft = Order.createDraft({ storeId: testStoreId });
      assert('TR7.1 创建草稿单', draft && draft.id && draft.status === 'draft',
        draft && ('id=' + draft.id + ' status=' + draft.status));

      // 加镜架
      var r1 = Order.addItem(draft.id, {
        type: 'frame', skuId: frameSku.id, name: frameSku.name,
        qty: 1, unitCost: frameSku.cost, price: frameSku.price
      });
      assert('TR7.1 加镜架明细', r1 && r1.order, r1 && r1.warning ? 'warn:' + r1.warning : '');

      // 加左镜片
      var r2 = Order.addItem(draft.id, {
        type: 'lens', skuId: lensLSku.id, name: lensLSku.name,
        qty: 1, unitCost: lensLSku.cost, price: lensLSku.price,
        leftEye: { S: -3.0, C: -0.5, AX: 90, ADD: 0 }
      });
      assert('TR7.1 加左镜片明细(带度数)', r2 && r2.order, '');

      // 加右镜片
      var r3 = Order.addItem(draft.id, {
        type: 'lens', skuId: lensRSku.id, name: lensRSku.name,
        qty: 1, unitCost: lensRSku.cost, price: lensRSku.price,
        rightEye: { S: -3.25, C: -0.75, AX: 95, ADD: 0 }
      });
      assert('TR7.1 加右镜片明细(带度数)', r3 && r3.order, '');

      // 检查库存扣减
      var fAfter1 = sa.get('skus', frameSku.id);
      var lAfter1 = sa.get('skus', lensLSku.id);
      var rAfter1 = sa.get('skus', lensRSku.id);
      var stockOK1 = (Number(fAfter1.stock) === frameStockBefore - 1) &&
                     (Number(lAfter1.stock) === lensLStockBefore - 1) &&
                     (Number(rAfter1.stock) === lensRStockBefore - 1);
      assert('TR7.1 库存扣减(-1/-1/-1)', stockOK1,
        'frame=' + fAfter1.stock + '/' + (frameStockBefore - 1) +
        ' lensL=' + lAfter1.stock + '/' + (lensLStockBefore - 1) +
        ' lensR=' + rAfter1.stock + '/' + (lensRStockBefore - 1));

      // 支付（cash 全额）
      var totalsBefore = Order.computeTotals(draft.id);
      var paid = Order.updatePayments(draft.id, [
        { method: 'cash', amount: totalsBefore.total, ref: 'smoke-cash' }
      ]);
      assert('TR7.1 支付后状态自动提升→opened', paid && paid.status === 'opened',
        paid && ('status=' + paid.status + ' paid=' + paid.paidAmount + '/' + paid.totalAmount));

      // refund
      var refunded = Order.refund(draft.id, 'TR7.1 测试退款');
      assert('TR7.1 refund 成功状态→refunded', refunded && refunded.status === 'refunded',
        refunded && ('refunded=' + !!refunded.refunded + ' reason=' + (refunded.refundReason || '')));

      // 库存回到原值
      var fAfter2 = sa.get('skus', frameSku.id);
      var lAfter2 = sa.get('skus', lensLSku.id);
      var rAfter2 = sa.get('skus', lensRSku.id);
      var stockOK2 = (Number(fAfter2.stock) === frameStockBefore) &&
                     (Number(lAfter2.stock) === lensLStockBefore) &&
                     (Number(rAfter2.stock) === lensRStockBefore);
      assert('TR7.1 退款后库存回原值', stockOK2,
        'frame=' + fAfter2.stock + '/' + frameStockBefore +
        ' lensL=' + lAfter2.stock + '/' + lensLStockBefore +
        ' lensR=' + rAfter2.stock + '/' + lensRStockBefore);

      // 业绩 grossProfit → 0（refunded=true）
      var totalsAfter = Order.computeTotals(draft.id);
      var profitOK = totalsAfter.grossProfit === 0 && !!refunded.refunded &&
                     totalsAfter.total === totalsBefore.total;
      assert('TR7.1 业绩 grossProfit=0 (total 保持)', profitOK,
        'total=' + totalsAfter.total + ' grossProfit=' + totalsAfter.grossProfit +
        ' refunded=' + !!refunded.refunded);

    } catch (e) {
      log('TR7.1 异常', false, e && e.message ? e.message : String(e));
    }

    // ———————— TR7.2 exchange：原单 refunded，新 draft id 返回并带相同明细 qty≥1 ————————
    try {
      // 先新开一张单
      var d2 = Order.createDraft({ storeId: testStoreId });
      Order.addItem(d2.id, { type: 'frame', skuId: frameSku.id, name: frameSku.name,
        qty: 1, unitCost: frameSku.cost, price: frameSku.price });
      Order.addItem(d2.id, { type: 'lens', skuId: lensLSku.id, name: lensLSku.name,
        qty: 1, unitCost: lensLSku.cost, price: lensLSku.price,
        leftEye: { S: -2.0, C: 0, AX: 0 } });
      var totals2 = Order.computeTotals(d2.id);
      Order.updatePayments(d2.id, [{ method: 'wechat', amount: totals2.total }]);
      var originalId = d2.id;
      var originalItemsCount = (sa.get('orders', originalId).items || []).filter(function (x) { return (x.qty || 0) >= 1; }).length;

      var newDraftId = Order.exchange(originalId);
      assert('TR7.2 exchange 返回新 draft id', !!newDraftId && newDraftId !== originalId,
        'newId=' + newDraftId + ' origId=' + originalId);

      var origAfter = sa.get('orders', originalId);
      assert('TR7.2 原单状态→refunded', origAfter && origAfter.status === 'refunded',
        origAfter && ('status=' + origAfter.status));

      var newDraft = sa.get('orders', newDraftId);
      var newItems = (newDraft && newDraft.items) || [];
      var newItemsOK = newItems.length >= originalItemsCount &&
        newItems.every(function (it) { return Number(it.qty || 0) >= 1; }) &&
        newDraft.status === 'draft';
      assert('TR7.2 新 draft 带相同 qty≥1 明细结构', newItemsOK,
        'newItems=' + newItems.length + ' origItems=' + originalItemsCount +
        ' status=' + (newDraft && newDraft.status));

    } catch (e) {
      log('TR7.2 异常', false, e && e.message ? e.message : String(e));
    }

    // ———————— TR7.3 receiptHTML：包含门店/客户/总金额/支付合计；window.open 文本含关键词 ————————
    try {
      var d3 = Order.createDraft({ storeId: testStoreId });
      // 造一个客户
      var cus = sa.put('customers', {
        name: 'TR7-测试客户', phone: '13900000007', gender: '男',
        storeId: testStoreId
      });
      var d3Rec = sa.get('orders', d3.id);
      d3Rec.customerId = cus.id;
      sa.put('orders', d3Rec);
      Order.addItem(d3.id, { type: 'frame', skuId: frameSku.id, name: frameSku.name,
        qty: 1, unitCost: frameSku.cost, price: frameSku.price });
      var t3 = Order.computeTotals(d3.id);
      Order.updatePayments(d3.id, [{ method: 'alipay', amount: t3.total }]);

      var html = Order.receiptHTML(d3.id);
      assert('TR7.3 receiptHTML 非空', !!html && html.length > 200,
        'len=' + (html && html.length));

      var hasStore = html.indexOf(testStore.name) >= 0;
      var hasCustomer = html.indexOf(cus.name) >= 0;
      var hasTotal = html.indexOf('合计') >= 0 &&
        html.indexOf('¥' + Number(t3.total).toFixed(2)) >= 0;
      var hasPaid = html.indexOf('已付') >= 0 &&
        html.indexOf('¥' + Number(t3.payedSum).toFixed(2)) >= 0;
      assert('TR7.3 receiptHTML 含门店/客户/总金额/支付合计',
        hasStore && hasCustomer && hasTotal && hasPaid,
        'store=' + hasStore + ' customer=' + hasCustomer +
        ' total=' + hasTotal + ' paid=' + hasPaid);

      // 模拟 window.open 文本内容验证（不实际弹窗，检查 open 的函数是否可用、文本是否可写入 doc）
      var canMockOpen = true;
      var mockDocTextContains = false;
      try {
        // 用一个隐藏 iframe/doc 做校验
        var tmpDiv = null;
        if (typeof document !== 'undefined') {
          tmpDiv = document.createElement('div');
          tmpDiv.style.display = 'none';
          tmpDiv.innerHTML = html;
          document.body.appendChild(tmpDiv);
          var txt = tmpDiv.textContent || '';
          mockDocTextContains =
            txt.indexOf(testStore.name) >= 0 &&
            txt.indexOf(cus.name) >= 0 &&
            txt.indexOf(String(Number(t3.total).toFixed(2))) >= 0 &&
            txt.indexOf(String(Number(t3.payedSum).toFixed(2))) >= 0;
          document.body.removeChild(tmpDiv);
        } else {
          canMockOpen = false;
        }
      } catch (ee) {
        canMockOpen = false;
      }
      assert('TR7.3 打印文本内容关键字段可提取（模拟 window.open 文档渲染）',
        canMockOpen && mockDocTextContains,
        canMockOpen ? ('extract=' + mockDocTextContains) : '无 DOM 环境跳过');

    } catch (e) {
      log('TR7.3 异常', false, e && e.message ? e.message : String(e));
    }

    var ok = fail.length === 0;
    if (typeof console !== 'undefined') {
      console.log('%c===== Order.smoke 汇总 ===== ' +
        (ok ? 'OK' : 'FAIL') + ' (pass=' + pass.length + ', fail=' + fail.length + ')',
        'font-weight:700;' + (ok ? 'color:#090;' : 'color:#c00;'));
    }
    return { ok: ok, pass: pass, fail: fail };
  };

  global.Order = Order;
})(typeof window !== 'undefined' ? window : this);
