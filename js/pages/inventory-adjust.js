/**
 * pages/inventory-adjust.js —— 库存调整页（入库/出库/盘点/调拨 表单 + 最近流水）
 * 暴露 window.Pages.inventoryAdjust(container, skuId=null)
 * 依赖：ui.js → storage/adapter.js → services/inventory.js → 本文件
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Inventory = global.Inventory;

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function _labelType(t) {
    return {
      in: '入库', out: '出库', adjust: '调整',
      transfer: '调拨', count: '盘点'
    }[t] || t;
  }
  function _typeColor(t) {
    return { in: 'success', out: 'warning', adjust: 'primary', transfer: 'info', count: 'warn' }[t] || '';
  }

  // ===== SKU 选择器（可搜索下拉） =====
  function buildSkuPicker(defaultSkuId, onPick) {
    var selected = defaultSkuId ? Inventory.stock(defaultSkuId).sku : null;
    var selectedLabel = selected ? (selected.name + ' · ' + selected.sku + ' · 库存 ' + (Inventory.stock(defaultSkuId).stock)) : '请选择 SKU';

    var pickerWrap = UI.el('div', { style: { position: 'relative' } });
    var displayBtn = UI.el('button', {
      class: 'form-input', type: 'button',
      style: 'text-align:left;width:100%;cursor:pointer;display:flex;justify-content:space-between;align-items:center;',
      id: 'sku-picker-btn'
    }, [
      UI.el('span', { style: { color: selected ? '' : 'var(--text-sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 } },
        selectedLabel),
      UI.el('span', { style: { color: 'var(--text-sub)', fontSize: '0.8rem' } }, '▾')
    ]);

    var searchInput = UI.el('input', {
      class: 'form-input', type: 'search',
      placeholder: '搜索 SKU 名称/编码/品牌...',
      style: 'width:100%;box-sizing:border-box;'
    });
    var resultsBox = UI.el('div', {
      style: 'max-height:240px;overflow:auto;border-top:1px solid var(--border);'
    });

    var dropdown = UI.el('div', {
      class: 'card',
      style: 'position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:50;padding:0.4rem;display:none;box-shadow:0 8px 24px rgba(0,0,0,0.12);'
    }, [searchInput, resultsBox]);

    function _renderResults(q) {
      resultsBox.innerHTML = '';
      var r = Inventory.query({ q: q, page: 1 });
      var items = (r.items || []).slice(0, 30);
      if (!items.length) {
        resultsBox.appendChild(UI.el('div', { style: 'padding:1rem;text-align:center;color:var(--text-sub);' }, '无匹配结果'));
        return;
      }
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var row = UI.el('div', {
          style: 'padding:0.45rem 0.5rem;cursor:pointer;border-radius:6px;' +
                 (selected && selected.id === it.id ? 'background:var(--primary-soft);' : ''),
          onmouseover: function () { this.style.background = this.dataset.sel ? 'var(--primary-soft)' : 'var(--bg-soft)'; },
          onmouseout: function () { this.style.background = this.dataset.sel ? 'var(--primary-soft)' : ''; },
          onclick: (function (item) {
            return function () {
              selected = item;
              dropdown.style.display = 'none';
              displayBtn.querySelector('span').textContent =
                item.name + ' · ' + item.sku + ' · 库存 ' + (Inventory.stock(item.id).stock);
              if (onPick) onPick(item);
            };
          })(it)
        }, [
          UI.el('div', { style: 'font-size:0.86rem;font-weight:500;' }, it.name),
          UI.el('div', { style: 'font-size:0.72rem;color:var(--text-sub);' },
            it.sku + ' · ' + (it.brand || '-') + ' · 库存 ' + (Inventory.stock(it.id).stock))
        ]);
        if (selected && selected.id === it.id) row.dataset.sel = '1';
        resultsBox.appendChild(row);
      }
    }

    displayBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var show = dropdown.style.display !== 'none';
      _closeAllDropdowns();
      if (!show) {
        dropdown.style.display = 'block';
        searchInput.value = '';
        _renderResults('');
        setTimeout(function () { searchInput.focus(); }, 30);
      }
    });

    var _t;
    searchInput.addEventListener('input', function () {
      clearTimeout(_t);
      var q = searchInput.value;
      _t = setTimeout(function () { _renderResults(q); }, 180);
    });
    searchInput.addEventListener('click', function (e) { e.stopPropagation(); });
    dropdown.addEventListener('click', function (e) { e.stopPropagation(); });

    function _closeAllDropdowns() {
      var dds = document.querySelectorAll('.card[style*="position:absolute"][style*="z-index:50"]');
      for (var i = 0; i < dds.length; i++) dds[i].style.display = 'none';
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('click', function (e) {
        if (!dropdown.contains(e.target) && e.target !== displayBtn) {
          dropdown.style.display = 'none';
        }
      });
    }

    pickerWrap.appendChild(displayBtn);
    pickerWrap.appendChild(dropdown);

    return {
      el: pickerWrap,
      getSelected: function () { return selected; },
      setSelected: function (skuObj) {
        selected = skuObj;
        if (skuObj) {
          displayBtn.querySelector('span').textContent =
            skuObj.name + ' · ' + skuObj.sku + ' · 库存 ' + (Inventory.stock(skuObj.id).stock);
        } else {
          displayBtn.querySelector('span').textContent = '请选择 SKU';
          displayBtn.querySelector('span').style.color = 'var(--text-sub)';
        }
        if (onPick) onPick(skuObj);
      }
    };
  }

  // ===== 库存流水列表 =====
  function renderTxnList(skuIdFilter) {
    var wrap = UI.el('div', null);
    function _reload() {
      wrap.innerHTML = '';
      var t = Inventory.transactions({ skuId: skuIdFilter || null, page: 1, limit: 10 });
      var items = t.items || [];
      if (!items.length) {
        wrap.appendChild(UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'empty', style: 'padding:1.5rem;' }, [
            UI.el('div', { class: 'empty-icon' }, '🧾'),
            UI.el('div', { class: 'empty-title' }, '暂无库存流水'),
            UI.el('div', { class: 'empty-sub' }, '保存库存调整后会自动记录流水')
          ])
        ]));
        return;
      }
      var rows = items.slice(0, 10).map(function (tx) {
        var typeColor = _typeColor(tx.type);
        var badgeStyle = 'display:inline-block;padding:2px 8px;border-radius:10px;font-size:0.72rem;' +
          (typeColor === 'success' ? 'background:#dcfce7;color:#166534;' :
           typeColor === 'warning' ? 'background:#fee2e2;color:#991b1b;' :
           typeColor === 'warn' ? 'background:#fef3c7;color:#92400e;' :
           typeColor === 'info' ? 'background:#dbeafe;color:#1e40af;' :
           'background:#e5e7eb;color:#374151;');
        var delta = tx.afterQty - tx.beforeQty;
        var deltaLabel = (delta >= 0 ? '+' : '') + delta;
        var deltaStyle = delta >= 0 ? 'color:#166534;' : 'color:#991b1b;';

        var skuInfo = '';
        try {
          var s = Inventory.stock(tx.skuId);
          if (s && s.sku) skuInfo = s.sku.name + ' · ' + s.sku.sku;
        } catch (e) {}
        if (!skuInfo) skuInfo = tx.skuId;
        if (tx.variantKey && tx.variantKey !== '*') skuInfo += ' [' + tx.variantKey + ']';

        return UI.el('div', {
          class: 'card-row',
          style: 'display:flex;justify-content:space-between;align-items:center;gap:0.6rem;padding:0.55rem 0.8rem;border-bottom:1px solid var(--border);'
        }, [
          UI.el('div', { style: { minWidth: 0, flex: 1 } }, [
            UI.el('div', { style: { fontSize: '0.85rem', fontWeight: 500 } }, [
              UI.el('span', { style: badgeStyle }, _labelType(tx.type)),
              UI.el('span', { style: 'margin-left:0.35rem' }, skuInfo)
            ]),
            UI.el('div', { style: 'font-size:0.72rem;color:var(--text-sub);margin-top:2px;' }, [
              tx.reason ? (tx.reason + ' · ') : '',
              '变更 ' + tx.beforeQty + ' → ' + tx.afterQty,
              tx.operator ? (' · 操作人：' + tx.operator) : ''
            ].join(''))
          ]),
          UI.el('div', { style: { textAlign: 'right', flex: '0 0 auto' } }, [
            UI.el('div', { style: 'font-weight:600;' + deltaStyle }, deltaLabel),
            UI.el('div', { style: 'font-size:0.7rem;color:var(--text-sub);margin-top:2px;' },
              new Date(tx.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }))
          ])
        ]);
      });
      wrap.appendChild(UI.el('div', { class: 'card', style: 'padding:0;' }, rows));
    }
    _reload();
    wrap._reload = _reload;
    return wrap;
  }

  // ===== 主渲染 =====
  function inventoryAdjust(container, preSkuId) {
    if (!container) return;
    container.innerHTML = '';

    var picker = buildSkuPicker(preSkuId || null);

    // 表单区
    var typeSelect = UI.el('select', { class: 'form-input' }, [
      UI.el('option', { value: 'in' }, '入库（增加库存）'),
      UI.el('option', { value: 'out' }, '出库（减少库存）'),
      UI.el('option', { value: 'count' }, '盘点（设为目标值）'),
      UI.el('option', { value: 'adjust' }, '调整（直接指定目标值）'),
      UI.el('option', { value: 'transfer' }, '调拨（记录 from→to）')
    ]);

    var qtyInput = UI.el('input', {
      class: 'form-input', type: 'number', min: '0', step: '1',
      placeholder: '请输入数量', id: 'adj-qty'
    });

    var reasonInput = UI.el('input', {
      class: 'form-input', type: 'text', placeholder: '原因：如「采购入库」「盘点盈亏」等'
    });

    var noteInput = UI.el('input', {
      class: 'form-input', type: 'text', placeholder: '备注/单号（可选）'
    });

    // 调拨门店（仅 transfer 显示）
    var tfRow = UI.el('div', { class: 'form-item', id: 'tf-row', style: 'display:none;margin:0;' }, [
      UI.el('label', { class: 'form-label' }, '门店（出 → 入）'),
      UI.el('div', { style: 'display:flex;gap:0.5rem;align-items:center;' }, [
        UI.el('input', { class: 'form-input', id: 'tf-from', value: 'store_main', readonly: true, style: 'flex:1;background:var(--bg-soft);' }),
        UI.el('span', { style: 'color:var(--text-sub)' }, '→'),
        UI.el('input', { class: 'form-input', id: 'tf-to', value: 'store_main', style: 'flex:1;' })
      ])
    ]);

    typeSelect.addEventListener('change', function () {
      tfRow.style.display = (typeSelect.value === 'transfer') ? '' : 'none';
    });

    var msgBox = UI.el('div', { id: 'adj-msg', style: 'min-height:1.2rem;' });

    var submitBtn = UI.el('button', {
      class: 'btn btn-primary btn-block', type: 'button'
    }, '保存调整');

    // 最近流水
    var txnWrapRender = renderTxnList(preSkuId || null);

    submitBtn.addEventListener('click', function () {
      var sel = picker.getSelected();
      if (!sel) { UI.toast('请先选择 SKU', 'warning'); return; }
      var q = Number(qtyInput.value);
      if (isNaN(q) || q < 0) { UI.toast('请输入有效数量', 'warning'); return; }
      var t = typeSelect.value;
      if (t === 'out' && q > (Inventory.stock(sel.id).stock)) {
        if (!window.confirm('出库数量（' + q + '）超过当前库存（' + Inventory.stock(sel.id).stock + '），确定继续？')) return;
      }
      var params = {
        type: t,
        skuId: sel.id,
        qty: q,
        reason: reasonInput.value || null,
        ref: noteInput.value || null,
        by: (global.Auth && Auth.currentUser && typeof Auth.currentUser === 'function' && Auth.currentUser()) ? Auth.currentUser().name : ''
      };
      if (t === 'transfer') {
        params.fromStore = document.getElementById('tf-from').value;
        params.toStore = document.getElementById('tf-to').value;
      }
      var r = Inventory.adjust(params);
      if (!r.ok) {
        msgBox.style.color = '#991b1b';
        msgBox.textContent = '✗ 保存失败：' + (r.error || '未知');
        UI.toast('保存失败：' + (r.error || '未知'), 'danger');
        return;
      }
      msgBox.style.color = '#166534';
      msgBox.textContent = '✓ 成功：' + r.before + ' → ' + r.after + '（已写入流水）';
      UI.toast('保存成功：' + r.before + ' → ' + r.after, 'success');
      // 清空表单（保留 SKU 方便连续操作）
      qtyInput.value = '';
      reasonInput.value = '';
      noteInput.value = '';
      // 刷新流水 & 刷新 picker 显示的库存
      var cur = picker.getSelected();
      if (cur) picker.setSelected(Inventory.stock(cur.id).sku);
      if (txnWrapRender && typeof txnWrapRender._reload === 'function') txnWrapRender._reload();
      // 触发列表页刷新
      try { window.dispatchEvent(new CustomEvent('inventory-refresh')); } catch (e) {}
      // 2 秒后 toast 返回列表提示（如果有 hash 路由）
      setTimeout(function () {
        if (global.location && typeof global.location.hash === 'string') {
          UI.toast('3 秒后返回库存列表...', 'info');
          setTimeout(function () {
            if (global.location.hash.indexOf('#/inventory/adjust') === 0) {
              global.location.hash = '#/inventory/list';
            }
          }, 3000);
        }
      }, 300);
    });

    var formCard = UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
        UI.el('label', { class: 'form-label' }, '选择 SKU'),
        picker.el
      ]),
      UI.el('div', { style: 'height:0.6rem;' }),
      UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
        UI.el('label', { class: 'form-label' }, '调整类型'),
        typeSelect
      ]),
      tfRow,
      UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
        UI.el('label', { class: 'form-label' }, '数量'),
        qtyInput
      ]),
      UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
        UI.el('label', { class: 'form-label' }, '原因'),
        reasonInput
      ]),
      UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
        UI.el('label', { class: 'form-label' }, '备注/单号'),
        noteInput
      ]),
      UI.el('div', { style: 'height:0.4rem;' }),
      msgBox,
      submitBtn
    ]);

    container.appendChild(pageTitle('库存调整', '入库 / 出库 / 盘点 / 调拨，保存后自动写 stock_txn 流水'));

    var backLink = UI.el('div', { style: { marginBottom: '0.5rem' } }, [
      UI.el('a', {
        href: '#/inventory/list',
        style: 'color:var(--primary);text-decoration:none;font-size:0.85rem;'
      }, '← 返回库存列表')
    ]);
    container.appendChild(backLink);
    container.appendChild(formCard);

    // 最近流水（根据当前选中的 SKU 过滤）
    container.appendChild(UI.el('div', { style: { height: '0.8rem' } }));
    container.appendChild(UI.el('div', { class: 'section-title' }, '最近库存流水'));
    container.appendChild(txnWrapRender);
  }

  // ========== 路由接入 ==========
  global.Pages = global.Pages || {};
  global.Pages.inventoryAdjust = inventoryAdjust;

  global.Pages.inventory = global.Pages.inventory || {};
  global.Pages.inventory.adjust = function (sub, params) {
    // sub[0] 可能是 skuId，例如 #/inventory/adjust/sku_00001
    var skuId = (sub && sub[0]) ? sub[0] : null;
    var wrap = document.createElement('div');
    inventoryAdjust(wrap, skuId);
    return wrap;
  };

})(typeof window !== 'undefined' ? window : this);
