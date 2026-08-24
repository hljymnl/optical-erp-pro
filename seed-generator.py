#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""seed-generator.py —— 生成 data/seed.json"""
import json, os, random, time

PROJECT_DIR = "/Users/macbook/Library/Application Support/TRAE SOLO CN/ModularData/ai-agent/work-mode-projects/6a8c690540fb65f4d86d934a/optical-erp"
DATA_DIR = os.path.join(PROJECT_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)

chars = "0123456789abcdefghijklmnopqrstuvwxyz"

def ulid_like():
    ts = int(time.time() * 1000)
    tp = base36(ts).rjust(8, "0")
    rp = "".join(random.choice(chars) for _ in range(18))
    return tp + rp

def base36(n):
    s = ""
    while n:
        n, r = divmod(n, 36)
        s = chars[r] + s
    return s or "0"

STORE_ID = "store_main"
NOW = int(time.time() * 1000)
random.seed(42)  # 可复现

def pad(n): return str(n).rjust(2, "0")
def rand(a, b): return random.randint(a, b)
def pick(arr): return random.choice(arr)

# ---------- stores ----------
stores = [{
    "id": STORE_ID,
    "name": "爱眼城眼镜总店",
    "code": "A001",
    "address": "上海市浦东新区世纪大道 168 号 1F",
    "phone": "021-58881234",
    "contact": "张经理",
    "createdAt": NOW, "updatedAt": NOW
}]

# ---------- employees（PIN 用降级明文 _plain:1234）----------
employees = [
    {"id": "emp_boss_001", "phone": "13800000000", "name": "演示老板", "role": "boss",
     "storeId": STORE_ID, "pin_salt": "", "pin_hash": "_plain:1234",
     "createdAt": NOW, "updatedAt": NOW},
    {"id": "emp_opt_001", "phone": "13800000001", "name": "李视光", "role": "optometrist",
     "storeId": STORE_ID, "pin_salt": "", "pin_hash": "_plain:1234",
     "createdAt": NOW, "updatedAt": NOW},
    {"id": "emp_rec_001", "phone": "13800000002", "name": "王前台", "role": "reception",
     "storeId": STORE_ID, "pin_salt": "", "pin_hash": "_plain:1234",
     "createdAt": NOW, "updatedAt": NOW},
]

# ---------- customers（32 人）----------
surnames = ["陈","王","李","张","刘","杨","赵","黄","周","吴","徐","孙","胡","朱","高","林","何","郭","马","罗","梁","宋","郑","谢","韩","唐","冯","于","董","萧","程","曹"]
given_m = ["伟","强","磊","军","洋","勇","杰","涛","超","明","辉","鹏","华","飞","刚","鑫","波","斌","宇","浩","天","睿","博","俊","泽","逸","晨","瑞","昊","皓","然","轩"]
given_f = ["芳","娜","敏","静","丽","娟","霞","燕","玲","桂","莉","莹","婷","颖","露","瑶","雪","梦","馨","悦","琳","雅","欣","怡","慧","岚","蓉","琪","珊","蕊","薇","妍"]
sources = ["推荐","门店","抖音","大众点评"]
tag_pool = ["近视","散光","远视","弱视","OK镜","防控","渐进","高散","高度近视","老花","干眼","配镜常客","新客","活动来客"]
customers = []
for i in range(32):
    gender = "男" if random.random() > 0.5 else "女"
    g_list = given_m if gender == "男" else given_f
    given = pick(g_list) + (pick(g_list) if random.random() > 0.6 else "")
    name = pick(surnames) + given
    by = rand(2000, 2018)
    bm = rand(1, 12)
    bd = rand(1, 28)
    birthday = f"{by}-{pad(bm)}-{pad(bd)}"
    phone_suffix = rand(10000000, 99999999)
    phone = f"139{phone_suffix}"
    src = pick(sources)
    tag_count = rand(0, 4)
    tags = []
    for _ in range(tag_count):
        tg = pick(tag_pool)
        if tg not in tags:
            tags.append(tg)
    opt_history = None
    if i < 8:
        # 前 8 位有验光历史，前 6 位 >=2 次
        count = rand(2, 4) if i < 6 else 1
        opt_history = []
        for k in range(count):
            days = rand(30, 720)
            d = int(NOW - days * 86400000)
            date_str = time.strftime("%Y-%m-%d", time.localtime(d / 1000))
            opt_history.append({
                "date": date_str,
                "odS": round(-rand(50, 800) / 25 * 0.25, 2),
                "odC": round(-rand(0, 200) / 25 * 0.25, 2),
                "osS": round(-rand(50, 800) / 25 * 0.25, 2),
                "osC": round(-rand(0, 200) / 25 * 0.25, 2),
                "note": "初诊验光" if k == 0 else "复查"
            })
        opt_history.sort(key=lambda x: x["date"])
    fv = int(NOW - rand(10, 800) * 86400000)
    first_visit = time.strftime("%Y-%m-%d", time.localtime(fv / 1000))
    cust = {
        "id": f"cus_{str(i+1).rjust(4,'0')}",
        "name": name, "gender": gender, "birthday": birthday, "phone": phone,
        "source": src, "tags": tags, "firstVisitAt": first_visit,
        "storeId": STORE_ID,
        "remark": "老板朋友，VIP 客户" if i == 0 else ("高度近视 + 散光，需定期复查" if i == 5 else ""),
        "optometryHistory": opt_history,
        "createdAt": int(NOW - rand(0, 700) * 86400000),
        "updatedAt": NOW
    }
    # 确保手机包含 138 号段至少 1 条（用于 TR2.3 query('customers',{q:'138'})）
    if i == 30:
        cust["phone"] = "1381122" + str(rand(1000, 9999))
    customers.append(cust)

# ---------- skus（≥100）----------
skus = []
sku_counter = 0
sku_id_seq = 0

# frame 30 件
frame_brands = [
    ("雷朋", "Wayfarer 经典"),("雷朋", "Aviator 飞行员"),("GENTLE MONSTER", "V牌"),
    ("暴龙", "商务金属"),("暴龙", "TR90 轻量"),("木九十", "复古圆框"),
    ("精工", "钛架"),("夏蒙", "Z钛"),("派丽蒙", "儿童款"),
    ("李维斯", "板材"),("PRADA", "时尚款"),("GUCCI", "奢华款"),
    ("海伦凯勒", "偏光"),("陌森", "明星款"),("CK", "简约款")
]
frame_codes = ["F01","F02","F03","F04","F05","F06","F07","F08","F09","F10"]
frame_colors = ["黑色","棕色","枪色","金色","玳瑁","银色","蓝色"]
for i in range(30):
    brand, series = pick(frame_brands)
    color = pick(frame_colors)
    cost = rand(80, 1500)
    price = round(cost * (1.8 + random.random() * 1.2))
    memberPrice = round(price * 0.9)
    sku_id_seq += 1
    sku_counter += 1
    skus.append({
        "id": f"sku_{str(sku_id_seq).rjust(5,'0')}",
        "sku": f"FRAME-{str(sku_counter).rjust(4,'0')}",
        "name": f"{brand} {series} {color}镜框",
        "category": "frame", "brand": brand, "series": series,
        "code": f"{pick(frame_codes)}-{sku_counter}",
        "unit": "副", "cost": cost, "price": price, "memberPrice": memberPrice,
        "warnLine": 3, "overLine": 50, "expireAt": None,
        "stock": rand(2, 40), "storeId": STORE_ID,
        "tags": [brand],
        "createdAt": NOW, "updatedAt": NOW
    })

# lens 36 件（3 个品牌/系列防蓝光）
lens_series = [
    {"brand": "蔡司", "series": "防蓝光 钻立方", "baseCost": 400},
    {"brand": "依视路", "series": "钻晶 A4 防蓝光", "baseCost": 350},
    {"brand": "豪雅", "series": "锐美 防蓝光", "baseCost": 320},
]
for ls in lens_series:
    S_range = [round(-10 + i * 0.25, 2) for i in range(41)]
    C_range = [round(-2 + i * 0.25, 2) for i in range(9)]
    ADD_range = [0, 0.75, 1.00, 1.25, 1.50, 1.75, 2.00, 2.25, 2.50]
    matrix = {"dim": ["S", "C", "ADD"], "ranges": {"S": S_range, "C": C_range, "ADD": ADD_range}}
    samples = []
    for i in range(12):
        S = S_range[int(len(S_range) * i / 12)]
        C = C_range[min(len(C_range) - 1, i // 4)]
        ADD = 0 if i < 8 else ADD_range[i % len(ADD_range)]
        samples.append((S, C, ADD))
    for cell in samples:
        S, C, ADD = cell
        cost = ls["baseCost"] + abs(S) * 15 + abs(C) * 20 + ADD * 50
        price = round(cost * (2 + random.random() * 0.5))
        memberPrice = round(price * 0.9)
        sku_id_seq += 1
        sku_counter += 1
        add_str = f" ADD{ADD}" if ADD else ""
        skus.append({
            "id": f"sku_{str(sku_id_seq).rjust(5,'0')}",
            "sku": f"LENS-{str(sku_counter).rjust(4,'0')}",
            "name": f"{ls['brand']} {ls['series']} S{S} C{C}{add_str}",
            "category": "lens", "brand": ls["brand"], "series": ls["series"],
            "code": f"L{sku_counter}",
            "unit": "片", "cost": round(cost, 2), "price": price, "memberPrice": memberPrice,
            "warnLine": 2, "overLine": 100, "expireAt": None,
            "stock": rand(1, 12), "storeId": STORE_ID,
            "matrix": json.loads(json.dumps(matrix)),
            "tags": [ls["brand"], "防蓝光"],
            "createdAt": NOW, "updatedAt": NOW
        })

# contact 15 件
contact_brands = [
    ("博士伦", "纯视日抛"),("博士伦", "清朗月抛"),("海昌", "星眸日抛"),
    ("库博", "佰视明月抛"),("库博", "宝睛日抛"),("视康", "日夜型月抛"),
    ("安视优", "欧舒适日抛"),("强生", "舒日日抛"),
]
for i in range(15):
    brand, series = pick(contact_brands)
    pcs = pick([10, 30, 6, 2])
    cost = pcs * rand(5, 20)
    price = round(cost * 1.6)
    memberPrice = round(price * 0.9)
    exp = time.strftime("%Y-%m-%d", time.localtime((NOW + 730 * 86400000) / 1000))
    sku_id_seq += 1
    sku_counter += 1
    skus.append({
        "id": f"sku_{str(sku_id_seq).rjust(5,'0')}",
        "sku": f"CONT-{str(sku_counter).rjust(4,'0')}",
        "name": f"{brand} {series} {pcs}片装",
        "category": "contact", "brand": brand, "series": series,
        "code": f"C{sku_counter}",
        "unit": "盒", "cost": cost, "price": price, "memberPrice": memberPrice,
        "warnLine": 5, "overLine": 200, "expireAt": exp,
        "stock": rand(3, 80), "storeId": STORE_ID,
        "tags": [brand, "隐形眼镜"],
        "createdAt": NOW, "updatedAt": NOW
    })

# solution 10 件
solution_brands = [
    ("博士伦", "润明"),("海昌", "多效"),("视康", "傲滴"),
    ("爱尔康", "傲滴乐明"),("卫康", "清凉型"),
]
for i in range(10):
    brand, series = pick(solution_brands)
    ml = pick([120, 355, 360, 480, 500])
    cost = round(ml * 0.08 + rand(5, 15))
    price = round(cost * 1.7)
    memberPrice = round(price * 0.9)
    exp = time.strftime("%Y-%m-%d", time.localtime((NOW + 540 * 86400000) / 1000))
    sku_id_seq += 1
    sku_counter += 1
    skus.append({
        "id": f"sku_{str(sku_id_seq).rjust(5,'0')}",
        "sku": f"SOLU-{str(sku_counter).rjust(4,'0')}",
        "name": f"{brand} {series} 护理液 {ml}ml",
        "category": "solution", "brand": brand, "series": series,
        "code": f"S{sku_counter}",
        "unit": "瓶", "cost": cost, "price": price, "memberPrice": memberPrice,
        "warnLine": 8, "overLine": 300, "expireAt": exp,
        "stock": rand(5, 100), "storeId": STORE_ID,
        "tags": [brand, "护理液"],
        "createdAt": NOW, "updatedAt": NOW
    })

# accessory 12 件
access_list = [
    ("眼镜盒", "高档皮质", 10, 50),
    ("眼镜布", "超细纤维", 2, 10),
    ("镜片清洗剂", "喷雾型 60ml", 8, 25),
    ("防滑鼻托", "硅胶 5 对装", 5, 18),
    ("太阳镜夹片", "偏光款", 30, 98),
    ("防雾喷雾", "纳米级 30ml", 15, 45),
    ("隐形眼镜盒", "卡通款", 3, 15),
    ("耳后钩", "防脱落 4 对", 4, 12),
    ("镜腿套", "记忆海绵", 8, 25),
    ("挂绳", "运动款", 5, 18),
    ("验光灯", "手持笔式", 50, 150),
    ("老花挂链", "金属款", 8, 28),
]
for nm, desc, cost, price in access_list:
    memberPrice = round(price * 0.9)
    sku_id_seq += 1
    sku_counter += 1
    skus.append({
        "id": f"sku_{str(sku_id_seq).rjust(5,'0')}",
        "sku": f"ACC-{str(sku_counter).rjust(4,'0')}",
        "name": f"{nm} {desc}",
        "category": "accessory", "brand": "通用", "series": desc,
        "code": f"A{sku_counter}",
        "unit": "件", "cost": cost, "price": price, "memberPrice": memberPrice,
        "warnLine": 20, "overLine": 500, "expireAt": None,
        "stock": rand(10, 120), "storeId": STORE_ID,
        "tags": ["配件", nm],
        "createdAt": NOW, "updatedAt": NOW
    })

# ---------- prescriptions（12 条，3 条生物测量 + 2 条 OK 镜）----------
prescriptions = []
customer_ids = [c["id"] for c in customers]
for i in range(12):
    cid = customer_ids[i % len(customer_ids)]
    version = 1 + rand(0, 2)
    days = rand(1, 400)
    created_at = int(NOW - days * 86400000)
    follow_ts = NOW + rand(7, 90) * 86400000
    follow_up = time.strftime("%Y-%m-%d", time.localtime(follow_ts / 1000))
    baseS = -round(rand(50, 1000) / 25 * 0.25, 2)
    od_eye = {
        "S": round(baseS + random.random() * -1.0, 2),
        "C": round(-rand(0, 200) / 25 * 0.25, 2),
        "AX": rand(10, 170),
        "VA": round(0.8 + random.random() * 0.4, 2),
    }
    os_eye = {
        "S": round(baseS + random.random() * -0.5, 2),
        "C": round(-rand(0, 200) / 25 * 0.25, 2),
        "AX": rand(10, 170),
        "VA": round(0.8 + random.random() * 0.4, 2),
    }
    PD = rand(58, 68)
    ADD = round(rand(50, 200) / 100, 2) if random.random() > 0.7 else None
    biometry = None
    if i < 3:
        bio_os = {"K1": rand(400, 450) / 10, "K2": rand(400, 450) / 10,
                  "AL": round(22 + random.random() * 4, 2),
                  "CCT": rand(480, 580), "ACD": round(2.8 + random.random() * 1.2, 2)}
        biometry = {
            "od": {"K1": rand(400, 450) / 10, "K2": rand(400, 450) / 10,
                   "AL": round(22 + random.random() * 4, 2),
                   "CCT": rand(480, 580), "ACD": round(2.8 + random.random() * 1.2, 2)},
            "os": bio_os,
            "IOP_od": rand(10, 22), "IOP_os": rand(10, 22)
        }
    okLens = None
    if i == 2 or i == 4:
        ok_os = {"BC": round(7.8 + random.random() * 0.6, 2),
                 "Diam": round(10.0 + random.random() * 1.2, 2),
                 "Power": round(-rand(100, 600) / 100, 2),
                 "brand": pick(["欧几里得", "阿尔法", "菁视", "CRT"])}
        okLens = {
            "od": {"BC": round(7.8 + random.random() * 0.6, 2),
                   "Diam": round(10.0 + random.random() * 1.2, 2),
                   "Power": round(-rand(100, 600) / 100, 2),
                   "brand": pick(["欧几里得", "阿尔法", "菁视", "CRT"])},
            "os": ok_os
        }
    prescriptions.append({
        "id": f"rx_{str(i+1).rjust(4,'0')}",
        "customerId": cid, "version": version,
        "od": od_eye, "os": os_eye, "pd": PD, "add": ADD,
        "biometry": biometry, "okLens": okLens,
        "optometrist": "李视光", "receptionist": "王前台",
        "followUpAt": follow_up,
        "storeId": STORE_ID,
        "remark": "初诊配镜" if i == 0 else ("半年复查" if i == 1 else ""),
        "createdAt": created_at, "updatedAt": NOW
    })

# ---------- orders（12 条）----------
order_statuses = ["draft", "opened", "processing", "ready", "picked", "refunded"]
payment_methods = ["现金", "微信", "支付宝", "银行卡", "会员余额"]
orders = []
for i in range(12):
    cid = customer_ids[i % len(customer_ids)]
    items_count = rand(1, 4)
    items = []
    total = 0
    for k in range(items_count):
        sku = pick(skus)
        qty = 2 if sku["category"] == "lens" else rand(1, 2)
        amount = sku["price"] * qty
        total += amount
        items.append({
            "skuId": sku["id"], "sku": sku["sku"], "name": sku["name"],
            "category": sku["category"], "unit": sku["unit"],
            "price": sku["price"], "qty": qty, "amount": amount
        })
    status = order_statuses[i % len(order_statuses)]
    payable = total
    pay_count = rand(1, 2)
    payments = []
    paid = 0
    for p in range(pay_count):
        method = pick(payment_methods)
        if p == pay_count - 1:
            amount = payable - paid
        else:
            amount = round(payable * (0.3 + random.random() * 0.5))
        payments.append({"method": method, "amount": amount})
        paid += amount
    deposit = round(payable * 0.3)
    finalPayment = payable - deposit
    orders.append({
        "id": f"ord_{str(i+1).rjust(5,'0')}",
        "customerId": cid, "items": items, "status": status,
        "totalAmount": total, "payable": payable, "paidAmount": paid,
        "deposit": deposit, "finalPayment": finalPayment,
        "payments": payments,
        "optometrist": "李视光" if i % 3 == 0 else None,
        "receptionist": "王前台",
        "storeId": STORE_ID,
        "remark": "加急取镜" if i == 2 else "",
        "createdAt": int(NOW - rand(0, 300) * 86400000),
        "updatedAt": NOW
    })

# ---------- appointments（7 条）----------
apt_types = ["验光", "配镜复查", "OK镜复查", "取镜", "视功能训练", "首诊咨询"]
apt_statuses = ["pending", "confirmed", "cancelled", "done"]
times = ["09:00","09:30","10:00","10:30","11:00","14:00","14:30","15:00","15:30","16:00","16:30"]
offsets = [0, 0, 1, 2, 4, 8, 10]  # 今日/本周/下周分布
appointments = []
for i in range(7):
    doff = offsets[i]
    dt = NOW / 1000 + doff * 86400
    date_str = time.strftime("%Y-%m-%d", time.localtime(dt))
    c = customers[i % len(customers)]
    appointments.append({
        "id": f"apt_{str(i+1).rjust(4,'0')}",
        "customerId": c["id"], "customerName": c["name"], "phone": c["phone"],
        "type": apt_types[i % len(apt_types)],
        "date": date_str, "time": pick(times),
        "optometrist": "李视光" if i % 2 == 0 else None,
        "status": "confirmed" if i < 2 else (apt_statuses[i % len(apt_statuses)] if i != len(offsets)-1 else "pending"),
        "remark": "VIP 客户优先" if i == 0 else "",
        "storeId": STORE_ID,
        "createdAt": int(NOW - rand(0, 7) * 86400000),
        "updatedAt": NOW
    })

# ---------- member_level_rules ----------
member_level_rules = [
    {"id": "mlv_1", "level": "普通会员", "minPoints": 0, "discount": 1.00, "benefits": ["生日积分双倍"], "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "mlv_2", "level": "银卡会员", "minPoints": 1000, "discount": 0.97, "benefits": ["97折", "生日双倍积分", "免费验光 1次/年"], "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "mlv_3", "level": "金卡会员", "minPoints": 5000, "discount": 0.95, "benefits": ["95折", "生日双倍", "免费验光 2次", "优先预约", "积分兑换礼品"], "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "mlv_4", "level": "钻石会员", "minPoints": 20000, "discount": 0.90, "benefits": ["9折", "生日三倍", "全年免验光", "VIP 专属通道", "上门服务", "年终礼包"], "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
]

# ---------- supplier ----------
supplier = [
    {"id": "sup_001", "name": "上海视野光学有限公司", "contact": "刘经理", "phone": "021-60001234",
     "address": "上海市松江区工业园区 12 号", "remark": "蔡司 / 依视路授权经销商",
     "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "sup_002", "name": "深圳金视源眼镜批发", "contact": "王总", "phone": "0755-88885678",
     "address": "深圳市龙岗区横岗眼镜城 2F", "remark": "镜架/太阳镜/配件主供应商",
     "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "sup_003", "name": "北京康视达医疗科技", "contact": "赵工", "phone": "010-55559999",
     "address": "北京市大兴区生物医药基地", "remark": "隐形眼镜/护理液/OK 镜耗材",
     "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
]

# ---------- point_rules ----------
point_rules = [
    {"id": "pr_001", "ruleKey": "consumption", "ruleName": "消费累计", "points": 1, "condition": {"perYuan": 1}, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "pr_002", "ruleKey": "optometry", "ruleName": "验光服务", "points": 50, "condition": None, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "pr_003", "ruleKey": "referral", "ruleName": "推荐客户", "points": 200, "condition": None, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
]

# ---------- recharge_plans ----------
recharge_plans = [
    {"id": "rp_001", "name": "基础充值档", "amount": 1000, "bonus": 100, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "rp_002", "name": "推荐充值档", "amount": 3000, "bonus": 400, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
    {"id": "rp_003", "name": "尊享充值档", "amount": 5000, "bonus": 800, "storeId": STORE_ID, "createdAt": NOW, "updatedAt": NOW},
]

# ---------- 汇总 ----------
def to_obj(arr):
    return {r["id"]: r for r in arr}

seed = {
    "meta": {"version": 1, "migratedAt": NOW, "seedAt": NOW},
    "stores": {
        "stores": to_obj(stores),
        "employees": to_obj(employees),
        "customers": to_obj(customers),
        "prescriptions": to_obj(prescriptions),
        "orders": to_obj(orders),
        "appointments": to_obj(appointments),
        "skus": to_obj(skus),
        "stock_txn": {},
        "stock_adjust": {},
        "purchase_orders": {},
        "purchase_items": {},
        "recharge_txn": {},
        "point_txn": {},
        "member_level_rules": to_obj(member_level_rules),
        "supplier": to_obj(supplier),
        "recycle_bin": {},
        "settings": {},
        "point_rules": to_obj(point_rules),
        "recharge_plans": to_obj(recharge_plans),
    }
}

out_path = os.path.join(DATA_DIR, "seed.json")
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(seed, f, ensure_ascii=False, indent=2)

print("seed.json 生成成功:")
print(f"  stores: {len(stores)}")
print(f"  employees: {len(employees)}")
print(f"  customers: {len(customers)}")
print(f"  skus: {len(skus)}")
print(f"  prescriptions: {len(prescriptions)}")
print(f"  orders: {len(orders)}")
print(f"  appointments: {len(appointments)}")
print(f"  member_level_rules: {len(member_level_rules)}")
print(f"  supplier: {len(supplier)}")
print(f"  point_rules: {len(point_rules)}")
print(f"  recharge_plans: {len(recharge_plans)}")
c_oh = sum(1 for c in customers if c.get("optometryHistory") and len(c["optometryHistory"]) >= 2)
print(f"  customers with optometryHistory >=2: {c_oh}")
ablue = sum(1 for s in skus if "防蓝光" in json.dumps(s, ensure_ascii=False))
print(f"  anti-blue-light sku count: {ablue}")
