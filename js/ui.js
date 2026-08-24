/**
 * ui.js —— 轻量 DOM 工具集（无外部依赖）
 * 暴露到 window.UI
 */
(function (global) {
  'use strict';

  // ========= 选择器 =========
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // ========= 创建 DOM：UI.el(tag, props, children) =========
  function el(tag, props, children) {
    var node = document.createElement(tag);
    props = props || {};
    // props 分派
    for (var key in props) {
      if (!Object.prototype.hasOwnProperty.call(props, key)) continue;
      var val = props[key];
      if (val == null) continue;
      if (key === 'class') {
        node.className = val;
      } else if (key === 'html' || key === 'innerHTML') {
        node.innerHTML = val;
      } else if (key === 'text' || key === 'textContent') {
        node.textContent = val;
      } else if (key === 'style' && typeof val === 'object') {
        for (var sk in val) if (Object.prototype.hasOwnProperty.call(val, sk)) node.style[sk] = val[sk];
      } else if (key.lastIndexOf('on', 0) === 0 && typeof val === 'function') {
        // onclick / oninput / onkeydown ...
        var evName = key.slice(2).toLowerCase();
        node.addEventListener(evName, val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (var dk in val) if (Object.prototype.hasOwnProperty.call(val, dk)) node.dataset[dk] = val[dk];
      } else if (key === 'attrs' && typeof val === 'object') {
        for (var ak in val) if (Object.prototype.hasOwnProperty.call(val, ak)) node.setAttribute(ak, val[ak]);
      } else {
        // 其他直接 setAttribute（除了 value / checked / disabled 等特殊属性）
        if (key === 'value' || key === 'checked' || key === 'disabled' ||
            key === 'readonly' || key === 'selected' || key === 'src' || key === 'href' || key === 'id' || key === 'name') {
          node[key] = val;
        } else {
          node.setAttribute(key, val);
        }
      }
    }
    // children
    function appendChild(c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) { c.forEach(appendChild); return; }
      if (typeof c === 'string' || typeof c === 'number') {
        node.appendChild(document.createTextNode(String(c)));
      } else if (c && (typeof Node !== 'undefined' ? c instanceof Node : (c.nodeType === 1 || c.nodeType === 3 || c.nodeType === 11))) {
        node.appendChild(c);
      }
    }
    appendChild(children);
    return node;
  }

  // ========= Toast =========
  var _toastTimer = null;
  function toast(msg, type) {
    var elToast = document.getElementById('toast');
    if (!elToast) {
      elToast = document.createElement('div');
      elToast.id = 'toast';
      elToast.className = 'toast';
      document.body.appendChild(elToast);
    }
    elToast.textContent = msg || '';
    elToast.removeAttribute('data-type');
    if (type) elToast.setAttribute('data-type', type);
    // 触发重绘
    void elToast.offsetWidth;
    elToast.classList.add('is-show');
    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () {
      elToast.classList.remove('is-show');
    }, 1800);
  }

  // ========= Confirm（统一封装原生 confirm，返回 Promise） =========
  function confirmUI(text) {
    return new Promise(function (resolve) {
      var ok = window.confirm(text || '确定执行该操作？');
      resolve(!!ok);
    });
  }

  // ========= 主题 =========
  var THEME_KEY = 'oerp.theme';
  var theme = {
    set: function (mode) {
      mode = (mode === 'dark' || mode === 'light') ? mode : 'light';
      document.body.setAttribute('data-theme', mode);
      try { localStorage.setItem(THEME_KEY, mode); } catch (e) { /* ignore */ }
      return mode;
    },
    toggle: function () {
      var cur = document.body.getAttribute('data-theme') || 'light';
      return this.set(cur === 'dark' ? 'light' : 'dark');
    },
    get: function () {
      try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; }
    }
  };

  // ========= 字号 =========
  var FONT_KEY = 'oerp.font';
  var FONT_ORDER = ['s', 'm', 'l'];
  var font = {
    set: function (size) {
      if (FONT_ORDER.indexOf(size) < 0) size = 'm';
      document.body.setAttribute('data-font', size);
      try { localStorage.setItem(FONT_KEY, size); } catch (e) { /* ignore */ }
      return size;
    },
    next: function () {
      var cur = document.body.getAttribute('data-font') || 'm';
      var idx = FONT_ORDER.indexOf(cur);
      idx = (idx + 1) % FONT_ORDER.length;
      return this.set(FONT_ORDER[idx]);
    },
    get: function () {
      try { return localStorage.getItem(FONT_KEY) || 'm'; } catch (e) { return 'm'; }
    }
  };

  // ========= 应用偏好（localStorage -> body 属性） =========
  function applyPrefs() {
    theme.set(theme.get());
    font.set(font.get());
  }

  // ========= 对外暴露 =========
  var UI = {
    $: $,
    $$: $$,
    el: el,
    toast: toast,
    confirm: confirmUI,
    theme: theme,
    font: font,
    applyPrefs: applyPrefs
  };

  global.UI = UI;
})(typeof window !== 'undefined' ? window : this);

/* ========== 打印工具：处方单 / 验光单 / 销售小票 / 80mm热敏 ==========
 * 用法：
 *   Print.rx({ customer:{name,phone,idCard}, exam:{...左右眼处方...}, optometrist, store, date, add })
 *   Print.receipt({ order: {...}, store, cashier, date })
 *   Print.exam({ same as rx but 四表 })
 *   Print.custom(title, html)  任意 HTML 打印
 * ===================================================================== */
(function(global){
  'use strict';

  function buildWindow(title, bodyHTML, extraAttrs){
    // 在当前窗口 body 上套一层 print-area 并设置 data-print 属性，
    // 利用 @media print 的规则隐藏非打印元素。
    var body = document.body;
    body.setAttribute('data-print', extraAttrs || 'custom');
    var wrap = document.createElement('div');
    wrap.className = 'print-area print-rx-only';
    wrap.id = '__print_tmp_area__';
    // 先把当前 view 里的内容藏起来（不删除，打印完还原）
    var view = document.getElementById('view');
    if (view) view.style.display = 'none';
    wrap.innerHTML = bodyHTML;
    body.appendChild(wrap);

    setTimeout(function(){
      try { window.focus(); window.print(); } catch(e) { console.warn('Print blocked', e); }
      // 还原
      setTimeout(function(){
        body.removeAttribute('data-print');
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        if (view) view.style.display = '';
      }, 300);
    }, 80);
  }

  // ---------- 处方单（远近用 / 三表精简） ----------
  function rx(data){
    data = data || {};
    var cust = data.customer || {};
    var e = data.exam || {};
    var L = e.L || {s:'',c:'',a:'',add:'',va:''};
    var R = e.R || {s:'',c:'',a:'',add:'',va:''};
    var pd = e.PD || '';
    var va = function(v){ return v === 0 ? '0' : (v || ''); };
    var num = function(v){ return v === 0 ? '0.00' : (v || (v === 0 ? '0.00' : '—')); };

    var html = '<div class="print-page-rx">' +
      '<div class="rx-head">' +
        '<h1>' + (data.storeTitle || '爱眼城眼镜视光中心') + '</h1>' +
        '<p>处方单 / PRESCRIPTION</p>' +
        '<p>地址：' + (data.store || '总店') + '　电话：' + (data.phone || '400-888-0000') + '</p>' +
      '</div>' +
      '<div class="rx-info">' +
        '<span><b>姓名</b>' + (cust.name || '—') + '</span>' +
        '<span><b>性别</b>' + (cust.gender || '—') + '</span>' +
        '<span><b>年龄</b>' + (cust.age || (cust.birth ? cust.birth : '—')) + '</span>' +
        '<span><b>手机</b>' + (cust.phone || '—') + '</span>' +
        '<span><b>验光日期</b>' + (data.date || new Date().toLocaleDateString()) + '</span>' +
        '<span><b>验光师</b>' + (data.optometrist || '—') + '</span>' +
        '<span><b>瞳距 PD</b>' + pd + ' mm</span>' +
        '<span><b>用途</b>' + (data.purpose || '远用') + '</span>' +
      '</div>' +
      '<table class="rx-table">' +
        '<thead><tr><th>眼别</th><th>球镜 S(D)</th><th>柱镜 C(D)</th><th>轴位 A(°)</th><th>下加光 ADD</th><th>矫正视力 VA</th></tr></thead>' +
        '<tbody>' +
          '<tr><td class="eye">右眼 OD</td><td>' + num(R.s) + '</td><td>' + num(R.c) + '</td><td>' + num(R.a) + '</td><td>' + num(R.add) + '</td><td>' + va(R.va) + '</td></tr>' +
          '<tr><td class="eye">左眼 OS</td><td>' + num(L.s) + '</td><td>' + num(L.c) + '</td><td>' + num(L.a) + '</td><td>' + num(L.add) + '</td><td>' + va(L.va) + '</td></tr>' +
        '</tbody>' +
      '</table>' +
      '<div class="rx-foot">' +
        (data.add ? '<div class="rx-note">📝 备注：' + data.add + '</div>' : '') +
        '<div style="height:10px;"></div>' +
        '<div>镜片建议：' + (data.lensRec || '树脂 1.61 非球面镜片') + '　镜框建议：' + (data.frameRec || 'TR-90 轻量款') + '</div>' +
        '<div style="height:10px;"></div>' +
        '<div class="rx-sign">' +
          '<div>患者/家属签名<div class="line">（确认以上处方无误）</div></div>' +
          '<div>验光师签章<div class="line">验光师签名</div></div>' +
          '<div>门店签章<div class="line">门店盖章</div></div>' +
        '</div>' +
      '</div>' +
    '</div>';
    buildWindow('处方单-' + (cust.name || Date.now()), html, 'prescription');
  }

  // ---------- 验光单（4 表：电脑验光 / 主觉插片 / 最终处方 / 视功能） ----------
  function exam(data){
    var cust = data.customer || {};
    var steps = data.steps || {};
    // steps: auto (电脑验光) / subj (主觉插片) / final (最终处方) / func (视功能)
    var L = function(o){ return o && o.L ? o.L : {s:'',c:'',a:'',add:'',va:''}; };
    var R = function(o){ return o && o.R ? o.R : {s:'',c:'',a:'',add:'',va:''}; };
    var n = function(v){ return v === 0 ? '0.00' : (v || (v === 0 ? '0.00' : '—')); };

    var table = function(title, s){
      return '<h4 style="color:#16324F;margin:10px 0 5px;">' + title + '</h4>' +
        '<table class="rx-table">' +
          '<thead><tr><th>眼别</th><th>球镜 S</th><th>柱镜 C</th><th>轴位 A</th><th>下加光</th><th>视力 V</th></tr></thead>' +
          '<tbody>' +
            '<tr><td class="eye">R</td><td>' + n(R(s).s) + '</td><td>' + n(R(s).c) + '</td><td>' + n(R(s).a) + '</td><td>' + n(R(s).add) + '</td><td>' + (R(s).va || '') + '</td></tr>' +
            '<tr><td class="eye">L</td><td>' + n(L(s).s) + '</td><td>' + n(L(s).c) + '</td><td>' + n(L(s).a) + '</td><td>' + n(L(s).add) + '</td><td>' + (L(s).va || '') + '</td></tr>' +
          '</tbody>' +
        '</table>';
    };
    var funcRows = (steps.func && steps.func.rows) ? steps.func.rows : [];
    var funcHTML = funcRows.length ? '<table class="rx-table"><thead><tr><th>项目</th><th>左眼</th><th>项目</th><th>右眼</th></tr></thead><tbody>' +
      funcRows.map(function(r){ return '<tr><td>' + (r.lt||'') + '</td><td>' + (r.lv||'') + '</td><td>' + (r.rt||'') + '</td><td>' + (r.rv||'') + '</td></tr>'; }).join('') +
      '</tbody></table>' : '';

    var html = '<div class="print-page-rx">' +
      '<div class="rx-head">' +
        '<h1>' + (data.storeTitle || '爱眼城眼镜视光中心') + '</h1>' +
        '<p>验光报告单 / EXAMINATION REPORT</p>' +
        '<p>单号：' + (data.no || ('EX' + Date.now())) + '　日期：' + (data.date || new Date().toLocaleString()) + '</p>' +
      '</div>' +
      '<div class="rx-info">' +
        '<span><b>姓名</b>' + (cust.name || '—') + '</span>' +
        '<span><b>性别</b>' + (cust.gender || '—') + '</span>' +
        '<span><b>年龄</b>' + (cust.age || '—') + '</span>' +
        '<span><b>手机</b>' + (cust.phone || '—') + '</span>' +
        '<span><b>验光类型</b>' + (data.type || '综合验光') + '</span>' +
        '<span><b>验光师</b>' + (data.optometrist || '—') + '</span>' +
      '</div>' +
      table('① 电脑验光参考', steps.auto) +
      table('② 主觉插片验光', steps.subj) +
      table('③ 最终处方', steps.final) +
      (funcHTML ? '<h4 style="color:#16324F;margin:10px 0 5px;">④ 视功能检测</h4>' + funcHTML : '') +
      (data.add ? '<div class="rx-note">📝 验光师备注：' + data.add + '</div>' : '') +
      (data.ai ? '<div class="rx-note" style="background:#E7F8F1;border-color:#0EA76E;">🤖 AI 分析结论：' + data.ai + '</div>' : '') +
      '<div style="height:10px;"></div>' +
      '<div class="rx-sign">' +
        '<div>患者签名<div class="line">确认签字</div></div>' +
        '<div>验光师签章<div class="line">签名/盖章</div></div>' +
        '<div>门店签章<div class="line">盖章</div></div>' +
      '</div>' +
    '</div>';
    buildWindow('验光报告-' + (cust.name||Date.now()), html, 'exam');
  }

  // ---------- 销售小票 / 80mm 热敏 ----------
  function receipt(data){
    data = data || {};
    var order = data.order || { no: 'DD-00000', items: [], payMethod: '现金', itemsTotal: 0, discount: 0, paid: 0, balance: 0 };
    var itemsHTML = '';
    (order.items || []).forEach(function(it, idx){
      itemsHTML += '<div class="r-line"><span>' + (idx+1) + '. ' + (it.name||'商品') + '</span><span>' + (it.qty||1) + '×' + (it.price||0) + '</span><span>¥' + ((it.qty||1)*(it.price||0)) + '</span></div>';
      if (it.detail) itemsHTML += '<div style="font-size:10px;color:#555;padding-left:14px;">　' + it.detail + '</div>';
    });

    var html =
      '<div class="receipt">' +
        '<div class="r-title">' + (data.storeTitle || '爱眼城眼镜视光中心') + '</div>' +
        '<div class="r-sub">' + (data.store || '总店') + '</div>' +
        '<div class="r-sub">电话：' + (data.phone || '400-888-0000') + '</div>' +
        '<div class="r-div">' + (order.payMethod || '销售小票') + '</div>' +
        '<div class="r-sub">单号：' + order.no + '</div>' +
        '<div class="r-sub">日期：' + (data.date || new Date().toLocaleString()) + '</div>' +
        '<div class="r-sub">客户：' + ((data.customer||{}).name || '散客') + '　收银员：' + (data.cashier || '—') + '</div>' +
        '<div class="r-div">— 商品明细 —</div>' +
        itemsHTML +
        '<div class="r-div">合计</div>' +
        '<div class="r-line"><span>商品小计</span><span>¥' + (order.itemsTotal||0) + '</span></div>' +
        '<div class="r-line"><span>折扣/优惠</span><span>-¥' + (order.discount||0) + '</span></div>' +
        (order.deposit? '<div class="r-line"><span>定金</span><span>-¥' + order.deposit + '</span></div>' : '') +
        '<div class="r-total">应付：¥' + (order.paid||(order.itemsTotal - (order.discount||0))) + '</div>' +
        (order.balance ? '<div class="r-line"><span>尾款</span><span>¥' + order.balance + '</span></div>' : '') +
        '<div class="r-div">感谢您的惠顾！</div>' +
        '<div class="r-sub">30 天内凭单免费调整，一年保修</div>' +
        '<div class="r-sub">取镜提醒：' + (data.pickup || '约 3 个工作日后电话通知取件') + '</div>' +
        '<div class="r-sign"><div>客户签名</div><div>取件签字</div></div>' +
      '</div>';
    buildWindow('小票-' + order.no, html, 'receipt');
  }

  // ---------- 自定义打印 ----------
  function custom(title, html){
    buildWindow(title || '打印', html, 'custom');
  }

  // ---------- 预览 ----------
  function previewReceipt(data){
    // 生成屏上预览的 HTML（用于弹窗展示给用户确认后再点「打印」）
    // 这里返回 receipt 的 HTML，不直接打印
    var order = (data && data.order) || { no: 'DD-PREVIEW' };
    return receipt(data);
  }

  global.Print = { rx: rx, exam: exam, receipt: receipt, custom: custom, previewReceipt: previewReceipt };
})(window);
