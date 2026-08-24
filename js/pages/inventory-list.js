/**
 * pages/inventory-list.js —— 库存列表页（查询/二维表/调整/调拨/盘点/预警）
 * 暴露 window.Pages.inventoryList(container)
 * 依赖：ui.js → storage/adapter.js → services/inventory.js → 本文件
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Inventory = global.Inventory;

  var ALERT_TABS = [
    { key: '', label: '全部' },
    { key: 'low', label: '不足' },
    { key: 'over', label: '超限' },
    { key: 'expire', label: '效期' }
  ];

  var CATEGORY_LABEL = {
    frame: '镜架', lens: '镜片', contact: '隐形眼镜',
    solution: '护理液', accessory: '配件'
  };

  function _labelCategory(v) { return CATEGORY_LABEL[v] || v || '-'; }
  function _labelStatus(s) {
    return {
      normal: '正常', low: '库存不足', over: '库存超限',
      expire: '效期临近', shortage: '缺货'
    }[s] || s;
  }
  function _statusClass(s) {
    return {
      normal: '', low: 'is-warn', over: 'is-warn',
      expire: 'is-danger', shortage: 'is-danger'
    }[s] || '';
  }
  function _fmtNum(n) { return Inventory._internal._fmtNum(n); }

  // ===== 页面标题 =====
  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  // ===== 二维表弹窗（镜片） =====
  function openMatrixModal(skuId) {
    var m = Inventory.matrix(skuId);
    if (!m) { UI.toast('该 SKU 不是镜片或无 matrix 数据', 'warning'); return; }

    var currentAdd = m.defaultAdd;
    var layers = m.layers;
    var sku = m.sku;

    var titleBar = UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' } }, [
      UI.el('div', null, [
        UI.el('div', { style: { fontSize: '1.05rem', fontWeight: '600' } }, sku.name + ' 库存二维表'),
        UI.el('div', { class: 'card-subtitle', style: { margin: '0.2rem 0 0 0' } },
          'S（球镜） × C（柱镜）' + (layers ? ' · 当前 ADD：' + _fmtNum(currentAdd) : ''))
      ]),
      layers ? _buildAddTabs(layers, currentAdd, function (newAdd) {
        currentAdd = newAdd;
        _rerenderGrid();
      }) : null
    ]);

    var gridWrap = UI.el('div', { style: { overflowX: 'auto', maxHeight: '60vh' } });

    function _rerenderGrid() {
      gridWrap.innerHTML = '';
      gridWrap.appendChild(_buildGrid(m, currentAdd, function (vk, cellEl) {
        _openCellDialog(skuId, vk, cellEl);
      }));
    }

    function _buildAddTabs(layerArr, cur, cb) {
      var tabs = UI.el('div', { class: 'tab-mini', style: { display: 'flex', gap: '0.3rem', flexWrap: 'wrap' } },
        layerArr.map(function (a) {
          return UI.el('button', {
            class: 'btn ' + (a === cur ? 'btn-primary' : 'btn-ghost'),
            style: { padding: '0.2rem 0.5rem', fontSize: '0.78rem', minWidth: 'auto' },
            onclick: function () { cb(a); }
          }, 'ADD ' + _fmtNum(a));
        })
      );
      return tabs;
    }

    function _buildGrid(mat, add, onClick) {
      var rows = mat.rows; // S
      var cols = mat.cols; // C
      var cells = mat.cells;

      var table = UI.el('table', { class: 'matrix-table', style: { borderCollapse: 'collapse', width: '100%', fontSize: '0.82rem' } });

      // 表头
      var theadTr = UI.el('tr', { style: { position: 'sticky', top: 0, background: 'var(--bg-soft)', zIndex: 1 } });
      theadTr.appendChild(UI.el('th', {
        style: 'position:sticky;left:0;background:var(--bg-soft);padding:6px 8px;border:1px solid var(--border);text-align:center;min-width:70px;'
      }, 'S \\ C'));
      for (var ci = 0; ci < cols.length; ci++) {
        theadTr.appendChild(UI.el('th', {
          style: 'padding:6px 8px;border:1px solid var(--border);text-align:center;min-width:60px;'
        }, 'C' + _fmtNum(cols[ci])));
      }
      table.appendChild(UI.el('thead', null, theadTr));

      var tbody = UI.el('tbody');
      for (var si = 0; si < rows.length; si++) {
        var s = rows[si];
        var tr = UI.el('tr');
        tr.appendChild(UI.el('th', {
          style: 'position:sticky;left:0;background:var(--bg-soft);padding:6px 8px;border:1px solid var(--border);text-align:center;font-weight:600;'
        }, 'S' + _fmtNum(s)));
        for (var cj = 0; cj < cols.length; cj++) {
          var c = cols[cj];
          var vk = Inventory._internal.buildVariantKey({ S: s, C: c, ADD: add });
          var qty = Number(cells[vk]) || 0;
          // 根据库存确定颜色
          var cls = '';
          if (qty === 0) cls = 'cell-shortage';
          else if (qty <= (sku.warnLine || 0)) cls = 'cell-low';
          else if (sku.overLine && qty >= sku.overLine) cls = 'cell-over';
          var td = UI.el('td', {
            class: 'matrix-cell ' + cls,
            style: 'padding:6px 8px;border:1px solid var(--border);text-align:center;cursor:pointer;' +
                   (cls === 'cell-shortage' ? 'background:#fee2e2;color:#991b1b;' :
                    cls === 'cell-low' ? 'background:#fef3c7;color:#92400e;' :
                    cls === 'cell-over' ? 'background:#dbeafe;color:#1e40af;' : ''),
            onclick: (function (vkKey, tdEl) {
              return function () { onClick(vkKey, tdEl); };
            })(vk, null)
          }, qty > 0 ? String(qty) : '-');
          td.dataset.vk = vk;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      return table;
    }

    function _openCellDialog(skuId, vk, cellEl) {
      var curS = Inventory.stock(skuId, vk);
      var curQty = curS.stock;
      var parts = Inventory._internal.parseVariantKey(vk);
      var titleTxt = sku.name + ' · S' + _fmtNum(parts.S) + ' / C' + _fmtNum(parts.C) +
        (parts.ADD != null ? ' / ADD' + _fmtNum(parts.ADD) : '') +
        '（当前库存：' + curQty + '）';

      // 模态层
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;';

      var qtyInput = UI.el('input', {
        class: 'form-input', type: 'number', min: '0', step: '1',
        value: curQty, placeholder: '输入数量', id: 'dlg-qty'
      });

      var typeSelect = UI.el('select', { class: 'form-input', id: 'dlg-type' }, [
        UI.el('option', { value: 'in' }, '入库（增加）'),
        UI.el('option', { value: 'out' }, '出库（减少）'),
        UI.el('option', { value: 'count', selected: true }, '盘点（设为目标值）')
      ]);

      var reasonInput = UI.el('input', {
        class: 'form-input', type: 'text', placeholder: '原因/备注（可选）', id: 'dlg-reason'
      });

      var okBtn = UI.el('button', {
        class: 'btn btn-primary', type: 'button', style: { minWidth: '100px' }
      }, '确定');
      var cancelBtn = UI.el('button', {
        class: 'btn btn-ghost', type: 'button'
      }, '取消');
      cancelBtn.addEventListener('click', function () { document.body.removeChild(overlay); });

      okBtn.addEventListener('click', function () {
        var target = Number(qtyInput.value);
        if (isNaN(target) || target < 0) { UI.toast('请输入有效数量', 'warning'); return; }
        var t = typeSelect.value;
        var reason = reasonInput.value || (t === 'in' ? '入库' : t === 'out' ? '出库' : '盘点');
        var r;
        if (t === 'in') {
          r = Inventory.setMatrixCell(skuId, vk, curQty + target, reason);
        } else if (t === 'out') {
          if (curQty - target < 0) {
            if (!window.confirm('出库后库存将为负数，确定继续？')) return;
          }
          r = Inventory.setMatrixCell(skuId, vk, Math.max(0, curQty - target), reason);
        } else {
          r = Inventory.setMatrixCell(skuId, vk, target, reason);
        }
        if (!r.ok) {
          UI.toast('调整失败：' + (r.error || '未知'), 'danger');
          return;
        }
        UI.toast('已更新：' + r.before + ' → ' + r.after, 'success');
        document.body.removeChild(overlay);
        _rerenderGrid(); // 刷新表
        // 刷新外层列表
        var ev = new CustomEvent('inventory-refresh');
        window.dispatchEvent(ev);
      });

      var body = UI.el('div', { style: { display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%', maxWidth: '360px' } }, [
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '数量'),
          qtyInput
        ]),
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '类型'),
          typeSelect
        ]),
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '原因/备注'),
          reasonInput
        ]),
        UI.el('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.4rem' } }, [
          cancelBtn, okBtn
        ])
      ]);

      var modal = UI.el('div', {
        style: 'background:var(--bg);border-radius:12px;padding:1.2rem;box-shadow:0 10px 40px rgba(0,0,0,0.2);max-width:420px;width:100%;'
      }, [
        UI.el('div', { style: { fontSize: '1rem', fontWeight: '600', marginBottom: '0.8rem' } }, titleTxt),
        body
      ]);

      overlay.appendChild(modal);
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) document.body.removeChild(overlay);
      });
      document.body.appendChild(overlay);
      setTimeout(function () { qtyInput.focus(); qtyInput.select(); }, 50);
    }

    // ===== 主弹窗容器 =====
    function _showModal(contentEl, titleTxt, width) {
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9998;display:flex;align-items:center;justify-content:center;padding:1rem;';
      var modal = UI.el('div', {
        style: 'background:var(--bg);border-radius:12px;padding:1.2rem;box-shadow:0 10px 40px rgba(0,0,0,0.2);max-width:' + (width || '640px') + ';width:100%;max-height:86vh;overflow:auto;'
      }, [
        UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' } }, [
          UI.el('div', { style: { fontSize: '1.05rem', fontWeight: '600' } }, titleTxt || ''),
          UI.el('button', {
            class: 'btn btn-ghost', style: { padding: '0.2rem 0.6rem', fontSize: '0.9rem' },
            onclick: function () { document.body.removeChild(overlay); }
          }, '✕')
        ]),
        contentEl
      ]);
      overlay.appendChild(modal);
      overlay.addEventListener('click', function (e) { if (e.target === overlay) document.body.removeChild(overlay); });
      document.body.appendChild(overlay);
      return overlay;
    }

    // ===== 通用调整弹窗（用于列表行的 调整/调拨/盘点） =====
    function openAdjustDialog(rowItem, mode) {
      // mode: adjust | transfer | count
      var titleMap = { adjust: '库存调整', transfer: '库存调拨', count: '库存盘点' };
      var cur = Inventory.stock(rowItem.id);
      var curQty = cur.stock;

      var typeLabel = mode === 'count' ? '盘点后数量' : mode === 'transfer' ? '调拨数量' : '调整数量';
      var qtyInput = UI.el('input', {
        class: 'form-input', type: 'number', min: '0', step: '1',
        value: mode === 'count' ? curQty : '', placeholder: typeLabel
      });

      var typeSelect = null;
      if (mode === 'adjust') {
        typeSelect = UI.el('select', { class: 'form-input' }, [
          UI.el('option', { value: 'in' }, '入库（+）'),
          UI.el('option', { value: 'out' }, '出库（-）'),
          UI.el('option', { value: 'adjust' }, '直接设为目标值')
        ]);
      }

      var reasonInput = UI.el('input', {
        class: 'form-input', type: 'text', placeholder: '原因（可选）'
      });

      var noteInput = UI.el('input', {
        class: 'form-input', type: 'text', placeholder: '备注/单号（可选）'
      });

      var body = UI.el('div', { style: { display: 'flex', flexDirection: 'column', gap: '0.7rem' } }, [
        UI.el('div', { style: { fontSize: '0.88rem', color: 'var(--text-sub)' } },
          rowItem.name + ' · 当前库存：' + curQty + ' ' + (rowItem.unit || '')),
        typeSelect ? UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '调整类型'),
          typeSelect
        ]) : null,
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, typeLabel),
          qtyInput
        ]),
        mode === 'transfer' ? UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '调出门店 → 调入门店（V1 单门店仅记录字段）'),
          UI.el('div', { style: { display: 'flex', gap: '0.5rem' } }, [
            UI.el('input', { class: 'form-input', id: 'tf-from', value: 'store_main', readonly: true, style: { flex: 1, background: 'var(--bg-soft)' } }),
            UI.el('span', { style: { alignSelf: 'center' } }, '→'),
            UI.el('input', { class: 'form-input', id: 'tf-to', value: 'store_main', style: { flex: 1 } })
          ])
        ]) : null,
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '原因'),
          reasonInput
        ]),
        UI.el('div', { class: 'form-item', style: { margin: 0 } }, [
          UI.el('label', { class: 'form-label' }, '备注/单号'),
          noteInput
        ])
      ]);

      var content = UI.el('div', null, [
        body,
        UI.el('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' } }, [
          UI.el('button', {
            class: 'btn btn-ghost',
            onclick: function () {
              var overlays = document.querySelectorAll('.modal-overlay');
              if (overlays.length) document.body.removeChild(overlays[overlays.length - 1]);
            }
          }, '取消'),
          UI.el('button', {
            class: 'btn btn-primary',
            onclick: function () {
              var q = Number(qtyInput.value);
              if (isNaN(q) || q < 0) { UI.toast('请输入有效数量', 'warning'); return; }
              var params = { skuId: rowItem.id, qty: q, reason: reasonInput.value || null, ref: noteInput.value || null, by: (global.Auth && Auth.currentUser && Auth.currentUser() ? Auth.currentUser().name : '') };
              var r;
              if (mode === 'count') {
                params.type = 'count';
                r = Inventory.adjust(params);
              } else if (mode === 'transfer') {
                params.type = 'transfer';
                params.fromStore = document.getElementById('tf-from').value;
                params.toStore = document.getElementById('tf-to').value;
                r = Inventory.adjust(params);
              } else {
                var tt = typeSelect.value;
                params.type = tt;
                r = Inventory.adjust(params);
              }
              if (!r.ok) { UI.toast('失败：' + (r.error || '未知'), 'danger'); return; }
              UI.toast('成功：' + r.before + ' → ' + r.after, 'success');
              var overlays = document.querySelectorAll('.modal-overlay');
              if (overlays.length) document.body.removeChild(overlays[overlays.length - 1]);
              var ev = new CustomEvent('inventory-refresh');
              window.dispatchEvent(ev);
            }
          }, '确定')
        ])
      ]);

      _showModal(content, titleMap[mode] || '库存操作', '420px');
    }

    // ===== 主渲染函数 =====
    function inventoryList(container) {
      if (!container) return;
      container.innerHTML = '';

      var state = {
        q: '',
        category: '',
        brand: '',
        alertType: '',
        page: 1
      };

      // 搜索筛选区
      var qInput = UI.el('input', {
        class: 'form-input', type: 'search', placeholder: '搜索 SKU/品牌/名称...',
        style: { minWidth: '0' },
        value: state.q
      });
      var categorySelect = UI.el('select', { class: 'form-input', style: { minWidth: '110px' } },
        Inventory.categories().map(function (c) {
          return UI.el('option', { value: c.value }, c.label);
        })
      );
      var brandOptions = Inventory.brands();
      var brandSelect = UI.el('select', { class: 'form-input', style: { minWidth: '120px' } },
        brandOptions.map(function (b) {
          return UI.el('option', { value: b.value }, b.label);
        })
      );

      var filterBar = UI.el('div', { class: 'card', style: { padding: '0.8rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' } }, [
        qInput, categorySelect, brandSelect
      ]);

      // 预警 Tab
      var alertTabBar = UI.el('div', { class: 'tab-mini', style: { display: 'flex', gap: '0.4rem', marginBottom: '0.6rem', flexWrap: 'wrap' } });

      function _renderTabs() {
        alertTabBar.innerHTML = '';
        // 顺便把预警数量取出来显示
        var w = Inventory.warnings();
        var counts = { '': '-', low: w.low.length, over: w.over.length, expire: w.expire30.length };
        ALERT_TABS.forEach(function (t) {
          var extra = t.key === '' ? '' : ('(' + (counts[t.key] != null ? counts[t.key] : '') + ')');
          var btn = UI.el('button', {
            class: 'btn ' + (state.alertType === t.key ? 'btn-primary' : 'btn-ghost'),
            style: { padding: '0.35rem 0.7rem', fontSize: '0.82rem' },
            onclick: function () {
              state.alertType = t.key;
              state.page = 1;
              render();
            }
          }, t.label + extra);
          alertTabBar.appendChild(btn);
        });
      }

      // 列表区
      var listWrap = UI.el('div', null, []);
      var pageWrap = UI.el('div', { class: 'pagination', style: { display: 'flex', justifyContent: 'center', gap: '0.4rem', margin: '0.8rem 0' } });

      function _renderList() {
        listWrap.innerHTML = '';
        pageWrap.innerHTML = '';
        var qr = Inventory.query({
          q: state.q, category: state.category, brand: state.brand,
          alertType: state.alertType, page: state.page
        });
        var items = qr.items;
        if (!items.length) {
          listWrap.appendChild(UI.el('div', { class: 'card' }, [
            UI.el('div', { class: 'empty' }, [
              UI.el('div', { class: 'empty-icon' }, '📦'),
              UI.el('div', { class: 'empty-title' }, '暂无库存记录'),
              UI.el('div', { class: 'empty-sub' }, '调整筛选条件或灌种子数据后重试')
            ])
          ]));
          return;
        }

        var rows = items.map(function (it) {
          var statusBadge = UI.el('span', {
            class: 'badge ' + _statusClass(it.status),
            style: 'font-size:0.7rem;padding:2px 8px;border-radius:10px;display:inline-block;' +
                   (_statusClass(it.status) === 'is-danger' ? 'background:#fee2e2;color:#991b1b;' :
                    _statusClass(it.status) === 'is-warn' ? 'background:#fef3c7;color:#92400e;' :
                    'background:#e5e7eb;color:#374151;')
          }, _labelStatus(it.status));

          var actBtns = [
            UI.el('button', {
              class: 'btn btn-ghost', style: { padding: '0.25rem 0.5rem', fontSize: '0.78rem', minWidth: 'auto' },
              onclick: function () { openAdjustDialog(it, 'adjust'); }
            }, '调整'),
            UI.el('button', {
              class: 'btn btn-ghost', style: { padding: '0.25rem 0.5rem', fontSize: '0.78rem', minWidth: 'auto' },
              onclick: function () { openAdjustDialog(it, 'transfer'); }
            }, '调拨'),
            UI.el('button', {
              class: 'btn btn-ghost', style: { padding: '0.25rem 0.5rem', fontSize: '0.78rem', minWidth: 'auto' },
              onclick: function () { openAdjustDialog(it, 'count'); }
            }, '盘点')
          ];
          if (it.isLens) {
            actBtns.unshift(UI.el('button', {
              class: 'btn btn-primary', style: { padding: '0.25rem 0.5rem', fontSize: '0.78rem', minWidth: 'auto' },
              onclick: function () { openMatrixModal(it.id); }
            }, '二维表'));
          }

          var cells = [
            UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: '0', flex: 2 } }, [
              UI.el('div', { style: { minWidth: '0', flex: 1 } }, [
                UI.el('div', { style: { fontWeight: '600', fontSize: '0.92rem' } }, it.name),
                UI.el('div', { class: 'card-subtitle', style: { margin: '2px 0 0 0' } },
                  [it.sku, _labelCategory(it.category), it.brand || '-'].join(' · '))
              ]),
              statusBadge
            ]),
            UI.el('div', { style: { textAlign: 'right', flex: '0 0 100px' } }, [
              UI.el('div', { style: { fontWeight: '600', fontSize: '0.95rem' } }, it.stock + ' ' + (it.unit || '')),
              UI.el('div', { class: 'card-subtitle', style: { margin: '2px 0 0 0', fontSize: '0.72rem' } },
                '预警 ' + (it.warnLine || 0) + ' / 超限 ' + (it.overLine || 0))
            ]),
            UI.el('div', { style: { display: 'flex', gap: '0.3rem', flexWrap: 'wrap', justifyContent: 'flex-end', flex: '0 0 auto' } }, actBtns)
          ];

          return UI.el('div', {
            class: 'card-row',
            style: 'display:flex;align-items:center;gap:0.7rem;padding:0.7rem 0.9rem;border-bottom:1px solid var(--border);'
          }, cells);
        });

        var listCard = UI.el('div', { class: 'card', style: { padding: 0 } }, rows);
        listWrap.appendChild(listCard);

        // 分页
        var totalPages = Math.max(1, Math.ceil(qr.total / qr.pageSize));
        if (totalPages > 1) {
          var prevBtn = UI.el('button', {
            class: 'btn btn-ghost', style: { padding: '0.3rem 0.6rem' },
            disabled: state.page <= 1,
            onclick: function () { state.page = Math.max(1, state.page - 1); render(); }
          }, '‹ 上一页');
          var nextBtn = UI.el('button', {
            class: 'btn btn-ghost', style: { padding: '0.3rem 0.6rem' },
            disabled: state.page >= totalPages,
            onclick: function () { state.page = Math.min(totalPages, state.page + 1); render(); }
          }, '下一页 ›');
          var pageInfo = UI.el('span', { style: { alignSelf: 'center', fontSize: '0.82rem', color: 'var(--text-sub)' } },
            '第 ' + qr.page + ' / ' + totalPages + ' 页 · 共 ' + qr.total + ' 条');
          pageWrap.appendChild(prevBtn);
          pageWrap.appendChild(pageInfo);
          pageWrap.appendChild(nextBtn);
        }
      }

      function render() {
        _renderTabs();
        _renderList();
      }

      // 事件绑定
      var _t;
      qInput.addEventListener('input', function () {
        clearTimeout(_t);
        _t = setTimeout(function () { state.q = qInput.value.trim(); state.page = 1; render(); }, 250);
      });
      categorySelect.addEventListener('change', function () { state.category = categorySelect.value; state.page = 1; render(); });
      brandSelect.addEventListener('change', function () { state.brand = brandSelect.value; state.page = 1; render(); });

      // 自定义刷新事件（来自二维表弹窗/调整弹窗）
      window.addEventListener('inventory-refresh', function () { render(); });

      // 挂到 container
      var children = [
        pageTitle('库存管理', '查询 / 二维表 / 调整 / 调拨 / 盘点 / 预警'),
        filterBar,
        alertTabBar,
        listWrap,
        pageWrap
      ];
      for (var i = 0; i < children.length; i++) {
        if (children[i]) container.appendChild(children[i]);
      }

      render();
    }

  // ========== 路由接入：Pages.inventoryList ==========
  global.Pages = global.Pages || {};
  global.Pages.inventoryList = inventoryList;

  // 同时支持 router 中 inventory.list 的子路由渲染
  global.Pages = global.Pages || {};
  global.Pages.inventory = global.Pages.inventory || {};
  global.Pages.inventory.list = function (sub, params) {
    var wrap = document.createElement('div');
    inventoryList(wrap);
    return wrap;
  };
}

})(typeof window !== 'undefined' ? window : this);