/**
 * pages/me-trash.js —— 回收站页面
 * 暴露 window.Pages.meTrash(container)
 * 依赖顺序：storage/adapter.js → services/recycle.js → pages/me-trash.js
 * 本模块只负责渲染到 container；不绑定路由。
 */
(function (global) {
  'use strict';

  var Recycle = global.Recycle;

  function _fmtTime(ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // 简易事件委托（避免对外部 UI.js 的依赖）
  function _on(container, event, selector, handler) {
    container.addEventListener(event, function (ev) {
      var target = ev.target;
      while (target && target !== container) {
        if (target.matches && target.matches(selector)) {
          handler.call(target, ev, target);
          return;
        }
        target = target.parentNode;
      }
    });
  }

  function _escape(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 渲染回收站列表到 container
   * @param {HTMLElement} container
   */
  function meTrash(container) {
    if (!container) return;
    container.innerHTML = '';

    var root = document.createElement('div');
    root.className = 'oerp-trash-wrap';
    root.innerHTML = [
      '<div class="oerp-page-header" style="padding:12px 16px;border-bottom:1px solid #eee;">',
      '  <h2 style="margin:0 0 4px 0;font-size:18px;">回收站</h2>',
      '  <div style="font-size:12px;color:#888;">支持恢复客户/订单/处方/商品/预约/采购单的软删除记录</div>',
      '</div>',
      '<div class="oerp-tabs" style="display:flex;gap:8px;padding:10px 16px;border-bottom:1px solid #f0f0f0;flex-wrap:wrap;"></div>',
      '<div class="oerp-trash-body" style="padding:12px 16px;"></div>'
    ].join('');
    container.appendChild(root);

    var tabsEl = root.querySelector('.oerp-tabs');
    var bodyEl = root.querySelector('.oerp-trash-body');
    var currentTab = '__all__';

    var cols = ['__all__'].concat((Recycle && Recycle.DEFAULT_COLLECTIONS) || []);
    var labels = { '__all__': '全部' };
    if (Recycle && Recycle.COLLECTION_LABELS) {
      for (var k in Recycle.COLLECTION_LABELS) if (Object.prototype.hasOwnProperty.call(Recycle.COLLECTION_LABELS, k)) {
        labels[k] = Recycle.COLLECTION_LABELS[k];
      }
    }

    function renderTabs(counts) {
      counts = counts || {};
      var html = '';
      for (var i = 0; i < cols.length; i++) {
        var c = cols[i];
        var active = c === currentTab ? ' style="background:#2563eb;color:#fff;border-color:#2563eb;"' : '';
        var cnt = c === '__all__' ? (counts.__all__ || 0) : ((counts.byCollection && counts.byCollection[c] && counts.byCollection[c].length) || 0);
        html += '<button type="button" data-tab="' + _escape(c) + '" class="oerp-tab-btn" style="padding:6px 12px;border:1px solid #ddd;border-radius:6px;background:#fff;cursor:pointer;font-size:13px;"' + active + '>' +
          _escape(labels[c] || c) + ' <span style="opacity:.7;">(' + cnt + ')</span></button>';
      }
      tabsEl.innerHTML = html;
    }

    function renderList() {
      var collections = currentTab === '__all__' ? null : [currentTab];
      var result = Recycle ? Recycle.bin(collections) : { ok: false, items: [], total: 0, byCollection: {} };

      // 为"全部"标签准备 counts
      var counts = Recycle ? Recycle.bin() : { ok: false, items: [], total: 0, byCollection: {} };
      counts.__all__ = (counts.items || []).length;

      renderTabs(counts);

      if (!result.ok) {
        bodyEl.innerHTML = '<div style="color:#c00;padding:16px;">加载失败：' + _escape(result.error || '未知错误') + '</div>';
        return;
      }
      var items = result.items || [];
      if (!items.length) {
        bodyEl.innerHTML = '<div style="padding:40px 16px;text-align:center;color:#999;">暂无软删除记录</div>';
        return;
      }

      var rowsHtml = '';
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        rowsHtml += [
          '<div class="oerp-trash-item" data-collection="' + _escape(it._collection) + '" data-id="' + _escape(it.id) + '"',
          ' style="display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid #eee;border-radius:6px;margin-bottom:8px;background:#fafafa;">',
          '  <div style="flex:0 0 80px;font-size:12px;background:#eef2ff;color:#4338ca;padding:2px 8px;border-radius:4px;text-align:center;">',
          _escape(it._label || it._collection),
          '  </div>',
          '  <div style="flex:1;min-width:0;">',
          '    <div style="font-weight:500;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">',
          '      ' + _escape(it.summary || '(无标题)') + (it.phone ? ' <span style="color:#888;font-weight:normal;">(' + _escape(it.phone) + ')</span>' : ''),
          '    </div>',
          '    <div style="font-size:12px;color:#888;margin-top:2px;">',
          '      软删时间：' + _fmtTime(it.deletedAt) + ' · 删除人：' + _escape(it.deletedBy || '（未记录）'),
          '    </div>',
          '  </div>',
          '  <button type="button" class="oerp-btn-restore" data-collection="' + _escape(it._collection) + '" data-id="' + _escape(it.id) + '"',
          '   style="padding:6px 14px;background:#10b981;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;">恢复</button>',
          '</div>'
        ].join('');
      }
      bodyEl.innerHTML = '<div class="oerp-trash-list">' + rowsHtml + '</div>';
    }

    // Tab 切换
    _on(root, 'click', '.oerp-tab-btn', function (ev, btn) {
      currentTab = btn.getAttribute('data-tab');
      renderList();
    });

    // 恢复按钮
    _on(root, 'click', '.oerp-btn-restore', function (ev, btn) {
      var col = btn.getAttribute('data-collection');
      var id = btn.getAttribute('data-id');
      var name = (btn.closest('.oerp-trash-item') || {}).textContent || '';
      var ok = window.confirm('确定恢复该条记录？\n类型：' + col + '\nID：' + id);
      if (!ok) return;
      var r = Recycle && Recycle.restore(col, id);
      if (r) {
        alert('恢复成功');
        renderList();
      } else {
        alert('恢复失败（记录可能不存在或已被清理）');
      }
    });

    renderList();
  }

  // 挂载到 window.Pages
  global.Pages = global.Pages || {};
  global.Pages.meTrash = meTrash;

})(typeof window !== 'undefined' ? window : this);
