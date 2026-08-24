/**
 * order-form.js —— 订单表单（开单）
 * 暴露 window.Pages.orderForm(container, id=null, customerId=null)
 * 三步式：选客户 → 商品（左右镜片/镜架/其他，含弹层+二维表）→ 折扣与支付
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var OrderSvc = global.Order;
  var SkuHelper = global.SkuHelper;
  var Pages = global.Pages || (global.Pages = {});

  var STEPS = [
    { key: 'customer', label: '1. 选客户' },
    { key: 'items', label: '2. 选商品' },
    { key: 'pay', label: '3. 折扣/支付' }
  ];

  var TYPE_CATS = {
    frame: '镜架', lens: '镜片', contact: '隐形眼镜',
    solution: '护理液', accessory: '配件', service: '服务'
  };

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function money(n) { return '¥' + (Number(n || 0)).toFixed(2); }

  function adapter() { return global.StorageAdapter.getInstance(); }

  Pages.orderForm = function (container, id, customerId) {
    var state = {
      step: 0,
      orderId: id || null,
      customer: null,
      warnings: []
    };

    // ===== 初始化订单 =====
    function ensureOrder() {
      if (state.orderId) return Promise.resolve(OrderSvc.get(state.orderId));
      var d = OrderSvc.createDraft({ customerId: customerId || null });
      state.orderId = d.id;
      if (customerId) {
        try {
          var c = adapter().get('customers', customerId);
          state.customer = c;
        } catch (e) { /* ignore */ }
      }
      return Promise.resolve(d);
    }

    // ===== 顶栏 + 步骤条 =====
    var stepBar = UI.el('div', { class: 'steps', style: {
      display: 'flex', gap: '0', marginBottom: '16px',
      borderBottom: '1px solid #e5e7eb'
    } });
    function renderSteps() {
      stepBar.innerHTML = '';
      STEPS.forEach(function (s, idx) {
        var active = idx === state.step;
        var done = idx < state.step;
        var cls = 'step' + (active ? ' is-active' : '') + (done ? ' is-done' : '');
        var el = UI.el('div', {
          class: cls, style: {
            flex: '1', padding: '10px 4px', textAlign: 'center',
            fontSize: '13px', cursor: 'pointer',
            borderBottom: active ? '2px solid var(--primary,#2563eb)' :
              (done ? '2px solid #10b981' : '2px solid transparent'),
            color: active ? 'var(--primary,#2563eb)' : (done ? '#10b981' : '#666'),
            fontWeight: active ? '600' : '400'
          },
          onclick: function () {
            state.step = idx;
            renderAll();
          }
        }, s.label);
        stepBar.appendChild(el);
      });
    }

    var stepBody = UI.el('div');
    var footBar = UI.el('div', { style: {
      display: 'flex', justifyContent: 'space-between',
      marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #e5e7eb',
      position: 'sticky', bottom: '0', background: 'rgba(255,255,255,0.95)'
    } });

    // ===== Step 1: 选客户 =====
    function renderCustomerStep() {
      var wrap = UI.el('div', { class: 'card', style: { padding: '16px' } });
      var qInput = UI.el('input', {
        class: 'form-input', type: 'search',
        placeholder: '输入客户名/手机号搜索，留空为散客'
      });
      var qBtn = UI.el('button', { class: 'btn btn-primary', style: { marginLeft: '8px' } }, '搜索');
      var list = UI.el('div', { style: { marginTop: '12px' } });

      function renderCustomers(q) {
        list.innerHTML = '';
        try {
          var sa = adapter();
          var res = q ? sa.query('customers', { q: q, limit: 20 }) :
            sa.list('customers', { limit: 20, sort: { key: 'createdAt', dir: 'desc' } });
          var items = res.items || [];
          // 散客选项
          var walkin = UI.el('div', {
            class: 'menu-item',
            style: {
              padding: '10px', border: state.customer === null ? '2px solid var(--primary,#2563eb)' : '1px solid #e5e7eb',
              borderRadius: '6px', marginBottom: '6px', cursor: 'pointer', display: 'flex',
              alignItems: 'center', justifyContent: 'space-between'
            },
            onclick: function () {
              state.customer = null;
              var ord = OrderSvc.get(state.orderId);
              ord.customerId = null;
              adapter().put('orders', ord);
              renderCustomers(qInput.value);
            }
          }, [
            UI.el('div', null, [
              UI.el('div', { style: 'font-weight:600;' }, '散客（未建档客户）'),
              UI.el('div', { style: 'font-size:12px;color:#666;' }, '点击选择散客')
            ]),
            state.customer === null ? UI.el('span', { style: 'color:#10b981;' }, '✓') : null
          ]);
          list.appendChild(walkin);

          items.forEach(function (c) {
            var selected = state.customer && state.customer.id === c.id;
            var row = UI.el('div', {
              class: 'menu-item',
              style: {
                padding: '10px', border: selected ? '2px solid var(--primary,#2563eb)' : '1px solid #e5e7eb',
                borderRadius: '6px', marginBottom: '6px', cursor: 'pointer', display: 'flex',
                alignItems: 'center', justifyContent: 'space-between'
              },
              onclick: function () {
                state.customer = c;
                var ord = OrderSvc.get(state.orderId);
                ord.customerId = c.id;
                adapter().put('orders', ord);
                renderCustomers(qInput.value);
              }
            }, [
              UI.el('div', null, [
                UI.el('div', { style: 'font-weight:600;' },
                  c.name + (c.gender ? ' · ' + c.gender : '')),
                UI.el('div', { style: 'font-size:12px;color:#666;' },
                  (c.phone || '') +
                  (c.tags && c.tags.length ? ' · 标签:' + c.tags.join('/') : ''))
              ]),
              selected ? UI.el('span', { style: 'color:#10b981;' }, '✓') : null
            ]);
            list.appendChild(row);
          });
        } catch (err) {
          list.appendChild(UI.el('div', { style: 'color:#c00;padding:10px;' },
            '加载失败: ' + (err && err.message ? err.message : err)));
        }
      }
      qBtn.addEventListener('click', function () { renderCustomers(qInput.value); });
      qInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') renderCustomers(qInput.value);
      });

      wrap.appendChild(UI.el('div', { style: 'display:flex;align-items:center;' }, [qInput, qBtn]));
      wrap.appendChild(list);
      // 预填 customer
      if (customerId && !state.customer) {
        try { state.customer = adapter().get('customers', customerId); } catch (e) { /* ignore */ }
      }
      renderCustomers('');
      return wrap;
    }

    // ===== Step 2: 选商品 =====
    var skuPicker = null; // 弹层引用
    function renderItemsStep() {
      var wrap = UI.el('div');
      var order = OrderSvc.get(state.orderId);
      if (!order) { return UI.el('div', null, '订单不存在'); }

      // 操作：按类型加商品（打开弹层）
      var addBar = UI.el('div', { class: 'card', style: {
        padding: '12px', marginBottom: '12px',
        display: 'flex', gap: '8px', flexWrap: 'wrap'
      } });
      Object.keys(TYPE_CATS).forEach(function (type) {
        var btn = UI.el('button', {
          class: 'btn btn-primary btn-sm',
          onclick: function () {
            openSkuPicker(type, function (result) {
              // result: {item}  直接加到订单
              try {
                var r = OrderSvc.addItem(state.orderId, result.item);
                if (r && r.warning) {
                  UI.toast(r.warning, 'warning');
                } else {
                  UI.toast('已添加 ' + (result.item.name || ''), 'success');
                }
                renderAll();
              } catch (err) {
                UI.toast('添加失败: ' + (err && err.message ? err.message : err), 'danger');
              }
            });
          }
        }, '+ 加' + TYPE_CATS[type]);
        addBar.appendChild(btn);
      });

      // 明细表格
      var itemsCard = UI.el('div', { class: 'card', style: { padding: '12px' } });
      if (!order.items || order.items.length === 0) {
        itemsCard.appendChild(UI.el('div', { class: 'empty', style: { padding: '16px 0' } }, [
          UI.el('div', { class: 'empty-icon' }, '🛒'),
          UI.el('div', { class: 'empty-title' }, '还没有明细'),
          UI.el('div', { class: 'empty-sub' }, '点击上方按钮选择商品')
        ]));
      } else {
        var table = UI.el('table', {
          style: 'width:100%;border-collapse:collapse;font-size:13px;'
        });
        table.appendChild(UI.el('thead', null, UI.el('tr', null, [
          UI.el('th', { style: thSty() }, '#'),
          UI.el('th', { style: thSty() }, '类型'),
          UI.el('th', { style: thSty() }, '名称'),
          UI.el('th', { style: thSty() }, '度数'),
          UI.el('th', { style: thStyR() }, '单价'),
          UI.el('th', { style: thStyR() }, '数量'),
          UI.el('th', { style: thStyR() }, '优惠'),
          UI.el('th', { style: thStyR() }, '小计'),
          UI.el('th', { style: thSty() }, '操作')
        ])));
        function thSty() { return 'text-align:left;padding:6px 4px;border-bottom:1px solid #eee;background:#f9fafb;'; }
        function thStyR() { return thSty() + 'text-align:right;'; }
        var tbody = UI.el('tbody');
        (order.items || []).forEach(function (it, idx) {
          var tr = UI.el('tr', { style: 'border-bottom:1px dashed #eee;' });
          var eye = '';
          if (it.leftEye || it.rightEye) {
            var L = it.leftEye || {}; var R = it.rightEye || {};
            eye = '<span style="font-size:11px;color:#666;">L:' +
              (L.S != null ? 'S' + L.S : '') +
              (L.C ? 'C' + L.C : '') +
              (L.AX ? 'AX' + L.AX : '') +
              ' / R:' +
              (R.S != null ? 'S' + R.S : '') +
              (R.C ? 'C' + R.C : '') +
              (R.AX ? 'AX' + R.AX : '') + '</span>';
          }
          var qtyInput = UI.el('input', {
            type: 'number', value: it.qty,
            style: 'width:56px;padding:2px 4px;text-align:right;',
            attrs: { min: '1', step: '1' },
            onchange: function () {
              var n = parseInt(qtyInput.value || '1', 10);
              if (n < 1) n = 1;
              // 先删再加
              OrderSvc.removeItem(state.orderId, idx);
              var cp = JSON.parse(JSON.stringify(it));
              cp.qty = n;
              OrderSvc.addItem(state.orderId, cp);
              renderAll();
            }
          });
          var discInput = UI.el('input', {
            type: 'number', value: it.discount || 0,
            style: 'width:64px;padding:2px 4px;text-align:right;',
            attrs: { min: '0', step: '1' },
            onchange: function () {
              var d = parseFloat(discInput.value || '0');
              var cp = JSON.parse(JSON.stringify(it));
              cp.discount = Math.max(0, d);
              OrderSvc.removeItem(state.orderId, idx);
              OrderSvc.addItem(state.orderId, cp);
              renderAll();
            }
          });
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' }, (idx + 1)));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' },
            UI.el('span', { class: 'badge' }, TYPE_CATS[it.type] || it.type || it.category || '')));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' }, [
            UI.el('div', { style: 'font-size:13px;' }, it.name || it.skuId || ''),
            UI.el('div', { style: 'font-size:11px;color:#888;' }, it.sku || '')
          ]));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' }, UI.el('div', { html: eye })));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;' }, money(it.price)));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;' }, qtyInput));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;' }, discInput));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;font-weight:600;' }, money(it.lineTotal)));
          tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' },
            UI.el('button', {
              class: 'btn btn-danger btn-sm',
              onclick: function () {
                UI.confirm('确定删除该明细？').then(function (yes) {
                  if (!yes) return;
                  try {
                    OrderSvc.removeItem(state.orderId, idx);
                    UI.toast('已删除', 'success');
                    renderAll();
                  } catch (err) {
                    UI.toast('删除失败: ' + (err && err.message ? err.message : err), 'danger');
                  }
                });
              }
            }, '删除')
          ));
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        itemsCard.appendChild(table);
      }

      wrap.appendChild(addBar);
      wrap.appendChild(itemsCard);
      return wrap;
    }

    // —— SKU 选择弹层 ——
    function openSkuPicker(type, onPicked) {
      if (skuPicker) { closePicker(); }
      var mask = UI.el('div', {
        style: {
          position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.35)',
          zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center'
        },
        onclick: function (e) { if (e.target === mask) closePicker(); }
      });
      var body = UI.el('div', {
        class: 'card',
        style: {
          width: '92%', maxWidth: '720px', maxHeight: '80vh', overflow: 'auto',
          background: '#fff', padding: '16px', borderRadius: '8px'
        }
      });
      var title = UI.el('div', {
        style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;'
      }, [
        UI.el('div', { style: 'font-size:16px;font-weight:700;' }, '选择' + (TYPE_CATS[type] || type)),
        UI.el('button', {
          class: 'btn btn-sm',
          style: 'border-color:#ccc;',
          onclick: closePicker
        }, '关闭 ✕')
      ]);

      var searchInput = UI.el('input', {
        class: 'form-input', type: 'search',
        placeholder: '搜索 ' + (TYPE_CATS[type] || '') + ' 名称/品牌/SKU...'
      });
      var resultWrap = UI.el('div', { style: { marginTop: '12px', maxHeight: '52vh', overflow: 'auto' } });

      function doSearch(q) {
        resultWrap.innerHTML = '';
        try {
          var res = SkuHelper.search({
            q: q, category: type === 'lens' ? 'lens' : null, storeId: null, limit: 50
          });
          var items = (res && res.items) || [];
          // 非镜片类还要按 category 做二次过滤
          if (type !== 'lens' && type !== 'service') {
            items = items.filter(function (s) {
              return s.category === type;
            });
          }
          if (!items.length) {
            resultWrap.appendChild(UI.el('div', {
              style: 'padding:24px;text-align:center;color:#999;'
            }, '未找到匹配的 SKU'));
            return;
          }
          items.forEach(function (sku) {
            var row = UI.el('div', {
              class: 'menu-item',
              style: 'padding:10px;border:1px solid #e5e7eb;border-radius:6px;margin-bottom:6px;cursor:pointer;',
              onclick: function () {
                if (sku.category === 'lens' && sku.matrix) {
                  // 打开二维表选度数
                  openMatrixPicker(sku, onPicked);
                } else {
                  // 普通 SKU 直接入明细
                  var item = {
                    type: type,
                    skuId: sku.id,
                    name: sku.name,
                    qty: 1,
                    unitCost: sku.cost,
                    price: sku.price
                  };
                  closePicker();
                  onPicked({ item: item, sku: sku });
                }
              }
            }, [
              UI.el('div', { style: 'display:flex;justify-content:space-between;align-items:center;' }, [
                UI.el('div', null, [
                  UI.el('div', { style: 'font-weight:600;' },
                    (sku.brand ? sku.brand + ' ' : '') + sku.name),
                  UI.el('div', { style: 'font-size:12px;color:#666;' },
                    (sku.sku || '') + (sku.series ? ' · ' + sku.series : ''))
                ]),
                UI.el('div', { style: 'text-align:right;' }, [
                  UI.el('div', { style: 'color:#c00;font-weight:600;' }, money(sku.price)),
                  UI.el('div', { style: 'font-size:11px;color:#666;' },
                    (typeof sku.stock === 'number' ? '库存: ' + sku.stock : ''))
                ])
              ])
            ]);
            resultWrap.appendChild(row);
          });
        } catch (e) {
          resultWrap.appendChild(UI.el('div', { style: 'color:#c00;padding:10px;' },
            '搜索失败: ' + (e && e.message ? e.message : e)));
        }
      }

      searchInput.addEventListener('input', function () { doSearch(searchInput.value); });
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') doSearch(searchInput.value);
      });

      body.appendChild(title);
      body.appendChild(searchInput);
      body.appendChild(resultWrap);
      mask.appendChild(body);
      document.body.appendChild(mask);
      skuPicker = mask;
      doSearch('');

      function closePicker() {
        if (skuPicker && skuPicker.parentNode) skuPicker.parentNode.removeChild(skuPicker);
        skuPicker = null;
      }
    }

    // —— 镜片二维表弹层 ——
    function openMatrixPicker(sku, onPicked) {
      var pickEye = 'left'; // left -> right -> done
      var leftEye = null, rightEye = null;

      var mask = UI.el('div', {
        style: {
          position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.4)',
          zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center'
        }
      });
      var box = UI.el('div', {
        class: 'card', style: {
          width: '94%', maxWidth: '680px', maxHeight: '82vh',
          overflow: 'auto', padding: '14px', borderRadius: '8px', background: '#fff'
        }
      });

      function render() {
        box.innerHTML = '';
        var eyeLabel = pickEye === 'left' ? '左眼 (OS/L)' : '右眼 (OD/R)';
        box.appendChild(UI.el('div', {
          style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;'
        }, [
          UI.el('div', { style: 'font-weight:700;' },
            sku.name + ' · 选度数 — ' + eyeLabel),
          UI.el('button', {
            class: 'btn btn-sm', style: 'border-color:#ccc;',
            onclick: function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }
          }, '取消')
        ]));

        box.appendChild(UI.el('div', {
          style: 'font-size:12px;color:#666;margin-bottom:8px;'
        }, '左眼已选: ' + fmtEye(leftEye) + '  右眼已选: ' + fmtEye(rightEye)));

        var m = SkuHelper.matrix(sku.id);
        if (!m) {
          box.appendChild(UI.el('div', { style: 'color:#c00;' }, '该镜片无二维表数据'));
          return;
        }
        // 以 S 为行，C 为列（ADD 默认第一个）
        var Ss = m.ranges && m.ranges.S ? m.ranges.S : [];
        var Cs = m.ranges && m.ranges.C ? m.ranges.C : [];
        var ADD = (m.ranges && m.ranges.ADD && m.ranges.ADD[0]) || 0;

        var grid = UI.el('div', { style: 'overflow:auto;max-height:56vh;' });
        var table = UI.el('table', {
          style: 'width:100%;border-collapse:collapse;font-size:12px;'
        });
        var thead = UI.el('tr');
        thead.appendChild(UI.el('th', {
          style: 'position:sticky;top:0;background:#f3f4f6;padding:4px;z-index:1;border:1px solid #ddd;'
        }, 'S \\ C'));
        Cs.forEach(function (c) {
          thead.appendChild(UI.el('th', {
            style: 'position:sticky;top:0;background:#f3f4f6;padding:4px;z-index:1;border:1px solid #ddd;'
          }, 'C' + c));
        });
        table.appendChild(thead);
        Ss.forEach(function (s) {
          var tr = UI.el('tr');
          tr.appendChild(UI.el('td', {
            style: 'position:sticky;left:0;background:#f9fafb;padding:4px;font-weight:600;border:1px solid #ddd;'
          }, 'S' + s));
          Cs.forEach(function (c) {
            var key = 'S' + ((s >= 0 ? '+' : '') + s.toFixed(2)) +
              '_C' + ((c >= 0 ? '+' : '') + c.toFixed(2)) +
              '_ADD' + ((ADD >= 0 ? '+' : '') + ADD.toFixed(2));
            var cell = (m.cells || []).find(function (x) { return x.key === key; }) || { stock: 0 };
            var stk = cell.stock || 0;
            var warn = stk <= 0;
            var td = UI.el('td', {
              style: 'padding:4px;border:1px solid #ddd;text-align:center;cursor:pointer;background:' +
                (warn ? '#fff0f0;' : (stk <= 2 ? '#fff8e1;' : '#f0fdf4;')),
              title: '库存 ' + stk,
              onclick: function () {
                var picked = { S: s, C: c, ADD: ADD };
                if (pickEye === 'left') { leftEye = picked; pickEye = 'right'; render(); }
                else { rightEye = picked; finalize(); }
              }
            }, UI.el('div', { style: 'font-weight:700;' },
              UI.el('span', { style: warn ? 'color:#c00;' : '' }, stk)
            ));
            tr.appendChild(td);
          });
          table.appendChild(tr);
        });
        grid.appendChild(table);
        box.appendChild(grid);
      }
      function fmtEye(e) {
        if (!e) return '(未选)';
        return 'S' + e.S + ' C' + e.C + (e.ADD ? ' ADD' + e.ADD : '');
      }
      function finalize() {
        try {
          // 左眼 variant
          var vidL = SkuHelper.pickLens(sku.id, leftEye);
          var vidR = SkuHelper.pickLens(sku.id, rightEye);
          // 用 variant 的 id 作为两行？合并为一行（1副 qty=2）
          var item = {
            type: 'lens',
            skuId: vidL, // 以左眼 variant 为主（库存扣减时会扣左眼）
            name: sku.name + ' (左' + fmtEye(leftEye) + ' 右' + fmtEye(rightEye) + ')',
            qty: 2,
            unitCost: sku.cost,
            price: sku.price,
            leftEye: leftEye,
            rightEye: rightEye
          };
          // 备注：右镜片 vidR
          item.rightSkuId = vidR;
          if (mask.parentNode) mask.parentNode.removeChild(mask);
          if (skuPicker && skuPicker.parentNode) skuPicker.parentNode.removeChild(skuPicker);
          skuPicker = null;
          onPicked({ item: item, sku: sku });
        } catch (err) {
          UI.toast('选度数失败: ' + (err && err.message ? err.message : err), 'danger');
        }
      }
      mask.appendChild(box);
      document.body.appendChild(mask);
      render();
    }

    // ===== Step 3: 折扣/支付 =====
    function renderPayStep() {
      var wrap = UI.el('div');
      var order = OrderSvc.get(state.orderId);
      if (!order) { return UI.el('div', null, '订单不存在'); }

      // 明细列表（不可编辑）
      var itemsCard = UI.el('div', { class: 'card', style: 'padding:12px;margin-bottom:12px;' });
      var itTbl = UI.el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;' });
      itTbl.appendChild(UI.el('thead', null, UI.el('tr', null, [
        UI.el('th', { style: thS() }, '#'),
        UI.el('th', { style: thS() }, '名称'),
        UI.el('th', { style: thSR() }, '单价'),
        UI.el('th', { style: thSR() }, '数量'),
        UI.el('th', { style: thSR() }, '优惠'),
        UI.el('th', { style: thSR() }, '小计')
      ])));
      function thS() { return 'text-align:left;padding:5px 3px;border-bottom:1px solid #eee;background:#f9fafb;'; }
      function thSR() { return thS() + 'text-align:right;'; }
      var itTbody = UI.el('tbody');
      (order.items || []).forEach(function (it, i) {
        var tr = UI.el('tr', { style: 'border-bottom:1px dashed #eee;' });
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;' }, (i + 1)));
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;' }, it.name || it.skuId));
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;text-align:right;' }, money(it.price)));
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;text-align:right;' }, it.qty));
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;text-align:right;color:#c00;' },
          it.discount ? '-' + money(it.discount) : '-'));
        tr.appendChild(UI.el('td', { style: 'padding:5px 3px;text-align:right;font-weight:600;' },
          money(it.lineTotal)));
        itTbody.appendChild(tr);
      });
      itTbl.appendChild(itTbody);
      itemsCard.appendChild(itTbl);

      // 合计
      var totals = OrderSvc.computeTotals(state.orderId);
      var totCard = UI.el('div', { class: 'card', style: 'padding:12px;margin-bottom:12px;' });
      totCard.appendChild(UI.el('div', { style: 'display:flex;justify-content:space-between;padding:3px 0;' },
        [UI.el('span', null, '小计'), UI.el('span', null, money(totals.subTotal))]));
      if (totals.discountTotal) {
        totCard.appendChild(UI.el('div', {
          style: 'display:flex;justify-content:space-between;padding:3px 0;color:#c00;'
        }, [UI.el('span', null, '优惠合计'), UI.el('span', null, '-' + money(totals.discountTotal))]));
      }
      totCard.appendChild(UI.el('div', {
        style: 'display:flex;justify-content:space-between;padding:6px 0;font-size:15px;font-weight:700;'
      }, [UI.el('span', null, '应付总额'), UI.el('span', null, money(totals.total))]));
      totCard.appendChild(UI.el('div', { style: 'display:flex;justify-content:space-between;padding:3px 0;' },
        [UI.el('span', null, '已付'), UI.el('span', null, money(totals.payedSum))]));
      totCard.appendChild(UI.el('div', {
        style: 'display:flex;justify-content:space-between;padding:3px 0;color:' +
          (totals.rest > 0 ? '#c60;' : '#10b981;') + ';font-weight:600;'
      }, [UI.el('span', null, '尾款'), UI.el('span', null, money(totals.rest))]));

      wrap.appendChild(itemsCard);
      wrap.appendChild(totCard);

      // 支付明细编辑
      var payCard = UI.el('div', { class: 'card', style: 'padding:12px;' });
      payCard.appendChild(UI.el('div', {
        style: 'font-weight:700;margin-bottom:8px;border-bottom:1px solid #eee;padding-bottom:6px;'
      }, '支付明细'));
      var payListBox = UI.el('div');
      var pays = JSON.parse(JSON.stringify(order.payments || []));
      if (!pays.length) { pays.push({ method: 'cash', amount: totals.total }); }

      function renderPayList() {
        payListBox.innerHTML = '';
        pays.forEach(function (p, idx) {
          var row = UI.el('div', {
            style: 'display:flex;gap:6px;align-items:center;margin-bottom:6px;'
          });
          var select = UI.el('select', {
            class: 'form-input', style: 'width:140px;'
          });
          OrderSvc.PAYMENT_METHODS.forEach(function (m) {
            var opt = UI.el('option', { attrs: { value: m } },
              (OrderSvc.PAYMENT_LABEL[m] || m));
            if (p.method === m) opt.setAttribute('selected', 'selected');
            select.appendChild(opt);
          });
          select.addEventListener('change', function () { p.method = select.value; });

          var amt = UI.el('input', {
            type: 'number',
            class: 'form-input', style: 'flex:1;max-width:180px;',
            value: p.amount, attrs: { step: '0.01', min: '0' }
          });
          amt.addEventListener('input', function () {
            p.amount = Number(amt.value) || 0;
          });

          var ref = UI.el('input', {
            type: 'text', placeholder: '流水号/备注(可选)',
            class: 'form-input', style: 'flex:1;',
            value: p.ref || ''
          });
          ref.addEventListener('input', function () { p.ref = ref.value; });

          var delBtn = UI.el('button', {
            class: 'btn btn-danger btn-sm',
            onclick: function () {
              if (pays.length <= 1) {
                UI.toast('至少保留一条支付记录', 'warning'); return;
              }
              pays.splice(idx, 1);
              renderPayList();
            }
          }, '删除');

          row.appendChild(select);
          row.appendChild(amt);
          row.appendChild(ref);
          row.appendChild(delBtn);
          payListBox.appendChild(row);
        });

        // 加一行支付
        var addPayBtn = UI.el('button', {
          class: 'btn btn-sm', style: 'border-color:#2563eb;color:#2563eb;',
          onclick: function () {
            pays.push({ method: 'wechat', amount: Math.max(0, totals.total - payedSumLocal()) });
            renderPayList();
          }
        }, '+ 添加支付方式');
        payListBox.appendChild(addPayBtn);
      }

      function payedSumLocal() {
        var s = 0;
        for (var i = 0; i < pays.length; i++) s += Number(pays[i].amount || 0);
        return Math.round(s * 100) / 100;
      }

      renderPayList();
      payCard.appendChild(payListBox);
      wrap.appendChild(payCard);

      // 备注
      var remarkInput = UI.el('textarea', {
        class: 'form-input',
        rows: 2,
        placeholder: '订单备注/取件说明等...',
        style: 'margin-top:12px;width:100%;box-sizing:border-box;'
      }, order.remark || '');

      var remarkCard = UI.el('div', { class: 'card', style: 'padding:12px;margin-top:12px;' });
      remarkCard.appendChild(remarkInput);
      wrap.appendChild(remarkCard);

      // 保存支付 & 提交按钮
      var saveBtn = UI.el('button', {
        class: 'btn btn-primary btn-block', style: 'margin-top:12px;',
        onclick: function () {
          try {
            // 写备注
            var cur = OrderSvc.get(state.orderId);
            cur.remark = remarkInput.value || '';
            adapter().put('orders', cur);
            var saved = OrderSvc.updatePayments(state.orderId, pays);
            UI.toast('已保存，当前状态: ' + (OrderSvc.STATUS_LABEL[saved.status] || saved.status), 'success');
            setTimeout(function () {
              global.location.hash = '#/order/detail/' + state.orderId;
            }, 500);
          } catch (err) {
            UI.toast('保存失败: ' + (err && err.message ? err.message : err), 'danger');
          }
        }
      }, '保存并结算 → 进入详情');

      wrap.appendChild(saveBtn);
      return wrap;
    }

    // ===== 底部按钮 =====
    function renderFoot() {
      footBar.innerHTML = '';
      var leftBtns = UI.el('div');
      if (state.step > 0) {
        var prev = UI.el('button', {
          class: 'btn',
          onclick: function () { state.step--; renderAll(); }
        }, '← 上一步');
        leftBtns.appendChild(prev);
      }
      var rightBtns = UI.el('div');
      if (state.step < STEPS.length - 1) {
        var nxt = UI.el('button', {
          class: 'btn btn-primary',
          onclick: function () {
            if (state.step === 1) {
              // 必须至少有一个 item
              var o = OrderSvc.get(state.orderId);
              if (!o || !o.items || !o.items.length) {
                UI.toast('请先添加商品明细', 'warning'); return;
              }
            }
            state.step++;
            renderAll();
          }
        }, '下一步 →');
        rightBtns.appendChild(nxt);
      }
      footBar.appendChild(leftBtns);
      footBar.appendChild(rightBtns);
    }

    function renderBody() {
      stepBody.innerHTML = '';
      if (state.step === 0) stepBody.appendChild(renderCustomerStep());
      else if (state.step === 1) stepBody.appendChild(renderItemsStep());
      else stepBody.appendChild(renderPayStep());
    }

    function renderAll() {
      renderSteps();
      renderBody();
      renderFoot();
    }

    // ===== 根节点 =====
    var root = UI.el('div');
    var title = pageTitle(id ? '编辑订单' : '新开单',
      id ? '订单号：' + id : '三步式：选客户 → 选商品 → 结算');
    root.appendChild(title);
    root.appendChild(stepBar);
    root.appendChild(stepBody);
    root.appendChild(footBar);

    ensureOrder().then(function () {
      // 若已有客户，自动跳到选商品
      if (customerId || (state.orderId && OrderSvc.get(state.orderId).customerId)) {
        state.step = 1;
      }
      // 若已有明细，跳到结算
      if (state.orderId) {
        var existing = OrderSvc.get(state.orderId);
        if (existing && existing.items && existing.items.length > 0) {
          state.step = Math.min(state.step, 1);
          if (existing.payments && existing.payments.length > 0) state.step = 2;
        }
      }
      renderAll();
    });

    if (container) {
      container.innerHTML = '';
      container.appendChild(root);
    }
    return root;
  };

})(typeof window !== 'undefined' ? window : this);
