// seed-generator.js —— 生成 data/seed.json
// 运行：node seed-generator.js
const fs = require('fs');
const path = require('path');

const PROJECT_DIR = '/Users/macbook/Library/Application Support/TRAE SOLO CN/ModularData/ai-agent/work-mode-projects/6a8c690540fb65f4d86d934a/optical-erp';
const DATA_DIR = path.join(PROJECT_DIR, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function ulidLike() {
  const ts = Date.now();
  const timePart = ts.toString(36).padStart(8, '0');
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let rand = '';
  for (let i = 0; i < 18; i++) rand += chars[Math.floor(Math.random() * chars.length)];
  return timePart + rand;
}
const STORE_ID = 'store_main';
const NOW = Date.now();

// ========= stores =========
const stores = [{
  id: STORE_ID,
  name: '爱眼城眼镜总店',
  code: 'A001',
  address: '上海市浦东新区世纪大道 168 号 1F',
  phone: '021-58881234',
  contact: '张经理',
  createdAt: NOW, updatedAt: NOW
}];

// ========= employees（PIN hash 用降级明文 _plain:1234，前端 verifyPin 会兼容）=========
const employees = [
  {
    id: 'emp_boss_001',
    phone: '13800000000',
    name: '演示老板',
    role: 'boss',
    storeId: STORE_ID,
    pin_salt: '',
    pin_hash: '_plain:1234',
    createdAt: NOW, updatedAt: NOW
  },
  {
    id: 'emp_opt_001',
    phone: '13800000001',
    name: '李视光',
    role: 'optometrist',
    storeId: STORE_ID,
    pin_salt: '',
    pin_hash: '_plain:1234',
    createdAt: NOW, updatedAt: NOW
  },
  {
    id: 'emp_rec_001',
    phone: '13800000002',
    name: '王前台',
    role: 'reception',
    storeId: STORE_ID,
    pin_salt: '',
    pin_hash: '_plain:1234',
    createdAt: NOW, updatedAt: NOW
  }
];

// ========= customers（32 人，生日 2000-2018，至少 5 位有多次验光历史）=========
const surnames = ['陈','王','李','张','刘','杨','赵','黄','周','吴','徐','孙','胡','朱','高','林','何','郭','马','罗','梁','宋','郑','谢','韩','唐','冯','于','董','萧','程','曹'];
const givenNamesM = ['伟','强','磊','军','洋','勇','杰','涛','超','明','辉','鹏','华','飞','刚','鑫','波','斌','宇','浩','天','睿','博','俊','泽','逸','晨','瑞','昊','皓','然','轩'];
const givenNamesF = ['芳','娜','敏','静','丽','娟','霞','燕','玲','桂','莉','莹','婷','颖','露','瑶','雪','梦','馨','悦','琳','雅','欣','怡','慧','岚','蓉','琪','珊','蕊','薇','妍'];
const sources = ['推荐','门店','抖音','大众点评'];
const tagPool = ['近视','散光','远视','弱视','OK镜','防控','渐进','高散','高度近视','老花','干眼','配镜常客','新客','活动来客'];
const customers = [];
function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a; }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function pad(n) { return n < 10 ? '0' + n : '' + n; }

for (let i = 0; i < 32; i++) {
  const gender = Math.random() > 0.5 ? '男' : '女';
  const given = gender === '男' ? pick(givenNamesM) + (Math.random() > 0.6 ? pick(givenNamesM) : '') : pick(givenNamesF) + (Math.random() > 0.6 ? pick(givenNamesF) : '');
  const name = pick(surnames) + given;
  const by = randInt(2000, 2018);
  const bm = randInt(1, 12);
  const bd = randInt(1, 28);
  const birthday = by + '-' + pad(bm) + '-' + pad(bd);
  const phoneSuffix = randInt(10000000, 99999999);
  const phone = '139' + phoneSuffix;
  const src = pick(sources);
  const tagCount = randInt(0, 4);
  const tags = [];
  for (let t = 0; t < tagCount; t++) {
    const tg = pick(tagPool);
    if (!tags.includes(tg)) tags.push(tg);
  }
  // 前 8 位有验光历史，其中前 6 位有 ≥2 次
  let optometryHistory = null;
  if (i < 8) {
    const count = i < 6 ? randInt(2, 4) : 1;
    optometryHistory = [];
    for (let k = 0; k < count; k++) {
      const daysAgo = randInt(30, 720);
      optometryHistory.push({
        date: new Date(NOW - daysAgo * 86400000).toISOString().slice(0, 10),
        odS: -randInt(50, 800) / 25 * 0.25,
        odC: -randInt(0, 200) / 25 * 0.25,
        osS: -randInt(50, 800) / 25 * 0.25,
        osC: -randInt(0, 200) / 25 * 0.25,
        note: k === 0 ? '初诊验光' : '复查'
      });
    }
    optometryHistory.sort((a, b) => a.date.localeCompare(b.date));
  }
  const firstVisit = new Date(NOW - randInt(10, 800) * 86400000).toISOString().slice(0, 10);
  customers.push({
    id: 'cus_' + String(i + 1).padStart(4, '0'),
    name, gender, birthday, phone,
    source: src, tags, firstVisitAt: firstVisit,
    storeId: STORE_ID,
    remark: i === 0 ? '老板朋友，VIP 客户' : (i === 5 ? '高度近视 + 散光，需定期复查' : ''),
    optometryHistory,
    createdAt: NOW - randInt(0, 700) * 86400000,
    updatedAt: NOW
  });
}

// ========= skus（≥100 件，5 个分类，镜片含 matrix）=========
const skus = [];
let skuCounter = 0;
let skuIdSeq = 0;

// 1. frame 镜架 30 件
const frameBrands = [
  ['雷朋', 'Wayfarer 经典'],['雷朋', 'Aviator 飞行员'],['GENTLE MONSTER', 'V牌'],
  ['暴龙', '商务金属'],['暴龙', 'TR90 轻量'],['木九十', '复古圆框'],
  ['精工', '钛架'],['夏蒙', 'Z钛'],['派丽蒙', '儿童款'],
  ['李维斯', '板材'],['PRADA', '时尚款'],['GUCCI', '奢华款'],
  ['海伦凯勒', '偏光'],['陌森', '明星款'],['CK', '简约款']
];
const frameCodes = ['F01','F02','F03','F04','F05','F06','F07','F08','F09','F10'];
const frameColors = ['黑色','棕色','枪色','金色','玳瑁','银色','蓝色'];
for (let i = 0; i < 30; i++) {
  const [brand, series] = pick(frameBrands);
  const color = pick(frameColors);
  const cost = randInt(80, 1500);
  const price = Math.round(cost * (1.8 + Math.random() * 1.2));
  const memberPrice = Math.round(price * 0.9);
  skus.push({
    id: 'sku_' + String(++skuIdSeq).padStart(5, '0'),
    sku: 'FRAME-' + String(++skuCounter).padStart(4, '0'),
    name: brand + ' ' + series + ' ' + color + '镜框',
    category: 'frame', brand, series,
    code: pick(frameCodes) + '-' + skuCounter,
    unit: '副', cost, price, memberPrice,
    warnLine: 3, overLine: 50, expireAt: null,
    stock: randInt(2, 40), storeId: STORE_ID,
    tags: [brand],
    createdAt: NOW, updatedAt: NOW
  });
}

// 2. lens 镜片：3 个系列的 matrix，共生成 35 件 SKU
// matrix: {dim:["S","C","ADD"], ranges: {S:[...],C:[...],ADD:[...]}}
const lensSeries = [
  {
    brand: '蔡司', series: '防蓝光 钻立方', matrix: {
      dim: ['S', 'C', 'ADD'],
      ranges: { S: [], C: [], ADD: [] }
    }
  },
  {
    brand: '依视路', series: '钻晶 A4 防蓝光', matrix: {
      dim: ['S', 'C', 'ADD'],
      ranges: { S: [], C: [], ADD: [] }
    }
  },
  {
    brand: '豪雅', series: '锐美 防眩光', matrix: {
      dim: ['S', 'C', 'ADD'],
      ranges: { S: [], C: [], ADD: [] }
    }
  }
];
// 填充 ranges
for (const ls of lensSeries) {
  for (let s = -10; s <= 0; s += 0.25) ls.matrix.ranges.S.push(Number(s.toFixed(2)));
  for (let c = -2; c <= 0; c += 0.25) ls.matrix.ranges.C.push(Number(c.toFixed(2)));
  ls.matrix.ranges.ADD.push(0, 0.75, 1.00, 1.25, 1.50, 1.75, 2.00, 2.25, 2.50);
}

for (const ls of lensSeries) {
  // 每系列 12 件 SKU（取部分典型格子）
  const sampleCells = [];
  const Srange = ls.matrix.ranges.S;
  const Crange = ls.matrix.ranges.C;
  for (let i = 0; i < 12; i++) {
    const S = Srange[Math.floor(Srange.length * (i / 12))];
    const C = Crange[Math.min(Crange.length - 1, Math.floor(i / 4))];
    const ADD = i < 8 ? 0 : ls.matrix.ranges.ADD[i % ls.matrix.ranges.ADD.length];
    sampleCells.push({ S, C, ADD });
  }
  let cellIdx = 0;
  for (const cell of sampleCells) {
    cellIdx++;
    const baseCost = ls.brand === '蔡司' ? 400 : ls.brand === '依视路' ? 350 : 320;
    const cost = baseCost + Math.abs(cell.S) * 15 + Math.abs(cell.C) * 20 + cell.ADD * 50;
    const price = Math.round(cost * (2 + Math.random() * 0.5));
    const memberPrice = Math.round(price * 0.9);
    skus.push({
      id: 'sku_' + String(++skuIdSeq).padStart(5, '0'),
      sku: 'LENS-' + String(++skuCounter).padStart(4, '0'),
      name: ls.brand + ' ' + ls.series + ' S' + cell.S + ' C' + cell.C + (cell.ADD ? ' ADD' + cell.ADD : ''),
      category: 'lens', brand: ls.brand, series: ls.series,
      code: 'L' + skuCounter,
      unit: '片', cost: Number(cost.toFixed(2)), price, memberPrice,
      warnLine: 2, overLine: 100, expireAt: null,
      stock: randInt(1, 12), storeId: STORE_ID,
      matrix: JSON.parse(JSON.stringify(ls.matrix)),
      _cell: cell,
      tags: [ls.brand, ls.series.indexOf('防蓝光') >= 0 ? '防蓝光' : ''],
      createdAt: NOW, updatedAt: NOW
    });
  }
}

// 3. contact 隐形眼镜：15 件
const contactBrands = [
  ['博士伦', '纯视日抛'],['博士伦', '清朗月抛'],['海昌', '星眸日抛'],
  ['库博', '佰视明月抛'],['库博', '宝睛日抛'],['视康', '日夜型月抛'],
  ['安视优', '欧舒适日抛'],['强生日抛', '舒日'],
];
for (let i = 0; i < 15; i++) {
  const [brand, series] = pick(contactBrands);
  const pcs = pick([10, 30, 6, 2]);
  const cost = pcs * (randInt(5, 20));
  const price = Math.round(cost * 1.6);
  const memberPrice = Math.round(price * 0.9);
  // 有效期 2 年
  const exp = new Date(NOW + 730 * 86400000);
  skus.push({
    id: 'sku_' + String(++skuIdSeq).padStart(5, '0'),
    sku: 'CONT-' + String(++skuCounter).padStart(4, '0'),
    name: brand + ' ' + series + ' ' + pcs + '片装',
    category: 'contact', brand, series,
    code: 'C' + skuCounter,
    unit: '盒', cost, price, memberPrice,
    warnLine: 5, overLine: 200, expireAt: exp.toISOString().slice(0, 10),
    stock: randInt(3, 80), storeId: STORE_ID,
    tags: [brand, '隐形眼镜'],
    createdAt: NOW, updatedAt: NOW
  });
}

// 4. solution 护理液：10 件
const solutionBrands = [
  ['博士伦', '润明'],['海昌', '多效'],['视康', '傲滴'],
  ['爱尔康', '傲滴乐明'],['卫康', '清凉型'],
];
for (let i = 0; i < 10; i++) {
  const [brand, series] = pick(solutionBrands);
  const ml = pick([120, 355, 360, 480, 500]);
  const cost = Math.round(ml * 0.08 + randInt(5, 15));
  const price = Math.round(cost * 1.7);
  const memberPrice = Math.round(price * 0.9);
  const exp = new Date(NOW + 540 * 86400000);
  skus.push({
    id: 'sku_' + String(++skuIdSeq).padStart(5, '0'),
    sku: 'SOLU-' + String(++skuCounter).padStart(4, '0'),
    name: brand + ' ' + series + ' 护理液 ' + ml + 'ml',
    category: 'solution', brand, series,
    code: 'S' + skuCounter,
    unit: '瓶', cost, price, memberPrice,
    warnLine: 8, overLine: 300, expireAt: exp.toISOString().slice(0, 10),
    stock: randInt(5, 100), storeId: STORE_ID,
    tags: [brand, '护理液'],
    createdAt: NOW, updatedAt: NOW
  });
}

// 5. accessory 配件：12 件
const accessNames = [
  ['眼镜盒', '高档皮质', 10, 50],['眼镜布', '超细纤维', 2, 10],
  ['镜片清洗剂', '喷雾型 60ml', 8, 25],['防滑鼻托', '硅胶 5 对装', 5, 18],
  ['太阳镜夹片', '偏光款', 30, 98],['防雾喷雾', '纳米级 30ml', 15, 45],
  ['隐形眼镜盒', '卡通款', 3, 15],['耳后钩', '防脱落 4 对', 4, 12],
  ['镜腿套', '记忆海绵', 8, 25],['挂绳', '运动款', 5, 18],
  ['验光灯', '手持笔式', 50, 150],['老花挂链', '金属款', 8, 28],
];
for (const [nm, desc, cost, price] of accessNames) {
  const memberPrice = Math.round(price * 0.9);
  skus.push({
    id: 'sku_' + String(++skuIdSeq).padStart(5, '0'),
    sku: 'ACC-' + String(++skuCounter).padStart(4, '0'),
    name: nm + ' ' + desc,
    category: 'accessory', brand: '通用', series: desc,
    code: 'A' + skuCounter,
    unit: '件', cost, price, memberPrice,
    warnLine: 20, overLine: 500, expireAt: null,
    stock: randInt(10, 120), storeId: STORE_ID,
    tags: ['配件', nm],
    createdAt: NOW, updatedAt: NOW
  });
}

// ========= prescriptions（12 条验光单，3 条生物测量 + 2 条 OK 镜）=========
const prescriptions = [];
const customerIds = customers.map(c => c.id);
for (let i = 0; i < 12; i++) {
  const cid = customerIds[i % customerIds.length];
  const version = 1 + randInt(0, 2);
  const daysAgo = randInt(1, 400);
  const createdAt = NOW - daysAgo * 86400000;
  const followAt = new Date(NOW + randInt(7, 90) * 86400000).toISOString().slice(0, 10);

  const baseS = -randInt(50, 1000) / 25 * 0.25;
  const od = {
    S: Number((baseS + Math.random() * -1.0).toFixed(2)),
    C: Number((-randInt(0, 200) / 25 * 0.25).toFixed(2)),
    AX: randInt(10, 170),
    VA: Number((0.8 + Math.random() * 0.4).toFixed(2)),
  };
  const os = {
    S: Number((baseS + Math.random() * -0.5).toFixed(2)),
    C: Number((-randInt(0, 200) / 25 * 0.25).toFixed(2)),
    AX: randInt(10, 170),
    VA: Number((0.8 + Math.random() * 0.4).toFixed(2)),
  };
  const PD = randInt(58, 68);
  const ADD = Math.random() > 0.7 ? Number((randInt(50, 200) / 100).toFixed(2)) : null;

  // 生物测量：前 3 条
  let biometry = null;
  if (i < 3) {
    biometry = {
      od: { K1: randInt(400, 450) / 10, K2: randInt(400, 450) / 10, AL: Number((22 + Math.random() * 4).toFixed(2)), CCT: randInt(480, 580), ACD: Number((2.8 + Math.random() * 1.2).toFixed(2)) },
      os: { K1: randInt(400, 450) / 10, K2: randInt(400, 450) / 10, AL: Number((22 + Math.random() * 4).toFixed(2)), CCT: randInt(480, 580), ACD: Number((2.8 + Math.random() * 1.2).toFixed(2)) },
      IOP_od: randInt(10, 22), IOP_os: randInt(10, 22)
    };
  }
  // OK 镜：索引 2、4（与生物测量重叠 1 条没关系）
  let okLens = null;
  if (i === 2 || i === 4) {
    okLens = {
      od: { BC: Number((7.8 + Math.random() * 0.6).toFixed(2)), Diam: Number((10.0 + Math.random() * 1.2).toFixed(2)), Power: Number((-randInt(100, 600) / 100).toFixed(2)), brand: pick(['欧几里得','阿尔法','菁视','CRT']) },
      os: { BC: Number((7.8 + Math.random() * 0.6).toFixed(2)), Diam: Number((10.0 + Math.random() * 1.2).toFixed(2)), Power: Number((-randInt(100, 600) / 100).toFixed(2)), brand: pick(['欧几里得','阿尔法','菁视','CRT']) }
    };
  }

  prescriptions.push({
    id: 'rx_' + String(i + 1).padStart(4, '0'),
    customerId: cid,
    version, od, os, pd: PD, add: ADD,
    biometry, okLens,
    optometrist: '李视光',
    receptionist: '王前台',
    followUpAt: followAt,
    storeId: STORE_ID,
    remark: i === 0 ? '初诊配镜' : (i === 1 ? '半年复查' : ''),
    createdAt, updatedAt: NOW
  });
}

// ========= orders（12 条销售单）=========
const orderStatuses = ['draft','opened','processing','ready','picked','refunded'];
const paymentMethods = ['现金','微信','支付宝','银行卡','会员余额'];
const orders = [];
for (let i = 0; i < 12; i++) {
  const cid = customerIds[i % customerIds.length];
  const itemsCount = randInt(1, 4);
  const items = [];
  let total = 0;
  for (let k = 0; k < itemsCount; k++) {
    const sku = pick(skus);
    const qty = sku.category === 'lens' ? 2 : randInt(1, 2);
    const amount = sku.price * qty;
    total += amount;
    items.push({
      skuId: sku.id, sku: sku.sku, name: sku.name, category: sku.category,
      unit: sku.unit, price: sku.price, qty, amount
    });
  }
  const status = orderStatuses[i % orderStatuses.length];
  const payable = total;
  const payCount = randInt(1, 2);
  const payments = [];
  let paid = 0;
  for (let p = 0; p < payCount; p++) {
    const method = pick(paymentMethods);
    const amount = p === payCount - 1 ? payable - paid : Math.round(payable * (0.3 + Math.random() * 0.5));
    payments.push({ method, amount });
    paid += amount;
  }
  const deposit = Math.round(payable * 0.3);
  const finalPayment = payable - deposit;
  orders.push({
    id: 'ord_' + String(i + 1).padStart(5, '0'),
    customerId: cid,
    items, status,
    totalAmount: total, payable, paidAmount: paid,
    deposit, finalPayment,
    payments,
    optometrist: i % 3 === 0 ? '李视光' : null,
    receptionist: '王前台',
    storeId: STORE_ID,
    remark: i === 2 ? '加急取镜' : '',
    createdAt: NOW - randInt(0, 300) * 86400000,
    updatedAt: NOW
  });
}

// ========= appointments（7 条预约，分布今日/本周/下周）=========
const appointments = [];
const aptTypes = ['验光','配镜复查','OK镜复查','取镜','视功能训练','首诊咨询'];
const aptStatuses = ['pending','confirmed','cancelled','done'];
const nowDate = new Date();
function addDays(d) { const x = new Date(nowDate); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); }
const schedule = [
  [0, '今日 上午 10:00'],
  [0, '今日 下午 14:30'],
  [1, '明天 上午 09:30'],
  [2, '本周五 下午 15:00'],
  [4, '本周日 上午 10:30'],
  [8, '下周三 下午 14:00'],
  [10, '下周五 上午 11:00'],
];
const times = ['09:00','09:30','10:00','10:30','11:00','14:00','14:30','15:00','15:30','16:00','16:30'];
for (let i = 0; i < schedule.length; i++) {
  const [dOffset, _] = schedule[i];
  const c = customers[i % customers.length];
  const t = pick(times);
  appointments.push({
    id: 'apt_' + String(i + 1).padStart(4, '0'),
    customerId: c.id, customerName: c.name, phone: c.phone,
    type: aptTypes[i % aptTypes.length],
    date: addDays(dOffset), time: t,
    optometrist: i % 2 === 0 ? '李视光' : null,
    status: i < 2 ? 'confirmed' : (i === schedule.length - 1 ? 'pending' : aptStatuses[i % aptStatuses.length]),
    remark: i === 0 ? 'VIP 客户优先' : '',
    storeId: STORE_ID,
    createdAt: NOW - randInt(0, 7) * 86400000,
    updatedAt: NOW
  });
}

// ========= member_level_rules（4 档）=========
const member_level_rules = [
  { id: 'mlv_1', level: '普通会员', minPoints: 0, discount: 1.00, benefits: ['生日积分双倍'], storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'mlv_2', level: '银卡会员', minPoints: 1000, discount: 0.97, benefits: ['97折', '生日双倍积分', '免费验光 1次/年'], storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'mlv_3', level: '金卡会员', minPoints: 5000, discount: 0.95, benefits: ['95折', '生日双倍', '免费验光 2次', '优先预约', '积分兑换礼品'], storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'mlv_4', level: '钻石会员', minPoints: 20000, discount: 0.90, benefits: ['9折', '生日三倍', '全年免验光', 'VIP 专属通道', '上门服务', '年终礼包'], storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
];

// ========= supplier（3 家）=========
const supplier = [
  { id: 'sup_001', name: '上海视野光学有限公司', contact: '刘经理', phone: '021-60001234', address: '上海市松江区工业园区 12 号', remark: '蔡司 / 依视路授权经销商', storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'sup_002', name: '深圳金视源眼镜批发', contact: '王总', phone: '0755-88885678', address: '深圳市龙岗区横岗眼镜城 2F', remark: '镜架/太阳镜/配件主供应商', storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'sup_003', name: '北京康视达医疗科技', contact: '赵工', phone: '010-55559999', address: '北京市大兴区生物医药基地', remark: '隐形眼镜/护理液/OK 镜耗材', storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
];

// ========= point_rules =========
const point_rules = [
  { id: 'pr_001', ruleKey: 'consumption', ruleName: '消费累计', points: 1, condition: { perYuan: 1 }, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'pr_002', ruleKey: 'optometry', ruleName: '验光服务', points: 50, condition: null, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'pr_003', ruleKey: 'referral', ruleName: '推荐客户', points: 200, condition: null, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
];

// ========= recharge_plans =========
const recharge_plans = [
  { id: 'rp_001', name: '基础充值档', amount: 1000, bonus: 100, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'rp_002', name: '推荐充值档', amount: 3000, bonus: 400, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
  { id: 'rp_003', name: '尊享充值档', amount: 5000, bonus: 800, storeId: STORE_ID, createdAt: NOW, updatedAt: NOW },
];

// ========= 汇总：stores.{ [name]: { [id]: record } } =========
function toObjById(arr) {
  const obj = {};
  for (const r of arr) obj[r.id] = r;
  return obj;
}

const seed = {
  meta: { version: 1, migratedAt: NOW, seedAt: NOW },
  stores: {
    stores: toObjById(stores),
    employees: toObjById(employees),
    customers: toObjById(customers),
    prescriptions: toObjById(prescriptions),
    orders: toObjById(orders),
    appointments: toObjById(appointments),
    skus: toObjById(skus),
    stock_txn: {},
    stock_adjust: {},
    purchase_orders: {},
    purchase_items: {},
    recharge_txn: {},
    point_txn: {},
    member_level_rules: toObjById(member_level_rules),
    supplier: toObjById(supplier),
    recycle_bin: {},
    settings: {},
    point_rules: toObjById(point_rules),
    recharge_plans: toObjById(recharge_plans),
  }
};

const outPath = path.join(DATA_DIR, 'seed.json');
fs.writeFileSync(outPath, JSON.stringify(seed, null, 2), 'utf8');
console.log('seed.json 生成成功:');
console.log('  stores:', stores.length);
console.log('  employees:', employees.length);
console.log('  customers:', customers.length);
console.log('  skus:', skus.length);
console.log('  prescriptions:', prescriptions.length);
console.log('  orders:', orders.length);
console.log('  appointments:', appointments.length);
console.log('  member_level_rules:', member_level_rules.length);
console.log('  supplier:', supplier.length);
console.log('  point_rules:', point_rules.length);
console.log('  recharge_plans:', recharge_plans.length);
console.log('  customers with optometryHistory >=2:', customers.filter(c => c.optometryHistory && c.optometryHistory.length >= 2).length);
console.log('  anti-blue-light sku count:', skus.filter(s => JSON.stringify(s).includes('防蓝光')).length);
